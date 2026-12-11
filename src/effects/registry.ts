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
  { value: 'screen', label: 'Clarear' },
  { value: 'multiply', label: 'Multiplicar' },
  { value: 'overlay', label: 'Sobrepor' },
  { value: 'soft-light', label: 'Luz suave' },
  { value: 'hard-light', label: 'Luz forte' },
  { value: 'difference', label: 'Diferença' },
  { value: 'exclusion', label: 'Exclusão' },
  { value: 'color', label: 'Cor' },
];

const PALETTE_OPTIONS = PALETTES.map((p) => ({ value: p.id, label: p.name }));

export const EFFECTS: EffectDefinition[] = [
  // ─── 0. GRÁFICO DIGITAL (12/2026) ─────────────────────────────────────────
  {
    id: 'threshold',
    name: 'Limiar',
    shortName: 'Limiar',
    category: 'tactile',
    description: 'A foto vira duas cores chapadas, cortadas num ponto de luz. Borda seca, pontilhada, em retícula ou suja de estêncil.',
    params: [
      { key: 'level', label: 'Ponto de corte', type: 'slider', min: 0.05, max: 0.95, step: 0.01, defaultValue: 0.5, randomRange: [0.35, 0.62] },
      {
        key: 'edge',
        label: 'Borda',
        type: 'select',
        defaultValue: 'hard',
        options: [
          { value: 'hard', label: 'Seca' },
          { value: 'soft', label: 'Suave' },
          { value: 'dither', label: 'Pontilhada' },
          { value: 'halftone', label: 'Retícula' },
          { value: 'rough', label: 'Suja' },
        ],
      },
      {
        key: 'softness',
        label: 'Transição',
        type: 'slider',
        min: 0.02,
        max: 0.6,
        step: 0.01,
        defaultValue: 0.22,
        randomRange: [0.12, 0.4],
        visibleWhen: (p) => p.edge === 'soft' || p.edge === 'dither' || p.edge === 'halftone',
      },
      {
        key: 'dotSize',
        label: 'Tamanho do ponto',
        type: 'slider',
        min: 1,
        max: 8,
        step: 0.5,
        defaultValue: 2,
        randomRange: [1.5, 4],
        visibleWhen: (p) => p.edge === 'dither' || p.edge === 'halftone',
      },
      {
        key: 'grit',
        label: 'Sujeira',
        type: 'slider',
        min: 0,
        max: 1,
        step: 0.02,
        defaultValue: 0.45,
        randomRange: [0.25, 0.7],
        visibleWhen: (p) => p.edge === 'rough',
      },
      { key: 'simplify', label: 'Simplificar', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.3, randomRange: [0.1, 0.6] },
      {
        key: 'colors',
        label: 'Cores',
        type: 'select',
        defaultValue: 'bw',
        options: [
          { value: 'bw', label: 'Preto e branco' },
          { value: 'cream', label: 'Preto e creme' },
          { value: 'green', label: 'Verde e creme' },
          { value: 'navy', label: 'Marinho e azul' },
          { value: 'wine', label: 'Vinho e rosa' },
          { value: 'custom', label: 'Escolher cores' },
        ],
      },
      { key: 'darkColor', label: 'Cor escura', type: 'color', defaultValue: '#101014', visibleWhen: (p) => p.colors === 'custom' },
      { key: 'lightColor', label: 'Cor clara', type: 'color', defaultValue: '#f2ead8', visibleWhen: (p) => p.colors === 'custom' },
      { key: 'shadowsOnly', label: 'Só nas sombras', type: 'toggle', defaultValue: false },
      { key: 'invert', label: 'Inverter', type: 'toggle', defaultValue: false },
    ],
  },
  {
    id: 'heavy-blur',
    name: 'Desfoque forte',
    shortName: 'Desfoque',
    category: 'glitch',
    description: 'Borra a foto até virar manchas de cor, redondo ou puxado num sentido.',
    params: [
      {
        key: 'direction',
        label: 'Direção',
        type: 'select',
        defaultValue: 'round',
        options: [
          { value: 'round', label: 'Redondo' },
          { value: 'vertical', label: 'Vertical' },
          { value: 'horizontal', label: 'Horizontal' },
        ],
      },
      { key: 'radius', label: 'Tamanho', type: 'slider', min: 4, max: 160, step: 1, defaultValue: 60, randomRange: [25, 120] },
      { key: 'glow', label: 'Brilho', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.3, randomRange: [0, 0.7] },
      { key: 'vivid', label: 'Cor mais viva', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.3, randomRange: [0, 0.8] },
    ],
  },
  {
    id: 'led-grid',
    name: 'Grade de LED',
    shortName: 'LED',
    category: 'retro',
    description: 'A foto num painel de LED: cada ponto acende com a cor da foto e o espaço entre eles fica escuro.',
    params: [
      { key: 'pixelSize', label: 'Tamanho do ponto', type: 'slider', min: 3, max: 30, step: 0.5, defaultValue: 7, randomRange: [4, 14] },
      {
        key: 'shape',
        label: 'Forma',
        type: 'select',
        defaultValue: 'round',
        options: [
          { value: 'round', label: 'Redondo' },
          { value: 'square', label: 'Quadrado' },
        ],
      },
      { key: 'gap', label: 'Espaço entre pontos', type: 'slider', min: 0.05, max: 0.7, step: 0.01, defaultValue: 0.3, randomRange: [0.15, 0.5] },
      { key: 'darkness', label: 'Fundo escuro', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.7, randomRange: [0.4, 0.95] },
      { key: 'glow', label: 'Brilho', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.3, randomRange: [0, 0.6] },
      { key: 'boost', label: 'Força da cor', type: 'slider', min: 0.6, max: 1.8, step: 0.02, defaultValue: 1.15, randomRange: [1, 1.4] },
    ],
  },
  {
    id: 'digital-rain',
    name: 'Chuva digital',
    shortName: 'Chuva',
    category: 'retro',
    description: 'A foto remontada com pequenos caracteres e rastros de luz descendo pelas colunas.',
    params: [
      { key: 'cellSize', label: 'Tamanho do caractere', type: 'slider', min: 4, max: 30, step: 0.5, defaultValue: 9, randomRange: [6, 14] },
      {
        key: 'tone',
        label: 'Cor',
        type: 'select',
        defaultValue: 'green',
        options: [
          { value: 'green', label: 'Verde' },
          { value: 'amber', label: 'Âmbar' },
          { value: 'cyan', label: 'Ciano' },
          { value: 'original', label: 'Cor da foto' },
        ],
      },
      { key: 'rain', label: 'Chuva', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.7, randomRange: [0.4, 1] },
      { key: 'gap', label: 'Espaço da grade', type: 'slider', min: 0, max: 0.4, step: 0.01, defaultValue: 0.12, randomRange: [0.05, 0.25] },
      { key: 'seed', label: 'Variação', type: 'slider', min: 0, max: 99, step: 1, defaultValue: 7, randomRange: [0, 99] },
    ],
  },
  {
    id: 'shape',
    name: 'Forma chapada',
    shortName: 'Forma',
    category: 'geometry',
    description: 'Um retângulo, círculo ou faixa de cor sólida por cima da foto.',
    params: [
      {
        key: 'shape',
        label: 'Forma',
        type: 'select',
        defaultValue: 'rect',
        options: [
          { value: 'rect', label: 'Retângulo' },
          { value: 'circle', label: 'Círculo' },
          { value: 'band', label: 'Faixa' },
        ],
      },
      { key: 'color', label: 'Cor', type: 'color', defaultValue: '#d8361b' },
      { key: 'centerX', label: 'Posição horizontal', type: 'slider', min: 0, max: 1, step: 0.01, defaultValue: 0.5, randomRange: [0.3, 0.7] },
      { key: 'centerY', label: 'Posição vertical', type: 'slider', min: 0, max: 1, step: 0.01, defaultValue: 0.5, randomRange: [0.3, 0.7] },
      {
        key: 'width',
        label: 'Largura',
        type: 'slider',
        min: 0.02,
        max: 1,
        step: 0.01,
        defaultValue: 0.28,
        randomRange: [0.15, 0.45],
        visibleWhen: (p) => p.shape !== 'band',
      },
      {
        key: 'height',
        label: 'Altura',
        type: 'slider',
        min: 0.02,
        max: 1,
        step: 0.01,
        defaultValue: 0.22,
        randomRange: [0.12, 0.4],
        visibleWhen: (p) => p.shape !== 'circle',
      },
      {
        key: 'angle',
        label: 'Inclinação',
        type: 'slider',
        min: -90,
        max: 90,
        step: 1,
        unit: '°',
        defaultValue: 0,
        randomRange: [-30, 30],
        visibleWhen: (p) => p.shape === 'band',
      },
    ],
  },

  // ─── A. GLITCH, DISTORÇÃO & SINAL ──────────────────────────────────────────
  {
    id: 'dithering',
    name: 'Pontilhado',
    shortName: 'Pontilhado',
    category: 'retro',
    description: 'Retícula digital com padrões retrô e paletas de cores reduzidas.',
    params: [
      {
        key: 'algorithm',
        label: 'Algoritmo',
        type: 'select',
        defaultValue: 'bayer4',
        options: [
          { value: 'bayer2', label: 'Bayer 2×2 (grosso)' },
          { value: 'bayer4', label: 'Bayer 4×4 (clássico)' },
          { value: 'bayer8', label: 'Bayer 8×8 (fino)' },
          { value: 'bluenoise', label: 'Ruído azul' },
          { value: 'crosshatch', label: 'Hachura cruzada' },
          { value: 'floyd', label: 'Floyd-Steinberg' },
          { value: 'atkinson', label: 'Atkinson' },
        ],
      },
      {
        key: 'colorMode',
        label: 'Modo de cor',
        type: 'select',
        defaultValue: 'original',
        options: [
          { value: 'palette', label: 'Paleta' },
          { value: 'original', label: 'Cores originais' },
          { value: 'mono', label: 'Duas cores' },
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
      { key: 'scale', label: 'Tamanho do ponto', type: 'slider', min: 1, max: 12, step: 0.5, defaultValue: 2, randomRange: [1.5, 5] },
      { key: 'intensity', label: 'Força', type: 'slider', min: 0.2, max: 2.0, step: 0.05, defaultValue: 1.0, randomRange: [0.7, 1.5] },
      {
        key: 'levels',
        label: 'Níveis de cor',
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
        label: 'Cor clara',
        type: 'color',
        defaultValue: '#f4f4ec',
        visibleWhen: (p) => p.colorMode === 'mono',
      },
      {
        key: 'bgColor',
        label: 'Cor escura',
        type: 'color',
        defaultValue: '#0d0d12',
        visibleWhen: (p) => p.colorMode === 'mono',
      },
    ],
  },
  {
    id: 'pixel-sort',
    name: 'Derretimento de pixels',
    shortName: 'Pixel sort',
    category: 'glitch',
    description: 'Estica e derrete faixas da imagem ordenadas por brilho, matiz ou saturação.',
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
          { value: 'hue', label: 'Matiz' },
          { value: 'saturation', label: 'Saturação' },
        ],
      },
      { key: 'threshold', label: 'Limiar mínimo', type: 'slider', min: 0.05, max: 0.85, step: 0.01, defaultValue: 0.2, randomRange: [0.15, 0.55] },
      { key: 'upperThreshold', label: 'Limiar máximo', type: 'slider', min: 0.2, max: 1.0, step: 0.01, defaultValue: 0.88, randomRange: [0.65, 0.96] },
      { key: 'streakLength', label: 'Extensão', type: 'slider', min: 15, max: 400, step: 5, defaultValue: 260, randomRange: [60, 280] },
      { key: 'randomness', label: 'Aleatoriedade', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.25, randomRange: [0.1, 0.6] },
      { key: 'reverse', label: 'Inverter ordem', type: 'toggle', defaultValue: false },
    ],
  },
  {
    id: 'vhs',
    name: 'Fita VHS',
    shortName: 'VHS',
    category: 'glitch',
    description: 'Desalinhamento de fita magnética, sangramento de cor e ruído analógico.',
    params: [
      { key: 'distortion', label: 'Distorção de fita', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.5, randomRange: [0.25, 0.85] },
      { key: 'colorBleed', label: 'Sangramento de cor', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.65, randomRange: [0.3, 0.9] },
      { key: 'tracking', label: 'Erro de rastreio', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.35, randomRange: [0.1, 0.7] },
      { key: 'noise', label: 'Ruído magnético', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.32, randomRange: [0.15, 0.55] },
      { key: 'scanlines', label: 'Linhas de vídeo', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.35, randomRange: [0.15, 0.6] },
      { key: 'seed', label: 'Posição da fita', type: 'slider', min: 0, max: 100, step: 1, defaultValue: 17, randomRange: [0, 100] },
    ],
  },
  {
    id: 'rutt-etra',
    name: 'Linhas em relevo',
    shortName: 'Rutt-Etra',
    category: 'glitch',
    description: 'Linhas de vídeo analógico deslocadas em profundidade pela luz da foto.',
    params: [
      { key: 'lines', label: 'Densidade de linhas', type: 'slider', min: 24, max: 180, step: 2, defaultValue: 78, randomRange: [48, 120] },
      { key: 'displacement', label: 'Relevo', type: 'slider', min: 0.01, max: 0.22, step: 0.005, defaultValue: 0.085, randomRange: [0.04, 0.14] },
      { key: 'thickness', label: 'Espessura do traço', type: 'slider', min: 0.15, max: 0.85, step: 0.02, defaultValue: 0.42, randomRange: [0.25, 0.6] },
      { key: 'glow', label: 'Brilho de fósforo', type: 'slider', min: 0.2, max: 2.2, step: 0.05, defaultValue: 1.25, randomRange: [0.8, 1.7] },
      {
        key: 'colorMode',
        label: 'Cor das linhas',
        type: 'select',
        defaultValue: 'original',
        options: [
          { value: 'original', label: 'Cores da foto' },
          { value: 'phosphor', label: 'Cor única' },
          { value: 'cyber', label: 'Ciano e magenta' },
        ],
      },
      {
        key: 'lineColor',
        label: 'Cor do fósforo',
        type: 'color',
        defaultValue: '#38bdf8',
        visibleWhen: (p) => p.colorMode === 'phosphor',
      },
    ],
  },
  {
    id: 'motion-trail',
    name: 'Arrasto de obturador',
    shortName: 'Arrasto',
    category: 'glitch',
    description: 'Eco luminoso direcional inspirado em longa exposição de cinema.',
    params: [
      { key: 'strength', label: 'Extensão do arrasto', type: 'slider', min: 0.01, max: 0.16, step: 0.005, defaultValue: 0.1, randomRange: [0.03, 0.11] },
      { key: 'angle', label: 'Direção', type: 'slider', min: 0, max: 360, step: 5, unit: '°', defaultValue: 15, randomRange: [0, 360] },
      { key: 'highlightBias', label: 'Peso nas luzes', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.65, randomRange: [0.3, 0.9] },
      { key: 'chromaEcho', label: 'Eco colorido', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.45, randomRange: [0.15, 0.75] },
      { key: 'ghostSteps', label: 'Quadros', type: 'slider', min: 3, max: 12, step: 1, defaultValue: 7, randomRange: [4, 10] },
    ],
  },
  {
    id: 'datamosh',
    name: 'Compressão corrompida',
    shortName: 'Datamosh',
    category: 'glitch',
    description: 'Blocos digitais deslocados, faixas quebradas e canais fora de sincronia.',
    params: [
      { key: 'intensity', label: 'Corrupção', type: 'slider', min: 0.05, max: 1, step: 0.02, defaultValue: 0.55, randomRange: [0.3, 0.85] },
      { key: 'blockSize', label: 'Tamanho do bloco', type: 'slider', min: 8, max: 96, step: 2, defaultValue: 28, randomRange: [14, 60] },
      { key: 'rgbShift', label: 'Desvio de canais', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.55, randomRange: [0.2, 0.9] },
      { key: 'smear', label: 'Arrasto de bloco', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.2, 0.8] },
      { key: 'seed', label: 'Semente', type: 'slider', min: 1, max: 100, step: 1, defaultValue: 42, randomRange: [1, 100] },
    ],
  },
  {
    id: 'prism-split',
    name: 'Prisma RGB',
    shortName: 'Prisma',
    category: 'glitch',
    description: 'Separação espectral dos canais de cor com dispersão óptica ou direcional.',
    params: [
      {
        key: 'mode',
        label: 'Tipo',
        type: 'select',
        defaultValue: 'radial',
        options: [
          { value: 'radial', label: 'Prisma radial' },
          { value: 'linear', label: 'Deslocamento linear' },
          { value: 'spectral', label: 'Dispersão em 5 bandas' },
        ],
      },
      { key: 'amount', label: 'Intensidade', type: 'slider', min: 1, max: 80, step: 1, defaultValue: 14, randomRange: [8, 40] },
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
      { key: 'warp', label: 'Curvatura da lente', type: 'slider', min: -0.5, max: 0.5, step: 0.02, defaultValue: 0.12, randomRange: [-0.25, 0.3] },
    ],
  },
  {
    id: 'wave-warp',
    name: 'Ondas de vídeo',
    shortName: 'Ondas',
    category: 'glitch',
    description: 'Ondulações senoidais e interferência líquida distorcendo linhas ou colunas.',
    params: [
      {
        key: 'direction',
        label: 'Eixo',
        type: 'select',
        defaultValue: 'horizontal',
        options: [
          { value: 'horizontal', label: 'Linhas horizontais' },
          { value: 'vertical', label: 'Colunas verticais' },
          { value: 'both', label: 'Malha líquida' },
        ],
      },
      { key: 'amplitude', label: 'Amplitude', type: 'slider', min: 0.002, max: 0.15, step: 0.002, defaultValue: 0.06, randomRange: [0.01, 0.07] },
      { key: 'frequency', label: 'Frequência', type: 'slider', min: 2, max: 120, step: 1, defaultValue: 28, randomRange: [10, 70] },
      { key: 'chaos', label: 'Ruído de fase', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.35, randomRange: [0.1, 0.7] },
      { key: 'chroma', label: 'Eco colorido', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.4, randomRange: [0.15, 0.8] },
      { key: 'seed', label: 'Fase', type: 'slider', min: 0, max: 62, step: 0.5, defaultValue: 4, randomRange: [0, 62] },
    ],
  },
  {
    id: 'slit-scan',
    name: 'Fenda temporal',
    shortName: 'Slit-scan',
    category: 'glitch',
    description: 'Estica fatias da imagem criando efeito de longa exposição e arrasto.',
    params: [
      {
        key: 'direction',
        label: 'Orientação',
        type: 'select',
        defaultValue: 'horizontal',
        options: [
          { value: 'horizontal', label: 'Horizontal' },
          { value: 'vertical', label: 'Vertical' },
          { value: 'radial', label: 'Zoom radial' },
        ],
      },
      { key: 'splitPos', label: 'Ponto de corte', type: 'slider', min: 0.05, max: 0.95, step: 0.01, defaultValue: 0.52, randomRange: [0.25, 0.75] },
      { key: 'stretch', label: 'Força do arrasto', type: 'slider', min: 0.1, max: 1.0, step: 0.02, defaultValue: 0.65, randomRange: [0.35, 0.9] },
      { key: 'wave', label: 'Ondulação', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.2, randomRange: [0, 0.55] },
      {
        key: 'mirror',
        label: 'Espelhar lados',
        type: 'toggle',
        defaultValue: false,
        visibleWhen: (p) => p.direction !== 'radial',
      },
    ],
  },
  {
    id: 'glass-refraction',
    name: 'Vidro canelado',
    shortName: 'Vidro',
    category: 'glitch',
    description: 'Refração óptica por vidro canelado, blocos ou lente concêntrica.',
    params: [
      {
        key: 'pattern',
        label: 'Vidro',
        type: 'select',
        defaultValue: 'fluted',
        options: [
          { value: 'fluted', label: 'Canelado vertical' },
          { value: 'blocks', label: 'Blocos de vidro' },
          { value: 'ripple', label: 'Lente concêntrica' },
        ],
      },
      { key: 'density', label: 'Frequência', type: 'slider', min: 4, max: 80, step: 1, defaultValue: 16, randomRange: [12, 48] },
      { key: 'refraction', label: 'Refração', type: 'slider', min: 0.05, max: 1.5, step: 0.02, defaultValue: 0.95, randomRange: [0.25, 0.95] },
      { key: 'dispersion', label: 'Dispersão de cor', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.15, 0.8] },
      { key: 'frost', label: 'Jateado', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.18, randomRange: [0.05, 0.4] },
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
  {
    id: 'radial-zoom',
    name: 'Zoom radial',
    shortName: 'Zoom radial',
    category: 'glitch',
    description: 'Explosão de velocidade a partir de um ponto focal',
    params: [
      { key: 'strength', label: 'Força', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.25, 0.75] },
      { key: 'centerX', label: 'Centro X', type: 'slider', min: 0, max: 1, step: 0.01, defaultValue: 0.5, randomRange: [0.3, 0.7] },
      { key: 'centerY', label: 'Centro Y', type: 'slider', min: 0, max: 1, step: 0.01, defaultValue: 0.5, randomRange: [0.3, 0.7] },
      { key: 'samples', label: 'Amostras', type: 'slider', min: 6, max: 20, step: 1, defaultValue: 12, randomRange: [8, 16] },
      { key: 'safeRadius', label: 'Área limpa', type: 'slider', min: 0, max: 0.5, step: 0.01, defaultValue: 0.14, randomRange: [0.06, 0.28] },
    ],
  },
  {
    id: 'jpeg-destroy',
    name: 'JPEG destruído',
    shortName: 'JPEG',
    category: 'glitch',
    description: 'Blocos de compressão pesada e sangramento de cor',
    params: [
      { key: 'quality', label: 'Qualidade', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.25, randomRange: [0.08, 0.5] },
      { key: 'blockSize', label: 'Blocos', type: 'slider', min: 4, max: 24, step: 1, defaultValue: 8, randomRange: [6, 16] },
      { key: 'chromaBleed', label: 'Sangramento', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.65, randomRange: [0.3, 0.9] },
      { key: 'iterations', label: 'Passadas', type: 'slider', min: 1, max: 5, step: 1, defaultValue: 2, randomRange: [1, 4] },
    ],
  },

  // ─── B. RETRÔ DIGITAL, MATRIZ & TIPOGRAFIA ─────────────────────────────────
  {
    id: 'ascii',
    name: 'Texto ASCII',
    shortName: 'ASCII',
    category: 'retro',
    description: 'Reconstrói a foto com caracteres tipográficos, blocos ou braile em tempo real.',
    params: [
      {
        key: 'charset',
        label: 'Conjunto',
        type: 'select',
        defaultValue: 'standard',
        options: [
          { value: 'standard', label: 'Padrão (.:-=+*#%@)' },
          { value: 'blocks', label: 'Blocos (░▒▓█)' },
          { value: 'binary', label: 'Binário (01)' },
          { value: 'braille', label: 'Braile' },
          { value: 'minimal', label: 'Mínimo (·:+█)' },
        ],
      },
      {
        key: 'colorMode',
        label: 'Cor',
        type: 'select',
        defaultValue: 'original',
        options: [
          { value: 'original', label: 'Cor original' },
          { value: 'mono', label: 'Cor única' },
          { value: 'tinted', label: 'Fósforo misto' },
        ],
      },
      { key: 'cellSize', label: 'Tamanho da célula', type: 'slider', min: 5, max: 28, step: 1, defaultValue: 10, randomRange: [7, 16] },
      { key: 'contrast', label: 'Nitidez do caractere', type: 'slider', min: 0.5, max: 2.2, step: 0.05, defaultValue: 1.15, randomRange: [0.9, 1.6] },
      {
        key: 'fgColor',
        label: 'Cor do texto',
        type: 'color',
        defaultValue: '#39ff88',
        visibleWhen: (p) => p.colorMode !== 'original',
      },
      { key: 'bgColor', label: 'Cor de fundo', type: 'color', defaultValue: '#07090b' },
    ],
  },
  {
    id: 'crt-phosphor',
    name: 'Tela CRT de tubo',
    shortName: 'Tela CRT',
    category: 'retro',
    description: 'Grade de subpixels de televisão antiga com brilho de fósforo e curvatura.',
    params: [
      {
        key: 'maskType',
        label: 'Máscara',
        type: 'select',
        defaultValue: 'aperture',
        options: [
          { value: 'aperture', label: 'Grade Trinitron' },
          { value: 'shadow', label: 'Máscara de TV' },
          { value: 'slot', label: 'Fliperama' },
        ],
      },
      { key: 'scale', label: 'Escala dos pontos', type: 'slider', min: 1.5, max: 10, step: 0.5, defaultValue: 3.5, randomRange: [2.5, 6] },
      { key: 'maskStrength', label: 'Força da grade', type: 'slider', min: 0.1, max: 1, step: 0.02, defaultValue: 0.65, randomRange: [0.4, 0.85] },
      { key: 'scanlines', label: 'Linhas de varredura', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.25, 0.7] },
      { key: 'glow', label: 'Brilho de fósforo', type: 'slider', min: 0, max: 1.5, step: 0.05, defaultValue: 0.55, randomRange: [0.25, 0.9] },
      { key: 'curve', label: 'Curvatura do tubo', type: 'slider', min: 0, max: 0.4, step: 0.02, defaultValue: 0.12, randomRange: [0.04, 0.22] },
    ],
  },
  {
    id: 'lcd-matrix',
    name: 'Tela LCD portátil',
    shortName: 'LCD',
    category: 'retro',
    description: 'Grade de pixels de console portátil clássico com contraste marcado.',
    params: [
      {
        key: 'tone',
        label: 'Tela',
        type: 'select',
        defaultValue: 'dmg',
        options: [
          { value: 'dmg', label: 'Oliva clássico' },
          { value: 'pocket', label: 'Prata de bolso' },
          { value: 'amber', label: 'Âmbar' },
          { value: 'color', label: 'LCD colorido' },
        ],
      },
      { key: 'pixelSize', label: 'Tamanho do ponto', type: 'slider', min: 2, max: 16, step: 1, defaultValue: 5, randomRange: [3, 9] },
      { key: 'gridGap', label: 'Espaço da grade', type: 'slider', min: 0.05, max: 0.45, step: 0.02, defaultValue: 0.2, randomRange: [0.12, 0.3] },
      { key: 'levels', label: 'Tons', type: 'slider', min: 2, max: 8, step: 1, defaultValue: 4, randomRange: [3, 6] },
    ],
  },
  {
    id: 'halftone',
    name: 'Retícula de jornal',
    shortName: 'Retícula',
    category: 'retro',
    description: 'Pontos gráficos em CMYK ou duas cores como impressão offset.',
    params: [
      {
        key: 'mode',
        label: 'Separação',
        type: 'select',
        defaultValue: 'cmyk',
        options: [
          { value: 'cmyk', label: 'CMYK (4 ângulos)' },
          { value: 'original', label: 'Cor original' },
          { value: 'mono', label: 'Duas cores' },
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
      { key: 'dotSize', label: 'Tamanho do ponto', type: 'slider', min: 3, max: 24, step: 0.5, defaultValue: 8, randomRange: [5, 14] },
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
    name: 'Blocos de bits',
    shortName: 'Blocos',
    category: 'retro',
    description: 'Pixelização em blocos com redução de cores e moldura de grade.',
    params: [
      {
        key: 'style',
        label: 'Estilo',
        type: 'select',
        defaultValue: 'solid',
        options: [
          { value: 'solid', label: 'Blocos sólidos' },
          { value: 'bevel', label: 'Relevo' },
          { value: 'outline', label: 'Contorno' },
        ],
      },
      { key: 'blockSize', label: 'Tamanho do bloco', type: 'slider', min: 3, max: 40, step: 1, defaultValue: 10, randomRange: [6, 20] },
      { key: 'colorDepth', label: 'Bits de cor', type: 'slider', min: 2, max: 24, step: 1, defaultValue: 6, randomRange: [3, 12] },
      {
        key: 'border',
        label: 'Espessura da borda',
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
    name: 'Data Quartz 90',
    shortName: 'Data 90',
    category: 'retro',
    description: 'Carimbo de data em LED laranja clássico de câmeras compactas 35mm.',
    params: [
      { key: 'year', label: 'Ano (00–99)', type: 'slider', min: 0, max: 99, step: 1, defaultValue: 98, randomRange: [90, 99] },
      { key: 'month', label: 'Mês', type: 'slider', min: 1, max: 12, step: 1, defaultValue: 11, randomRange: [1, 12] },
      { key: 'day', label: 'Dia', type: 'slider', min: 1, max: 31, step: 1, defaultValue: 27, randomRange: [1, 28] },
      { key: 'size', label: 'Tamanho', type: 'slider', min: 0.6, max: 1.8, step: 0.05, defaultValue: 1.0, randomRange: [0.85, 1.3] },
      { key: 'glow', label: 'Brilho do LED', type: 'slider', min: 0.2, max: 1.5, step: 0.05, defaultValue: 0.85, randomRange: [0.5, 1.2] },
    ],
  },
  {
    id: 'duotone',
    name: 'Duotone',
    shortName: 'Duotone',
    category: 'retro',
    description: 'Recolore sombras e luzes com duas tintas ou um degradê de cores',
    params: [
      {
        key: 'palette',
        label: 'Paleta',
        type: 'select',
        defaultValue: 0,
        options: [
          { value: 0, label: 'Marinho e creme' },
          { value: 1, label: 'Petróleo e âmbar' },
          { value: 2, label: 'Vinho e rosa' },
          { value: 3, label: 'Verde e menta' },
          { value: 4, label: 'Carvão e âmbar' },
          // From the old "Mapa de gradiente": four-colour ramps.
          { value: 5, label: 'Cobalto e âmbar' },
          { value: 6, label: 'Roxo e coral' },
          { value: 7, label: 'Sépia' },
          { value: 8, label: 'Oceano' },
        ],
      },
      { key: 'contrast', label: 'Contraste', type: 'slider', min: -0.4, max: 0.8, step: 0.02, defaultValue: 0.15, randomRange: [-0.1, 0.45] },
      { key: 'fade', label: 'Lavado', type: 'slider', min: 0, max: 0.3, step: 0.01, defaultValue: 0.05, randomRange: [0, 0.16] },
    ],
  },
  {
    id: 'solarize',
    name: 'Solarização',
    shortName: 'Solarização',
    category: 'retro',
    description: 'Inversão parcial de tons acima de um limiar de luz',
    params: [
      { key: 'threshold', label: 'Limiar', type: 'slider', min: 0.15, max: 0.85, step: 0.02, defaultValue: 0.48, randomRange: [0.3, 0.7] },
      { key: 'amount', label: 'Intensidade', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.75, randomRange: [0.4, 1.0] },
      { key: 'hueShift', label: 'Desvio de cor', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.15, randomRange: [0, 0.5] },
    ],
  },

  // ─── C. GEOMETRIA, CONTORNO & CAMPOS GENERATIVOS ───────────────────────────
  {
    id: 'thermal',
    name: 'Mapa térmico',
    shortName: 'Térmico',
    category: 'glitch',
    description: 'Recolore a luz em mapas térmicos, infravermelho e gradientes vibrantes.',
    params: [
      {
        key: 'palette',
        label: 'Mapa de cores',
        type: 'select',
        defaultValue: 'thermal',
        options: [
          { value: 'thermal', label: 'Câmera térmica' },
          { value: 'cyberpunk', label: 'Neon ciber' },
          { value: 'acid-lime', label: 'Violeta e lima' },
          { value: 'infrared', label: 'Infravermelho' },
          { value: 'brutalist-red', label: 'Vermelho e osso' },
          { value: 'amber-crt', label: 'Âmbar dourado' },
        ],
      },
      { key: 'shift', label: 'Deslocar fase', type: 'slider', min: -1, max: 1, step: 0.02, defaultValue: 0, randomRange: [-0.35, 0.35] },
      { key: 'solarize', label: 'Solarização', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.15, randomRange: [0, 0.65] },
      { key: 'bands', label: 'Faixas (0 = suave)', type: 'slider', min: 0, max: 16, step: 1, defaultValue: 0, randomRange: [0, 8] },
      { key: 'invert', label: 'Inverter mapa', type: 'toggle', defaultValue: false },
    ],
  },
  {
    id: 'liquid-chrome',
    name: 'Cromo líquido',
    shortName: 'Cromo',
    category: 'geometry',
    description: 'Transforma relevos de luz em mercúrio líquido ou lâmina holográfica.',
    params: [
      {
        key: 'finish',
        label: 'Acabamento',
        type: 'select',
        defaultValue: 'holographic',
        options: [
          { value: 'holographic', label: 'Holográfico' },
          { value: 'mercury', label: 'Mercúrio prata' },
          { value: 'gold', label: 'Ouro líquido' },
        ],
      },
      { key: 'relief', label: 'Relevo metálico', type: 'slider', min: 0.5, max: 5.0, step: 0.1, defaultValue: 2.2, randomRange: [1.2, 3.8] },
      { key: 'iridescence', label: 'Iridescência', type: 'slider', min: 0, max: 1.5, step: 0.05, defaultValue: 0.85, randomRange: [0.4, 1.3] },
      { key: 'smooth', label: 'Polimento', type: 'slider', min: 0.5, max: 3.0, step: 0.1, defaultValue: 1.4, randomRange: [0.8, 2.4] },
      { key: 'phase', label: 'Ângulo de luz', type: 'slider', min: 0, max: 6.28, step: 0.1, defaultValue: 1.2, randomRange: [0, 6.28] },
    ],
  },
  {
    id: 'contour',
    name: 'Curvas de nível',
    shortName: 'Contorno',
    category: 'geometry',
    description: 'Linhas topográficas traçadas pela luminosidade da foto.',
    params: [
      {
        key: 'fillMode',
        label: 'Modo',
        type: 'select',
        defaultValue: 'lines',
        options: [
          { value: 'lines', label: 'Linhas topográficas' },
          { value: 'bands', label: 'Faixas preenchidas' },
          { value: 'overlay', label: 'Linhas sobre a foto' },
        ],
      },
      { key: 'levels', label: 'Níveis', type: 'slider', min: 3, max: 24, step: 1, defaultValue: 10, randomRange: [6, 16] },
      { key: 'thickness', label: 'Espessura', type: 'slider', min: 0.5, max: 4, step: 0.1, defaultValue: 1.5, randomRange: [1, 2.6] },
      { key: 'smooth', label: 'Suavizar curvas', type: 'slider', min: 0, max: 3, step: 0.25, defaultValue: 1.0, randomRange: [0.5, 2] },
      { key: 'lineColor', label: 'Cor da linha', type: 'color', defaultValue: '#f59e0b' },
      {
        key: 'bgColor',
        label: 'Cor de fundo',
        type: 'color',
        defaultValue: '#0a0a0f',
        visibleWhen: (p) => p.fillMode !== 'overlay',
      },
    ],
  },
  {
    id: 'edge-neon',
    name: 'Contorno neon',
    shortName: 'Neon',
    category: 'geometry',
    description: 'Detecção de bordas com brilho luminoso ou traço técnico azul.',
    params: [
      {
        key: 'colorMode',
        label: 'Cor das bordas',
        type: 'select',
        defaultValue: 'original',
        options: [
          { value: 'original', label: 'Cores da foto' },
          { value: 'mono', label: 'Cor fixa' },
          { value: 'blueprint', label: 'Desenho técnico' },
        ],
      },
      { key: 'threshold', label: 'Sensibilidade', type: 'slider', min: 0.02, max: 0.6, step: 0.01, defaultValue: 0.12, randomRange: [0.06, 0.25] },
      { key: 'gain', label: 'Brilho', type: 'slider', min: 0.5, max: 4, step: 0.1, defaultValue: 2.0, randomRange: [1.4, 3.0] },
      { key: 'width', label: 'Espessura', type: 'slider', min: 0.5, max: 4, step: 0.25, defaultValue: 1.25, randomRange: [1, 2.5] },
      {
        key: 'edgeColor',
        label: 'Cor do traço',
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
    name: 'Mosaico cristalino',
    shortName: 'Cristal',
    category: 'geometry',
    description: 'Mosaico celular geométrico com facetas orgânicas e arestas.',
    params: [
      { key: 'cellSize', label: 'Tamanho da célula', type: 'slider', min: 8, max: 90, step: 2, defaultValue: 26, randomRange: [14, 52] },
      { key: 'jitter', label: 'Organicidade', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.85, randomRange: [0.4, 1.0] },
      { key: 'edgeWidth', label: 'Espessura da aresta', type: 'slider', min: 0, max: 0.25, step: 0.01, defaultValue: 0.06, randomRange: [0, 0.12] },
      { key: 'edgeDarkness', label: 'Escurecer arestas', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.65, randomRange: [0.2, 0.9] },
      { key: 'seed', label: 'Semente', type: 'slider', min: 1, max: 100, step: 1, defaultValue: 12, randomRange: [1, 100] },
    ],
  },
  {
    id: 'noise-warp',
    name: 'Distorção orgânica',
    shortName: 'Fluido',
    category: 'geometry',
    description: 'Deformação fluida por campo de ruído suave com dispersão de cor.',
    params: [
      { key: 'scale', label: 'Escala do campo', type: 'slider', min: 1, max: 24, step: 0.5, defaultValue: 6, randomRange: [3, 14] },
      { key: 'strength', label: 'Intensidade', type: 'slider', min: 0.005, max: 0.25, step: 0.005, defaultValue: 0.055, randomRange: [0.02, 0.12] },
      { key: 'octaves', label: 'Detalhes', type: 'slider', min: 1, max: 5, step: 1, defaultValue: 3, randomRange: [2, 4] },
      { key: 'chroma', label: 'Dispersão', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.35, randomRange: [0.1, 0.7] },
      { key: 'seed', label: 'Semente', type: 'slider', min: 0, max: 100, step: 1, defaultValue: 9, randomRange: [0, 100] },
    ],
  },
  {
    id: 'kuwahara',
    name: 'Pintura gráfica',
    shortName: 'Pintura',
    category: 'geometry',
    description: 'Simplifica texturas em pinceladas limpas preservando os contornos.',
    params: [
      { key: 'radius', label: 'Tamanho da pincelada', type: 'slider', min: 2, max: 6, step: 1, defaultValue: 6, randomRange: [3, 6] },
      { key: 'sharpness', label: 'Definição de bordas', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.45, randomRange: [0.2, 0.8] },
      { key: 'posterize', label: 'Níveis (0 = desligado)', type: 'slider', min: 0, max: 16, step: 1, defaultValue: 6, randomRange: [0, 10] },
    ],
  },
  {
    id: 'gradient-map',
    retired: true,
    name: 'Mapa de gradiente',
    shortName: 'Gradiente',
    category: 'geometry',
    description: 'Recolore a escala de luz com paletas de laboratório',
    params: [
      {
        key: 'preset',
        label: 'Paleta',
        type: 'select',
        defaultValue: 0,
        options: [
          { value: 0, label: 'Cobalto e âmbar' },
          { value: 1, label: 'Roxo e coral' },
          { value: 2, label: 'Sépia' },
          { value: 3, label: 'Oceano' },
        ],
      },
      { key: 'contrast', label: 'Contraste', type: 'slider', min: -0.5, max: 0.8, step: 0.02, defaultValue: 0.1, randomRange: [-0.2, 0.45] },
      { key: 'intensity', label: 'Intensidade', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.85, randomRange: [0.55, 1.0] },
    ],
  },
  {
    id: 'selective-color',
    name: 'Cor seletiva',
    shortName: 'Cor seletiva',
    category: 'geometry',
    description: 'Mantém ou transforma uma cor escolhida e dessatura o resto',
    params: [
      { key: 'targetHue', label: 'Cor alvo', type: 'slider', min: 0, max: 360, step: 2, unit: '°', defaultValue: 0, randomRange: [0, 360] },
      { key: 'hueRange', label: 'Largura', type: 'slider', min: 10, max: 90, step: 2, unit: '°', defaultValue: 38, randomRange: [22, 65] },
      { key: 'hueShift', label: 'Mudar matiz', type: 'slider', min: -0.5, max: 0.5, step: 0.02, defaultValue: 0, randomRange: [-0.25, 0.25] },
      { key: 'keepSaturation', label: 'Saturação alvo', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 1, randomRange: [0.7, 1.0] },
      { key: 'bgDesat', label: 'Dessaturar fundo', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.85, randomRange: [0.6, 1.0] },
    ],
  },

  // ─── D. TÁTEIS & IMPRESSÃO (TEXTURES) ──────────────────────────────────────
  {
    id: 'risograph',
    name: 'Risografia',
    shortName: 'Risografia',
    category: 'tactile',
    description: 'Impressão artesanal em 2 tintas com desalinhamento e textura de papel.',
    params: [
      {
        key: 'duotone',
        label: 'Tintas',
        type: 'select',
        defaultValue: 'blue-pink',
        options: [
          { value: 'blue-pink', label: 'Cobalto e rosa néon' },
          { value: 'teal-orange', label: 'Petróleo e laranja' },
          { value: 'black-red', label: 'Preto e carmesim' },
          { value: 'indigo-gold', label: 'Índigo e girassol' },
        ],
      },
      { key: 'misalign', label: 'Desalinhamento', type: 'slider', min: 0, max: 20, step: 0.5, defaultValue: 5.5, randomRange: [2, 11] },
      { key: 'grain', label: 'Granulação', type: 'slider', min: 0.1, max: 1, step: 0.02, defaultValue: 0.55, randomRange: [0.3, 0.8] },
      { key: 'paperTone', label: 'Textura do papel', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.2, 0.7] },
    ],
  },
  {
    id: 'cobalt-grain',
    retired: true,
    name: 'Grão mineral',
    shortName: 'Mineral',
    category: 'tactile',
    description: 'Grão profundo com coloração mineral inspirada em gravuras analógicas.',
    params: [
      {
        key: 'tint',
        label: 'Tom mineral',
        type: 'select',
        defaultValue: 'cobalt',
        options: [
          { value: 'cobalt', label: 'Azul cobalto' },
          { value: 'denim', label: 'Jeans ardósia' },
          { value: 'meadow', label: 'Verde musgo' },
          { value: 'charcoal', label: 'Carvão e papel' },
        ],
      },
      { key: 'grainAmount', label: 'Densidade do grão', type: 'slider', min: 0.1, max: 1, step: 0.02, defaultValue: 0.6, randomRange: [0.35, 0.85] },
      { key: 'grainScale', label: 'Escala do grão', type: 'slider', min: 0.5, max: 4, step: 0.1, defaultValue: 1.6, randomRange: [1, 2.8] },
      { key: 'contrast', label: 'Contraste', type: 'slider', min: 0.6, max: 2.0, step: 0.05, defaultValue: 1.25, randomRange: [1.0, 1.6] },
    ],
  },
  {
    id: 'cyanotype',
    name: 'Cianotipia e nanquim',
    shortName: 'Cianotipia',
    category: 'tactile',
    description: 'Revelação artesanal em azul da Prússia, nanquim ou sépia sobre fibra de papel.',
    params: [
      {
        key: 'medium',
        label: 'Técnica',
        type: 'select',
        defaultValue: 'cyanotype',
        options: [
          { value: 'cyanotype', label: 'Cianotipia (azul)' },
          { value: 'ink', label: 'Nanquim' },
          { value: 'sepia-print', label: 'Sépia' },
        ],
      },
      { key: 'exposure', label: 'Exposição solar', type: 'slider', min: -0.5, max: 0.5, step: 0.02, defaultValue: 0.05, randomRange: [-0.2, 0.2] },
      { key: 'paperFiber', label: 'Fibra do papel', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.55, randomRange: [0.25, 0.8] },
      { key: 'bleed', label: 'Aguada', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.25, randomRange: [0.1, 0.5] },
    ],
  },
  {
    id: 'crosshatch',
    name: 'Hachura à caneta',
    shortName: 'Hachura',
    category: 'tactile',
    description: 'Traços cruzados em camadas de caneta tinteiro sobre papel texturizado.',
    params: [
      { key: 'density', label: 'Densidade das linhas', type: 'slider', min: 3, max: 18, step: 0.5, defaultValue: 8, randomRange: [5, 13] },
      { key: 'lineWidth', label: 'Espessura da pena', type: 'slider', min: 0.5, max: 3, step: 0.1, defaultValue: 1.2, randomRange: [0.8, 2.0] },
      { key: 'jitter', label: 'Traço manual', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.3, randomRange: [0.1, 0.6] },
      { key: 'preserveColor', label: 'Manter cor original', type: 'toggle', defaultValue: false },
      {
        key: 'inkColor',
        label: 'Cor da tinta',
        type: 'color',
        defaultValue: '#16161b',
        visibleWhen: (p) => !p.preserveColor,
      },
      { key: 'paperColor', label: 'Cor do papel', type: 'color', defaultValue: '#ede8dc' },
    ],
  },
  {
    id: 'light-leak',
    name: 'Vazamento de luz',
    shortName: 'Vazamento',
    category: 'tactile',
    description: 'Entrada orgânica de luz pelas bordas da câmera analógica',
    params: [
      {
        key: 'style',
        label: 'Estilo',
        type: 'select',
        defaultValue: 0,
        options: [
          { value: 0, label: 'Âmbar lateral' },
          { value: 1, label: 'Vermelho 35mm' },
          { value: 2, label: 'Halo dourado' },
          { value: 3, label: 'Bordas quentes' },
        ],
      },
      { key: 'position', label: 'Posição', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.25, randomRange: [0, 1] },
      { key: 'intensity', label: 'Intensidade', type: 'slider', min: 0, max: 1.2, step: 0.02, defaultValue: 0.65, randomRange: [0.35, 0.95] },
      { key: 'warmth', label: 'Calor', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.7, randomRange: [0.3, 1.0] },
      { key: 'seed', label: 'Semente', type: 'slider', min: 0, max: 999, step: 1, defaultValue: 17, randomRange: [0, 999] },
    ],
  },
  {
    id: 'film-dust',
    name: 'Poeira e riscos',
    shortName: 'Poeira',
    category: 'tactile',
    description: 'Micro-riscos verticais e partículas de negativo escaneado',
    params: [
      { key: 'density', label: 'Poeira', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.45, randomRange: [0.2, 0.75] },
      { key: 'scratches', label: 'Riscos', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.35, randomRange: [0.15, 0.65] },
      { key: 'size', label: 'Tamanho', type: 'slider', min: 0.5, max: 2.5, step: 0.1, defaultValue: 1.2, randomRange: [0.8, 1.8] },
      { key: 'bright', label: 'Brilho', type: 'slider', min: 0, max: 1, step: 0.02, defaultValue: 0.55, randomRange: [0.3, 0.85] },
      { key: 'seed', label: 'Semente', type: 'slider', min: 0, max: 999, step: 1, defaultValue: 42, randomRange: [0, 999] },
    ],
  },
];

/** Every effect the user can pick (retired duplicates stay defined for old edits). */
export const PICKABLE_EFFECTS: EffectDefinition[] = EFFECTS.filter((e) => !e.retired);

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
  chromaticOffset: 1.5,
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

/** Instant and expired stocks: the faded base IS the look, so they keep part of it. */
const FADED_BY_NATURE = new Set<FilmStockId>(['instant-600', 'polaroid-sx70', 'polaroid-expired', 'expired-1995']);
/** Every film starts with visible grain (it reads as film, not as a filter). */
export const PRINT_MIN_GRAIN = 0.24;
/** Extra contrast of a photo print over the scan of the negative. */
export const PRINT_CONTRAST_LIFT = 0.1;
/** Default glow around small light sources on analog films (digital cameras have their own bloom). */
export const PRINT_POINT_GLOW = 0.4;

/**
 * Defaults read as a photo print: dense blacks (no fog veil), a bit more contrast and crisp grain.
 * The stock's own fade stays reachable on the "Desbotado" control.
 */
export function createFilmLayerParams(stockId: FilmStockId): FilmLayerParams {
  const stock = getFilmStockById(stockId);
  return {
    stock: stockId,
    fade: FADED_BY_NATURE.has(stockId) ? stock.defaultFade * 0.5 : 0,
    highlightRolloff: stock.defaultRolloff,
    contrast: Math.min(0.85, stock.defaultContrast + PRINT_CONTRAST_LIFT),
    warmth: 0,
    saturation: stock.defaultSaturation,
    halation: stock.halationHint ?? 0,
    grain: Math.max(PRINT_MIN_GRAIN, stock.grainHint?.intensity ?? 0),
    age: 0,
    glow: stock.isDigicam ? 0 : PRINT_POINT_GLOW,
    colorOnly: false,
    shadowHue: 215,
    // Only Tom dividido uses these; it starts strong enough to read as a style.
    shadowStrength: stockId === 'split-tone' ? 0.62 : 0.35,
    highlightHue: 38,
    highlightStrength: stockId === 'split-tone' ? 0.5 : 0.3,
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
  const custom = layer.name?.trim();
  if (custom) return custom;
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
