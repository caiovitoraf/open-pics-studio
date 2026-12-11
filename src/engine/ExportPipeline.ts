import { getLayerDisplayName } from '../effects/registry';
import type { EditorRecipe, EffectId, ExportOptions } from '../types/editor';
import { toErrorDiffusionParams, toPixelSortParams } from './cpuParams';
import { clampProportional, computeCropGeometry, computeResolutionScale } from './cropMath';
import { triggerBlobDownload } from './downloadHelper';
import type { WorkerRequest, WorkerResponse } from './effectWorker';
import { extractSanitizedExifSegment, injectExifIntoJpegBlob } from './exifHelper';
import {
  decodeSourceBitmapForExport,
  type LoadedImageSource,
} from './ImageLoader';
import {
  beginStage,
  getSafeCanvasMaxArea,
  isMobileDevice,
  pushDiagnostic,
} from './iosDiagnostics';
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
  cappedForPlatform: boolean;
}

export interface BatchExportResult {
  blob: Blob;
  succeeded: number;
  failed: string[];
}

/** Effects with global/large UV displacements or cells that cannot safely use padded tiling */
const GLOBAL_DISPLACEMENT_EFFECTS = new Set<EffectId>([
  'slit-scan',
  'datamosh',
  'motion-trail',
  'radial-zoom',
  'rutt-etra',
  'wave-warp',
  'noise-warp',
  'crt-phosphor',
  'prism-split',
  'vhs',
  'glass-refraction',
  'voronoi',
]);

let cachedWebpSupport: boolean | null = null;
export function isWebpEncodingSupported(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    cachedWebpSupport = c.toDataURL('image/webp').startsWith('data:image/webp');
    c.width = 0;
    c.height = 0;
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

/**
 * Re-exported from iosDiagnostics for backward compatibility.
 * iOS Safari / WebKit enforces a strict 16,777,216 px (4096×4096) 2D canvas cap;
 * exceeding it yields null 2D contexts or transparent PNGs / Jetsam crashes.
 */
export { getSafeCanvasMaxArea };

export function clampDimensionsToMaxArea(
  width: number,
  height: number,
  maxArea: number
): { width: number; height: number; capped: boolean } {
  const area = width * height;
  if (area <= maxArea) return { width, height, capped: false };
  const scale = Math.sqrt(maxArea / Math.max(1, area));
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
    capped: true,
  };
}

function resolveMimeExtension(mime: string, fallbackFormat: ExportOptions['format']): string {
  const effective = mime || fallbackFormat;
  if (effective === 'image/jpeg') return 'jpg';
  if (effective === 'image/webp') return 'webp';
  return 'png';
}

export function buildExportFilename(
  originalName: string,
  recipe: EditorRecipe,
  format: ExportOptions['format'],
  actualBlobMime?: string
): string {
  const base = originalName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-');
  const tags = recipe.layers
    .filter((l) => l.enabled)
    .slice(0, 3)
    .map((l) => getLayerDisplayName(l).toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  const suffix = tags.length > 0 ? tags.join('-') : 'edited';
  const ext = resolveMimeExtension(actualBlobMime || format, format);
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
  } else if (options.scaleMode === 'custom' && options.customWidth && options.customWidth > 0) {
    const clampedCustomW = Math.min(8192, Math.max(64, Math.round(options.customWidth)));
    const ratio = baseHeight / Math.max(1, baseWidth);
    width = clampedCustomW;
    height = Math.max(1, Math.round(width * ratio));
  }

  let finalWidth = width;
  let finalHeight = height;
  if (options.borderEnabled) {
    const frame = computeFrameLayout(width, height, options, Number.POSITIVE_INFINITY);
    finalWidth = frame.canvasW;
    finalHeight = frame.canvasH;
  }

  return { width, height, finalWidth, finalHeight, baseWidth, baseHeight };
}

/**
 * Calculates exact spatial support radius (in output pixels) required for seam-free tiled rendering.
 * Sums all active spatial effects + 7.7x 2-pass glow reach.
 */
export function computeDynamicTilePad(
  recipe: EditorRecipe,
  resScale: number,
  maxTextureSize: number
): { pad: number; exceedsSafePad: boolean } {
  let support = 0;

  if (recipe.pre.blur > 0.05) {
    support += recipe.pre.blur * 1.4 * resScale;
  }
  if (recipe.pre.sharpen > 0.01 && recipe.pre.blur <= 0.05) {
    support += 2.0 * resScale;
  }

  for (const l of recipe.layers) {
    if (!l.enabled) continue;
    if (l.kind === 'film' && !l.film?.colorOnly && (l.film?.halation ?? 0) > 0.005) {
      support += 10 * resScale * 7.7;
    }
    if (l.kind === 'effect' && l.effectId) {
      const p = l.effectParams ?? {};
      const num = (k: string, d: number) => (typeof p[k] === 'number' ? (p[k] as number) : d);
      switch (l.effectId) {
        case 'jpeg-destroy':
          support += num('blockSize', 8) * resScale * 1.5;
          break;
        case 'risograph':
          support += num('misalign', 6) * resScale * 1.25;
          break;
        case 'bitcrush':
          support += (num('blockSize', 10) * resScale) * 0.65;
          break;
        case 'ascii':
          support += (num('cellSize', 12) * resScale) * 0.65;
          break;
        case 'lcd-matrix':
          support += (num('pixelSize', 6) * resScale) * 0.65;
          break;
        case 'dithering':
          support += (num('scale', 2) * resScale) * 0.75;
          break;
        case 'kuwahara':
          support += num('radius', 3) * resScale * 1.25;
          break;
        case 'contour':
          support += (num('smooth', 1) + num('thickness', 1.4)) * resScale * 1.5;
          break;
        case 'edge-neon':
          support += num('width', 1.2) * resScale * 2.0;
          break;
        case 'threshold':
          support += (num('simplify', 0.3) * 5 + num('dotSize', 2) * 2) * resScale * 1.25;
          break;
        case 'heavy-blur':
          // 3 sigma of the blur, plus the shrink footprint.
          support += num('radius', 60) * resScale * 1.75;
          break;
        case 'led-grid':
          support += num('pixelSize', 7) * resScale * 0.75;
          break;
        case 'digital-rain':
          support += num('cellSize', 9) * resScale * 0.75;
          break;
        default:
          break;
      }
    }
  }

  const maxGlowR = Math.max(
    recipe.post.bloomEnabled && recipe.post.bloomIntensity > 0.005 ? recipe.post.bloomRadius : 0,
    recipe.post.halationEnabled && recipe.post.halationIntensity > 0.005
      ? recipe.post.halationRadius
      : 0
  );
  if (maxGlowR > 0) {
    support += maxGlowR * resScale * 7.7;
  }
  if (recipe.post.chromaticEnabled) {
    support += recipe.post.chromaticOffset * resScale * 1.25;
  }

  const maxAllowedPad = Math.max(64, Math.floor(maxTextureSize / 5));
  const required = Math.max(64, Math.ceil(support));
  return {
    pad: Math.min(maxAllowedPad, required),
    exceedsSafePad: required > maxAllowedPad,
  };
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

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Exportação cancelada pelo usuário.', 'AbortError');
  }
}

function runCpuInWorker(req: WorkerRequest, signal?: AbortSignal): Promise<WorkerResponse> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Exportação cancelada pelo usuário.', 'AbortError'));
      return;
    }
    const worker = new Worker(new URL('./effectWorker.ts', import.meta.url), { type: 'module' });
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Exportação cancelada pelo usuário.', 'AbortError'));
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
    };
    signal?.addEventListener('abort', onAbort, { once: true });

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

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/** A lost GPU context renders nothing; fail fast with a clear message instead of stalling. */
function assertRendererAlive(renderer: WebGLRenderer): void {
  if (renderer.isContextLost()) {
    throw new Error('O celular ficou sem memória para esta foto. Tente "Largura" com um tamanho menor.');
  }
}

async function renderWithRenderer(
  renderer: WebGLRenderer,
  sourceBitmap: ImageBitmap,
  originalName: string,
  recipe: EditorRecipe,
  options: ExportOptions,
  luts: StoredLutRecord[],
  onProgress?: (pct: number) => void,
  signal?: AbortSignal,
  exifSegment: Uint8Array | null = null
): Promise<ExportResult> {
  throwIfAborted(signal);
  onProgress?.(5);
  renderer.syncLuts(luts);

  const mobile = isMobileDevice();
  const maxArea = getSafeCanvasMaxArea();
  let effectiveSrcW = sourceBitmap.width;
  let effectiveSrcH = sourceBitmap.height;
  let cappedForPlatform = false;

  const needsTexClamp = effectiveSrcW > renderer.maxTextureSize || effectiveSrcH > renderer.maxTextureSize;
  const needsIosAreaClamp = mobile && effectiveSrcW * effectiveSrcH > maxArea;

  if (needsTexClamp || needsIosAreaClamp) {
    const texClamped = clampProportional(effectiveSrcW, effectiveSrcH, renderer.maxTextureSize);
    const areaClamped = mobile
      ? clampDimensionsToMaxArea(texClamped.width, texClamped.height, maxArea)
      : { width: texClamped.width, height: texClamped.height, capped: false };
    const resized = await createImageBitmap(sourceBitmap, {
      resizeWidth: areaClamped.width,
      resizeHeight: areaClamped.height,
      resizeQuality: 'high',
    });
    try {
      renderer.uploadSourceImage(resized);
      effectiveSrcW = resized.width;
      effectiveSrcH = resized.height;
      cappedForPlatform = true;
    } finally {
      resized.close();
    }
  } else {
    renderer.uploadSourceImage(sourceBitmap);
  }

  throwIfAborted(signal);
  const geom = computeCropGeometry(effectiveSrcW, effectiveSrcH, recipe.crop);
  const safeBase = clampDimensionsToMaxArea(geom.outWidth, geom.outHeight, maxArea);
  const baseW = safeBase.width;
  const baseH = safeBase.height;
  if (safeBase.capped) cappedForPlatform = true;

  const cpuLayers = recipe.layers.filter((l) => layerNeedsCpuWorker(l) !== null);
  const resScale = computeResolutionScale(baseW, baseH);
  const { pad, exceedsSafePad } = computeDynamicTilePad(recipe, resScale, renderer.maxTextureSize);

  const hasHeavyShader = recipe.layers.some(
    (l) => l.enabled && l.kind === 'effect' && (l.effectId === 'kuwahara' || l.effectId === 'rutt-etra')
  );
  const baseTileCap = mobile ? 1536 : 3072;
  const tileCap = hasHeavyShader ? Math.min(baseTileCap, 1024) : baseTileCap;
  const maxSafeTile = Math.min(tileCap, Math.max(512, renderer.maxTextureSize - pad * 2));
  const usedTiling =
    !exceedsSafePad && willRecipeUseTiling(baseW, baseH, recipe, maxSafeTile);

  const renderedCanvas = document.createElement('canvas');
  renderedCanvas.width = baseW;
  renderedCanvas.height = baseH;
  let finalCanvas: HTMLCanvasElement | null = null;

  try {
    const outCtx = get2DContextOrThrow(renderedCanvas);

    if (usedTiling) {
      const cols = Math.ceil(baseW / maxSafeTile);
      const rows = Math.ceil(baseH / maxSafeTile);
      const totalTiles = cols * rows;
      let done = 0;

      for (let ty = 0; ty < rows; ty++) {
        for (let tx = 0; tx < cols; tx++) {
          throwIfAborted(signal);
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

          assertRendererAlive(renderer);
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
        throwIfAborted(signal);
        const layer = cpuLayers[i];
        const kind = layerNeedsCpuWorker(layer)!;
        const cpuDims = clampProportional(renderW, renderH, mobile ? 1600 : 3200);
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
          const resp = await runCpuInWorker(req, signal);
          workerOutputs.set(layer.id, {
            data: new Uint8ClampedArray(resp.buffer),
            width: resp.width,
            height: resp.height,
            nearest: kind === 'error-diffusion',
          });
        }
      }

      throwIfAborted(signal);
      onProgress?.(72);
      renderer.render(recipe, {
        targetWidth: renderW,
        targetHeight: renderH,
        fullWidth: renderW,
        fullHeight: renderH,
        splitCompare: -1,
        workerOutputs,
      });

      assertRendererAlive(renderer);
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.drawImage(renderer.canvas, 0, 0, baseW, baseH);
    }

    throwIfAborted(signal);
    onProgress?.(86);

    const targetDims = computeExportDimensions(effectiveSrcW, effectiveSrcH, recipe, options);
    const safeScaled = clampDimensionsToMaxArea(targetDims.width, targetDims.height, maxArea);
    if (safeScaled.capped) cappedForPlatform = true;

    finalCanvas = composeFinalOutputCanvas(
      renderedCanvas,
      safeScaled.width,
      safeScaled.height,
      recipe,
      options,
      maxArea
    );
    if (finalCanvas !== renderedCanvas) {
      // Free intermediate canvas immediately before PNG/JPEG encoding (critical on iOS RAM!)
      releaseCanvas(renderedCanvas);
    }

    const effectiveFormat: ExportOptions['format'] =
      options.format === 'image/webp' && !isWebpEncodingSupported() ? 'image/jpeg' : options.format;

    const finalW = finalCanvas.width;
    const finalH = finalCanvas.height;
    let blob = await new Promise<Blob>((resolve, reject) => {
      finalCanvas!.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Falha ao codificar imagem final.'))),
        effectiveFormat,
        effectiveFormat === 'image/png' ? undefined : options.quality
      );
    });

    if (effectiveFormat === 'image/jpeg' && exifSegment) {
      blob = await injectExifIntoJpegBlob(blob, exifSegment);
    }

    throwIfAborted(signal);
    onProgress?.(100);
    return {
      blob,
      filename: buildExportFilename(originalName, recipe, effectiveFormat, blob.type),
      width: finalW,
      height: finalH,
      usedTiling,
      cappedForPlatform,
    };
  } finally {
    if (finalCanvas && finalCanvas !== renderedCanvas) {
      releaseCanvas(finalCanvas);
    }
    releaseCanvas(renderedCanvas);
  }
}

export async function renderFullResolutionExport(
  source: ImageBitmap | LoadedImageSource,
  originalName: string,
  recipe: EditorRecipe,
  options: ExportOptions,
  luts: StoredLutRecord[] = [],
  onProgress?: (pct: number) => void,
  signal?: AbortSignal,
  onBeforeHeavyExport?: () => void
): Promise<ExportResult> {
  throwIfAborted(signal);

  const sourceMp =
    'proxyBitmap' in source
      ? Math.round((source.meta.width * source.meta.height) / 1_000_000)
      : Math.round((source.width * source.height) / 1_000_000);
  beginStage('exportando', `${sourceMp}MP · ${recipe.layers.length} camadas`);

  let bitmap: ImageBitmap | null = null;
  let shouldClose = false;
  let renderer: WebGLRenderer | null = null;
  let glCanvas: HTMLCanvasElement | null = null;

  try {
    onBeforeHeavyExport?.();

    glCanvas = document.createElement('canvas');
    renderer = new WebGLRenderer(glCanvas, true);

    const maxArea = isMobileDevice() ? getSafeCanvasMaxArea() : Number.POSITIVE_INFINITY;
    const willEncodeJpeg =
      options.format === 'image/jpeg' ||
      (options.format === 'image/webp' && !isWebpEncodingSupported());
    const exifSourceBlob =
      'proxyBitmap' in source
        ? (source.sourceBlob ?? (source as { file?: Blob | null }).file ?? null)
        : null;
    const exifSegment =
      exifSourceBlob && willEncodeJpeg
        ? await extractSanitizedExifSegment(exifSourceBlob, options.exifMode ?? 'strip-gps')
        : null;

    if ('proxyBitmap' in source) {
      const resolved = await decodeSourceBitmapForExport(
        source,
        renderer.maxTextureSize,
        maxArea
      );
      bitmap = resolved.bitmap;
      shouldClose = resolved.shouldClose;
    } else {
      bitmap = source;
    }

    throwIfAborted(signal);
    return await renderWithRenderer(
      renderer,
      bitmap,
      originalName,
      recipe,
      options,
      luts,
      onProgress,
      signal,
      exifSegment
    );
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) {
      pushDiagnostic('export-erro', err instanceof Error ? err.message : 'Erro na exportação');
    }
    throw err;
  } finally {
    renderer?.dispose(true);
    releaseCanvas(glCanvas);
    if (shouldClose && bitmap) {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    beginStage('editando');
  }
}

export function buildDefaultGalleryCaption(recipe: EditorRecipe, w: number, h: number): string {
  const parts = recipe.layers
    .filter((l) => l.enabled)
    .map((l) => getLayerDisplayName(l).toUpperCase());
  const label = parts.length > 0 ? parts.join('  ·  ') : 'OPENPICS STUDIO';
  return `${label}  —  ${w}×${h}`;
}

export type CaptionFont = NonNullable<ExportOptions['captionFont']>;
export type CaptionSize = NonNullable<ExportOptions['captionSize']>;

export const CAPTION_FONT_FAMILIES: Record<CaptionFont, string> = {
  mono: '"IBM Plex Mono", ui-monospace, monospace',
  sans: '"Schibsted Grotesk", system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
};

/** Caption height as a fraction of the frame's longest side. */
const CAPTION_SIZE_FRACTION: Record<CaptionSize, number> = {
  small: 0.01,
  medium: 0.014,
  large: 0.02,
};

export interface FrameLayout {
  canvasW: number;
  canvasH: number;
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  padPx: number;
  fontSize: number;
  captionY: number;
  maxCaptionWidth: number;
  style: 'paper' | 'polaroid' | 'negative';
  /** Negative only: one millimetre of 35 mm film, in frame pixels. */
  unit: number;
  /** Negative only: the strip runs left to right (perforations above and below). */
  landscape: boolean;
}

/** Film base and the light coming through the perforations (as on a light table). */
const NEGATIVE_BASE = '#17130f';
const NEGATIVE_HOLE = '#efe9dc';
const NEGATIVE_EDGE_PRINT = 'rgba(227,163,59,0.9)';

/**
 * Geometry of the paper frame and its caption. Shared by the export and the on-screen
 * preview so both draw exactly the same thing (the preview just scales it down).
 */
export function computeFrameLayout(
  scaledW: number,
  scaledH: number,
  options: ExportOptions,
  maxArea: number
): FrameLayout {
  const style = options.frameStyle ?? 'paper';
  if (style === 'negative') return computeNegativeLayout(scaledW, scaledH, options, maxArea);

  const padPx = Math.round(Math.max(scaledW, scaledH) * options.borderPadding);
  // Instant film: the same border on three sides and a wide strip below, where the caption goes.
  const extraBottom =
    style === 'polaroid' ? Math.round(padPx * 3.2) : options.borderCaption ? Math.round(padPx * 0.75) : 0;

  let canvasW = scaledW + padPx * 2;
  let canvasH = scaledH + padPx * 2 + extraBottom;

  if (style === 'polaroid') {
    // The ratio choice is for the paper frame; an instant print keeps its own shape.
  } else if (options.borderRatio === '1:1') {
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

  const safeFrame = clampDimensionsToMaxArea(canvasW, canvasH, maxArea);
  const ratioFit = safeFrame.width / Math.max(1, canvasW);
  const finalW = safeFrame.width;
  const finalH = safeFrame.height;
  const drawW = Math.max(1, Math.round(scaledW * ratioFit));
  const drawH = Math.max(1, Math.round(scaledH * ratioFit));
  const drawExtraBottom = Math.round(extraBottom * ratioFit);
  const drawPadPx = Math.round(padPx * ratioFit);
  const drawX = Math.round((finalW - drawW) * 0.5);
  const drawY = style === 'polaroid' ? drawPadPx : Math.round((finalH - drawH - drawExtraBottom) * 0.5);

  const fraction = CAPTION_SIZE_FRACTION[options.captionSize ?? 'medium'];
  const fontSize = Math.max(10, Math.round(Math.max(finalW, finalH) * fraction * (style === 'polaroid' ? 1.4 : 1)));

  return {
    style,
    unit: 0,
    landscape: finalW >= finalH,
    canvasW: finalW,
    canvasH: finalH,
    drawX,
    drawY,
    drawW,
    drawH,
    padPx: drawPadPx,
    fontSize,
    captionY: drawY + drawH + (finalH - (drawY + drawH)) * 0.5,
    maxCaptionWidth: Math.max(64, finalW - drawPadPx * 2),
  };
}

/**
 * 35 mm negative: the photo is one frame of a strip, perforations along the long side.
 * Real proportions: a 36 × 24 mm frame on 35 mm film, 5.5 mm of film on each side of it.
 */
function computeNegativeLayout(
  scaledW: number,
  scaledH: number,
  options: ExportOptions,
  maxArea: number
): FrameLayout {
  const landscape = scaledW >= scaledH;
  const unitRaw = Math.min(scaledW, scaledH) / 24;
  const band = Math.round(unitRaw * 5.5);
  const gap = Math.round(unitRaw * 2);
  const rawW = landscape ? scaledW + gap * 2 : scaledW + band * 2;
  const rawH = landscape ? scaledH + band * 2 : scaledH + gap * 2;
  const safe = clampDimensionsToMaxArea(rawW, rawH, maxArea);
  const fit = safe.width / Math.max(1, rawW);
  const drawW = Math.max(1, Math.round(scaledW * fit));
  const drawH = Math.max(1, Math.round(scaledH * fit));
  const unit = unitRaw * fit;
  const fraction = CAPTION_SIZE_FRACTION[options.captionSize ?? 'medium'];
  return {
    style: 'negative',
    unit,
    landscape,
    canvasW: safe.width,
    canvasH: safe.height,
    drawX: Math.round((safe.width - drawW) * 0.5),
    drawY: Math.round((safe.height - drawH) * 0.5),
    drawW,
    drawH,
    padPx: Math.round(band * fit),
    fontSize: Math.max(10, Math.round(Math.max(safe.width, safe.height) * fraction)),
    captionY: 0,
    maxCaptionWidth: Math.max(64, (landscape ? safe.width : safe.height) * 0.45),
  };
}

/** Everything of the frame that goes under the photo: paper, or film base with perforations. */
export function drawFrameBase(
  ctx: CanvasRenderingContext2D,
  layout: FrameLayout,
  recipe: EditorRecipe,
  options: ExportOptions
): void {
  if (layout.style !== 'negative') {
    ctx.fillStyle = options.borderColor;
    ctx.fillRect(0, 0, layout.canvasW, layout.canvasH);
    return;
  }
  ctx.fillStyle = NEGATIVE_BASE;
  ctx.fillRect(0, 0, layout.canvasW, layout.canvasH);

  // Draw in strip space: x along the film, y across it (0 and `across` are the film edges).
  const length = layout.landscape ? layout.canvasW : layout.canvasH;
  const across = layout.landscape ? layout.canvasH : layout.canvasW;
  const u = layout.unit;
  ctx.save();
  if (!layout.landscape) {
    ctx.translate(layout.canvasW, 0);
    ctx.rotate(Math.PI / 2);
  }

  // Perforations: 4.75 mm pitch, 1.98 × 2.79 mm, 2.01 mm in from each edge.
  const pitch = 4.75 * u;
  const holeLen = 1.98 * u;
  const holeAcross = 2.79 * u;
  const inset = 2.01 * u;
  const radius = Math.min(0.5 * u, holeLen / 2);
  const count = Math.floor(length / pitch);
  const start = (length - count * pitch) / 2 + (pitch - holeLen) / 2;
  ctx.fillStyle = NEGATIVE_HOLE;
  for (let i = 0; i < count; i++) {
    const x = start + i * pitch;
    for (const y of [inset, across - inset - holeAcross]) {
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, holeLen, holeAcross, radius);
      else ctx.rect(x, y, holeLen, holeAcross);
      ctx.fill();
    }
  }

  // Edge printing in the strip outside the perforations: frame numbers, and the caption if on.
  ctx.fillStyle = NEGATIVE_EDGE_PRINT;
  ctx.font = `600 ${Math.max(6, Math.round(u * 1.15))}px ${CAPTION_FONT_FAMILIES.mono}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const nearY = inset / 2;
  const farY = across - inset / 2;
  ctx.fillText('24', length * 0.3, farY);
  ctx.fillText('\u25B8 24A', length * 0.7, farY);
  if (options.borderCaption) {
    ctx.fillText(resolveFrameCaption(recipe, options, layout), length * 0.5, nearY, layout.maxCaptionWidth);
  }
  ctx.restore();
}

export function resolveFrameCaption(
  recipe: EditorRecipe,
  options: ExportOptions,
  layout: FrameLayout
): string {
  return options.customCaption?.trim() || buildDefaultGalleryCaption(recipe, layout.drawW, layout.drawH);
}

/** Draws the caption in frame-pixel coordinates (scale the context first for a preview). */
export function drawFrameCaption(
  ctx: CanvasRenderingContext2D,
  layout: FrameLayout,
  recipe: EditorRecipe,
  options: ExportOptions
): void {
  if (!options.borderCaption || layout.style === 'negative') return;
  ctx.fillStyle =
    options.borderColor === '#0a0a0d' ? 'rgba(243,243,246,0.58)' : 'rgba(20,20,26,0.58)';
  const family = CAPTION_FONT_FAMILIES[options.captionFont ?? 'mono'];
  ctx.font = `400 ${layout.fontSize}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    resolveFrameCaption(recipe, options, layout),
    layout.canvasW * 0.5,
    layout.captionY,
    layout.maxCaptionWidth
  );
}

function composeFinalOutputCanvas(
  rendered: HTMLCanvasElement,
  scaledW: number,
  scaledH: number,
  recipe: EditorRecipe,
  options: ExportOptions,
  maxArea: number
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

  const layout = computeFrameLayout(scaledW, scaledH, options, maxArea);
  const c = document.createElement('canvas');
  c.width = layout.canvasW;
  c.height = layout.canvasH;
  const ctx = get2DContextOrThrow(c);
  drawFrameBase(ctx, layout, recipe, options);
  ctx.imageSmoothingEnabled = !isCrisp;
  if (!isCrisp) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(rendered, layout.drawX, layout.drawY, layout.drawW, layout.drawH);
  drawFrameCaption(ctx, layout, recipe, options);

  return c;
}

/**
 * Safari-safe clipboard copy: constructs ClipboardItem synchronously with a Promise<Blob>
 * so transient user activation does not expire during full-resolution rendering.
 */
export async function copyPromiseToClipboard(pngBlobPromise: Promise<Blob>): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard?.write ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  const normalizedPromise = pngBlobPromise.then(async (blob) => {
    if (blob.type === 'image/png') return blob;
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    try {
      get2DContextOrThrow(c).drawImage(bmp, 0, 0);
      return await new Promise<Blob>((resolve, reject) =>
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao copiar PNG'))), 'image/png')
      );
    } finally {
      bmp.close();
      releaseCanvas(c);
    }
  });
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': normalizedPromise })]);
  return true;
}

export async function copyBlobToClipboard(blob: Blob): Promise<boolean> {
  return copyPromiseToClipboard(Promise.resolve(blob));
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
  onProgress: (index: number, total: number, currentName: string) => void,
  signal?: AbortSignal,
  onBeforeHeavyExport?: () => void
): Promise<BatchExportResult> {
  throwIfAborted(signal);
  beginStage('exportando', `lote ${files.length} fotos`);
  onBeforeHeavyExport?.();

  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const usedNames = new Set<string>();
  const failed: string[] = [];
  let succeeded = 0;

  // Reuse ONE WebGL2 renderer across all batch files (zero context pool exhaustion!)
  const glCanvas = document.createElement('canvas');
  const renderer = new WebGLRenderer(glCanvas, true);
  const maxArea = isMobileDevice() ? getSafeCanvasMaxArea() : Number.POSITIVE_INFINITY;
  const exifMode = options.exifMode ?? 'strip-gps';
  const willEncodeJpeg =
    options.format === 'image/jpeg' ||
    (options.format === 'image/webp' && !isWebpEncodingSupported());

  try {
    for (let i = 0; i < files.length; i++) {
      throwIfAborted(signal);
      const file = files[i];
      onProgress(i + 1, files.length, file.name);
      try {
        const exifSegment = willEncodeJpeg
          ? await extractSanitizedExifSegment(file, exifMode)
          : null;
        const { bitmap: fullBitmap, shouldClose } = await decodeSourceBitmapForExport(
          {
            file,
            meta: { width: 0, height: 0, name: file.name },
          },
          renderer.maxTextureSize,
          maxArea
        );
        try {
          const res = await renderWithRenderer(
            renderer,
            fullBitmap,
            file.name,
            recipe,
            options,
            luts,
            undefined,
            signal,
            exifSegment
          );
          let finalName = res.filename;
          let dup = 2;
          while (usedNames.has(finalName)) {
            finalName = res.filename.replace(/(\.[^.]+)$/, `-${dup++}$1`);
          }
          usedNames.add(finalName);
          zip.file(finalName, res.blob);
          succeeded++;
        } finally {
          if (shouldClose) {
            try {
              fullBitmap.close();
            } catch {
              // ignore
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        failed.push(file.name);
      }
    }
    throwIfAborted(signal);
    if (succeeded === 0) {
      throw new Error('Nenhuma imagem do lote pôde ser processada.');
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    return { blob, succeeded, failed };
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) {
      pushDiagnostic('batch-erro', err instanceof Error ? err.message : 'Erro no lote');
    }
    throw err;
  } finally {
    renderer.dispose(true);
    releaseCanvas(glCanvas);
    beginStage('editando');
  }
}
