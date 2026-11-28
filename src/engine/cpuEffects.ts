import { getPaletteById, hexToRgbNorm } from '../effects/palettes';

export interface PixelSortParams {
  direction: 'vertical' | 'horizontal' | 'diagonal';
  sortBy: 'brightness' | 'hue' | 'saturation';
  threshold: number;
  upperThreshold: number;
  streakLength: number;
  randomness: number;
  reverse: boolean;
}

export interface ErrorDiffusionParams {
  algorithm: 'floyd' | 'atkinson';
  colorMode: 'palette' | 'original' | 'mono';
  palette: string;
  scale: number;
  intensity: number;
  levels: number;
  fgColor: string;
  bgColor: string;
}

export function toPixelSortParams(raw: Record<string, number | string | boolean> = {}): PixelSortParams {
  const dir = raw.direction;
  const sort = raw.sortBy;
  return {
    direction: dir === 'horizontal' || dir === 'diagonal' ? dir : 'vertical',
    sortBy: sort === 'hue' || sort === 'saturation' ? sort : 'brightness',
    threshold: typeof raw.threshold === 'number' && Number.isFinite(raw.threshold) ? raw.threshold : 0.28,
    upperThreshold:
      typeof raw.upperThreshold === 'number' && Number.isFinite(raw.upperThreshold)
        ? raw.upperThreshold
        : 0.88,
    streakLength:
      typeof raw.streakLength === 'number' && Number.isFinite(raw.streakLength)
        ? raw.streakLength
        : 140,
    randomness:
      typeof raw.randomness === 'number' && Number.isFinite(raw.randomness) ? raw.randomness : 0.25,
    reverse: Boolean(raw.reverse),
  };
}

export function toErrorDiffusionParams(
  raw: Record<string, number | string | boolean> = {}
): ErrorDiffusionParams {
  const cm = raw.colorMode;
  return {
    algorithm: raw.algorithm === 'atkinson' ? 'atkinson' : 'floyd',
    colorMode: cm === 'original' || cm === 'mono' ? cm : 'palette',
    palette: typeof raw.palette === 'string' && raw.palette ? raw.palette : 'gameboy',
    scale: typeof raw.scale === 'number' && Number.isFinite(raw.scale) ? raw.scale : 2,
    intensity: typeof raw.intensity === 'number' && Number.isFinite(raw.intensity) ? raw.intensity : 1,
    levels: typeof raw.levels === 'number' && Number.isFinite(raw.levels) ? raw.levels : 4,
    fgColor: typeof raw.fgColor === 'string' && raw.fgColor.startsWith('#') ? raw.fgColor : '#f4f4ec',
    bgColor: typeof raw.bgColor === 'string' && raw.bgColor.startsWith('#') ? raw.bgColor : '#0d0d12',
  };
}

function pixelMetric(r: number, g: number, b: number, sortBy: PixelSortParams['sortBy']): number {
  if (sortBy === 'brightness') {
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const maxc = Math.max(rn, gn, bn);
  const minc = Math.min(rn, gn, bn);
  const d = maxc - minc;
  if (sortBy === 'saturation') {
    return maxc === 0 ? 0 : d / maxc;
  }
  if (d === 0) return 0;
  let h = 0;
  if (maxc === rn) h = ((gn - bn) / d) % 6;
  else if (maxc === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h /= 6;
  return h < 0 ? h + 1 : h;
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * High-speed deterministic Pixel Sort operating directly on RGBA Uint8ClampedArray.
 * Scales streakLength proportionally with resScale so preview & 4K export match!
 */
export function runPixelSort(
  input: Uint8ClampedArray,
  width: number,
  height: number,
  params: PixelSortParams,
  resScale: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(input);
  const minT = Math.min(params.threshold, params.upperThreshold - 0.02);
  const maxT = Math.max(params.upperThreshold, minT + 0.02);
  const maxStreak = Math.max(4, Math.round(params.streakLength * resScale));

  const sortLine = (indices: Int32Array, lineSeed: number) => {
    const len = indices.length;
    const keys = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const off = indices[i] * 4;
      keys[i] = pixelMetric(out[off], out[off + 1], out[off + 2], params.sortBy);
    }

    let i = 0;
    while (i < len) {
      if (keys[i] < minT || keys[i] > maxT) {
        i++;
        continue;
      }
      const start = i;
      const jitter =
        params.randomness > 0
          ? Math.round(maxStreak * (1 - params.randomness * deterministicRand(lineSeed + start * 0.37)))
          : maxStreak;
      const limit = Math.min(len, start + Math.max(4, jitter));
      while (i < limit && keys[i] >= minT && keys[i] <= maxT) {
        i++;
      }
      const span = i - start;
      if (span > 1) {
        // Pack (key, r, g, b) into sortable order
        const order = new Int32Array(span);
        const packedR = new Uint8Array(span);
        const packedG = new Uint8Array(span);
        const packedB = new Uint8Array(span);
        for (let k = 0; k < span; k++) {
          order[k] = k;
          const off = indices[start + k] * 4;
          packedR[k] = out[off];
          packedG[k] = out[off + 1];
          packedB[k] = out[off + 2];
        }
        order.sort((a, b) =>
          params.reverse ? keys[start + b] - keys[start + a] : keys[start + a] - keys[start + b]
        );
        for (let k = 0; k < span; k++) {
          const srcIdx = order[k];
          const off = indices[start + k] * 4;
          out[off] = packedR[srcIdx];
          out[off + 1] = packedG[srcIdx];
          out[off + 2] = packedB[srcIdx];
        }
      }
    }
  };

  if (params.direction === 'horizontal') {
    const rowIdx = new Int32Array(width);
    for (let y = 0; y < height; y++) {
      const base = y * width;
      for (let x = 0; x < width; x++) rowIdx[x] = base + x;
      sortLine(rowIdx, y * 13.7);
    }
  } else if (params.direction === 'vertical') {
    const colIdx = new Int32Array(height);
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) colIdx[y] = y * width + x;
      sortLine(colIdx, x * 17.3);
    }
  } else {
    // Diagonal spans (top-left to bottom-right)
    const maxDiag = Math.min(width, height);
    const buf = new Int32Array(maxDiag);
    for (let startX = 0; startX < width; startX++) {
      const len = Math.min(width - startX, height);
      for (let k = 0; k < len; k++) buf[k] = k * width + (startX + k);
      sortLine(buf.subarray(0, len), startX * 9.1);
    }
    for (let startY = 1; startY < height; startY++) {
      const len = Math.min(width, height - startY);
      for (let k = 0; k < len; k++) buf[k] = (startY + k) * width + k;
      sortLine(buf.subarray(0, len), (width + startY) * 9.1);
    }
  }

  return out;
}

/**
 * Error-Diffusion Dithering (Floyd-Steinberg & classic Macintosh Atkinson)
 * working on scaled virtual pixels so preview & 4K export share identical dot density.
 */
export function runErrorDiffusion(
  input: Uint8ClampedArray,
  width: number,
  height: number,
  params: ErrorDiffusionParams,
  resScale: number
): Uint8ClampedArray {
  const cellSpan = Math.max(1, params.scale * resScale);
  const gw = Math.max(1, Math.round(width / cellSpan));
  const gh = Math.max(1, Math.round(height / cellSpan));
  const scaleX = width / gw;
  const scaleY = height / gh;

  // Box-average downsample into float RGB working buffer (consistent dot density across preview & 4K export)
  const bufR = new Float32Array(gw * gh);
  const bufG = new Float32Array(gw * gh);
  const bufB = new Float32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    const y0 = Math.floor(gy * scaleY);
    const y1 = Math.max(y0 + 1, Math.min(height, Math.floor((gy + 1) * scaleY)));
    for (let gx = 0; gx < gw; gx++) {
      const x0 = Math.floor(gx * scaleX);
      const x1 = Math.max(x0 + 1, Math.min(width, Math.floor((gx + 1) * scaleX)));
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let cnt = 0;
      for (let sy = y0; sy < y1; sy++) {
        const rowOff = sy * width;
        for (let sx = x0; sx < x1; sx++) {
          const off = (rowOff + sx) * 4;
          sr += input[off];
          sg += input[off + 1];
          sb += input[off + 2];
          cnt++;
        }
      }
      const inv = 1 / (255 * Math.max(1, cnt));
      const gi = gy * gw + gx;
      bufR[gi] = sr * inv;
      bufG[gi] = sg * inv;
      bufB[gi] = sb * inv;
    }
  }

  const strength = Math.min(1.35, Math.max(0.1, params.intensity));
  const isAtkinson = params.algorithm === 'atkinson';

  // Mono / Duotone Custom mode: 1D luminance error diffusion (matches GPU DITHERING_FRAG)
  if (params.colorMode === 'mono') {
    const bg = hexToRgbNorm(params.bgColor);
    const fg = hexToRgbNorm(params.fgColor);
    const lumBuf = new Float32Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) {
      lumBuf[i] = 0.2126 * bufR[i] + 0.7152 * bufG[i] + 0.0722 * bufB[i];
    }

    const addLumErr = (x: number, y: number, err: number, w: number) => {
      if (x < 0 || x >= gw || y < 0 || y >= gh) return;
      lumBuf[y * gw + x] += err * w;
    };

    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        const oldL = lumBuf[i];
        const newL = oldL >= 0.5 ? 1 : 0;
        lumBuf[i] = newL;
        const err = (oldL - newL) * strength;
        if (isAtkinson) {
          const f = 1 / 8;
          addLumErr(x + 1, y, err, f);
          addLumErr(x + 2, y, err, f);
          addLumErr(x - 1, y + 1, err, f);
          addLumErr(x, y + 1, err, f);
          addLumErr(x + 1, y + 1, err, f);
          addLumErr(x, y + 2, err, f);
        } else {
          addLumErr(x + 1, y, err, 7 / 16);
          addLumErr(x - 1, y + 1, err, 3 / 16);
          addLumErr(x, y + 1, err, 5 / 16);
          addLumErr(x + 1, y + 1, err, 1 / 16);
        }
      }
    }

    const out = new Uint8ClampedArray(width * height * 4);
    const bgR = Math.round(bg[0] * 255);
    const bgG = Math.round(bg[1] * 255);
    const bgB = Math.round(bg[2] * 255);
    const fgR = Math.round(fg[0] * 255);
    const fgG = Math.round(fg[1] * 255);
    const fgB = Math.round(fg[2] * 255);

    for (let y = 0; y < height; y++) {
      const gy = Math.min(gh - 1, Math.floor(y / scaleY));
      for (let x = 0; x < width; x++) {
        const gx = Math.min(gw - 1, Math.floor(x / scaleX));
        const on = lumBuf[gy * gw + gx] >= 0.5;
        const off = (y * width + x) * 4;
        out[off] = on ? fgR : bgR;
        out[off + 1] = on ? fgG : bgG;
        out[off + 2] = on ? fgB : bgB;
        out[off + 3] = 255;
      }
    }
    return out;
  }

  const pal =
    params.colorMode === 'palette'
      ? getPaletteById(params.palette).colors.map(hexToRgbNorm)
      : null;

  const levels = Math.max(2, Math.round(params.levels));

  const quantize = (r: number, g: number, b: number): [number, number, number] => {
    const cr = Math.min(1, Math.max(0, r));
    const cg = Math.min(1, Math.max(0, g));
    const cb = Math.min(1, Math.max(0, b));
    if (pal) {
      let bestD = Infinity;
      let best = pal[0];
      for (let i = 0; i < pal.length; i++) {
        const dr = cr - pal[i][0];
        const dg = cg - pal[i][1];
        const db = cb - pal[i][2];
        const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
        if (d < bestD) {
          bestD = d;
          best = pal[i];
        }
      }
      return best;
    }
    const stepL = levels - 1;
    return [
      Math.round(cr * stepL) / stepL,
      Math.round(cg * stepL) / stepL,
      Math.round(cb * stepL) / stepL,
    ];
  };

  const addErr = (x: number, y: number, er: number, eg: number, eb: number, w: number) => {
    if (x < 0 || x >= gw || y < 0 || y >= gh) return;
    const i = y * gw + x;
    bufR[i] += er * w;
    bufG[i] += eg * w;
    bufB[i] += eb * w;
  };

  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const oldR = bufR[i];
      const oldG = bufG[i];
      const oldB = bufB[i];
      const [nr, ng, nb] = quantize(oldR, oldG, oldB);
      bufR[i] = nr;
      bufG[i] = ng;
      bufB[i] = nb;

      const er = (oldR - nr) * strength;
      const eg = (oldG - ng) * strength;
      const eb = (oldB - nb) * strength;

      if (isAtkinson) {
        const f = 1 / 8;
        addErr(x + 1, y, er, eg, eb, f);
        addErr(x + 2, y, er, eg, eb, f);
        addErr(x - 1, y + 1, er, eg, eb, f);
        addErr(x, y + 1, er, eg, eb, f);
        addErr(x + 1, y + 1, er, eg, eb, f);
        addErr(x, y + 2, er, eg, eb, f);
      } else {
        addErr(x + 1, y, er, eg, eb, 7 / 16);
        addErr(x - 1, y + 1, er, eg, eb, 3 / 16);
        addErr(x, y + 1, er, eg, eb, 5 / 16);
        addErr(x + 1, y + 1, er, eg, eb, 1 / 16);
      }
    }
  }

  // Expand back cleanly with nearest-neighbor crispness
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const gy = Math.min(gh - 1, Math.floor(y / scaleY));
    for (let x = 0; x < width; x++) {
      const gx = Math.min(gw - 1, Math.floor(x / scaleX));
      const gi = gy * gw + gx;
      const off = (y * width + x) * 4;
      out[off] = Math.round(Math.min(1, Math.max(0, bufR[gi])) * 255);
      out[off + 1] = Math.round(Math.min(1, Math.max(0, bufG[gi])) * 255);
      out[off + 2] = Math.round(Math.min(1, Math.max(0, bufB[gi])) * 255);
      out[off + 3] = 255;
    }
  }

  return out;
}
