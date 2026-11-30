import type { EffectCategory, EffectLayer } from '../types/editor';
import { getFilmStockById } from './filmStocks';
import { getEffectById } from './registry';

export type UiAccentId = 'auto' | 'amber' | 'safelight' | 'lime' | 'silver' | 'cyan';

export interface AtmosphereTokens {
  accent: string;
  accentInk: string;
  accentSoft: string;
  accentBorder: string;
  glow: string;
  filmTone: string;
  filmSoft: string;
}

export const UI_ACCENTS: { id: UiAccentId; label: string; hex: string }[] = [
  { id: 'auto', label: 'Camaleão', hex: '#ff5a47' },
  { id: 'amber', label: 'Âmbar', hex: '#f5c438' },
  { id: 'safelight', label: 'Safelight', hex: '#f05436' },
  { id: 'lime', label: 'Lima', hex: '#bfe453' },
  { id: 'silver', label: 'Prata', hex: '#e4e7ee' },
  { id: 'cyan', label: 'Ciano', hex: '#38bdf8' },
];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [245, 196, 56];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toH = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

/** WCAG 2.1 relative luminance (0..1) */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio between two hex colors (1..21) */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Ensures any accent color derived from a film swatch is bright enough to read cleanly
 * against dark surfaces (#111218 / #181a22) AND supports >= 4.5:1 WCAG AA contrast
 * with its paired --accent-ink.
 */
export function ensureAccessibleDarkAccent(hex: string): { accent: string; ink: string } {
  let [r, g, b] = parseHexRgb(hex);

  // Lift overly dark accents toward a luminous, legible tone while preserving hue
  for (let i = 0; i < 12; i++) {
    const candidate = rgbToHex(r, g, b);
    const vsSurface = contrastRatio(candidate, '#181a22');
    const vsDarkInk = contrastRatio(candidate, '#09090c');
    if (vsSurface >= 4.6 && vsDarkInk >= 4.8) {
      return { accent: candidate, ink: '#09090c' };
    }
    r = r + (255 - r) * 0.16;
    g = g + (255 - g) * 0.16;
    b = b + (255 - b) * 0.16;
  }

  const finalHex = rgbToHex(r, g, b);
  const darkC = contrastRatio(finalHex, '#09090c');
  const lightC = contrastRatio(finalHex, '#ffffff');
  return {
    accent: finalHex,
    ink: darkC >= lightC ? '#09090c' : '#ffffff',
  };
}

function buildTokens(accentHex: string, glowHex?: string, remapFilmTone = false): AtmosphereTokens {
  const { accent, ink } = ensureAccessibleDarkAccent(accentHex);
  const [r, g, b] = parseHexRgb(accent);
  const [gr, gg, gb] = parseHexRgb(glowHex ?? accent);
  return {
    accent,
    accentInk: ink,
    accentSoft: `rgba(${r}, ${g}, ${b}, 0.16)`,
    accentBorder: `rgba(${r}, ${g}, ${b}, 0.58)`,
    glow: `rgba(${gr}, ${gg}, ${gb}, 0.24)`,
    filmTone: remapFilmTone ? '#a78bfa' : '#38bdf8',
    filmSoft: remapFilmTone ? 'rgba(167, 139, 250, 0.16)' : 'rgba(56, 189, 248, 0.15)',
  };
}

const FIXED_ATMOSPHERES: Record<Exclude<UiAccentId, 'auto'>, AtmosphereTokens> = {
  amber: buildTokens('#f5c438', '#f5c438'),
  safelight: buildTokens('#f05436', '#f05436'),
  lime: buildTokens('#bfe453', '#bfe453'),
  silver: buildTokens('#e4e7ee', '#b8c0d4'),
  cyan: buildTokens('#38bdf8', '#38bdf8', true),
};

const EFFECT_CATEGORY_ACCENTS: Record<Exclude<EffectCategory, 'all' | 'film'>, string> = {
  glitch: '#38d9f5',
  retro: '#f5c438',
  geometry: '#c084fc',
  tactile: '#ff6b57',
};

export function resolveAtmosphere(
  uiAccent: UiAccentId,
  activeLayer: EffectLayer | null | undefined
): AtmosphereTokens {
  if (uiAccent !== 'auto') {
    return FIXED_ATMOSPHERES[uiAccent] ?? FIXED_ATMOSPHERES.amber;
  }

  if (!activeLayer) {
    return FIXED_ATMOSPHERES.amber;
  }

  if (activeLayer.kind === 'film' && activeLayer.film && activeLayer.film.stock !== 'none') {
    const stock = getFilmStockById(activeLayer.film.stock);
    if (stock.family === 'bw') {
      return buildTokens('#e4e7ee', '#9ea6ba');
    }
    const primary = stock.swatch[1] || stock.swatch[2] || '#f5c438';
    const glow = stock.swatch[2] || primary;
    return buildTokens(primary, glow);
  }

  if (activeLayer.kind === 'lut') {
    return buildTokens('#34d399', '#34d399');
  }

  if (activeLayer.kind === 'effect' && activeLayer.effectId) {
    const def = getEffectById(activeLayer.effectId);
    const catColor = def ? EFFECT_CATEGORY_ACCENTS[def.category] : '#38d9f5';
    return buildTokens(catColor, catColor, catColor === '#38d9f5');
  }

  return FIXED_ATMOSPHERES.amber;
}

export function applyAtmosphereToRoot(tokens: AtmosphereTokens, accentId: UiAccentId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.accent = accentId;
  root.style.setProperty('--accent', tokens.accent);
  root.style.setProperty('--accent-ink', tokens.accentInk);
  root.style.setProperty('--accent-soft', tokens.accentSoft);
  root.style.setProperty('--accent-border', tokens.accentBorder);
  root.style.setProperty('--aura-glow', tokens.glow);
  root.style.setProperty('--film-tone', tokens.filmTone);
  root.style.setProperty('--film-soft', tokens.filmSoft);
}
