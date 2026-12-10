import type {
  BlendMode,
  CropSettings,
  FilmLayerParams,
  HslAdjustments,
  HslChannelId,
  MaskSettings,
  PostSettings,
  PreAdjustments,
  ToneCurveChannel,
  ToneCurvePoint,
  ToneCurveSettings,
} from '../types/editor';

export interface RangeSpec<K extends string = string> {
  key: K;
  label: string;
  shortLabel: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  bipolar?: boolean;
  group?: 'light' | 'color' | 'optics';
}

/**
 * Single source of truth for Pre-adjustment bounds, labels, and groupings.
 * Consumed by src/tools/tools.ts and recipeCodec (Sanitizer).
 */
export const PRE_SLIDER_SPECS: RangeSpec<Exclude<keyof PreAdjustments, 'invert' | 'hsl' | 'toneCurve'>>[] = [
  // 01 · Luz & Tom
  { key: 'exposure', label: 'Exposição', shortLabel: 'EXP', min: -2, max: 2, step: 0.05, unit: ' EV', bipolar: true, group: 'light' },
  { key: 'contrast', label: 'Contraste', shortLabel: 'CNTR', min: -100, max: 100, step: 1, bipolar: true, group: 'light' },
  { key: 'highlights', label: 'Altas Luzes', shortLabel: 'LUZES', min: -100, max: 100, step: 1, bipolar: true, group: 'light' },
  { key: 'shadows', label: 'Sombras', shortLabel: 'SOMB', min: -100, max: 100, step: 1, bipolar: true, group: 'light' },
  { key: 'gamma', label: 'Gama', shortLabel: 'GAMA', min: 0.36, max: 2.4, step: 0.02, group: 'light' },
  // 02 · Cor & Balanço
  { key: 'temperature', label: 'Temperatura', shortLabel: 'TEMP', min: -100, max: 100, step: 1, bipolar: true, group: 'color' },
  { key: 'tint', label: 'Matiz Verde/Magenta', shortLabel: 'TINT', min: -100, max: 100, step: 1, bipolar: true, group: 'color' },
  { key: 'vibrance', label: 'Vibrância', shortLabel: 'VIBR', min: -100, max: 100, step: 1, bipolar: true, group: 'color' },
  { key: 'saturation', label: 'Saturação', shortLabel: 'SAT', min: -100, max: 100, step: 1, bipolar: true, group: 'color' },
  { key: 'hue', label: 'Rotação de Matiz', shortLabel: 'MATIZ', min: -180, max: 180, step: 1, unit: '°', bipolar: true, group: 'color' },
  // 03 · Óptica
  { key: 'sharpen', label: 'Nitidez', shortLabel: 'NITID', min: 0, max: 100, step: 1, group: 'optics' },
  { key: 'blur', label: 'Desfoque', shortLabel: 'DESF', min: 0, max: 8, step: 0.1, unit: 'px', group: 'optics' },
];

export const PRE_BOUNDS = Object.fromEntries(
  PRE_SLIDER_SPECS.map((s) => [s.key, { min: s.min, max: s.max }])
) as Record<Exclude<keyof PreAdjustments, 'invert' | 'hsl' | 'toneCurve'>, { min: number; max: number }>;

export const FILM_BOUNDS: Record<Exclude<keyof FilmLayerParams, 'stock' | 'colorOnly'>, { min: number; max: number; step: number }> = {
  fade: { min: 0, max: 0.35, step: 0.01 },
  highlightRolloff: { min: 0, max: 1, step: 0.02 },
  contrast: { min: -0.5, max: 0.85, step: 0.02 },
  warmth: { min: -1, max: 1, step: 0.02 },
  saturation: { min: -1, max: 1, step: 0.02 },
  halation: { min: 0, max: 1.4, step: 0.02 },
  grain: { min: 0, max: 1, step: 0.02 },
  age: { min: 0, max: 1, step: 0.02 },
  glow: { min: 0, max: 1, step: 0.02 },
  shadowHue: { min: 0, max: 360, step: 1 },
  shadowStrength: { min: 0, max: 1, step: 0.02 },
  highlightHue: { min: 0, max: 360, step: 1 },
  highlightStrength: { min: 0, max: 1, step: 0.02 },
  ccdSharpness: { min: 0, max: 1, step: 0.02 },
  ccdBloom: { min: 0, max: 1, step: 0.02 },
};

export const POST_BOUNDS = {
  halationIntensity: { min: 0, max: 1.5, step: 0.02 },
  halationThreshold: { min: 0.35, max: 0.98, step: 0.01 },
  halationRadius: { min: 1, max: 24, step: 0.5 },
  bloomIntensity: { min: 0, max: 2.0, step: 0.02 },
  bloomThreshold: { min: 0.1, max: 0.95, step: 0.01 },
  bloomRadius: { min: 1, max: 24, step: 0.5 },
  chromaticOffset: { min: 0, max: 35, step: 0.5 },
  grainIntensity: { min: 0, max: 1.0, step: 0.01 },
  grainSize: { min: 0.5, max: 4.0, step: 0.05 },
  grainSeed: { min: 1, max: 100, step: 1 },
  scanlinesOpacity: { min: 0, max: 0.85, step: 0.01 },
  scanlinesSpacing: { min: 2, max: 16, step: 1 },
  crtCurve: { min: 0, max: 0.35, step: 0.01 },
  vignetteIntensity: { min: 0, max: 1.0, step: 0.02 },
  vignetteRadius: { min: 0.15, max: 0.95, step: 0.02 },
} as const satisfies Record<
  Exclude<
    keyof PostSettings,
    | 'halationEnabled'
    | 'bloomEnabled'
    | 'chromaticEnabled'
    | 'chromaticRadial'
    | 'grainEnabled'
    | 'grainColor'
    | 'scanlinesEnabled'
    | 'vignetteEnabled'
  >,
  { min: number; max: number; step: number }
>;

export const MASK_BOUNDS = {
  centerX: { min: 0, max: 1, step: 0.01 },
  centerY: { min: 0, max: 1, step: 0.01 },
  radius: { min: 0.05, max: 1.0, step: 0.01 },
  angle: { min: 0, max: 360, step: 1 },
  feather: { min: 0.01, max: 0.8, step: 0.01 },
  lumaMin: { min: 0, max: 1, step: 0.01 },
  lumaMax: { min: 0, max: 1, step: 0.01 },
} as const satisfies Record<
  Exclude<keyof MaskSettings, 'mode' | 'invert'>,
  { min: number; max: number; step: number }
>;

export const CROP_BOUNDS = {
  rotation: { min: -45, max: 45, step: 0.1 },
  panX: { min: -1, max: 1, step: 0.02 },
  panY: { min: -1, max: 1, step: 0.02 },
} as const satisfies Record<'rotation' | 'panX' | 'panY', { min: number; max: number; step: number }>;

export const BLEND_MODE_LABELS: Record<BlendMode, string> = {
  normal: 'Normal',
  screen: 'Clarear',
  multiply: 'Multiplicar',
  overlay: 'Sobrepor',
  'soft-light': 'Luz Suave',
  'hard-light': 'Luz Forte',
  difference: 'Diferença',
  exclusion: 'Exclusão',
  color: 'Cor',
};

export const MASK_MODE_LABELS: Record<MaskSettings['mode'], string> = {
  none: 'Sem máscara',
  radial: 'Radial',
  linear: 'Linear',
  luma: 'Luz',
};

/** Each crop shape as [standing, lying]. The panel shows one side and a button turns them all. */
export const CROP_ASPECT_PAIRS: [CropSettings['aspect'], CropSettings['aspect']][] = [
  ['4:5', '5:4'],
  ['2:3', '3:2'],
  ['9:16', '16:9'],
  ['1:2.39', '2.39:1'],
];

export function isPortraitAspect(aspect: CropSettings['aspect']): boolean | null {
  for (const [portrait, landscape] of CROP_ASPECT_PAIRS) {
    if (aspect === portrait) return true;
    if (aspect === landscape) return false;
  }
  return null;
}

/** The same shape turned 90°, or the aspect itself for Original and 1:1. */
export function turnAspect(aspect: CropSettings['aspect']): CropSettings['aspect'] {
  for (const [portrait, landscape] of CROP_ASPECT_PAIRS) {
    if (aspect === portrait) return landscape;
    if (aspect === landscape) return portrait;
  }
  return aspect;
}

/** Clean PT-BR short codes for Mobile TickDial chips (replaces ugly English 5-char slices like STREA/RANDO/DISTO) */
const PARAM_SHORT_LABELS_PT: Record<string, string> = {
  direction: 'DIR',
  sortBy: 'ORDEM',
  threshold: 'LIM.',
  upperThreshold: 'TETO',
  streakLength: 'EXT.',
  randomness: 'CAOS',
  reverse: 'INV.',
  algorithm: 'ALGO',
  colorMode: 'COR',
  palette: 'PAL.',
  scale: 'ESC.',
  intensity: 'FORÇA',
  levels: 'NÍV.',
  fgColor: 'TINTA',
  bgColor: 'FUNDO',
  distortion: 'DIST.',
  colorBleed: 'CROM.',
  tracking: 'FAIXA',
  noise: 'RUÍDO',
  scanlines: 'LINHA',
  seed: 'SEED',
  blockSize: 'BLOCO',
  shift: 'DESL.',
  corrupt: 'FALHA',
  rgbSplit: 'RGB',
  offset: 'DESL.',
  angle: 'ÂNG.',
  radial: 'RAD.',
  chromatic: 'CROM.',
  amplitude: 'AMPL.',
  frequency: 'FREQ.',
  phase: 'FASE',
  position: 'POS.',
  width: 'LARG.',
  mirror: 'ESP.',
  style: 'EST.',
  ridges: 'ONDAS',
  refraction: 'REFR.',
  lines: 'LINH.',
  displacement: 'REL.',
  samples: 'PASS.',
  length: 'EXT.',
  trail: 'RAST.',
  cellSize: 'CÉL.',
  charset: 'CARAC',
  invert: 'INV.',
  preset: 'TUBO',
  maskStrength: 'MÁSC.',
  glow: 'BRILH',
  curvature: 'CURV.',
  pixelSize: 'PIXEL',
  subpixel: 'SUBP.',
  grid: 'GRADE',
  dotSize: 'PONTO',
  contrast: 'CNTR',
  cmyk: 'CMYK',
  bits: 'BITS',
  year: 'ANO',
  month: 'MÊS',
  day: 'DIA',
  size: 'TAM.',
  tint: 'TOM',
  fillMode: 'MODO',
  levelsCount: 'NÍV.',
  thickness: 'ESP.',
  smooth: 'SUAV.',
  lineColor: 'LINHA',
  jitter: 'CAOS',
  edgeWidth: 'BORDA',
  edgeDarkness: 'ESCU.',
  gain: 'GANHO',
  edgeColor: 'BORDA',
  solarize: 'SOLAR',
  bands: 'FAIXA',
  strength: 'FORÇA',
  octaves: 'OIT.',
  chroma: 'CROM.',
  radius: 'RAIO',
  sharpness: 'NITID',
  posterize: 'POST.',
  finish: 'ACAB.',
  relief: 'REL.',
  iridescence: 'IRID.',
  ink1: 'TINTA1',
  ink2: 'TINTA2',
  paperColor: 'PAPEL',
  misalign: 'REG.',
  grain: 'GRÃO',
  grainAmount: 'GRÃO',
  grainScale: 'TAM.',
  medium: 'MEIO',
  exposure: 'EXP.',
  paperFiber: 'FIBRA',
  bleed: 'SANG.',
  density: 'DENS.',
  lineWidth: 'PENA',
  preserveColor: 'COR',
  inkColor: 'TINTA',
};

export function getParamShortLabel(key: string, explicitShortLabel?: string, fallbackLabel?: string): string {
  if (explicitShortLabel) return explicitShortLabel.toUpperCase();
  const mapped = PARAM_SHORT_LABELS_PT[key];
  if (mapped) return mapped;
  const clean = (fallbackLabel || key)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '');
  return clean.slice(0, 5).toUpperCase();
}

export const HSL_CHANNELS_ORDER: HslChannelId[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'magenta',
];

export const HSL_CHANNEL_META: { id: HslChannelId; label: string; centerDeg: number; color: string }[] = [
  { id: 'red', label: 'Vermelho', centerDeg: 0, color: '#e04f4f' },
  { id: 'orange', label: 'Laranja', centerDeg: 28, color: '#e58a3c' },
  { id: 'yellow', label: 'Amarelo', centerDeg: 58, color: '#e2c541' },
  { id: 'green', label: 'Verde', centerDeg: 120, color: '#58b368' },
  { id: 'cyan', label: 'Ciano', centerDeg: 185, color: '#45b7c5' },
  { id: 'blue', label: 'Azul', centerDeg: 225, color: '#4c84e8' },
  { id: 'purple', label: 'Roxo', centerDeg: 272, color: '#8f63e6' },
  { id: 'magenta', label: 'Magenta', centerDeg: 320, color: '#d858a5' },
];

export const HSL_BOUNDS = { min: -100, max: 100, step: 2 } as const;

export const DEFAULT_CURVE_POINTS: ToneCurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];

export function sanitizeCurvePoints(points: unknown): ToneCurvePoint[] {
  if (!Array.isArray(points)) return DEFAULT_CURVE_POINTS.map((p) => ({ ...p }));
  const cleaned: ToneCurvePoint[] = [];
  for (const pt of points.slice(0, 12)) {
    if (!pt || typeof pt !== 'object') continue;
    const raw = pt as Partial<ToneCurvePoint>;
    if (typeof raw.x !== 'number' || typeof raw.y !== 'number' || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) {
      continue;
    }
    cleaned.push({
      x: Math.min(1, Math.max(0, Number(raw.x.toFixed(3)))),
      y: Math.min(1, Math.max(0, Number(raw.y.toFixed(3)))),
    });
  }
  cleaned.sort((a, b) => a.x - b.x);
  // Deduplicate closely spaced x values cleanly
  const deduped: ToneCurvePoint[] = [];
  for (const pt of cleaned) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(pt.x - prev.x) < 0.015) {
      deduped[deduped.length - 1] = pt;
    } else {
      deduped.push(pt);
    }
  }
  if (deduped.length < 2) return DEFAULT_CURVE_POINTS.map((p) => ({ ...p }));
  return deduped;
}

export function isIdentityCurveChannel(points?: ToneCurvePoint[]): boolean {
  if (!points || points.length === 0) return true;
  if (points.length === 2) {
    return (
      Math.abs(points[0].x) < 0.005 &&
      Math.abs(points[0].y) < 0.005 &&
      Math.abs(points[1].x - 1) < 0.005 &&
      Math.abs(points[1].y - 1) < 0.005
    );
  }
  return points.every((p) => Math.abs(p.y - p.x) < 0.004);
}

export function hasNonDefaultHsl(hsl?: HslAdjustments): boolean {
  if (!hsl) return false;
  return HSL_CHANNELS_ORDER.some((id) => {
    const c = hsl[id];
    return Boolean(c && (Math.abs(c.hue) > 0.5 || Math.abs(c.saturation) > 0.5 || Math.abs(c.luminance) > 0.5));
  });
}

export function hasNonDefaultToneCurve(curve?: ToneCurveSettings): boolean {
  if (!curve) return false;
  return (['rgb', 'r', 'g', 'b'] as ToneCurveChannel[]).some((ch) => !isIdentityCurveChannel(curve[ch]));
}

/**
 * Evaluates a monotone-cubic Hermite (Fritsch-Carlson) spline at x in [0, 1].
 */
export function evaluateCurveChannel(rawPoints: ToneCurvePoint[] | undefined, x: number): number {
  const pts = rawPoints && rawPoints.length >= 2 ? rawPoints : DEFAULT_CURVE_POINTS;
  const n = pts.length;
  const cx = Math.min(1, Math.max(0, x));
  if (cx <= pts[0].x) return Math.min(1, Math.max(0, pts[0].y));
  if (cx >= pts[n - 1].x) return Math.min(1, Math.max(0, pts[n - 1].y));

  const dx: number[] = [];
  const dy: number[] = [];
  const ms: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dxi = Math.max(1e-5, pts[i + 1].x - pts[i].x);
    dx.push(dxi);
    dy.push(pts[i + 1].y - pts[i].y);
    ms.push((pts[i + 1].y - pts[i].y) / dxi);
  }

  const c1s: number[] = new Array(n).fill(0);
  c1s[0] = ms[0];
  for (let i = 1; i < n - 1; i++) {
    const m0 = ms[i - 1];
    const m1 = ms[i];
    if (m0 * m1 <= 0) {
      c1s[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      c1s[i] = (w1 + w2) / (w1 / m0 + w2 / m1);
    }
  }
  c1s[n - 1] = ms[n - 2];

  let seg = 0;
  for (let i = 0; i < n - 1; i++) {
    if (cx >= pts[i].x && cx <= pts[i + 1].x) {
      seg = i;
      break;
    }
  }

  const h = dx[seg];
  const t = (cx - pts[seg].x) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const y = h00 * pts[seg].y + h10 * h * c1s[seg] + h01 * pts[seg + 1].y + h11 * h * c1s[seg + 1];
  return Math.min(1, Math.max(0, y));
}

/**
 * Builds a 256x1 RGBA Uint8Array 1D LUT texture combining RGB master + R/G/B per-channel curves.
 * Channel order: R = rgb(r(x)), G = rgb(g(x)), B = rgb(b(x)), A = 255.
 */
export function buildToneCurveLutRGBA(curve?: ToneCurveSettings): Uint8Array {
  const lut = new Uint8Array(256 * 4);
  const cRgb = curve?.rgb;
  const cR = curve?.r;
  const cG = curve?.g;
  const cB = curve?.b;
  const hasMaster = !isIdentityCurveChannel(cRgb);
  const hasR = !isIdentityCurveChannel(cR);
  const hasG = !isIdentityCurveChannel(cG);
  const hasB = !isIdentityCurveChannel(cB);

  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let r = hasR ? evaluateCurveChannel(cR, x) : x;
    let g = hasG ? evaluateCurveChannel(cG, x) : x;
    let b = hasB ? evaluateCurveChannel(cB, x) : x;
    if (hasMaster) {
      r = evaluateCurveChannel(cRgb, r);
      g = evaluateCurveChannel(cRgb, g);
      b = evaluateCurveChannel(cRgb, b);
    }
    const base = i * 4;
    lut[base] = Math.round(r * 255);
    lut[base + 1] = Math.round(g * 255);
    lut[base + 2] = Math.round(b * 255);
    lut[base + 3] = 255;
  }
  return lut;
}
