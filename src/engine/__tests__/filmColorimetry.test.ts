import { describe, expect, it } from 'vitest';
import { FILM_STOCKS, getFilmStockById, type FilmStockDefinition } from '../../effects/filmStocks';
import { BUILTIN_PRESETS } from '../../effects/presets';
import { EFFECTS } from '../../effects/registry';

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
  return t * t * (3 - 2 * t);
}

function lumaRgb(r: number, g: number, b: number): number {
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const maxc = Math.max(r, g, b);
  const minc = Math.min(r, g, b);
  const l = (maxc + minc) * 0.5;
  const d = maxc - minc;
  if (d <= 1e-6) return [0, 0, l];
  const s = l > 0.5 ? d / Math.max(1e-4, 2 - maxc - minc) : d / Math.max(1e-4, maxc + minc);
  let h = 0;
  if (maxc === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (maxc === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function evalHalationExtract(rgb: [number, number, number], threshold = 0.85): [number, number, number] {
  const [r, g, b] = rgb;
  const spec = Math.max(r, g, b);
  const lo = Math.min(Math.max(threshold, 0.84), 0.96);
  const hi = Math.max(lo + 0.03, Math.min(threshold + 0.12, 0.99));
  const peakExtract = smoothstep(lo, hi, spec);
  const redExcess = clamp01((r - Math.max(g, b) * 0.98) * 1.4) * smoothstep(0.38, 0.72, r);
  const extract = Math.max(peakExtract, redExcess * 1.15);
  return [r * 1.12 * extract, g * 0.48 * extract, b * 0.16 * extract];
}

function evalFilmPixel(rgb: [number, number, number], stock: FilmStockDefinition): [number, number, number] {
  let [r, g, b] = rgb;
  if (stock.id === 'none') return [r, g, b];

  // 1. Digicam CCD bloom knee check (neighborhood equal on uniform sky patch)
  if (stock.isDigicam) {
    const nLum = lumaRgb(r, g, b);
    const bright = smoothstep(0.86, 1.0, nLum);
    const bloom = stock.defaultCcdBloom ?? 0.24;
    if (bright > 0.001 && bloom > 0.001) {
      r += r * bright * bloom * 0.26;
      g += g * bright * bloom * 0.26;
      b += b * bright * bloom * 0.26;
    }
  }

  const isMono = Boolean(stock.monochromeWeights);

  // 1c. Selective Aerochrome IR foliage shift
  const irFoliage = stock.irFoliage ?? 0;
  if (irFoliage > 0.001 && !isMono) {
    const peakIr = Math.max(1, r, g, b);
    const nr = clamp01(r / peakIr);
    const ng = clamp01(g / peakIr);
    const nb = clamp01(b / peakIr);
    const [h, s] = rgbToHsl(nr, ng, nb);
    const hueWin = smoothstep(0.15, 0.24, h) * (1 - smoothstep(0.42, 0.52, h));
    const satWin = smoothstep(0.06, 0.28, s);
    const greenEx = clamp01((ng - Math.max(nr, nb) * 0.82) * 4.5);
    const irMask = clamp01(hueWin * satWin * (0.35 + 0.65 * greenEx) * irFoliage);
    if (irMask > 0.001) {
      const irLum = clamp01(ng * 0.88 + nr * 0.22 - nb * 0.12);
      const cr = clamp01(irLum * 1.25 + 0.08);
      const cg = clamp01(irLum * 0.18 + nb * 0.08);
      const cb = clamp01(irLum * 0.36 + nb * 0.28);
      r = (nr * (1 - irMask) + cr * irMask) * peakIr;
      g = (ng * (1 - irMask) + cg * irMask) * peakIr;
      b = (nb * (1 - irMask) + cb * irMask) * peakIr;
    }
  }

  // 2. Monochrome / Color Matrix
  if (stock.monochromeWeights) {
    const [mwR, mwG, mwB] = stock.monochromeWeights;
    const mono = Math.max(0, r * mwR + g * mwG + b * mwB);
    r = mono;
    g = mono;
    b = mono;
  } else {
    const m = stock.colorMatrix;
    const nr = Math.max(0, m[0] * r + m[1] * g + m[2] * b);
    const ng = Math.max(0, m[3] * r + m[4] * g + m[5] * b);
    const nb = Math.max(0, m[6] * r + m[7] * g + m[8] * b);
    r = nr;
    g = ng;
    b = nb;
  }

  const [gR, gG, gB] = stock.channelGamma ?? [1, 1, 1];
  r = r >= 1e-5 ? Math.pow(r, gR) : 0;
  g = g >= 1e-5 ? Math.pow(g, gG) : 0;
  b = b >= 1e-5 ? Math.pow(b, gB) : 0;

  const y = clamp01(lumaRgb(r, g, b));
  const wSh = 1 - y >= 1e-5 ? Math.pow(1 - y, 2.2) : 0;
  const wHi = y >= 1e-5 ? Math.pow(y, 2.0) : 0;
  const wMid = Math.max(0, 1 - wSh - wHi);
  r += stock.shadowTint[0] * wSh + stock.midtoneTint[0] * wMid + stock.highlightTint[0] * wHi;
  g += stock.shadowTint[1] * wSh + stock.midtoneTint[1] * wMid + stock.highlightTint[1] * wHi;
  b += stock.shadowTint[2] * wSh + stock.midtoneTint[2] * wMid + stock.highlightTint[2] * wHi;

  // 6. Soft Shoulder + Highlight Rolloff
  r = Math.max(0, r);
  g = Math.max(0, g);
  b = Math.max(0, b);
  const totalRoll = Math.min(1.6, Math.max(0, stock.defaultRolloff + (stock.shoulder ?? 0) * 0.9));
  if (totalRoll > 0.005) {
    const p = 4.2 + (2.1 - 4.2) * clamp01(totalRoll / 1.35);
    const rollMask = smoothstep(0, 0.35, totalRoll);
    const shoulderChan = (x: number) => {
      if (x <= 0.55) return x;
      const t = (x - 0.55) / 0.45;
      const denom = Math.pow(1 + Math.pow(Math.max(t, 1e-5), p), 1 / p);
      return x * (1 - rollMask) + (0.55 + 0.45 * (t / denom)) * rollMask;
    };
    r = shoulderChan(r);
    g = shoulderChan(g);
    b = shoulderChan(b);
  }

  // 8. Saturation
  if (!isMono && Math.abs(stock.defaultSaturation) > 0.005) {
    const lum = lumaRgb(r, g, b);
    const f = 1 + stock.defaultSaturation;
    r = lum + (r - lum) * f;
    g = lum + (g - lum) * f;
    b = lum + (b - lum) * f;
  }

  return [clamp01(r), clamp01(g), clamp01(b)];
}

describe('Film Catalog & Colorimetry Invariants', () => {
  it('maintains curated catalog invariants: 12 featured films, 10 brands, zero badges, split-tone experimental, masked presets', () => {
    const featured = FILM_STOCKS.filter((s) => s.featured);
    expect(featured.length).toBe(12);

    const allTitles = FILM_STOCKS.map((s) => s.name).join(' ');
    for (const brand of ['Kodak', 'Fujifilm', 'Polaroid', 'CineStill', 'Ilford', 'Leica', 'Ricoh', 'Agfa', 'Harman', 'LomoChrome']) {
      expect(allTitles).toContain(brand);
    }

    for (const fx of EFFECTS) {
      expect(fx.badge).toBeUndefined();
    }

    expect(getFilmStockById('split-tone').family).toBe('experimental');
    expect(BUILTIN_PRESETS.some((p) => p.recipe.layers.some((l) => l.mask.mode !== 'none'))).toBe(true);
  });

  it('Acros +R and Rollei IR render smooth sky ramps with zero posterization banding', () => {
    for (const id of ['acros-red-25a', 'rollei-ir-bw'] as const) {
      const stock = getFilmStockById(id);
      let prevLum = -1;
      let maxStep = 0;
      for (let i = 0; i <= 50; i++) {
        const t = i / 50;
        const skyRgb: [number, number, number] = [0.55 + 0.35 * t, 0.7 + 0.24 * t, 0.88 + 0.08 * t];
        const [r, g, b] = evalFilmPixel(skyRgb, stock);
        const lum = lumaRgb(r, g, b);
        if (prevLum >= 0) maxStep = Math.max(maxStep, Math.abs(lum - prevLum));
        prevLum = lum;
      }
      expect(maxStep).toBeLessThan(0.015);
    }
  });

  it('Halation triggers on saturated red taillights and ignores bright overcast sky', () => {
    const skyHal = evalHalationExtract([0.78, 0.8, 0.82], 0.85);
    const tailHal = evalHalationExtract([0.82, 0.05, 0.07], 0.85);
    expect(skyHal[0]).toBeLessThan(0.02);
    expect(tailHal[0]).toBeGreaterThan(0.65);
  });

  it('Aerochrome turns green foliage crimson while preserving red taillights and Digicam CCD sky stays unclipped', () => {
    const aero = getFilmStockById('aerochrome-ir');
    const foliage = evalFilmPixel([0.22, 0.68, 0.22], aero);
    const redLight = evalFilmPixel([0.85, 0.08, 0.1], aero);
    const overcast = evalFilmPixel([0.86, 0.88, 0.9], aero);

    expect(foliage[0]).toBeGreaterThan(foliage[1] * 1.8);
    expect(redLight[0]).toBeGreaterThan(redLight[1] * 2.0);
    expect(Math.max(...overcast) - Math.min(...overcast)).toBeLessThan(0.08);

    const ccd = getFilmStockById('digicam-ccd');
    const ccdSky = evalFilmPixel([0.84, 0.86, 0.88], ccd);
    expect(Math.max(...ccdSky)).toBeLessThan(0.96);
  });

  it('Portra 400, Gold 200 and Pro 400H preserve healthy warm skin tones', () => {
    const skinSample: [number, number, number] = [190 / 255, 150 / 255, 130 / 255];
    for (const id of ['portra-400', 'gold-200', 'pro-400h'] as const) {
      const [r, g, b] = evalFilmPixel(skinSample, getFilmStockById(id));
      const [hNorm, sat] = rgbToHsl(r, g, b);
      const hDeg = hNorm * 360;
      expect(hDeg).toBeGreaterThanOrEqual(15);
      expect(hDeg).toBeLessThanOrEqual(38);
      expect(sat).toBeLessThan(0.52);
    }
  });
});
