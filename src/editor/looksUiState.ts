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
