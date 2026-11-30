import type { LoadedImageMeta } from '../types/editor';

export interface LoadedImageSource {
  meta: LoadedImageMeta;
  /**
   * Compressed source Blob kept for on-demand full-resolution decode during export
   * (avoids pinning ~195 MB decoded 48MP ImageBitmap in mobile RAM during editing).
   * Null for synthetic built-in samples whose proxyBitmap is already full-resolution.
   */
  sourceBlob: Blob | null;
  /** Optimized preview bitmap (max 1600px) for locked 60fps on mobile & desktop */
  proxyBitmap: ImageBitmap;
  /** Small thumbnail bitmap (180px) for instant dock previews */
  thumbBitmap: ImageBitmap;
}

let imgSeq = 1;
function nextImageId(): string {
  return `img-${Date.now().toString(36)}-${imgSeq++}`;
}

export function disposeImageSource(src: LoadedImageSource | null): void {
  if (!src) return;
  try {
    src.proxyBitmap.close();
  } catch {
    // ignore
  }
  try {
    if (src.thumbBitmap !== src.proxyBitmap) src.thumbBitmap.close();
  } catch {
    // ignore
  }
}

/**
 * Resolves the full-resolution ImageBitmap on demand for export.
 * Caller MUST close `bitmap` in a `finally` block when `ownsBitmap === true`.
 */
export async function resolveFullBitmapForExport(
  src: LoadedImageSource
): Promise<{ bitmap: ImageBitmap; ownsBitmap: boolean }> {
  if (src.sourceBlob) {
    const bitmap = await decodeFullBitmapOnly(src.sourceBlob);
    return { bitmap, ownsBitmap: true };
  }
  return { bitmap: src.proxyBitmap, ownsBitmap: false };
}

async function createScaledBitmap(
  source: ImageBitmap | HTMLCanvasElement,
  maxEdge: number
): Promise<ImageBitmap> {
  const sw = source.width;
  const sh = source.height;
  const longest = Math.max(sw, sh);
  if (longest <= maxEdge && source instanceof ImageBitmap) {
    return source;
  }
  const scale = Math.min(1, maxEdge / longest);
  const tw = Math.max(1, Math.round(sw * scale));
  const th = Math.max(1, Math.round(sh * scale));

  try {
    return await createImageBitmap(source, {
      resizeWidth: tw,
      resizeHeight: th,
      resizeQuality: 'high',
    });
  } catch {
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Contexto 2D indisponível para redimensionar a imagem.');
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, tw, th);
      return await createImageBitmap(canvas);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

/**
 * Decodes only the full-resolution EXIF-normalized ImageBitmap (used by Batch Export
 * so we don't waste RAM/time building unused proxy or thumbnail bitmaps).
 */
export async function decodeFullBitmapOnly(file: Blob): Promise<ImageBitmap> {
  const isHeic =
    /heic|heif/i.test(file.type) ||
    ('name' in file && typeof file.name === 'string' && /\.hei[cf]$/i.test(file.name));
  try {
    return await createImageBitmap(file, {
      imageOrientation: 'from-image',
      premultiplyAlpha: 'none',
    });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () =>
          reject(
            new Error(
              isHeic
                ? 'Este navegador não suporta arquivos HEIC nativamente. Converta para JPG/PNG ou abra no Safari.'
                : 'Não foi possível decodificar a imagem.'
            )
          );
        el.src = url;
      });
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export async function loadImageFile(
  file: Blob,
  name = 'photo.png',
  maxProxyEdge = 1600
): Promise<LoadedImageSource> {
  let fullBitmap: ImageBitmap | null = null;
  let proxyBitmap: ImageBitmap | null = null;
  let thumbBitmap: ImageBitmap | null = null;

  try {
    fullBitmap = await decodeFullBitmapOnly(file);
    const fullW = fullBitmap.width;
    const fullH = fullBitmap.height;
    proxyBitmap = await createScaledBitmap(fullBitmap, maxProxyEdge);
    thumbBitmap = await createScaledBitmap(proxyBitmap, 180);

    // Release fullBitmap immediately if proxyBitmap is a separate downscaled bitmap
    const needsOnDemandDecode = proxyBitmap !== fullBitmap;
    if (needsOnDemandDecode) {
      fullBitmap.close();
      fullBitmap = null;
    }

    return {
      meta: {
        id: nextImageId(),
        name,
        width: fullW,
        height: fullH,
        proxyWidth: proxyBitmap.width,
        proxyHeight: proxyBitmap.height,
        sizeBytes: file.size,
        type: file.type || 'image/png',
      },
      sourceBlob: needsOnDemandDecode ? file : null,
      proxyBitmap,
      thumbBitmap,
    };
  } catch (err) {
    try {
      thumbBitmap?.close();
    } catch {
      // ignore
    }
    try {
      if (proxyBitmap && proxyBitmap !== fullBitmap) proxyBitmap.close();
    } catch {
      // ignore
    }
    try {
      fullBitmap?.close();
    } catch {
      // ignore
    }
    throw err;
  }
}

export type SampleId = 'neon-city' | 'golden-dune' | 'botanical-brutalism';

export interface SamplePresetInfo {
  id: SampleId;
  name: string;
  subtitle: string;
}

export const SAMPLES: SamplePresetInfo[] = [
  { id: 'neon-city', name: 'Tokyo Rain', subtitle: 'Noturna · Halation & VHS' },
  { id: 'golden-dune', name: 'Solar Portrait', subtitle: 'Quente · Filme 35mm & Dither' },
  { id: 'botanical-brutalism', name: 'Brutalist Flora', subtitle: 'Verde · Aerochrome & Glass' },
];

export async function loadSampleImage(sampleId: SampleId): Promise<LoadedImageSource> {
  const w = 1600;
  const h = 2000;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (sampleId === 'neon-city') {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#050814');
    sky.addColorStop(0.45, '#0c1b33');
    sky.addColorStop(0.68, '#1b1a36');
    sky.addColorStop(1, '#090a14');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const glow1 = ctx.createRadialGradient(w * 0.65, h * 0.42, 20, w * 0.65, h * 0.42, 760);
    glow1.addColorStop(0, 'rgba(255, 64, 110, 0.55)');
    glow1.addColorStop(0.45, 'rgba(130, 35, 120, 0.25)');
    glow1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, w, h);

    const glow2 = ctx.createRadialGradient(w * 0.25, h * 0.52, 20, w * 0.25, h * 0.52, 650);
    glow2.addColorStop(0, 'rgba(0, 225, 255, 0.5)');
    glow2.addColorStop(0.5, 'rgba(0, 110, 170, 0.2)');
    glow2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, w, h);

    const buildings = [
      { x: 0, w: 260, y: 420 },
      { x: 240, w: 210, y: 260 },
      { x: 430, w: 180, y: 520 },
      { x: 600, w: 260, y: 310 },
      { x: 840, w: 190, y: 460 },
      { x: 1020, w: 280, y: 220 },
      { x: 1280, w: 320, y: 380 },
    ];
    for (const b of buildings) {
      ctx.fillStyle = '#090d19';
      ctx.fillRect(b.x, b.y, b.w, h * 0.72 - b.y);
      for (let wy = b.y + 36; wy < h * 0.66; wy += 44) {
        for (let wx = b.x + 22; wx < b.x + b.w - 30; wx += 36) {
          const seed = Math.sin(wx * 12.9898 + wy * 78.233) * 43758.5453;
          const r = seed - Math.floor(seed);
          if (r > 0.58) {
            ctx.fillStyle =
              r > 0.9 ? '#ffdf8c' : r > 0.78 ? '#6ef3ff' : 'rgba(255, 195, 130, 0.65)';
            ctx.fillRect(wx, wy, 18, 22);
          }
        }
      }
    }

    const drawNeonSign = (x: number, y: number, sw: number, sh: number, color: string, core: string) => {
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 70;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, sw, sh);
      ctx.fillStyle = core;
      ctx.fillRect(x + 12, y + 12, sw - 24, sh - 24);
      ctx.restore();
    };
    drawNeonSign(140, 740, 120, 340, '#00e5ff', '#e8ffff');
    drawNeonSign(1120, 560, 150, 440, '#ff2e63', '#ffe6ee');
    drawNeonSign(640, 790, 310, 96, '#ffaa00', '#fff6d6');

    const orb = ctx.createRadialGradient(800, 500, 10, 800, 500, 220);
    orb.addColorStop(0, '#ffffff');
    orb.addColorStop(0.22, '#fff0c2');
    orb.addColorStop(0.5, 'rgba(255, 120, 60, 0.45)');
    orb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(800, 500, 220, 0, Math.PI * 2);
    ctx.fill();

    const roadY = h * 0.7;
    const road = ctx.createLinearGradient(0, roadY, 0, h);
    road.addColorStop(0, '#0d1020');
    road.addColorStop(1, '#05060b');
    ctx.fillStyle = road;
    ctx.fillRect(0, roadY, w, h - roadY);

    for (let i = 0; i < 65; i++) {
      const ry = roadY + (i / 65) * (h - roadY);
      const alpha = 0.25 * (1 - i / 65);
      ctx.fillStyle = `rgba(0, 229, 255, ${alpha})`;
      ctx.fillRect(110 + Math.sin(i * 0.7) * 40, ry, 220, 5);
      ctx.fillStyle = `rgba(255, 46, 99, ${alpha * 1.2})`;
      ctx.fillRect(1060 + Math.cos(i * 0.5) * 55, ry, 270, 6);
      ctx.fillStyle = `rgba(255, 196, 60, ${alpha})`;
      ctx.fillRect(620 + Math.sin(i * 0.9) * 35, ry, 340, 5);
    }

    ctx.fillStyle = '#04050a';
    ctx.beginPath();
    ctx.arc(790, 1340, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(680, 1980);
    ctx.quadraticCurveTo(705, 1450, 790, 1410);
    ctx.quadraticCurveTo(875, 1450, 910, 1980);
    ctx.closePath();
    ctx.fill();
  } else if (sampleId === 'golden-dune') {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    sky.addColorStop(0, '#1e3557');
    sky.addColorStop(0.32, '#5a6380');
    sky.addColorStop(0.62, '#d8845a');
    sky.addColorStop(0.88, '#f7c272');
    sky.addColorStop(1, '#fce7b2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const sun = ctx.createRadialGradient(w * 0.54, h * 0.42, 40, w * 0.54, h * 0.42, 460);
    sun.addColorStop(0, '#fffdf5');
    sun.addColorStop(0.28, '#ffe29a');
    sun.addColorStop(0.62, 'rgba(244, 140, 70, 0.35)');
    sun.addColorStop(1, 'rgba(244, 140, 70, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#fff5d6';
    ctx.beginPath();
    ctx.arc(w * 0.54, h * 0.42, 165, 0, Math.PI * 2);
    ctx.fill();

    const drawDune = (yBase: number, amp: number, phase: number, c1: string, c2: string) => {
      const grad = ctx.createLinearGradient(0, yBase - amp, w, yBase + 520);
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 20) {
        const y =
          yBase +
          Math.sin((x / w) * Math.PI * 2.1 + phase) * amp +
          Math.cos((x / w) * Math.PI * 4.3 + phase) * (amp * 0.22);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    };
    drawDune(1140, 110, 0.4, '#d98f55', '#87432a');
    drawDune(1340, 140, 2.1, '#c46c3d', '#54231b');
    drawDune(1590, 120, 4.0, '#783422', '#1d0d0e');

    const monoGrad = ctx.createLinearGradient(420, 820, 620, 1680);
    monoGrad.addColorStop(0, '#f0d5b0');
    monoGrad.addColorStop(0.4, '#9b5842');
    monoGrad.addColorStop(1, '#221010');
    ctx.fillStyle = monoGrad;
    ctx.fillRect(410, 840, 190, 840);
    ctx.fillStyle = '#180c0d';
    ctx.fillRect(545, 840, 55, 840);
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.65);
    sky.addColorStop(0, '#10497d');
    sky.addColorStop(0.55, '#3b8ec2');
    sky.addColorStop(1, '#bcdcf0');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#d6d1c6';
    ctx.fillRect(140, 260, 1320, 1740);
    ctx.fillStyle = '#9a958b';
    ctx.fillRect(920, 260, 540, 1740);

    ctx.fillStyle = '#1d5d96';
    ctx.beginPath();
    ctx.arc(540, 740, 250, Math.PI, 0);
    ctx.lineTo(790, 1480);
    ctx.lineTo(290, 1480);
    ctx.closePath();
    ctx.fill();

    const leaves = [
      { cx: 280, cy: 1380, r: 340, c: '#1f7a3e' },
      { cx: 560, cy: 1520, r: 380, c: '#2fa34b' },
      { cx: 920, cy: 1460, r: 360, c: '#1b6636' },
      { cx: 1280, cy: 1320, r: 420, c: '#3ab852' },
      { cx: 1360, cy: 860, r: 280, c: '#56cc5c' },
      { cx: 220, cy: 960, r: 240, c: '#48bd54' },
    ];
    for (const l of leaves) {
      const g = ctx.createRadialGradient(l.cx - l.r * 0.25, l.cy - l.r * 0.25, 20, l.cx, l.cy, l.r);
      g.addColorStop(0, '#8ff06a');
      g.addColorStop(0.45, l.c);
      g.addColorStop(1, '#0c361e');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.cx, l.cy, l.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(255, 248, 224, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, 320);
    ctx.lineTo(1600, 1180);
    ctx.lineTo(1600, 1460);
    ctx.lineTo(0, 600);
    ctx.closePath();
    ctx.fill();

    const sphere = ctx.createRadialGradient(1080, 740, 20, 1140, 800, 180);
    sphere.addColorStop(0, '#ffd08a');
    sphere.addColorStop(0.45, '#e8483c');
    sphere.addColorStop(1, '#541118');
    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(1140, 800, 175, 0, Math.PI * 2);
    ctx.fill();
  }

  let proxyBitmap: ImageBitmap;
  let thumbBitmap: ImageBitmap;
  try {
    proxyBitmap = await createImageBitmap(canvas);
    thumbBitmap = await createScaledBitmap(proxyBitmap, 180);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }

  return {
    meta: {
      id: nextImageId(),
      name: `${sampleId}.png`,
      width: proxyBitmap.width,
      height: proxyBitmap.height,
      proxyWidth: proxyBitmap.width,
      proxyHeight: proxyBitmap.height,
      sizeBytes: proxyBitmap.width * proxyBitmap.height * 4,
      type: 'image/png',
    },
    sourceBlob: null,
    proxyBitmap,
    thumbBitmap,
  };
}
