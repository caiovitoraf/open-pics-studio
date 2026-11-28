import type { EffectLayer, PostSettings, PreAdjustments, SavedPreset } from '../types/editor';
import {
  createEffectLayer,
  createFilmLayer,
  DEFAULT_CROP,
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
    'Midnight 800T',
    'Filme Retrô',
    [createFilmLayer('cinestill-800t', { halation: 0.72 }, { id: 'p-800t' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.18, grainSize: 1.2, vignetteEnabled: true, vignetteIntensity: 0.28 },
    }
  ),
  buildPreset(
    'golden-35mm',
    'Golden Hour 200',
    'Filme Retrô',
    [createFilmLayer('gold-200', { warmth: 0.12 }, { id: 'p-gold' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.18, grainSize: 1.1, grainColor: true, vignetteEnabled: true, vignetteIntensity: 0.22 },
    }
  ),
  buildPreset(
    'aerochrome-dream',
    'Aerochrome Crimson',
    'Filme IR',
    [createFilmLayer('aerochrome-ir', { halation: 0.45 }, { id: 'p-aero' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.2, grainSize: 1.25 },
    }
  ),
  buildPreset(
    'y2k-cybershot',
    'Cybershot 2004',
    'Digicam CCD',
    [
      createFilmLayer('digicam-ccd', { ccdSharpness: 0.65, ccdBloom: 0.5 }, { id: 'p-ccd' }),
      createEffectLayer('quartz-date', { year: 98, month: 11, day: 27, glow: 0.9 }, { id: 'p-date' }),
    ],
    {
      post: { bloomEnabled: true, bloomIntensity: 0.35, bloomThreshold: 0.74, grainEnabled: true, grainIntensity: 0.14, grainColor: true },
    }
  ),
  buildPreset(
    'cyber-dither',
    'Cyberpunk Dither',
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
    'Broken VHS 1994',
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
    'Chungking Trail',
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
    'Rutt-Etra Signal',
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
    'Holographic Foil',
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
    'Fluted Editorial',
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
    'Riso Zine 2-Ink',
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
    'Tri-X Raw Street',
    'Filme P&B',
    [createFilmLayer('trix-400', { contrast: 0.34 }, { id: 'p-trix' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.3, grainSize: 1.4, grainColor: false, vignetteEnabled: true, vignetteIntensity: 0.32 },
    }
  ),
  buildPreset(
    'tokyo-classic-neg',
    'Tokyo Classic Neg',
    'Fuji / Cult',
    [createFilmLayer('fuji-classic-neg', {}, { id: 'p-cneg' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.2, grainSize: 1.15, grainColor: true, vignetteEnabled: true, vignetteIntensity: 0.2 },
    }
  ),
  buildPreset(
    'hollywood-2383',
    'Hollywood 2383 Print',
    'Cinema 35mm',
    [createFilmLayer('kodak-2383', { halation: 0.3 }, { id: 'p-2383' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.16, grainSize: 1.05, vignetteEnabled: true, vignetteIntensity: 0.26 },
    }
  ),
  buildPreset(
    'pastel-400h',
    'Airy Pro 400H',
    'Negativo Pastel',
    [createFilmLayer('pro-400h', {}, { id: 'p-400h' })],
    {
      pre: { exposure: 0.2 },
      post: { grainEnabled: true, grainIntensity: 0.14, grainSize: 1.0, grainColor: true },
    }
  ),
  buildPreset(
    'rollei-wood-ir',
    'Rollei Infrared Wood',
    'Filme P&B IR',
    [createFilmLayer('rollei-ir-bw', { halation: 0.25 }, { id: 'p-irbw' })],
    {
      post: { bloomEnabled: true, bloomIntensity: 0.32, bloomThreshold: 0.72, grainEnabled: true, grainIntensity: 0.24, grainSize: 1.2 },
    }
  ),
  buildPreset(
    'lomochrome-dream',
    'LomoChrome Purple',
    'Falsa Cor',
    [createFilmLayer('lomochrome-purple', {}, { id: 'p-lpurp' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.22, grainSize: 1.2, grainColor: true, vignetteEnabled: true, vignetteIntensity: 0.24 },
    }
  ),
  buildPreset(
    'se7en-bleach',
    'Bleach Bypass ENR',
    'Lab Cinema',
    [createFilmLayer('bleach-bypass', {}, { id: 'p-bleach' })],
    {
      post: { grainEnabled: true, grainIntensity: 0.28, grainSize: 1.35, vignetteEnabled: true, vignetteIntensity: 0.38 },
    }
  ),
];
