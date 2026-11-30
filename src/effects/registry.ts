import type {
  BlendMode,
  CropSettings,
  EditorRecipe,
  EffectDefinition,
  EffectId,
  EffectLayer,
  FilmLayerParams,
  FilmStockId,
  MaskSettings,
  PostSettings,
  PreAdjustments,
} from '../types/editor';
import { getFilmStockById } from './filmStocks';
import { PALETTES } from './palettes';

export const BLEND_OPTIONS: { value: BlendMode; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'screen', label: 'Screen (Luz)' },
  { value: 'multiply', label: 'Multiply (Tinta)' },
  { value: 'overlay', label: 'Overlay (Contraste)' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'hard-light', label: 'Hard Light' },
  { value: 'difference', label: 'Difference (Ácido)' },
  { value: 'exclusion', label: 'Exclusion' },
  { value: 'color', label: 'Color (Só Cor)' },
];

const PALETTE_OPTIONS = PALETTES.map((p) => ({ value: p.id, label: p.name }));

export const EFFECTS: EffectDefinition[] = [
  // ─── A. GLITCH, DISTORÇÃO & SINAL ──────────────────────────────────────────
  {
    id: 'dithering',
    name: 'Dithering Studio',
    shortName: 'Dither',
    category: 'retro',
    badge: 'GPU/CPU',
    description: 'Algoritmos Bayer, Blue Noise, Floyd-Steinberg e Atkinson com paletas retrô e ácidas.',
    params: [
      {
        key: 'algorithm',
        label: 'Algoritmo',
        type: 'select',
        defaultValue: 'bayer4',
        options: [
          { value: 'bayer2', label: 'Bayer 2×2 (Grosso)' },
          { value: 'bayer4', label: 'Bayer 4×4 (Clássico)' },
          { value: 'bayer8', label: 'Bayer 8×8 (Fino)' },
          { value: 'bluenoise', label: 'Interleaved / Blue Noise' },
          { value: 'crosshatch', label: 'Crosshatch Matrix' },
          { value: 'floyd', label: 'Floyd-Steinberg (CPU)' },
          { value: 'atkinson', label: 'Atkinson Mac (CPU)' },
        ],
      },
      {
        key: 'colorMode',
        label: 'Modo de Cor',
        type: 'select',
        defaultValue: 'palette',
        options: [
          { value: 'palette', label: 'Paleta' },
          { value: 'original', label: 'Cores Originais' },
          { value: 'mono', label: 'Duotone Custom' },
        ],
      },
      {
        key: 'palette',
        label: 'Paleta',
        type: 'select',
        defaultValue: 'gameboy',
        options: PALETTE_OPTIONS,
        visibleWhen: (p) => p.colorMode === 'palette',
      },
      { key: 'scale', label: 'Tamanho do Pixel', type: 'slider', min: 1, max: 12, step: 0.5, defaultValue: 2, randomRange: [1.5, 5] },
      { key: 'intensity', label: 'Força do Dither', type: 'slider', min: 0.2, max: 2.0, step: 0.05, defaultValue: 1.0, randomRange: [0.7, 1.5] },
      {
        key: 'levels',
        label: 'Níveis de Cor',
        type: 'slider',
        min: 2,
        max: 12,
        step: 1,
        defaultValue: 4,
        randomRange: [2, 6],
        visibleWhen: (p) => p.colorMode === 'original',
      },
      {
        key: 'fgColor',
        label: 'Cor Clara',
        type: 'color',
        defaultValue: '#f4f4ec',
        visibleWhen: (p) => p.colorMode === 'mono',
      },
      {
        key: 'bgColor',
        label: 'Cor Escura',
        type: 'color',
        defaultValue: '#0d0d12',
        visibleWhen: (p) => p.colorMode === 'mono',
      },
    ],
  },
  {
    id: 'pixel-sort',
    name: 'Pixel Sort',
    shortName: 'Pixel Sort',
    category: 'glitch',
    badge: 'DISRUPT',
    description: 'Derrete e estica faixas de pixels ordenadas por brilho, matiz ou saturação.',
    params: [
      {
        key: 'direction',
        label: 'Direção',
        type: 'select',
        defaultValue: 'vertical',
        options: [
          { value: 'vertical', label: 'Vertical' },
          { value: 'horizontal', label: 'Horizontal' },
          { value: 'diagonal', label: 'Diagonal' },
        ],
      },
      {
        key: 'sortBy',
        label: 'Critério',
        type: 'select',
        defaultValue: 'brightness',
        options: [
          { value: 'brightness', label: 'Luminosidade' },
          { value: 'hue', label: 'Matiz (Hue)' },
          { value: 'saturation', label: 'Saturação' },
        ],
      },
      { key: 'threshold', label: 'Limiar Mínimo', type: 'slider', min: 0.05, max: 0.85, step: 0.01, defaultValue: 0.28, randomRange: [0.15, 0.55] },
      { key: 'upperThreshold', label: 'Limiar Máximo', type: 'slider', min: 0.2, max: 1.0, step: 0.01, defaultValue: 0.88, randomRange: [0.65, 0.96] },
      { key: 'streakLength', label: 'Extensão', type: 'slider', min: 15, max: 400, step: 5, defaultValue: 140, randomRange: [60, 280] },
      { key: 'randomness', label: 'Aleatoriedade', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.25, randomRange: [0.1, 0.6] },
      { key: 'reverse', label: 'Inverter Ordem', type: 'toggle', defaultValue: false },
    ],
  },
  {
    id: 'vhs',
    name: 'VHS / Analog Tape',
    shortName: 'VHS Tape',
    category: 'glitch',
    badge: 'SIGNAL',
    description: 'Tracking quebrado, sangramento de cor YIQ, ruído de fita magnética e jitter.',
    params: [
      { key: 'distortion', label: 'Distorção de Fita', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.5, randomRange: [0.25, 0.85] },
      { key: 'colorBleed', label: 'Color Bleed (YIQ)', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.65, randomRange: [0.3, 0.9] },
      { key: 'tracking', label: 'Erro de Tracking', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.35, randomRange: [0.1, 0.7] },
      { key: 'noise', label: 'Ruído Magnético', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.32, randomRange: [0.15, 0.55] },
      { key: 'scanlines', label: 'Scanlines VHS', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.35, randomRange: [0.15, 0.6] },
      { key: 'seed', label: 'Posição da Fita', type: 'slider', min: 0, max: 100, step: 1, defaultValue: 17, randomRange: [0, 100] },
    ],
  },
  {
    id: 'rutt-etra',
    name: 'Rutt-Etra Synth',
    shortName: 'Rutt-Etra',
    category: 'glitch',
    badge: 'SYNTH',
    description: 'Sintetizador de vídeo analógico: linhas de fósforo deslocadas em relevo 3D pela luminância.',
    params: [
      { key: 'lines', label: 'Densidade de Linhas', type: 'slider', min: 24, max: 180, step: 2, defaultValue: 78, randomRange: [48, 120] },
      { key: 'displacement', label: 'Relevo (Z-Depth)', type: 'slider', min: 0.01, max: 0.22, step: 0.005, defaultValue: 0.085, randomRange: [0.04, 0.14] },
      { key: 'thickness', label: 'Espessura do Feixe', type: 'slider', min: 0.15, max: 0.85, step: 0.02, defaultValue: 0.42, randomRange: [0.25, 0.6] },
      { key: 'glow', label: 'Brilho de Fósforo', type: 'slider', min: 0.2, max: 2.2, step: 0.05, defaultValue: 1.25, randomRange: [0.8, 1.7] },
      {
        key: 'colorMode',
        label: 'Cor do Feixe',
        type: 'select',
        defaultValue: 'original',
        options: [
          { value: 'original', label: 'Cores da Foto' },
          { value: 'phosphor', label: 'Fósforo Mono' },
          { value: 'cyber', label: 'Ciano / Magenta' },
        ],
      },
      {
        key: 'lineColor',
        label: 'Cor do Fósforo',
        type: 'color',
        defaultValue: '#38bdf8',
        visibleWhen: (p) => p.colorMode === 'phosphor',
      },
    ],
  },
  {
    id: 'motion-trail',
    name: 'Step-Print / Shutter Drag',
    shortName: 'Motion Trail',
    category: 'glitch',
    badge: 'CINEMA',
    description: 'Arrasto de obturador estilo cinema Hong Kong (Wong Kar-wai) com eco luminoso direcional.',
    params: [
      { key: 'strength', label: 'Extensão do Arrasto', type: 'slider', min: 0.01, max: 0.16, step: 0.005, defaultValue: 0.06, randomRange: [0.03, 0.11] },
      { key: 'angle', label: 'Direção', type: 'slider', min: 0, max: 360, step: 5, unit: '°', defaultValue: 15, randomRange: [0, 360] },
      { key: 'highlightBias', label: 'Peso nas Luzes', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.65, randomRange: [0.3, 0.9] },
      { key: 'chromaEcho', label: 'Eco Cromático', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.45, randomRange: [0.15, 0.75] },
      { key: 'ghostSteps', label: 'Quadros (Step-Print)', type: 'slider', min: 3, max: 12, step: 1, defaultValue: 7, randomRange: [4, 10] },
    ],
  },
  {
    id: 'datamosh',
    name: 'Datamosh / Corrupt',
    shortName: 'Datamosh',
    category: 'glitch',
    badge: 'GLITCH',
    description: 'Macro-blocos de compressão deslocados, faixas corrompidas e desync de canais RGB.',
    params: [
      { key: 'intensity', label: 'Corrupção', type: 'slider', min: 0.05, max: 1, step: 0.02, defaultValue: 0.55, randomRange: [0.3, 0.85] },
      { key: 'blockSize', label: 'Tamanho de Bloco', type: 'slider', min: 8, max: 96, step: 2, defaultValue: 28, randomRange: [14, 60] },
      { key: 'rgbShift', label: 'Desync RGB', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.55, randomRange: [0.2, 0.9] },
      { key: 'smear', label: 'Arrasto de Bloco', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.2, 0.8] },
      { key: 'seed', label: 'Seed', type: 'slider', min: 1, max: 100, step: 1, defaultValue: 42, randomRange: [1, 100] },
    ],
  },
  {
    id: 'prism-split',
    name: 'Prism / RGB Split',
    shortName: 'Prism RGB',
    category: 'glitch',
    description: 'Separação espectral agressiva por canal R/G/B com dispersão óptica ou direcional.',
    params: [
      {
        key: 'mode',
        label: 'Tipo',
        type: 'select',
        defaultValue: 'radial',
        options: [
          { value: 'radial', label: 'Prisma Radial' },
          { value: 'linear', label: 'Deslocamento Linear' },
          { value: 'spectral', label: 'Dispersão 5-Bandas' },
        ],
      },
      { key: 'amount', label: 'Intensidade', type: 'slider', min: 1, max: 80, step: 1, defaultValue: 22, randomRange: [10, 48] },
      {
        key: 'angle',
        label: 'Ângulo',
        type: 'slider',
        min: 0,
        max: 360,
        step: 5,
        unit: '°',
        defaultValue: 25,
        randomRange: [0, 360],
        visibleWhen: (p) => p.mode === 'linear' || p.mode === 'spectral',
      },
      { key: 'warp', label: 'Curvatura de Lente', type: 'slider', min: -0.5, max: 0.5, step: 0.02, defaultValue: 0.12, randomRange: [-0.25, 0.3] },
    ],
  },
  {
    id: 'wave-warp',
    name: 'Wave / Scan Warp',
    shortName: 'Wave Warp',
    category: 'glitch',
    description: 'Ondas senoidais e interferência líquida distorcendo linhas ou colunas da imagem.',
    params: [
      {
        key: 'direction',
        label: 'Eixo',
        type: 'select',
        defaultValue: 'horizontal',
        options: [
          { value: 'horizontal', label: 'Linhas Horizontais' },
          { value: 'vertical', label: 'Colunas Verticais' },
          { value: 'both', label: 'Malha 2D Líquida' },
        ],
      },
      { key: 'amplitude', label: 'Amplitude', type: 'slider', min: 0.002, max: 0.15, step: 0.002, defaultValue: 0.032, randomRange: [0.01, 0.07] },
      { key: 'frequency', label: 'Frequência', type: 'slider', min: 2, max: 120, step: 1, defaultValue: 28, randomRange: [10, 70] },
      { key: 'chaos', label: 'Ruído de Fase', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.35, randomRange: [0.1, 0.7] },
      { key: 'chroma', label: 'Eco Cromático', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.4, randomRange: [0.15, 0.8] },
      { key: 'seed', label: 'Fase', type: 'slider', min: 0, max: 62, step: 0.5, defaultValue: 4, randomRange: [0, 62] },
    ],
  },
  {
    id: 'slit-scan',
    name: 'Slit-Scan / Smear',
    shortName: 'Slit-Scan',
    category: 'glitch',
    badge: 'ART',
    description: 'Estica fatias da imagem criando efeito editorial de longa exposição e arrasto.',
    params: [
      {
        key: 'direction',
        label: 'Orientação',
        type: 'select',
        defaultValue: 'horizontal',
        options: [
          { value: 'horizontal', label: 'Horizontal' },
          { value: 'vertical', label: 'Vertical' },
          { value: 'radial', label: 'Zoom Radial' },
        ],
      },
      { key: 'splitPos', label: 'Ponto de Corte', type: 'slider', min: 0.05, max: 0.95, step: 0.01, defaultValue: 0.52, randomRange: [0.25, 0.75] },
      { key: 'stretch', label: 'Força do Arrasto', type: 'slider', min: 0.1, max: 1.0, step: 0.02, defaultValue: 0.65, randomRange: [0.35, 0.9] },
      { key: 'wave', label: 'Ondulação', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.2, randomRange: [0, 0.55] },
      {
        key: 'mirror',
        label: 'Espelhar Lados',
        type: 'toggle',
        defaultValue: false,
        visibleWhen: (p) => p.direction !== 'radial',
      },
    ],
  },
  {
    id: 'glass-refraction',
    name: 'Glass / Fluted Lens',
    shortName: 'Fluted Glass',
    category: 'glitch',
    badge: 'OPTIC',
    description: 'Refração óptica por vidro canelado, blocos de vidro ou prisma com dispersão.',
    params: [
      {
        key: 'pattern',
        label: 'Vidro',
        type: 'select',
        defaultValue: 'fluted',
        options: [
          { value: 'fluted', label: 'Canelado Vertical' },
          { value: 'blocks', label: 'Blocos de Vidro' },
          { value: 'ripple', label: 'Lente Concêntrica' },
        ],
      },
      { key: 'density', label: 'Frequência das Flautas', type: 'slider', min: 4, max: 80, step: 1, defaultValue: 26, randomRange: [12, 48] },
      { key: 'refraction', label: 'Refração', type: 'slider', min: 0.05, max: 1.5, step: 0.02, defaultValue: 0.55, randomRange: [0.25, 0.95] },
      { key: 'dispersion', label: 'Dispersão RGB', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.15, 0.8] },
      { key: 'frost', label: 'Jateado (Blur)', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.18, randomRange: [0.05, 0.4] },
      {
        key: 'angle',
        label: 'Inclinação',
        type: 'slider',
        min: -45,
        max: 45,
        step: 1,
        unit: '°',
        defaultValue: 0,
        randomRange: [-20, 20],
        visibleWhen: (p) => p.pattern !== 'ripple',
      },
    ],
  },

  // ─── B. RETRÔ DIGITAL, MATRIZ & TIPOGRAFIA ─────────────────────────────────
  {
    id: 'ascii',
    name: 'ASCII / Glyphfield',
    shortName: 'ASCII',
    category: 'retro',
    badge: 'TERM',
    description: 'Reconstrói a foto com matriz de glifos tipográficos, blocos ou Braille em tempo real.',
    params: [
      {
        key: 'charset',
        label: 'Conjunto',
        type: 'select',
        defaultValue: 'standard',
        options: [
          { value: 'standard', label: 'Standard (.:-=+*#%@)' },
          { value: 'blocks', label: 'Blocks (░▒▓█)' },
          { value: 'binary', label: 'Binary (01)' },
          { value: 'braille', label: 'Braille Dots' },
          { value: 'minimal', label: 'Minimal (·:+█)' },
        ],
      },
      {
        key: 'colorMode',
        label: 'Cor',
        type: 'select',
        defaultValue: 'original',
        options: [
          { value: 'original', label: 'Cor Original' },
          { value: 'mono', label: 'Terminal Mono' },
          { value: 'tinted', label: 'Fósforo Híbrido' },
        ],
      },
      { key: 'cellSize', label: 'Tamanho da Célula', type: 'slider', min: 5, max: 28, step: 1, defaultValue: 10, randomRange: [7, 16] },
      { key: 'contrast', label: 'Nitidez do Glifo', type: 'slider', min: 0.5, max: 2.2, step: 0.05, defaultValue: 1.15, randomRange: [0.9, 1.6] },
      {
        key: 'fgColor',
        label: 'Cor do Texto',
        type: 'color',
        defaultValue: '#39ff88',
        visibleWhen: (p) => p.colorMode !== 'original',
      },
      { key: 'bgColor', label: 'Cor de Fundo', type: 'color', defaultValue: '#07090b' },
    ],
  },
  {
    id: 'crt-phosphor',
    name: 'CRT Phosphor Mask',
    shortName: 'CRT Mask',
    category: 'retro',
    description: 'Subpixels RGB Trinitron / Shadow Mask com brilho de fósforo e curvatura de tubo.',
    params: [
      {
        key: 'maskType',
        label: 'Máscara',
        type: 'select',
        defaultValue: 'aperture',
        options: [
          { value: 'aperture', label: 'Trinitron Aperture Grille' },
          { value: 'shadow', label: 'Shadow Mask TV' },
          { value: 'slot', label: 'Arcade Slot Mask' },
        ],
      },
      { key: 'scale', label: 'Escala dos Subpixels', type: 'slider', min: 1.5, max: 10, step: 0.5, defaultValue: 3.5, randomRange: [2.5, 6] },
      { key: 'maskStrength', label: 'Força da Grade', type: 'slider', min: 0.1, max: 1, step: 0.02, defaultValue: 0.65, randomRange: [0.4, 0.85] },
      { key: 'scanlines', label: 'Scanlines', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.25, 0.7] },
      { key: 'glow', label: 'Brilho de Fósforo', type: 'slider', min: 0, max: 1.5, step: 0.05, defaultValue: 0.55, randomRange: [0.25, 0.9] },
      { key: 'curve', label: 'Curvatura do Tubo', type: 'slider', min: 0, max: 0.4, step: 0.02, defaultValue: 0.12, randomRange: [0.04, 0.22] },
    ],
  },
  {
    id: 'lcd-matrix',
    name: 'LCD / Dot Matrix',
    shortName: 'LCD Matrix',
    category: 'retro',
    description: 'Emulação de tela LCD portátil clássica com grade de pixels e contraste duro.',
    params: [
      {
        key: 'tone',
        label: 'Display',
        type: 'select',
        defaultValue: 'dmg',
        options: [
          { value: 'dmg', label: 'GameBoy Olive' },
          { value: 'pocket', label: 'Pocket Silver' },
          { value: 'amber', label: 'Amber Synth' },
          { value: 'color', label: 'Color Subpixel LCD' },
        ],
      },
      { key: 'pixelSize', label: 'Tamanho do Dot', type: 'slider', min: 2, max: 16, step: 1, defaultValue: 5, randomRange: [3, 9] },
      { key: 'gridGap', label: 'Espaço da Grade', type: 'slider', min: 0.05, max: 0.45, step: 0.02, defaultValue: 0.2, randomRange: [0.12, 0.3] },
      { key: 'levels', label: 'Tons', type: 'slider', min: 2, max: 8, step: 1, defaultValue: 4, randomRange: [3, 6] },
    ],
  },
  {
    id: 'halftone',
    name: 'Halftone / Retícula',
    shortName: 'Halftone',
    category: 'retro',
    description: 'Retícula gráfica em pontos, diamantes ou linhas com modo CMYK offset ou Duotone.',
    params: [
      {
        key: 'mode',
        label: 'Separação',
        type: 'select',
        defaultValue: 'cmyk',
        options: [
          { value: 'cmyk', label: 'CMYK Offset (4 Ângulos)' },
          { value: 'original', label: 'Cor Original' },
          { value: 'mono', label: 'Duotone' },
        ],
      },
      {
        key: 'shape',
        label: 'Forma',
        type: 'select',
        defaultValue: 'circle',
        options: [
          { value: 'circle', label: 'Círculo' },
          { value: 'diamond', label: 'Diamante' },
          { value: 'line', label: 'Linha' },
        ],
      },
      { key: 'dotSize', label: 'Tamanho da Retícula', type: 'slider', min: 3, max: 24, step: 0.5, defaultValue: 8, randomRange: [5, 14] },
      { key: 'angle', label: 'Ângulo', type: 'slider', min: 0, max: 90, step: 5, unit: '°', defaultValue: 45, randomRange: [15, 75] },
      {
        key: 'fgColor',
        label: 'Tinta',
        type: 'color',
        defaultValue: '#141418',
        visibleWhen: (p) => p.mode === 'mono',
      },
      {
        key: 'bgColor',
        label: 'Papel',
        type: 'color',
        defaultValue: '#f0ece1',
        visibleWhen: (p) => p.mode === 'mono',
      },
    ],
  },
  {
    id: 'bitcrush',
    name: 'Bitcrush / Blockify',
    shortName: 'Bitcrush',
    category: 'retro',
    description: 'Pixelização estruturada com posterização de bits e molduras de bloco.',
    params: [
      {
        key: 'style',
        label: 'Estilo',
        type: 'select',
        defaultValue: 'solid',
        options: [
          { value: 'solid', label: 'Blocos Sólidos' },
          { value: 'bevel', label: 'Bevel / Studs' },
          { value: 'outline', label: 'Grade Outline' },
        ],
      },
      { key: 'blockSize', label: 'Tamanho do Bloco', type: 'slider', min: 3, max: 40, step: 1, defaultValue: 10, randomRange: [6, 20] },
      { key: 'colorDepth', label: 'Bits de Cor', type: 'slider', min: 2, max: 24, step: 1, defaultValue: 6, randomRange: [3, 12] },
      {
        key: 'border',
        label: 'Espessura da Borda',
        type: 'slider',
        min: 0,
        max: 0.35,
        step: 0.02,
        defaultValue: 0.1,
        randomRange: [0.04, 0.2],
        visibleWhen: (p) => p.style !== 'solid',
      },
    ],
  },
  {
    id: 'quartz-date',
    name: 'Quartz Date 90s',
    shortName: 'Date 90s',
    category: 'retro',
    badge: 'FX',
    description: 'Carimbo de data Quartz LED laranja-avermelhado de câmeras 35mm point-and-shoot.',
    params: [
      { key: 'year', label: 'Ano (00–99)', type: 'slider', min: 0, max: 99, step: 1, defaultValue: 98, randomRange: [90, 99] },
      { key: 'month', label: 'Mês', type: 'slider', min: 1, max: 12, step: 1, defaultValue: 11, randomRange: [1, 12] },
      { key: 'day', label: 'Dia', type: 'slider', min: 1, max: 31, step: 1, defaultValue: 27, randomRange: [1, 28] },
      { key: 'size', label: 'Escala LED', type: 'slider', min: 0.6, max: 1.8, step: 0.05, defaultValue: 1.0, randomRange: [0.85, 1.3] },
      { key: 'glow', label: 'Brilho / Halation LED', type: 'slider', min: 0.2, max: 1.5, step: 0.05, defaultValue: 0.85, randomRange: [0.5, 1.2] },
    ],
  },

  // ─── C. GEOMETRIA, CONTORNO & CAMPOS GENERATIVOS ───────────────────────────
  {
    id: 'thermal',
    name: 'Thermal / Acid Map',
    shortName: 'Thermal',
    category: 'geometry',
    badge: 'ACID',
    description: 'Remapeia a luminância em mapas térmicos FLIR, infravermelho, solarização e gradientes ácidos.',
    params: [
      {
        key: 'palette',
        label: 'Mapa de Gradiente',
        type: 'select',
        defaultValue: 'thermal',
        options: [
          { value: 'thermal', label: 'FLIR Thermal' },
          { value: 'cyberpunk', label: 'Cyberpunk Neon' },
          { value: 'acid-lime', label: 'Acid Violet / Lime' },
          { value: 'infrared', label: 'Infrared Aero' },
          { value: 'brutalist-red', label: 'Brutalist Red / Bone' },
          { value: 'amber-crt', label: 'Amber Gold' },
        ],
      },
      { key: 'shift', label: 'Deslocar Fase', type: 'slider', min: -1, max: 1, step: 0.02, defaultValue: 0, randomRange: [-0.35, 0.35] },
      { key: 'solarize', label: 'Solarização', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.15, randomRange: [0, 0.65] },
      { key: 'bands', label: 'Posterização (0=Suave)', type: 'slider', min: 0, max: 16, step: 1, defaultValue: 0, randomRange: [0, 8] },
      { key: 'invert', label: 'Inverter Mapa', type: 'toggle', defaultValue: false },
    ],
  },
  {
    id: 'liquid-chrome',
    name: 'Liquid Chrome / Foil',
    shortName: 'Chrome',
    category: 'geometry',
    badge: 'METAL',
    description: 'Transforma relevos de luz em mercúrio líquido ou folha holográfica iridescente.',
    params: [
      {
        key: 'finish',
        label: 'Acabamento',
        type: 'select',
        defaultValue: 'holographic',
        options: [
          { value: 'holographic', label: 'Holográfico Iridescente' },
          { value: 'mercury', label: 'Mercúrio Prata' },
          { value: 'gold', label: 'Ouro Líquido' },
        ],
      },
      { key: 'relief', label: 'Relevo Metálico', type: 'slider', min: 0.5, max: 5.0, step: 0.1, defaultValue: 2.2, randomRange: [1.2, 3.8] },
      { key: 'iridescence', label: 'Iridescência', type: 'slider', min: 0, max: 1.5, step: 0.05, defaultValue: 0.85, randomRange: [0.4, 1.3] },
      { key: 'smooth', label: 'Polimento', type: 'slider', min: 0.5, max: 3.0, step: 0.1, defaultValue: 1.4, randomRange: [0.8, 2.4] },
      { key: 'phase', label: 'Ângulo de Luz', type: 'slider', min: 0, max: 6.28, step: 0.1, defaultValue: 1.2, randomRange: [0, 6.28] },
    ],
  },
  {
    id: 'contour',
    name: 'Contour / Topo Map',
    shortName: 'Contour',
    category: 'geometry',
    description: 'Curvas de nível topográficas traçadas pela luminância da foto.',
    params: [
      {
        key: 'fillMode',
        label: 'Modo',
        type: 'select',
        defaultValue: 'lines',
        options: [
          { value: 'lines', label: 'Linhas Topográficas' },
          { value: 'bands', label: 'Faixas Preenchidas' },
          { value: 'overlay', label: 'Linhas sobre a Foto' },
        ],
      },
      { key: 'levels', label: 'Níveis', type: 'slider', min: 3, max: 24, step: 1, defaultValue: 10, randomRange: [6, 16] },
      { key: 'thickness', label: 'Espessura', type: 'slider', min: 0.5, max: 4, step: 0.1, defaultValue: 1.5, randomRange: [1, 2.6] },
      { key: 'smooth', label: 'Suavizar Curvas', type: 'slider', min: 0, max: 3, step: 0.25, defaultValue: 1.0, randomRange: [0.5, 2] },
      { key: 'lineColor', label: 'Cor da Linha', type: 'color', defaultValue: '#f59e0b' },
      {
        key: 'bgColor',
        label: 'Cor de Fundo',
        type: 'color',
        defaultValue: '#0a0a0f',
        visibleWhen: (p) => p.fillMode !== 'overlay',
      },
    ],
  },
  {
    id: 'edge-neon',
    name: 'Edge Neon (Sobel)',
    shortName: 'Edge Neon',
    category: 'geometry',
    description: 'Detecção de bordas Sobel/Laplacian com brilho neon ou traço técnico.',
    params: [
      {
        key: 'colorMode',
        label: 'Cor das Bordas',
        type: 'select',
        defaultValue: 'original',
        options: [
          { value: 'original', label: 'Cores da Foto (Neon)' },
          { value: 'mono', label: 'Cor Fixa' },
          { value: 'blueprint', label: 'Blueprint Técnico' },
        ],
      },
      { key: 'threshold', label: 'Sensibilidade', type: 'slider', min: 0.02, max: 0.6, step: 0.01, defaultValue: 0.12, randomRange: [0.06, 0.25] },
      { key: 'gain', label: 'Brilho / Intensidade', type: 'slider', min: 0.5, max: 4, step: 0.1, defaultValue: 2.0, randomRange: [1.4, 3.0] },
      { key: 'width', label: 'Raio do Traço', type: 'slider', min: 0.5, max: 4, step: 0.25, defaultValue: 1.25, randomRange: [1, 2.5] },
      {
        key: 'edgeColor',
        label: 'Cor Neon',
        type: 'color',
        defaultValue: '#00f0ff',
        visibleWhen: (p) => p.colorMode === 'mono',
      },
      {
        key: 'bgColor',
        label: 'Fundo',
        type: 'color',
        defaultValue: '#07070c',
        visibleWhen: (p) => p.colorMode !== 'blueprint',
      },
    ],
  },
  {
    id: 'voronoi',
    name: 'Voronoi / Crystal',
    shortName: 'Voronoi',
    category: 'geometry',
    description: 'Mosaico celular cristalino com facetas orgânicas e arestas configuráveis.',
    params: [
      { key: 'cellSize', label: 'Tamanho da Célula', type: 'slider', min: 8, max: 90, step: 2, defaultValue: 26, randomRange: [14, 52] },
      { key: 'jitter', label: 'Organicidade', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.85, randomRange: [0.4, 1.0] },
      { key: 'edgeWidth', label: 'Espessura da Aresta', type: 'slider', min: 0, max: 0.25, step: 0.01, defaultValue: 0.06, randomRange: [0, 0.12] },
      { key: 'edgeDarkness', label: 'Escurecer Arestas', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.65, randomRange: [0.2, 0.9] },
      { key: 'seed', label: 'Seed', type: 'slider', min: 1, max: 100, step: 1, defaultValue: 12, randomRange: [1, 100] },
    ],
  },
  {
    id: 'noise-warp',
    name: 'Noise Field Warp',
    shortName: 'Noise Warp',
    category: 'geometry',
    description: 'Deformação fluida orgânica baseada em campo vetorial de Simplex/Perlin noise.',
    params: [
      { key: 'scale', label: 'Escala do Campo', type: 'slider', min: 1, max: 24, step: 0.5, defaultValue: 6, randomRange: [3, 14] },
      { key: 'strength', label: 'Intensidade', type: 'slider', min: 0.005, max: 0.25, step: 0.005, defaultValue: 0.055, randomRange: [0.02, 0.12] },
      { key: 'octaves', label: 'Detalhes (Oitavas)', type: 'slider', min: 1, max: 5, step: 1, defaultValue: 3, randomRange: [2, 4] },
      { key: 'chroma', label: 'Dispersão', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.35, randomRange: [0.1, 0.7] },
      { key: 'seed', label: 'Seed', type: 'slider', min: 0, max: 100, step: 1, defaultValue: 9, randomRange: [0, 100] },
    ],
  },
  {
    id: 'kuwahara',
    name: 'Kuwahara Painterly',
    shortName: 'Kuwahara',
    category: 'geometry',
    description: 'Simplificação gráfica que transforma a foto em pinceladas digitais estilizadas.',
    params: [
      { key: 'radius', label: 'Tamanho da Pincelada', type: 'slider', min: 2, max: 6, step: 1, defaultValue: 4, randomRange: [3, 6] },
      { key: 'sharpness', label: 'Definição de Bordas', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.45, randomRange: [0.2, 0.8] },
      { key: 'posterize', label: 'Quantização (0=Off)', type: 'slider', min: 0, max: 16, step: 1, defaultValue: 0, randomRange: [0, 10] },
    ],
  },

  // ─── D. TÁTEIS & IMPRESSÃO (TEXTURES) ──────────────────────────────────────
  {
    id: 'risograph',
    name: 'Risograph Print',
    shortName: 'Risograph',
    category: 'tactile',
    badge: 'PRINT',
    description: 'Impressão zine em 2 tintas spot com desalinhamento de registro e textura de papel.',
    params: [
      {
        key: 'duotone',
        label: 'Tintas Spot',
        type: 'select',
        defaultValue: 'blue-pink',
        options: [
          { value: 'blue-pink', label: 'Cobalt + Fluorescent Pink' },
          { value: 'teal-orange', label: 'Teal + Bright Orange' },
          { value: 'black-red', label: 'Black + Crimson Red' },
          { value: 'indigo-gold', label: 'Indigo + Sunflower' },
        ],
      },
      { key: 'misalign', label: 'Desalinhamento', type: 'slider', min: 0, max: 20, step: 0.5, defaultValue: 5.5, randomRange: [2, 11] },
      { key: 'grain', label: 'Granulação Riso', type: 'slider', min: 0.1, max: 1, step: 0.02, defaultValue: 0.55, randomRange: [0.3, 0.8] },
      { key: 'paperTone', label: 'Textura do Papel', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.2, 0.7] },
    ],
  },
  {
    id: 'cobalt-grain',
    name: 'Cobalt & Organic Grain',
    shortName: 'Cobalt Grain',
    category: 'tactile',
    description: 'Grão tátil profundo com coloração mineral inspirada em gravuras e impressões analógicas.',
    params: [
      {
        key: 'tint',
        label: 'Tom Mineral',
        type: 'select',
        defaultValue: 'cobalt',
        options: [
          { value: 'cobalt', label: 'Cobalt Blue' },
          { value: 'denim', label: 'Denim Slate' },
          { value: 'meadow', label: 'Meadow Olive' },
          { value: 'charcoal', label: 'Charcoal Paper' },
        ],
      },
      { key: 'grainAmount', label: 'Densidade do Grão', type: 'slider', min: 0.1, max: 1, step: 0.02, defaultValue: 0.6, randomRange: [0.35, 0.85] },
      { key: 'grainScale', label: 'Escala do Grão', type: 'slider', min: 0.5, max: 4, step: 0.1, defaultValue: 1.6, randomRange: [1, 2.8] },
      { key: 'contrast', label: 'Contraste Tátil', type: 'slider', min: 0.6, max: 2.0, step: 0.05, defaultValue: 1.25, randomRange: [1.0, 1.6] },
    ],
  },
  {
    id: 'cyanotype',
    name: 'Cyanotype / Ink Wash',
    shortName: 'Cyanotype',
    category: 'tactile',
    description: 'Revelação fotográfica em azul prussiano ou nanquim com fibra orgânica de papel.',
    params: [
      {
        key: 'medium',
        label: 'Técnica',
        type: 'select',
        defaultValue: 'cyanotype',
        options: [
          { value: 'cyanotype', label: 'Cyanotype (Azul Prussiano)' },
          { value: 'ink', label: 'Ink Wash (Nanquim)' },
          { value: 'sepia-print', label: 'Salt Print (Sépia)' },
        ],
      },
      { key: 'exposure', label: 'Exposição Solar', type: 'slider', min: -0.5, max: 0.5, step: 0.02, defaultValue: 0.05, randomRange: [-0.2, 0.2] },
      { key: 'paperFiber', label: 'Fibra do Papel', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.55, randomRange: [0.25, 0.8] },
      { key: 'bleed', label: 'Aguada / Suavidade', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.25, randomRange: [0.1, 0.5] },
    ],
  },
  {
    id: 'crosshatch',
    name: 'Crosshatch / Stipple',
    shortName: 'Crosshatch',
    category: 'tactile',
    description: 'Hachura cruzada em múltiplas camadas de caneta tinteiro sobre papel.',
    params: [
      { key: 'density', label: 'Densidade das Linhas', type: 'slider', min: 3, max: 18, step: 0.5, defaultValue: 8, randomRange: [5, 13] },
      { key: 'lineWidth', label: 'Espessura da Pena', type: 'slider', min: 0.5, max: 3, step: 0.1, defaultValue: 1.2, randomRange: [0.8, 2.0] },
      { key: 'jitter', label: 'Traço Manual', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.3, randomRange: [0.1, 0.6] },
      { key: 'preserveColor', label: 'Manter Cor Original', type: 'toggle', defaultValue: false },
      {
        key: 'inkColor',
        label: 'Cor da Tinta',
        type: 'color',
        defaultValue: '#16161b',
        visibleWhen: (p) => !p.preserveColor,
      },
      { key: 'paperColor', label: 'Cor do Papel', type: 'color', defaultValue: '#ede8dc' },
    ],
  },
];

const EFFECT_MAP = new Map<EffectId, EffectDefinition>(EFFECTS.map((e) => [e.id, e]));

export function getEffectById(id: EffectId): EffectDefinition | undefined {
  return EFFECT_MAP.get(id);
}

export function getDefaultParamsForEffect(id: EffectId): Record<string, number | string | boolean> {
  const def = getEffectById(id);
  if (!def) return {};
  const result: Record<string, number | string | boolean> = {};
  for (const p of def.params) {
    result[p.key] = p.defaultValue;
  }
  return result;
}

export const DEFAULT_PRE: PreAdjustments = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  gamma: 1.0,
  vibrance: 0,
  saturation: 0,
  hue: 0,
  temperature: 0,
  tint: 0,
  sharpen: 0,
  blur: 0,
  invert: false,
};

export const DEFAULT_MASK: MaskSettings = {
  mode: 'none',
  invert: false,
  centerX: 0.5,
  centerY: 0.5,
  radius: 0.45,
  angle: 0,
  feather: 0.25,
  lumaMin: 0.5,
  lumaMax: 1.0,
};

export const DEFAULT_POST: PostSettings = {
  halationEnabled: false,
  halationIntensity: 0.55,
  halationThreshold: 0.72,
  halationRadius: 10,

  bloomEnabled: false,
  bloomIntensity: 0.6,
  bloomThreshold: 0.58,
  bloomRadius: 10,

  chromaticEnabled: false,
  chromaticOffset: 4,
  chromaticRadial: true,

  grainEnabled: false,
  grainIntensity: 0.22,
  grainSize: 1.25,
  grainColor: false,
  grainSeed: 1,

  scanlinesEnabled: false,
  scanlinesOpacity: 0.2,
  scanlinesSpacing: 4,
  crtCurve: 0,

  vignetteEnabled: false,
  vignetteIntensity: 0.38,
  vignetteRadius: 0.65,
};

export const DEFAULT_CROP: CropSettings = {
  aspect: 'original',
  rotation: 0,
  quarterTurns: 0,
  flipH: false,
  flipV: false,
  panX: 0,
  panY: 0,
};

let layerCounter = 1;
export function genLayerId(prefix = 'l'): string {
  return `${prefix}-${Date.now().toString(36)}-${(layerCounter++).toString(36)}`;
}

export function createFilmLayerParams(stockId: FilmStockId): FilmLayerParams {
  const stock = getFilmStockById(stockId);
  return {
    stock: stockId,
    fade: stock.defaultFade,
    highlightRolloff: stock.defaultRolloff,
    contrast: stock.defaultContrast,
    warmth: 0,
    saturation: stock.defaultSaturation,
    halation: stock.halationHint ?? 0,
    shadowHue: 215,
    shadowStrength: 0.35,
    highlightHue: 38,
    highlightStrength: 0.3,
    ccdSharpness: stock.defaultCcdSharpness ?? 0.45,
    ccdBloom: stock.defaultCcdBloom ?? 0.35,
  };
}

export function createFilmLayer(
  stockId: FilmStockId,
  overrides: Partial<FilmLayerParams> = {},
  layerOverrides: Partial<EffectLayer> = {}
): EffectLayer {
  const cleanFilmOverrides: Partial<FilmLayerParams> = {};
  for (const [k, v] of Object.entries(overrides)) {
    if (v !== undefined) {
      (cleanFilmOverrides as Record<string, unknown>)[k] = v;
    }
  }
  const cleanLayerOverrides: Partial<EffectLayer> = {};
  for (const [k, v] of Object.entries(layerOverrides)) {
    if (v !== undefined) {
      (cleanLayerOverrides as Record<string, unknown>)[k] = v;
    }
  }
  return {
    id: cleanLayerOverrides.id ?? genLayerId('film'),
    kind: 'film',
    enabled: true,
    opacity: 1.0,
    blendMode: 'normal',
    mask: { ...DEFAULT_MASK },
    ...cleanLayerOverrides,
    film: {
      ...createFilmLayerParams(stockId),
      ...cleanFilmOverrides,
    },
  };
}

export function createEffectLayer(
  effectId: EffectId,
  paramOverrides: Record<string, number | string | boolean> = {},
  layerOverrides: Partial<EffectLayer> = {}
): EffectLayer {
  return {
    id: layerOverrides.id ?? genLayerId('fx'),
    kind: 'effect',
    enabled: true,
    opacity: 1.0,
    blendMode: 'normal',
    mask: { ...DEFAULT_MASK },
    ...layerOverrides,
    effectId,
    effectParams: {
      ...getDefaultParamsForEffect(effectId),
      ...paramOverrides,
    },
  };
}

export function createLutLayer(
  lutId: string,
  lutName: string,
  layerOverrides: Partial<EffectLayer> = {}
): EffectLayer {
  return {
    id: layerOverrides.id ?? genLayerId('lut'),
    kind: 'lut',
    enabled: true,
    opacity: 1.0,
    blendMode: 'normal',
    mask: { ...DEFAULT_MASK },
    ...layerOverrides,
    lutId,
    lutName,
  };
}

export function getLayerDisplayName(layer: EffectLayer): string {
  if (layer.kind === 'film' && layer.film) {
    return getFilmStockById(layer.film.stock).shortName;
  }
  if (layer.kind === 'effect' && layer.effectId) {
    return getEffectById(layer.effectId)?.shortName ?? layer.effectId;
  }
  if (layer.kind === 'lut') {
    return layer.lutName ?? 'LUT 3D';
  }
  return 'Camada';
}

export function createDefaultRecipe(): EditorRecipe {
  return {
    version: 2,
    layers: [],
    pre: { ...DEFAULT_PRE },
    post: { ...DEFAULT_POST },
    crop: { ...DEFAULT_CROP },
  };
}
