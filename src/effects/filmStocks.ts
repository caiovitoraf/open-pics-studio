import type { FilmStockId } from '../types/editor';

export interface FilmStockDefinition {
  id: FilmStockId;
  name: string;
  shortName: string;
  era: string;
  description: string;
  /** 3x3 RGB channel mixing matrix (row-major) for authentic emulsion color science */
  colorMatrix: [number, number, number, number, number, number, number, number, number];
  /** Shadow tint RGB offset (-0.15..0.15) */
  shadowTint: [number, number, number];
  /** Midtone tint RGB offset (-0.15..0.15) */
  midtoneTint: [number, number, number];
  /** Highlight tint RGB offset (-0.15..0.15) */
  highlightTint: [number, number, number];
  /** Default tonal parameters */
  defaultFade: number;
  defaultContrast: number;
  defaultSaturation: number;
  defaultRolloff: number;
  /** True for monochrome emulsions (Tri-X / HP5) with channel weights */
  monochromeWeights?: [number, number, number];
  /** Recommended halation boost for tungsten stocks like CineStill 800T */
  halationHint?: number;
  /** Subtle badge swatch colors */
  swatch: [string, string, string];
}

export const FILM_STOCKS: FilmStockDefinition[] = [
  {
    id: 'none',
    name: 'Original (Sem Filme)',
    shortName: 'Original',
    era: 'Neutro',
    description: 'Mantém a colorimetria original da foto sem simulação de película.',
    colorMatrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    shadowTint: [0, 0, 0],
    midtoneTint: [0, 0, 0],
    highlightTint: [0, 0, 0],
    defaultFade: 0,
    defaultContrast: 0,
    defaultSaturation: 0,
    defaultRolloff: 0,
    swatch: ['#27272a', '#71717a', '#e4e4e7'],
  },
  {
    id: 'gold-200',
    name: 'Gold 200',
    shortName: 'Gold 200',
    era: '35mm · 90s',
    description: 'Tons quentes e dourados, vermelhos vibrantes e contraste nostálgico de filme 35mm.',
    colorMatrix: [1.08, 0.03, -0.04, -0.01, 1.02, -0.01, -0.05, 0.02, 0.92],
    shadowTint: [0.025, 0.012, -0.015],
    midtoneTint: [0.03, 0.015, -0.025],
    highlightTint: [0.045, 0.028, -0.03],
    defaultFade: 0.04,
    defaultContrast: 0.16,
    defaultSaturation: 0.12,
    defaultRolloff: 0.45,
    swatch: ['#3b2410', '#d98a2b', '#f7d688'],
  },
  {
    id: 'portra-400',
    name: 'Portra 400',
    shortName: 'Portra 400',
    era: 'Médio Formato',
    description: 'Contraste suave, tons de pele cremosos, highlights protegidos e calor orgânico.',
    colorMatrix: [1.04, 0.02, -0.02, 0.01, 1.0, 0.0, -0.02, 0.03, 0.96],
    shadowTint: [0.018, 0.014, 0.008],
    midtoneTint: [0.022, 0.012, -0.008],
    highlightTint: [0.032, 0.022, -0.005],
    defaultFade: 0.055,
    defaultContrast: 0.06,
    defaultSaturation: -0.04,
    defaultRolloff: 0.65,
    swatch: ['#43332c', '#c9987a', '#f2decb'],
  },
  {
    id: 'superia',
    name: 'Superia / Classic Chrome',
    shortName: 'Superia',
    era: 'Fuji · 35mm',
    description: 'Verdes e cianos característicos nas sombras com contraste editorial contido.',
    colorMatrix: [0.96, 0.04, -0.02, -0.02, 1.05, 0.02, -0.02, 0.05, 0.99],
    shadowTint: [-0.022, 0.028, 0.018],
    midtoneTint: [-0.01, 0.012, 0.005],
    highlightTint: [0.015, 0.01, -0.015],
    defaultFade: 0.045,
    defaultContrast: 0.18,
    defaultSaturation: -0.08,
    defaultRolloff: 0.5,
    swatch: ['#15302b', '#3d8b7d', '#d8e3d5'],
  },
  {
    id: 'cinestill-800t',
    name: 'CineStill 800T',
    shortName: '800T',
    era: 'Cinema · Tungstênio',
    description: 'Balanço frio/ciano cinematográfico para cenas urbanas noturnas com halation nas luzes.',
    colorMatrix: [0.95, -0.02, 0.04, -0.03, 1.01, 0.04, 0.02, 0.06, 1.12],
    shadowTint: [-0.035, 0.018, 0.045],
    midtoneTint: [-0.025, 0.005, 0.032],
    highlightTint: [0.04, 0.005, -0.02],
    defaultFade: 0.05,
    defaultContrast: 0.22,
    defaultSaturation: 0.08,
    defaultRolloff: 0.55,
    halationHint: 0.65,
    swatch: ['#0b2436', '#1e7b8c', '#ff5938'],
  },
  {
    id: 'kodachrome-64',
    name: 'Kodachrome 64',
    shortName: 'Koda 64',
    era: 'Slide · 70s',
    description: 'Vermelhos densos, azuis profundos e microcontraste icônico de filme slide.',
    colorMatrix: [1.14, -0.04, -0.03, -0.02, 1.02, -0.02, -0.04, -0.02, 1.08],
    shadowTint: [0.01, -0.005, 0.012],
    midtoneTint: [0.025, 0.004, -0.015],
    highlightTint: [0.035, 0.022, -0.02],
    defaultFade: 0.015,
    defaultContrast: 0.28,
    defaultSaturation: 0.16,
    defaultRolloff: 0.35,
    swatch: ['#3d1111', '#c73828', '#3c6e91'],
  },
  {
    id: 'instant-600',
    name: 'Instant 600',
    shortName: 'Instant',
    era: 'Polaroid · 80s',
    description: 'Pretos levantados, leve desvio esverdeado/azul nas sombras e altas luzes suaves.',
    colorMatrix: [0.97, 0.04, 0.01, 0.02, 0.99, 0.03, 0.01, 0.06, 0.94],
    shadowTint: [-0.015, 0.032, 0.028],
    midtoneTint: [0.018, 0.015, -0.012],
    highlightTint: [0.04, 0.032, -0.01],
    defaultFade: 0.11,
    defaultContrast: -0.04,
    defaultSaturation: -0.14,
    defaultRolloff: 0.72,
    swatch: ['#2d3f3d', '#86a395', '#f0e7cf'],
  },
  {
    id: 'trix-400',
    name: 'Tri-X 400 (P&B)',
    shortName: 'Tri-X P&B',
    era: 'Prata · 35mm',
    description: 'Preto e branco analógico clássico de fotojornalismo com sombras densas e brilho prateado.',
    colorMatrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    shadowTint: [0.004, 0.004, 0.002],
    midtoneTint: [0.006, 0.005, 0.0],
    highlightTint: [0.012, 0.01, 0.002],
    defaultFade: 0.03,
    defaultContrast: 0.32,
    defaultSaturation: -1.0,
    defaultRolloff: 0.45,
    monochromeWeights: [0.34, 0.52, 0.14],
    swatch: ['#111113', '#6b6b70', '#ecebe6'],
  },
  {
    id: 'aerochrome-ir',
    name: 'Aerochrome IR',
    shortName: 'Aero IR',
    era: 'Infravermelho',
    description: 'Simulação do filme infravermelho colorido: verdes viram carmesim/magenta e céus escurecem.',
    colorMatrix: [0.22, 1.15, -0.15, 0.72, 0.18, 0.05, 0.05, -0.12, 0.98],
    shadowTint: [0.02, -0.02, 0.03],
    midtoneTint: [0.04, -0.03, 0.01],
    highlightTint: [0.05, 0.01, 0.02],
    defaultFade: 0.03,
    defaultContrast: 0.24,
    defaultSaturation: 0.28,
    defaultRolloff: 0.4,
    swatch: ['#171d42', '#d91b5c', '#ff85a2'],
  },
  {
    id: 'cross-process',
    name: 'Cross-Process (E-6/C-41)',
    shortName: 'X-Pro',
    era: 'Química · 90s',
    description: 'Revelação cruzada: sombras ciano-esverdeadas intensas e altas luzes âmbar/amareladas.',
    colorMatrix: [1.1, -0.08, 0.06, -0.04, 1.08, 0.04, -0.06, 0.08, 0.92],
    shadowTint: [-0.045, 0.035, 0.045],
    midtoneTint: [0.015, 0.025, -0.02],
    highlightTint: [0.065, 0.045, -0.045],
    defaultFade: 0.04,
    defaultContrast: 0.3,
    defaultSaturation: 0.22,
    defaultRolloff: 0.35,
    swatch: ['#09363d', '#3db58b', '#f2cf4e'],
  },
  {
    id: 'digicam-ccd',
    name: 'Digicam CCD 2000s',
    shortName: 'CCD 2000s',
    era: 'Digital · 2004',
    description: 'Sensor CCD de câmeras compactas antigas: azuis/vermelhos vibrantes, bloom de flash e micro-nitidez.',
    colorMatrix: [1.06, -0.02, 0.02, 0.0, 1.03, 0.02, -0.02, 0.05, 1.07],
    shadowTint: [0.012, 0.008, 0.018],
    midtoneTint: [0.01, 0.012, 0.005],
    highlightTint: [0.025, 0.02, 0.01],
    defaultFade: 0.02,
    defaultContrast: 0.22,
    defaultSaturation: 0.18,
    defaultRolloff: 0.2,
    swatch: ['#1e2a45', '#4298b5', '#ffd782'],
  },
  {
    id: 'split-tone',
    name: 'Split-Tone & LUT Lab',
    shortName: 'Color Lab',
    era: 'Custom',
    description: 'Laboratório livre de split-toning para sombras/luzes e importação de LUTs .cube 3D.',
    colorMatrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    shadowTint: [0, 0, 0],
    midtoneTint: [0, 0, 0],
    highlightTint: [0, 0, 0],
    defaultFade: 0.03,
    defaultContrast: 0.1,
    defaultSaturation: 0.0,
    defaultRolloff: 0.35,
    swatch: ['#243b6b', '#8b5cf6', '#f59e0b'],
  },
];

export function getFilmStockById(id: FilmStockId): FilmStockDefinition {
  return FILM_STOCKS.find((s) => s.id === id) ?? FILM_STOCKS[0];
}
