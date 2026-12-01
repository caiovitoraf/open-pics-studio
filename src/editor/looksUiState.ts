import { create } from 'zustand';
import type { EffectCategory } from '../types/editor';

export type LookSource = 'films' | 'effects' | 'recipes' | 'luts' | 'favorites';
export type EffectFilterCategory = Exclude<EffectCategory, 'film'>;

interface LooksUiState {
  source: LookSource;
  effectCategory: EffectFilterCategory;
  setSource: (source: LookSource) => void;
  setEffectCategory: (category: EffectFilterCategory) => void;
}

/**
 * UI state shared by the Looks strip and the full catalogs. The catalogs replace the
 * Looks panel while open, so this lives outside React to survive the round trip:
 * the category picked in "Ver todos" is the one the strip shows when you come back.
 */
export const useLooksUiStore = create<LooksUiState>((set) => ({
  source: 'films',
  effectCategory: 'all',
  setSource: (source) => set({ source }),
  setEffectCategory: (effectCategory) => set({ effectCategory }),
}));

export const EFFECT_CATEGORY_LABELS: Record<Exclude<EffectCategory, 'all' | 'film'>, string> = {
  glitch: 'Glitch',
  retro: 'Retrô',
  geometry: 'Geometria',
  tactile: 'Impressão',
};

/** Category chips used by both the Looks strip and the effects catalog. */
export const EFFECT_FILTER_OPTIONS: { value: EffectFilterCategory; label: string }[] = [
  { value: 'all', label: 'Todos' },
  ...(Object.entries(EFFECT_CATEGORY_LABELS) as [EffectFilterCategory, string][]).map(([value, label]) => ({
    value,
    label,
  })),
];
