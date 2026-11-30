import type { EffectLayer, PostSettings, PreAdjustments, SavedPreset } from '../types/editor';
import {
  createEffectLayer,
  createFilmLayer,
  DEFAULT_CROP,
  DEFAULT_MASK,
  DEFAULT_POST,
  DEFAULT_PRE,
} from './registry';

function buildPreset(
  id: string,
  name: string,
  tag: string,
  layers: EffectLayer[],
  opts?: {
    pre?: Partial<PreAdjustments>;
    post?: Partial<PostSettings>;
  }
): SavedPreset {
  return {
    id,
    name,
    tag,
    builtIn: true,
    recipe: {
      version: 2,
      layers,
      pre: { ...DEFAULT_PRE, ...(opts?.pre ?? {}) },
      post: { ...DEFAULT_POST, ...(opts?.post ?? {}) },
      crop: { ...DEFAULT_CROP },
    },
  };
}

export const BUILTIN_PRESETS: SavedPreset[] = [
  buildPreset(
    'cinestill-night',
    'Meia-noite 800T',
    'Filme retrô',
    [createFilmLayer('cinestill-800t', { halation: 0.72 }, { id: 'p-800t' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.18, grainSize: 1.2, vignetteEnabled: true, vignetteIntensity: 0.28 },
    }
  ),
  buildPreset(
    'golden-35mm',
    'Hora dourada 200',
    'Filme retrô',
    [createFilmLayer('gold-200', { warmth: 0.12 }, { id: 'p-gold' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.18, grainSize: 1.1, grainColor: true, vignetteEnabled: true, vignetteIntensity: 0.22 },
    }
  ),
  buildPreset(
    'aerochrome-dream',
    'Aerochrome carmesim',
    'Infravermelho',
    [createFilmLayer('aerochrome-ir', { halation: 0.45 }, { id: 'p-aero' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.2, grainSize: 1.25 },
    }
  ),
  buildPreset(
    'y2k-cybershot',
    'Compacta 2004',
    'Digital antiga',
    [
      createFilmLayer('digicam-ccd', { ccdSharpness: 0.65, ccdBloom: 0.28 }, { id: 'p-ccd' }),
      createEffectLayer('quartz-date', { year: 98, month: 11, day: 27, glow: 0.9 }, { id: 'p-date' }),
    ],
    {
      post: { bloomEnabled: true, bloomIntensity: 0.35, bloomThreshold: 0.74, grainEnabled: true, grainIntensity: 0.14, grainColor: true },
    }
  ),
  buildPreset(
    'cyber-dither',
    'Pontilhado neon',
    'Disruptivo',
    [
      createEffectLayer(
        'dithering',
        { algorithm: 'bayer4', colorMode: 'palette', palette: 'cyberpunk', scale: 2.5, intensity: 1.15 },
        { id: 'p-dither' }
      ),
    ],
    {
      post: { bloomEnabled: true, bloomIntensity: 0.55, bloomThreshold: 0.5, chromaticEnabled: true, chromaticOffset: 4 },
    }
  ),
  buildPreset(
    'broken-vhs',
    'VHS 1994',
    'Camadas · 2×',
    [
      createFilmLayer('superia', {}, { id: 'p-vhs-f', opacity: 0.6 }),
      createEffectLayer(
        'vhs',
        { distortion: 0.6, colorBleed: 0.78, tracking: 0.42, noise: 0.38, scanlines: 0.45, seed: 29 },
        { id: 'p-vhs-e' }
      ),
    ],
    {
      post: { vignetteEnabled: true, vignetteIntensity: 0.32 },
    }
  ),
  buildPreset(
    'wong-kar-wai',
    'Arrasto noturno',
    'Camadas · 2×',
    [
      createFilmLayer('cinestill-800t', { halation: 0.65 }, { id: 'p-wkw-f' }),
      createEffectLayer(
        'motion-trail',
        { strength: 0.065, angle: 12, highlightBias: 0.72, chromaEcho: 0.55, ghostSteps: 7 },
        { id: 'p-wkw-e' }
      ),
    ],
    {
      post: { grainEnabled: true, grainIntensity: 0.22 },
    }
  ),
  buildPreset(
    'rutt-synth',
    'Sinal Rutt-Etra',
    'Disruptivo',
    [
      createEffectLayer(
        'rutt-etra',
        { lines: 82, displacement: 0.09, thickness: 0.42, glow: 1.35, colorMode: 'cyber' },
        { id: 'p-rutt' }
      ),
    ],
    {
      post: { bloomEnabled: true, bloomIntensity: 0.5, bloomThreshold: 0.48 },
    }
  ),
  buildPreset(
    'chrome-foil',
    'Filme holográfico',
    'Disruptivo',
    [
      createEffectLayer(
        'liquid-chrome',
        { finish: 'holographic', relief: 2.5, iridescence: 1.0, smooth: 1.4, phase: 1.2 },
        { id: 'p-chrome' }
      ),
    ]
  ),
  buildPreset(
    'fluted-editorial',
    'Vidro canelado editorial',
    'Camadas · 2×',
    [
      createFilmLayer('portra-400', {}, { id: 'p-flut-f', opacity: 0.85 }),
      createEffectLayer(
        'glass-refraction',
        { pattern: 'fluted', density: 28, refraction: 0.6, dispersion: 0.55, frost: 0.2, angle: 0 },
        { id: 'p-flut-e' }
      ),
    ],
    {
      post: { grainEnabled: true, grainIntensity: 0.16, grainSize: 1.1 },
    }
  ),
  buildPreset(
    'riso-zine',
    'Zine risografia',
    'Tátil',
    [
      createEffectLayer(
        'risograph',
        { duotone: 'blue-pink', misalign: 7, grain: 0.62, paperTone: 0.55 },
        { id: 'p-riso' }
      ),
    ]
  ),
  buildPreset(
    'trix-silver',
    'Tri-X de rua',
    'Preto e branco',
    [createFilmLayer('trix-400', { contrast: 0.34 }, { id: 'p-trix' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.3, grainSize: 1.4, grainColor: false, vignetteEnabled: true, vignetteIntensity: 0.32 },
    }
  ),
  buildPreset(
    'tokyo-classic-neg',
    'Classic Neg Tóquio',
    'Fuji e cult',
    [createFilmLayer('fuji-classic-neg', {}, { id: 'p-cneg' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.2, grainSize: 1.15, grainColor: true, vignetteEnabled: true, vignetteIntensity: 0.2 },
    }
  ),
  buildPreset(
    'hollywood-2383',
    'Cinema 2383',
    'Cinema 35mm',
    [createFilmLayer('kodak-2383', { halation: 0.3 }, { id: 'p-2383' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.16, grainSize: 1.05, vignetteEnabled: true, vignetteIntensity: 0.26 },
    }
  ),
  buildPreset(
    'pastel-400h',
    'Pro 400H arejado',
    'Negativo pastel',
    [createFilmLayer('pro-400h', {}, { id: 'p-400h' })],
    {
      pre: { exposure: 0.2 },
      post: { grainEnabled: true, grainIntensity: 0.14, grainSize: 1.0, grainColor: true },
    }
  ),
  buildPreset(
    'rollei-wood-ir',
    'Rollei infravermelho',
    'Infravermelho P&B',
    [createFilmLayer('rollei-ir-bw', { halation: 0.25 }, { id: 'p-irbw' })],
    {
      post: { bloomEnabled: true, bloomIntensity: 0.32, bloomThreshold: 0.72, grainEnabled: true, grainIntensity: 0.24, grainSize: 1.2 },
    }
  ),
  buildPreset(
    'lomochrome-dream',
    'LomoChrome roxo',
    'Falsa cor',
    [createFilmLayer('lomochrome-purple', {}, { id: 'p-lpurp' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.22, grainSize: 1.2, grainColor: true, vignetteEnabled: true, vignetteIntensity: 0.24 },
    }
  ),
  buildPreset(
    'se7en-bleach',
    'Retenção de prata',
    'Laboratório',
    [createFilmLayer('bleach-bypass', {}, { id: 'p-bleach' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.28, grainSize: 1.35, vignetteEnabled: true, vignetteIntensity: 0.38 },
    }
  ),
  // ─── RECEITAS HÍBRIDAS COM MÁSCARA (FX-03) ─────────────────────────────────
  buildPreset(
    '800t-light-leak',
    '800T com vazamento',
    'Com máscara',
    [
      createFilmLayer('cinestill-800t', { halation: 0.72 }, { id: 'p-leak-f' }),
      createEffectLayer(
        'light-leak',
        { style: 1, position: 0.22, intensity: 0.75, warmth: 0.8, seed: 23 },
        {
          id: 'p-leak-e',
          blendMode: 'screen',
          opacity: 0.85,
          mask: { ...DEFAULT_MASK, mode: 'linear', angle: 25, centerX: 0.25, centerY: 0.5, feather: 0.45 },
        }
      ),
    ]
  ),
  buildPreset(
    'portra-vhs-highlights',
    'Portra + VHS nas luzes',
    'Com máscara',
    [
      createFilmLayer('portra-400', {}, { id: 'p-pvhs-f' }),
      createEffectLayer(
        'vhs',
        { distortion: 0.35, colorBleed: 0.6, tracking: 0.22, noise: 0.25, scanlines: 0.3, seed: 14 },
        {
          id: 'p-pvhs-e',
          blendMode: 'screen',
          opacity: 0.45,
          mask: { ...DEFAULT_MASK, mode: 'luma', lumaMin: 0.55, lumaMax: 1.0, feather: 0.2 },
        }
      ),
    ]
  ),
  buildPreset(
    'trix-film-dust',
    'Tri-X com poeira',
    'Com máscara',
    [
      createFilmLayer('trix-400', { contrast: 0.3 }, { id: 'p-dust-f' }),
      createEffectLayer(
        'film-dust',
        { density: 0.5, scratches: 0.42, size: 1.2, bright: 0.65, seed: 42 },
        {
          id: 'p-dust-e',
          blendMode: 'screen',
          opacity: 0.8,
          mask: { ...DEFAULT_MASK, mode: 'radial', centerX: 0.5, centerY: 0.5, radius: 0.38, feather: 0.32 },
        }
      ),
    ],
    {
      post: { vignetteEnabled: true, vignetteIntensity: 0.28 },
    }
  ),
  buildPreset(
    'classic-neg-radial-zoom',
    'Classic Neg velocidade',
    'Com máscara',
    [
      createFilmLayer('fuji-classic-neg', {}, { id: 'p-rzoom-f' }),
      createEffectLayer(
        'radial-zoom',
        { strength: 0.48, centerX: 0.5, centerY: 0.5, samples: 12, safeRadius: 0.16 },
        {
          id: 'p-rzoom-e',
          opacity: 0.85,
          mask: { ...DEFAULT_MASK, mode: 'radial', centerX: 0.5, centerY: 0.5, radius: 0.36, feather: 0.3 },
        }
      ),
    ]
  ),
];
