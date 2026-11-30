export interface ColorPalette {
  id: string;
  name: string;
  category: 'retro' | 'artistic' | 'print' | 'thermal';
  colors: string[]; // Hex colors sorted dark -> light where applicable
}

export const PALETTES: ColorPalette[] = [
  {
    id: 'mono',
    name: '1-Bit Mono',
    category: 'retro',
    colors: ['#0a0a0d', '#f4f4f0'],
  },
  {
    id: 'gameboy',
    name: 'GameBoy DMG',
    category: 'retro',
    colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  },
  {
    id: 'amber-crt',
    name: 'Amber Terminal',
    category: 'retro',
    colors: ['#120a02', '#522900', '#c46a00', '#ffb833'],
  },
  {
    id: 'mac-paper',
    name: 'Macintosh Ink',
    category: 'retro',
    colors: ['#16181c', '#636873', '#b8bdc7', '#f0efe9'],
  },
  {
    id: 'pico8',
    name: 'PICO-8',
    category: 'retro',
    colors: [
      '#000000',
      '#1d2b53',
      '#7e2553',
      '#008751',
      '#ab5236',
      '#5f574f',
      '#c2c3c7',
      '#fff1e8',
      '#ff004d',
      '#ffa300',
      '#ffec27',
      '#00e436',
      '#29adff',
      '#83769c',
      '#ff77a8',
      '#ffccaa',
    ],
  },
  {
    id: 'cga',
    name: 'CGA Cyber',
    category: 'retro',
    colors: ['#000000', '#55ffff', '#ff55ff', '#ffffff'],
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Neon',
    category: 'artistic',
    colors: ['#0b0618', '#2a0f4a', '#7b1fa2', '#ff2a85', '#00f0ff', '#fff59d'],
  },
  {
    id: 'acid-lime',
    name: 'Acid Violet / Lime',
    category: 'artistic',
    colors: ['#0e0817', '#351c75', '#6a3df0', '#b7f52a', '#f7ffd6'],
  },
  {
    id: 'brutalist-red',
    name: 'Brutalist Red',
    category: 'artistic',
    colors: ['#0d0a0b', '#4d0e15', '#d91e2a', '#ece7dc'],
  },
  {
    id: 'risograph',
    name: 'Risograph Zine',
    category: 'print',
    colors: ['#192a56', '#0078bf', '#ff48b0', '#ffe800', '#f4f0e6'],
  },
  {
    id: 'newspaper',
    name: 'Newsprint',
    category: 'print',
    colors: ['#1d1c1a', '#55514b', '#a8a296', '#e6dfd1'],
  },
  {
    id: 'thermal',
    name: 'Thermal FLIR',
    category: 'thermal',
    colors: ['#08061a', '#3c096c', '#9d0208', '#f48c06', '#ffea00', '#ffffff'],
  },
  {
    id: 'infrared',
    name: 'Infrared Aero',
    category: 'thermal',
    colors: ['#0c1226', '#21406e', '#a81349', '#ff3366', '#ffd2d9'],
  },
];

export function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = parseInt(full, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const PALETTE_MAP = new Map<string, ColorPalette>(PALETTES.map((p) => [p.id, p]));

export function getPaletteById(id: string): ColorPalette {
  return PALETTE_MAP.get(id) ?? PALETTES[0];
}
