export type EffectCategory = 'all' | 'glitch' | 'retro' | 'geometry' | 'tactile' | 'film';
export type StudioMode = 'single' | 'layers';

export type BlendMode =
  | 'normal'
  | 'screen'
  | 'multiply'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'difference'
  | 'exclusion'
  | 'color';

export type EffectId =
  // Digital graphic (12/2026)
  | 'threshold'
  | 'heavy-blur'
  | 'led-grid'
  | 'digital-rain'
  | 'shape'
  // Glitch & Signal
  | 'pixel-sort'
  | 'vhs'
  | 'datamosh'
  | 'prism-split'
  | 'wave-warp'
  | 'slit-scan'
  | 'glass-refraction'
  | 'rutt-etra'
  | 'motion-trail'
  | 'radial-zoom'
  | 'jpeg-destroy'
  // Retro Digital & Matrix
  | 'dithering'
  | 'ascii'
  | 'crt-phosphor'
  | 'lcd-matrix'
  | 'halftone'
  | 'bitcrush'
  | 'quartz-date'
  | 'duotone'
  | 'solarize'
  // Geometry & Generative
  | 'contour'
  | 'voronoi'
  | 'edge-neon'
  | 'thermal'
  | 'noise-warp'
  | 'kuwahara'
  | 'liquid-chrome'
  | 'gradient-map'
  | 'selective-color'
  // Tactile & Print
  | 'risograph'
  | 'cobalt-grain'
  | 'cyanotype'
  | 'crosshatch'
  | 'light-leak'
  | 'film-dust';

export type FilmFamilyId =
  | 'all'
  | 'favorites'
  | 'negative'
  | 'fuji-cult'
  | 'cinema'
  | 'slide'
  | 'bw'
  | 'instant'
  | 'experimental'
  | 'digicam';

export type FilmStockId =
  | 'none'
  // Negativos Coloridos Clássicos
  | 'gold-200'
  | 'portra-400'
  | 'portra-160'
  | 'portra-800'
  | 'ektar-100'
  | 'ultramax-400'
  | 'colorplus-200'
  | 'superia'
  | 'pro-400h'
  | 'fujicolor-c200'
  | 'natura-1600'
  | 'agfa-vista-200'
  | 'lomo-color-400'
  // Simulações Fuji & Câmeras Cult
  | 'fuji-classic-neg'
  | 'fuji-classic-chrome'
  | 'fuji-eterna'
  | 'fuji-nostalgic-neg'
  | 'fuji-reala-ace'
  | 'fuji-pro-neg-hi'
  | 'ricoh-gr-positive'
  | 'leica-classic'
  | 'quicksnap-90s'
  // Cinema & Laboratório Cinematográfico
  | 'cinestill-800t'
  | 'cinestill-400d'
  | 'cinestill-50d'
  | 'vision3-500t'
  | 'vision3-250d'
  | 'vision3-50d'
  | 'kodak-2383'
  | 'bleach-bypass'
  | 'technicolor-2strip'
  | 'technicolor-3strip'
  // Slide / Positivo / Cromo (E-6)
  | 'kodachrome-64'
  | 'velvia-50'
  | 'provia-100f'
  | 'astia-100f'
  | 'ektachrome-e100'
  | 'agfa-precisa-100'
  // Preto & Branco Analógico
  | 'trix-400'
  | 'hp5-plus'
  | 'fp4-plus'
  | 'delta-3200'
  | 'double-x-5222'
  | 'acros-100'
  | 'acros-red-25a'
  | 'ortho-plus-80'
  | 'rollei-ir-bw'
  | 'daido-provoke'
  | 'silver-selenium'
  // Instantâneos & Packfilm
  | 'instant-600'
  | 'polaroid-sx70'
  | 'polaroid-expired'
  | 'fuji-fp100c'
  | 'fuji-instax'
  // Experimentais, Químicos & Falsa Cor
  | 'aerochrome-ir'
  | 'cross-process'
  | 'lomochrome-purple'
  | 'lomochrome-turquoise'
  | 'lomochrome-metropolis'
  | 'harman-phoenix'
  | 'redscale-xr'
  | 'expired-1995'
  // Digital Vintage & Lo-Fi
  | 'digicam-ccd'
  | 'early-ccd-1999'
  | 'toy-cam-lofi'
  | 'mobile-cam-2007'
  | 'minidv-2002'
  // Laboratório Custom
  | 'split-tone';

export type ControlType = 'slider' | 'select' | 'toggle' | 'color';

export interface ParamDefinition {
  key: string;
  label: string;
  shortLabel?: string;
  type: ControlType;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { value: string | number; label: string }[];
  defaultValue: number | string | boolean;
  randomRange?: [number, number];
  /** Optional predicate to hide irrelevant sliders based on current effect parameters */
  visibleWhen?: (params: Record<string, number | string | boolean>) => boolean;
}

export interface EffectDefinition {
  id: EffectId;
  name: string;
  shortName: string;
  category: Exclude<EffectCategory, 'all' | 'film'>;
  description: string;
  badge?: string;
  params: ParamDefinition[];
  /**
   * Taken out of the pickers (repeated another effect, scan of 07/12/2026). Still defined so
   * old sessions, saved styles and links keep rendering exactly as before.
   */
  retired?: boolean;
}

export type HslChannelId =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'cyan'
  | 'blue'
  | 'purple'
  | 'magenta';

export interface HslChannelAdjustment {
  hue: number; // -100 to 100
  saturation: number; // -100 to 100
  luminance: number; // -100 to 100
}

export type HslAdjustments = Partial<Record<HslChannelId, HslChannelAdjustment>>;

export interface ToneCurvePoint {
  x: number; // 0 to 1
  y: number; // 0 to 1
}

export type ToneCurveChannel = 'rgb' | 'r' | 'g' | 'b';

export interface ToneCurveSettings {
  rgb?: ToneCurvePoint[];
  r?: ToneCurvePoint[];
  g?: ToneCurvePoint[];
  b?: ToneCurvePoint[];
}

export type ExifMode = 'strip-gps' | 'keep-all' | 'strip-all';

export interface PreAdjustments {
  exposure: number; // -2 to 2
  contrast: number; // -100 to 100
  highlights: number; // -100 to 100
  shadows: number; // -100 to 100
  gamma: number; // 0.36 to 2.4
  vibrance: number; // -100 to 100
  saturation: number; // -100 to 100
  hue: number; // -180 to 180
  temperature: number; // -100 to 100
  tint: number; // -100 to 100
  sharpen: number; // 0 to 100
  blur: number; // 0 to 8
  invert: boolean;
  hsl?: HslAdjustments;
  toneCurve?: ToneCurveSettings;
}

export interface FilmLayerParams {
  stock: FilmStockId;
  fade: number; // 0 to 0.35
  highlightRolloff: number; // 0 to 1
  contrast: number; // -0.5 to 0.85
  warmth: number; // -1 to 1
  saturation: number; // -1 to 1
  /** Self-contained per-layer 35mm halation (e.g., CineStill 800T) — never leaks to other layers! */
  halation: number; // 0 to 1.4
  /** Built-in emulsion grain recipe strength (0 to 1) */
  grain: number; // 0 to 1
  /** Age of the paper print: cyan dye fading, yellowed paper, less density (0 = new, 1 = decades). */
  age: number; // 0 to 1
  /** Short warm glow around small light sources (lamps, glints), as in a print. */
  glow: number; // 0 to 1
  /** When true, applies color/curve only and bypasses film grain + halation */
  colorOnly?: boolean;
  // Split-tone lab
  shadowHue: number; // 0 to 360
  shadowStrength: number; // 0 to 1
  highlightHue: number; // 0 to 360
  highlightStrength: number; // 0 to 1
  // Digicam CCD extras
  ccdSharpness: number; // 0 to 1
  ccdBloom: number; // 0 to 1
}

export interface MaskSettings {
  mode: 'none' | 'radial' | 'linear' | 'luma';
  invert: boolean;
  centerX: number; // 0 to 1
  centerY: number; // 0 to 1
  radius: number; // 0.05 to 1.0
  angle: number; // 0 to 360
  feather: number; // 0.01 to 0.8
  lumaMin: number; // 0 to 1
  lumaMax: number; // 0 to 1
}

export interface EffectLayer {
  id: string;
  kind: 'film' | 'effect' | 'lut';
  enabled: boolean;
  opacity: number; // 0 to 1
  blendMode: BlendMode;
  mask: MaskSettings;
  effectId?: EffectId;
  effectParams?: Record<string, number | string | boolean>;
  film?: FilmLayerParams;
  lutId?: string | null;
  lutName?: string | null;
  /** Name the person gave the layer; empty means the look's own name. */
  name?: string;
}

export interface PostSettings {
  halationEnabled: boolean;
  halationIntensity: number; // 0 to 1.5
  halationThreshold: number; // 0.4 to 0.98
  halationRadius: number; // 1 to 24

  bloomEnabled: boolean;
  bloomIntensity: number; // 0 to 2.0
  bloomThreshold: number; // 0.1 to 0.95
  bloomRadius: number; // 1 to 24

  chromaticEnabled: boolean;
  chromaticOffset: number; // 0 to 35
  chromaticRadial: boolean;

  grainEnabled: boolean;
  grainIntensity: number; // 0 to 1.0
  grainSize: number; // 0.5 to 4.0
  grainColor: boolean;
  grainSeed: number;

  scanlinesEnabled: boolean;
  scanlinesOpacity: number; // 0 to 0.85
  scanlinesSpacing: number; // 2 to 16
  crtCurve: number; // 0 to 0.35

  vignetteEnabled: boolean;
  vignetteIntensity: number; // 0 to 1.0
  vignetteRadius: number; // 0.15 to 0.95
}

export type AspectRatioPreset =
  | 'original'
  | '1:1'
  | '4:5'
  | '5:4'
  | '9:16'
  | '16:9'
  | '2:3'
  | '3:2'
  | '1:2.39'
  | '2.39:1';

export interface CropSettings {
  aspect: AspectRatioPreset;
  rotation: number; // -45 to 45 degrees straighten
  quarterTurns: number; // 0, 1, 2, 3 (90 deg steps)
  flipH: boolean;
  flipV: boolean;
  panX: number; // -1 to 1 normalized pan within available crop slack
  panY: number; // -1 to 1 normalized pan within available crop slack
}

export interface EditorRecipe {
  version: 2;
  layers: EffectLayer[];
  pre: PreAdjustments;
  post: PostSettings;
  crop: CropSettings;
}

export interface SavedPreset {
  id: string;
  name: string;
  tag: string;
  builtIn?: boolean;
  recipe: EditorRecipe;
}

export interface LoadedImageMeta {
  id: string;
  name: string;
  width: number;
  height: number;
  proxyWidth: number;
  proxyHeight: number;
  sizeBytes: number;
  type: string;
}

export type ExportFormat = 'image/png' | 'image/jpeg' | 'image/webp';

export interface ExportOptions {
  format: ExportFormat;
  quality: number; // 0.8 to 1.0
  scaleMode: '1x' | '2x-crisp' | 'custom';
  customWidth?: number;
  borderEnabled: boolean;
  /** paper: even border · polaroid: thick bottom edge · negative: 35 mm strip with perforations */
  frameStyle?: 'paper' | 'polaroid' | 'negative';
  borderColor: '#ffffff' | '#f4f1ea' | '#0a0a0d';
  borderRatio: 'auto' | '4:5' | '1:1';
  borderPadding: number; // 0.03 to 0.15
  borderCaption: boolean;
  customCaption?: string;
  captionFont?: 'mono' | 'sans' | 'serif';
  captionSize?: 'small' | 'medium' | 'large';
  exifMode?: ExifMode;
}
