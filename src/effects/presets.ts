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
  // ─── GRÁFICO DIGITAL (12/2026): Limiar, desfoque forte, LED ───────────────
  buildPreset(
    'stencil',
    'Estêncil',
    'Gráfico',
    [
      createEffectLayer(
        'threshold',
        { level: 0.42, edge: 'rough', grit: 0.5, simplify: 0.45, colors: 'bw' },
        { id: 'p-stencil' }
      ),
    ],
    { post: { grainEnabled: true, grainIntensity: 0.26, grainSize: 1.1 } }
  ),
  buildPreset(
    'cut-shadows',
    'Sombras recortadas',
    'Gráfico',
    [
      createEffectLayer(
        'threshold',
        { level: 0.45, edge: 'dither', softness: 0.14, dotSize: 1.5, simplify: 0.15, colors: 'bw', shadowsOnly: true },
        { id: 'p-cut' }
      ),
    ],
    { post: { grainEnabled: true, grainIntensity: 0.3, grainColor: true } }
  ),
  buildPreset(
    'cream-dither',
    'Pontilhado creme',
    'Gráfico',
    [
      createEffectLayer(
        'threshold',
        { level: 0.42, edge: 'dither', softness: 0.38, dotSize: 1.5, simplify: 0.2, colors: 'cream' },
        { id: 'p-cream' }
      ),
    ],
    { post: { grainEnabled: true, grainIntensity: 0.2 } }
  ),
  buildPreset(
    'green-screen',
    'Retícula verde',
    'Gráfico',
    [
      createEffectLayer(
        'threshold',
        { level: 0.5, edge: 'halftone', softness: 0.5, dotSize: 2.5, simplify: 0.2, colors: 'green' },
        { id: 'p-green' }
      ),
    ]
  ),
  buildPreset(
    'purple-pixels',
    'Pixels roxos',
    'Camadas · 2×',
    [
      createEffectLayer(
        'pixel-sort',
        { direction: 'diagonal', sortBy: 'brightness', threshold: 0.22, upperThreshold: 0.8, streakLength: 300, randomness: 0.35 },
        { id: 'p-purple-s' }
      ),
      createEffectLayer('duotone', { palette: 6, contrast: 0.3, fade: 0.04 }, { id: 'p-purple-d', opacity: 0.85 }),
    ]
  ),
  buildPreset(
    'blue-streaks',
    'Azul riscado',
    'Camadas · 2×',
    [
      createEffectLayer('heavy-blur', { direction: 'vertical', radius: 70, glow: 0.2, vivid: 0 }, { id: 'p-blue-b' }),
      createEffectLayer(
        'threshold',
        { level: 0.45, edge: 'halftone', softness: 0.6, dotSize: 1.5, simplify: 0, colors: 'navy' },
        { id: 'p-blue-t' }
      ),
    ]
  ),
  buildPreset(
    'neon-blur',
    'Neon borrado',
    'Camadas · 2×',
    [
      createEffectLayer('heavy-blur', { direction: 'round', radius: 120, glow: 0.6, vivid: 0.85 }, { id: 'p-neon-b' }),
      createEffectLayer(
        'glass-refraction',
        { pattern: 'fluted', density: 20, refraction: 0.7, dispersion: 0.7, frost: 0.1, angle: 0 },
        { id: 'p-neon-g' }
      ),
    ],
    { post: { grainEnabled: true, grainIntensity: 0.3, grainSize: 1.2 } }
  ),
  buildPreset(
    'led-block',
    'Painel com bloco',
    'Camadas · 2×',
    [
      createEffectLayer('shape', { shape: 'rect', color: '#d8361b', centerX: 0.5, centerY: 0.5, width: 0.28, height: 0.22 }, { id: 'p-led-s' }),
      createEffectLayer('led-grid', { pixelSize: 5, shape: 'round', gap: 0.35, darkness: 0.6, glow: 0.2, boost: 1.1 }, { id: 'p-led-g' }),
    ]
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
