import type { BlendMode, CropSettings, FilmLayerParams, MaskSettings, PostSettings, PreAdjustments } from '../types/editor';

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
export const PRE_SLIDER_SPECS: RangeSpec<Exclude<keyof PreAdjustments, 'invert'>>[] = [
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
) as Record<Exclude<keyof PreAdjustments, 'invert'>, { min: number; max: number }>;

export const FILM_BOUNDS: Record<Exclude<keyof FilmLayerParams, 'stock' | 'colorOnly'>, { min: number; max: number; step: number }> = {
  fade: { min: 0, max: 0.35, step: 0.01 },
  highlightRolloff: { min: 0, max: 1, step: 0.02 },
  contrast: { min: -0.5, max: 0.85, step: 0.02 },
  warmth: { min: -1, max: 1, step: 0.02 },
  saturation: { min: -1, max: 1, step: 0.02 },
  halation: { min: 0, max: 1.4, step: 0.02 },
  grain: { min: 0, max: 1, step: 0.02 },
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

export const CROP_ASPECT_OPTIONS: { value: CropSettings['aspect']; label: string }[] = [
  { value: 'original', label: 'Original' },
  { value: '1:1', label: '1:1' },
  { value: '4:5', label: '4:5' },
  { value: '9:16', label: '9:16' },
  { value: '3:2', label: '3:2' },
  { value: '16:9', label: '16:9' },
  { value: '2.39:1', label: '2.39:1' },
];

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
