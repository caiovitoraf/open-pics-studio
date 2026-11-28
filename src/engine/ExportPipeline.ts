import { getLayerDisplayName } from '../effects/registry';
import type { EditorRecipe, EffectId, ExportOptions } from '../types/editor';
import { toErrorDiffusionParams, toPixelSortParams } from './cpuEffects';
import { clampProportional, computeCropGeometry, computeResolutionScale } from './cropMath';
import { triggerBlobDownload } from './downloadHelper';
import type { WorkerRequest, WorkerResponse } from './effectWorker';
import { decodeFullBitmapOnly } from './ImageLoader';
import type { StoredLutRecord } from './lutStorage';
import {
  layerNeedsCpuWorker,
  WebGLRenderer,
  type WorkerLayerOutput,
} from './WebGLRenderer';

export { triggerBlobDownload };

export interface ExportResult {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  usedTiling: boolean;
}

/** Effects with global/large UV displacements or cells that cannot safely use padded tiling */
const GLOBAL_DISPLACEMENT_EFFECTS = new Set<EffectId>([
  'slit-scan',
  'datamosh',
  'motion-trail',
  'rutt-etra',
  'wave-warp',
  'noise-warp',
  'crt-phosphor',
  'prism-split',
  'vhs',
  'glass-refraction',
  'voronoi',
]);

export function buildExportFilename(
  originalName: string,
  recipe: EditorRecipe,
  format: ExportOptions['format']
): string {
  const base = originalName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-');
  const tags = recipe.layers
    .filter((l) => l.enabled)
    .slice(0, 3)
    .map((l) => getLayerDisplayName(l).toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  const suffix = tags.length > 0 ? tags.join('-') : 'edited';
  const ext = format === 'image/jpeg' ? 'jpg' : format === 'image/webp' ? 'webp' : 'png';
  return `${base}-${suffix}.${ext}`;
}

export function computeExportDimensions(
  fullWidth: number,
  fullHeight: number,
  recipe: EditorRecipe,
  options: ExportOptions
): {
  width: number;
  height: number;
  finalWidth: number;
  finalHeight: number;
  baseWidth: number;
  baseHeight: number;
} {
  const geom = computeCropGeometry(fullWidth, fullHeight, recipe.crop);
  const baseWidth = geom.outWidth;
  const baseHeight = geom.outHeight;
  let width = baseWidth;
  let height = baseHeight;

  if (options.scaleMode === '2x-crisp') {
    const clamped = clampProportional(width * 2, height * 2, 8192);
    width = clamped.width;
    height = clamped.height;
  } else if (options.scaleMode === 'custom' && options.customWidth && options.customWidth > 64) {
    const ratio = baseHeight / Math.max(1, baseWidth);
    width = Math.round(options.customWidth);
    height = Math.max(1, Math.round(width * ratio));
  }

  let finalWidth = width;
  let finalHeight = height;
  if (options.borderEnabled) {
    const padPx = Math.round(Math.max(width, height) * options.borderPadding);
    const extraBottom = options.borderCaption ? Math.round(padPx * 0.75) : 0;
    finalWidth = width + padPx * 2;
    finalHeight = height + padPx * 2 + extraBottom;
    if (options.borderRatio === '1:1') {
      const side = Math.max(finalWidth, finalHeight);
      finalWidth = side;
      finalHeight = side;
    } else if (options.borderRatio === '4:5') {
      const targetRatio = 4 / 5;
      if (finalWidth / finalHeight > targetRatio) {
        finalHeight = Math.round(finalWidth / targetRatio);
      } else {
        finalWidth = Math.round(finalHeight * targetRatio);
      }
    }
  }

  return { width, height, finalWidth, finalHeight, baseWidth, baseHeight };
}

export function willRecipeUseTiling(
  fullWidth: number,
  fullHeight: number,
  recipe: EditorRecipe,
  maxSafeTile = 3072
): boolean {
  const geom = computeCropGeometry(fullWidth, fullHeight, recipe.crop);
  const hasCpuLayer = recipe.layers.some((l) => layerNeedsCpuWorker(l) !== null);
  const hasGlobalWarp =
    (recipe.post.scanlinesEnabled && recipe.post.crtCurve > 0.005) ||
    recipe.layers.some(
      (l) => l.enabled && l.kind === 'effect' && l.effectId && GLOBAL_DISPLACEMENT_EFFECTS.has(l.effectId)
    );
  return (geom.outWidth > maxSafeTile || geom.outHeight > maxSafeTile) && !hasCpuLayer && !hasGlobalWarp;
}

function runCpuInWorker(req: WorkerRequest): Promise<WorkerResponse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./effectWorker.ts', import.meta.url), { type: 'module' });
    const cleanup = () => worker.terminate();
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      cleanup();
      if (e.data.error) reject(new Error(e.data.error));
      else resolve(e.data);
    };
    worker.onerror = (err) => {
      cleanup();
      reject(new Error(err.message || 'Erro no worker de exportação CPU.'));
    };
    worker.onmessageerror = () => {
      cleanup();
      reject(new Error('Falha ao serializar dados para o worker de exportação.'));
    };
    try {
      worker.postMessage(req, [req.buffer]);
    } catch (err) {
      cleanup();
      reject(err instanceof Error ? err : new Error('Erro ao iniciar worker CPU.'));
    }
  });
}

function get2DContextOrThrow(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Memória de canvas 2D indisponível para esta resolução.');
  }
  return ctx;
}

async function renderWithRenderer(
  renderer: WebGLRenderer,
  sourceBitmap: ImageBitmap,
  originalName: string,
  recipe: EditorRecipe,
  options: ExportOptions,
  luts: StoredLutRecord[],
  onProgress?: (pct: number) => void
): Promise<ExportResult> {
  onProgress?.(5);
  renderer.syncLuts(luts);
  const geom = computeCropGeometry(sourceBitmap.width, sourceBitmap.height, recipe.crop);
  const baseW = geom.outWidth;
  const baseH = geom.outHeight;

  if (sourceBitmap.width > renderer.maxTextureSize || sourceBitmap.height > renderer.maxTextureSize) {
    const clamped = clampProportional(sourceBitmap.width, sourceBitmap.height, renderer.maxTextureSize);
    const resized = await createImageBitmap(sourceBitmap, {
      resizeWidth: clamped.width,
      resizeHeight: clamped.height,
      resizeQuality: 'high',
    });
    renderer.uploadSourceImage(resized);
    resized.close();
  } else {
    renderer.uploadSourceImage(sourceBitmap);
  }

  const cpuLayers = recipe.layers.filter((l) => layerNeedsCpuWorker(l) !== null);
  const resScale = computeResolutionScale(baseW, baseH);
  const hasFilmHalation = recipe.layers.some(
    (l) => l.enabled && l.kind === 'film' && (l.film?.halation ?? 0) > 0.005
  );
  const maxGlowR = Math.max(
    recipe.post.bloomEnabled ? recipe.post.bloomRadius : 0,
    recipe.post.halationEnabled ? recipe.post.halationRadius : 0,
    hasFilmHalation ? 12 : 0
  );
  const chromaReach = recipe.post.chromaticEnabled ? recipe.post.chromaticOffset * resScale * 1.2 : 0;
  const glowReach = maxGlowR > 0 ? maxGlowR * resScale * 5.0 : 0;
  const maxAllowedPad = Math.max(64, Math.floor(renderer.maxTextureSize / 6));
  const pad = Math.min(
    maxAllowedPad,
    Math.min(480, Math.max(64, Math.round(Math.max(glowReach, chromaReach))))
  );
  // Reserve 2 * pad inside maxTextureSize so padded interior tiles NEVER overflow GPU limits!
  const maxSafeTile = Math.min(3072, Math.max(512, renderer.maxTextureSize - pad * 2));
  const usedTiling = willRecipeUseTiling(sourceBitmap.width, sourceBitmap.height, recipe, maxSafeTile);

  const renderedCanvas = document.createElement('canvas');
  renderedCanvas.width = baseW;
  renderedCanvas.height = baseH;
  const outCtx = get2DContextOrThrow(renderedCanvas);

  if (usedTiling) {
    const cols = Math.ceil(baseW / maxSafeTile);
    const rows = Math.ceil(baseH / maxSafeTile);
    const totalTiles = cols * rows;
    let done = 0;

    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const x0 = tx * maxSafeTile;
        const y0 = ty * maxSafeTile;
        const tw = Math.min(maxSafeTile, baseW - x0);
        const th = Math.min(maxSafeTile, baseH - y0);

        const px0 = Math.max(0, x0 - pad);
        const py0 = Math.max(0, y0 - pad);
        const px1 = Math.min(baseW, x0 + tw + pad);
        const py1 = Math.min(baseH, y0 + th + pad);
        const pw = px1 - px0;
        const ph = py1 - py0;

        renderer.render(recipe, {
          targetWidth: pw,
          targetHeight: ph,
          fullWidth: baseW,
          fullHeight: baseH,
          tileOffset: [px0 / baseW, (baseH - py1) / baseH],
          tileScale: [pw / baseW, ph / baseH],
          splitCompare: -1,
        });

        outCtx.drawImage(renderer.canvas, x0 - px0, y0 - py0, tw, th, x0, y0, tw, th);
        done++;
        onProgress?.(10 + Math.round((done / totalTiles) * 72));
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  } else {
    const clampedRender = clampProportional(baseW, baseH, renderer.maxTextureSize);
    const renderW = clampedRender.width;
    const renderH = clampedRender.height;
    const workerOutputs = new Map<string, WorkerLayerOutput>();

    for (let i = 0; i < cpuLayers.length; i++) {
      const layer = cpuLayers[i];
      const kind = layerNeedsCpuWorker(layer)!;
      const cpuDims = clampProportional(renderW, renderH, 3200);
      const upstream = renderer.readUpstreamPixelsForLayer(
        recipe,
        layer.id,
        cpuDims.width,
        cpuDims.height,
        workerOutputs
      );
      if (upstream) {
        onProgress?.(20 + Math.round(((i + 0.3) / cpuLayers.length) * 45));
        const buf = upstream.data.buffer as ArrayBuffer;
        const req: WorkerRequest =
          kind === 'pixel-sort'
            ? {
                id: i + 1,
                kind: 'pixel-sort',
                width: cpuDims.width,
                height: cpuDims.height,
                resScale: upstream.resScale,
                buffer: buf,
                params: toPixelSortParams(layer.effectParams),
              }
            : {
                id: i + 1,
                kind: 'error-diffusion',
                width: cpuDims.width,
                height: cpuDims.height,
                resScale: upstream.resScale,
                buffer: buf,
                params: toErrorDiffusionParams(layer.effectParams),
              };
        const resp = await runCpuInWorker(req);
        workerOutputs.set(layer.id, {
          data: new Uint8ClampedArray(resp.buffer),
          width: resp.width,
          height: resp.height,
          nearest: kind === 'error-diffusion',
        });
      }
    }

    onProgress?.(72);
    renderer.render(recipe, {
      targetWidth: renderW,
      targetHeight: renderH,
      fullWidth: renderW,
      fullHeight: renderH,
      splitCompare: -1,
      workerOutputs,
    });

    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(renderer.canvas, 0, 0, baseW, baseH);
  }

  onProgress?.(86);
  const targetDims = computeExportDimensions(sourceBitmap.width, sourceBitmap.height, recipe, options);
  const finalCanvas = composeFinalOutputCanvas(renderedCanvas, targetDims.width, targetDims.height, recipe, options);

  const blob = await new Promise<Blob>((resolve, reject) => {
    finalCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Falha ao codificar imagem final.'))),
      options.format,
      options.format === 'image/png' ? undefined : options.quality
    );
  });

  onProgress?.(100);
  return {
    blob,
    filename: buildExportFilename(originalName, recipe, options.format),
    width: finalCanvas.width,
    height: finalCanvas.height,
    usedTiling,
  };
}

export async function renderFullResolutionExport(
  sourceBitmap: ImageBitmap,
  originalName: string,
  recipe: EditorRecipe,
  options: ExportOptions,
  luts: StoredLutRecord[] = [],
  onProgress?: (pct: number) => void
): Promise<ExportResult> {
  const glCanvas = document.createElement('canvas');
  const renderer = new WebGLRenderer(glCanvas, true);
  try {
    return await renderWithRenderer(renderer, sourceBitmap, originalName, recipe, options, luts, onProgress);
  } finally {
    // Release ephemeral WebGL2 context so repeated exports never exhaust browser context pool!
    renderer.dispose(true);
  }
}

export function buildDefaultGalleryCaption(recipe: EditorRecipe, w: number, h: number): string {
  const parts = recipe.layers
    .filter((l) => l.enabled)
    .map((l) => getLayerDisplayName(l).toUpperCase());
  const label = parts.length > 0 ? parts.join('  ·  ') : 'OPENPICS STUDIO';
  return `${label}  —  ${w}×${h}`;
}

function composeFinalOutputCanvas(
  rendered: HTMLCanvasElement,
  scaledW: number,
  scaledH: number,
  recipe: EditorRecipe,
  options: ExportOptions
): HTMLCanvasElement {
  const isCrisp = options.scaleMode === '2x-crisp';

  if (!options.borderEnabled) {
    if (scaledW === rendered.width && scaledH === rendered.height) {
      return rendered;
    }
    const c = document.createElement('canvas');
    c.width = scaledW;
    c.height = scaledH;
    const ctx = get2DContextOrThrow(c);
    ctx.imageSmoothingEnabled = !isCrisp;
    if (!isCrisp) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(rendered, 0, 0, scaledW, scaledH);
    return c;
  }

  const padPx = Math.round(Math.max(scaledW, scaledH) * options.borderPadding);
  const extraBottom = options.borderCaption ? Math.round(padPx * 0.75) : 0;

  let canvasW = scaledW + padPx * 2;
  let canvasH = scaledH + padPx * 2 + extraBottom;

  if (options.borderRatio === '1:1') {
    const side = Math.max(canvasW, canvasH);
    canvasW = side;
    canvasH = side;
  } else if (options.borderRatio === '4:5') {
    const targetRatio = 4 / 5;
    if (canvasW / canvasH > targetRatio) {
      canvasH = Math.round(canvasW / targetRatio);
    } else {
      canvasW = Math.round(canvasH * targetRatio);
    }
  }

  const c = document.createElement('canvas');
  c.width = canvasW;
  c.height = canvasH;
  const ctx = get2DContextOrThrow(c);
  ctx.fillStyle = options.borderColor;
  ctx.fillRect(0, 0, canvasW, canvasH);

  const drawX = Math.round((canvasW - scaledW) * 0.5);
  const drawY = Math.round((canvasH - scaledH - extraBottom) * 0.5);
  ctx.imageSmoothingEnabled = !isCrisp;
  if (!isCrisp) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(rendered, drawX, drawY, scaledW, scaledH);

  if (options.borderCaption) {
    ctx.fillStyle = options.borderColor === '#0a0a0d' ? 'rgba(243,243,246,0.58)' : 'rgba(20,20,26,0.58)';
    const fontSize = Math.max(14, Math.round(Math.max(canvasW, canvasH) * 0.014));
    ctx.font = `400 ${fontSize}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const caption =
      options.customCaption?.trim() || buildDefaultGalleryCaption(recipe, scaledW, scaledH);
    const maxCaptionWidth = Math.max(64, canvasW - padPx * 2);
    ctx.fillText(
      caption,
      canvasW * 0.5,
      drawY + scaledH + (canvasH - (drawY + scaledH)) * 0.5,
      maxCaptionWidth
    );
  }

  return c;
}

export async function copyBlobToClipboard(blob: Blob): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    return false;
  }
  let pngBlob = blob;
  if (blob.type !== 'image/png') {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    get2DContextOrThrow(c).drawImage(bmp, 0, 0);
    bmp.close();
    pngBlob = await new Promise<Blob>((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao copiar PNG'))), 'image/png')
    );
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
  return true;
}

export async function shareExportedBlob(blob: Blob, filename: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  const file = new File([blob], filename, { type: blob.type });
  if (!navigator.canShare({ files: [file] })) return false;
  await navigator.share({ files: [file], title: 'OpenPics Studio' });
  return true;
}

export async function runBatchExport(
  files: File[],
  recipe: EditorRecipe,
  options: ExportOptions,
  luts: StoredLutRecord[],
  onProgress: (index: number, total: number, currentName: string) => void
): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const usedNames = new Set<string>();
  // Reuse ONE WebGL2 renderer across all batch files (zero context pool exhaustion!)
  const glCanvas = document.createElement('canvas');
  const renderer = new WebGLRenderer(glCanvas, true);

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      onProgress(i + 1, files.length, file.name);
      const fullBitmap = await decodeFullBitmapOnly(file);
      try {
        const res = await renderWithRenderer(renderer, fullBitmap, file.name, recipe, options, luts);
        let finalName = res.filename;
        let dup = 2;
        while (usedNames.has(finalName)) {
          finalName = res.filename.replace(/(\.[^.]+)$/, `-${dup++}$1`);
        }
        usedNames.add(finalName);
        zip.file(finalName, res.blob);
      } finally {
        fullBitmap.close();
      }
    }
    return await zip.generateAsync({ type: 'blob' });
  } finally {
    renderer.dispose(true);
  }
}
