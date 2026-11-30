import { create } from 'zustand';
import { UI_ACCENTS, type UiAccentId } from '../effects/atmosphere';
import { FILM_STOCKS } from '../effects/filmStocks';
import {
  createDefaultRecipe,
  createEffectLayer,
  createFilmLayer,
  createFilmLayerParams,
  createLutLayer,
  DEFAULT_CROP,
  DEFAULT_MASK,
  DEFAULT_POST,
  DEFAULT_PRE,
  EFFECTS,
  genLayerId,
  getDefaultParamsForEffect,
  getLayerDisplayName,
} from '../effects/registry';
import type {
  CropSettings,
  EditorRecipe,
  EffectCategory,
  EffectId,
  EffectLayer,
  ExportOptions,
  FilmFamilyId,
  FilmLayerParams,
  FilmStockId,
  MaskSettings,
  PostSettings,
  PreAdjustments,
  SavedPreset,
  StudioMode,
} from '../types/editor';
import { normalizeRecipe } from './recipeCodec';

export type PanelTab = 'layers' | 'adjust' | 'color' | 'post' | 'mask' | 'crop';
export type MobileDeckTab = 'looks' | 'dial' | 'stack' | 'crop';
export { UI_ACCENTS, type UiAccentId };

const CUSTOM_PRESETS_KEY = 'openpics_custom_presets_v1';
const UI_ACCENT_KEY = 'openpics_ui_accent_v2';
const EXPORT_FORMAT_KEY = 'openpics_export_format_v1';
const FAVORITE_FILMS_KEY = 'openpics_favorite_films_v1';
const MAX_HISTORY = 45;
const MAX_CUSTOM_PRESETS = 100;
export const MAX_LAYERS = 8;

const VALID_FAVORITE_FILM_IDS = new Set<string>(
  FILM_STOCKS.filter((s) => s.id !== 'none').map((s) => s.id)
);

function loadFavoriteFilms(): FilmStockId[] {
  try {
    const raw = localStorage.getItem(FAVORITE_FILMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (id): id is FilmStockId => typeof id === 'string' && VALID_FAVORITE_FILM_IDS.has(id)
    );
  } catch {
    return [];
  }
}

function persistFavoriteFilms(ids: FilmStockId[]): void {
  try {
    localStorage.setItem(FAVORITE_FILMS_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

function loadUiAccent(): UiAccentId {
  try {
    const raw = localStorage.getItem(UI_ACCENT_KEY) as UiAccentId | null;
    if (raw && UI_ACCENTS.some((a) => a.id === raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function persistUiAccent(accent: UiAccentId): void {
  try {
    localStorage.setItem(UI_ACCENT_KEY, accent);
  } catch {
    // ignore storage errors
  }
}

function loadInitialExportFormat(): ExportOptions['format'] {
  try {
    const saved = localStorage.getItem(EXPORT_FORMAT_KEY);
    if (saved === 'image/png' || saved === 'image/jpeg' || saved === 'image/webp') {
      return saved;
    }
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
    return 'image/jpeg';
  }
  return 'image/png';
}

function loadCustomPresets(): SavedPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.name === 'string' && p.recipe)
      .slice(0, MAX_CUSTOM_PRESETS)
      .map((p, idx) => ({
        id: typeof p.id === 'string' && p.id.trim() ? p.id : `user-legacy-${idx}`,
        name: p.name.trim().slice(0, 80) || 'Receita',
        tag: typeof p.tag === 'string' && p.tag.trim() ? p.tag.trim().slice(0, 32) : 'Custom',
        builtIn: false,
        recipe: normalizeRecipe(p.recipe),
      }));
  } catch {
    return [];
  }
}

function persistCustomPresets(presets: SavedPreset[]): boolean {
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

function cloneRecipe(r: EditorRecipe): EditorRecipe {
  return {
    version: 2,
    layers: r.layers.map((l) => ({
      ...l,
      mask: { ...l.mask },
      effectParams: l.effectParams ? { ...l.effectParams } : undefined,
      film: l.film ? { ...l.film } : undefined,
    })),
    pre: { ...r.pre },
    post: { ...r.post },
    crop: { ...r.crop },
  };
}

interface EditorState {
  recipe: EditorRecipe;
  past: EditorRecipe[];
  future: EditorRecipe[];
  customPresets: SavedPreset[];

  // Studio & Layer UI state
  studioMode: StudioMode;
  selectedLayerId: string | null;
  soloLayerId: string | null;
  addLayerArmed: boolean;
  /** Live-preview candidate layer in stack mode before user taps the prominent "+" button to confirm. */
  pendingLayer: EffectLayer | null;

  activeCategory: EffectCategory;
  activeFilmFamily: FilmFamilyId;
  favoriteFilms: FilmStockId[];
  activeTab: PanelTab;
  mobileDeckTab: MobileDeckTab;
  uiAccent: UiAccentId;
  isComparingHold: boolean;
  splitCompareEnabled: boolean;
  splitComparePos: number;
  splitAxis: 0 | 1;
  showHistogram: boolean;
  exportModalOpen: boolean;
  presetModalOpen: boolean;
  exportOptions: ExportOptions;

  // History
  commitSnapshot: () => void;
  undo: () => void;
  redo: () => void;

  // Mode & UI
  setStudioMode: (mode: StudioMode) => void;
  setAddLayerArmed: (armed: boolean) => void;
  setActiveCategory: (cat: EffectCategory) => void;
  setActiveFilmFamily: (family: FilmFamilyId) => void;
  toggleFavoriteFilm: (stockId: FilmStockId) => void;
  setActiveTab: (tab: PanelTab) => void;
  setMobileDeckTab: (tab: MobileDeckTab) => void;
  setUiAccent: (accent: UiAccentId) => void;
  setComparingHold: (active: boolean) => void;
  toggleSplitCompare: () => void;
  toggleSplitAxis: () => void;
  setSplitComparePos: (pos: number) => void;
  toggleHistogram: () => void;
  setExportModalOpen: (open: boolean) => void;
  setPresetModalOpen: (open: boolean) => void;
  updateExportOptions: (patch: Partial<ExportOptions>) => void;

  // Dock selection (100% consistent & symmetric!)
  selectEffectFromDock: (id: EffectId) => 'preview' | 'added' | 'replaced' | 'selected' | 'cleared' | 'limit';
  selectFilmFromDock: (stockId: FilmStockId) => 'preview' | 'added' | 'replaced' | 'selected' | 'cleared' | 'limit';
  confirmPendingLayer: () => 'added' | 'limit' | 'empty';
  /** Commits a staged preview layer so export/share/presets match the screen. Returns true if one was added. */
  commitPendingForOutput: () => boolean;
  clearPendingLayer: () => void;
  clearLayers: () => void;

  // Layer stack operations
  selectLayer: (id: string | null) => void;
  changeFilmLayerStock: (layerId: string, stockId: FilmStockId) => void;
  toggleLayerEnabled: (id: string) => void;
  toggleSoloLayer: (id: string) => void;
  moveLayer: (id: string, dir: 'up' | 'down') => void;
  duplicateLayer: (id: string) => boolean;
  removeLayer: (id: string) => void;
  removeLayersByLutId: (lutId: string) => void;
  addLutLayer: (lutId: string, lutName: string, preserveStack?: boolean) => boolean;
  updateLayer: (id: string, patch: Partial<EffectLayer>, withSnapshot?: boolean) => void;
  updateLayerParam: (id: string, key: string, value: number | string | boolean) => void;
  updateLayerFilm: (id: string, patch: Partial<FilmLayerParams>) => void;
  updateLayerMask: (id: string, patch: Partial<MaskSettings>) => void;
  resetLayerParams: (id: string) => void;
  resetLayerMask: (id: string) => void;

  // Global Pre / Post / Crop
  updatePre: (patch: Partial<PreAdjustments>) => void;
  updatePost: (patch: Partial<PostSettings>) => void;
  updateCrop: (patch: Partial<CropSettings>) => void;
  resetPre: () => void;
  resetPost: () => void;
  resetCrop: () => void;
  resetAll: () => void;

  randomizeCreative: () => void;
  applyRecipe: (recipe: EditorRecipe) => void;
  /** Restores a saved session recipe as the starting point (no undo step back to the default). */
  hydrateRecipe: (recipe: EditorRecipe) => void;
  saveCustomPreset: (name: string) => boolean;
  deleteCustomPreset: (id: string) => void;
  importPresetsJson: (json: string) => number;
}

function createDefaultExportOptions(): ExportOptions {
  return {
    format: loadInitialExportFormat(),
    quality: 0.95,
    scaleMode: '1x',
    customWidth: 2400,
    borderEnabled: false,
    borderColor: '#f4f1ea',
    borderRatio: 'auto',
    borderPadding: 0.06,
    borderCaption: true,
    customCaption: '',
  };
}

const INITIAL_LAYER = createFilmLayer('cinestill-800t', { halation: 0.65 }, { id: 'init-800t' });
const INITIAL_RECIPE: EditorRecipe = {
  ...createDefaultRecipe(),
  layers: [INITIAL_LAYER],
};

export const useEditorStore = create<EditorState>((set, get) => {
  const pushHistory = (prev: EditorRecipe) => ({
    past: [...get().past, cloneRecipe(prev)].slice(-MAX_HISTORY),
    future: [] as EditorRecipe[],
  });

  const syncSelected = (layers: EffectLayer[], preferredId: string | null) => {
    if (preferredId && layers.some((l) => l.id === preferredId)) return preferredId;
    return layers.length > 0 ? layers[layers.length - 1].id : null;
  };

  return {
    recipe: cloneRecipe(INITIAL_RECIPE),
    past: [],
    future: [],
    customPresets: loadCustomPresets(),

    studioMode: 'single',
    selectedLayerId: INITIAL_LAYER.id,
    soloLayerId: null,
    addLayerArmed: false,
    pendingLayer: null,

    activeCategory: 'all',
    activeFilmFamily: 'all',
    favoriteFilms: loadFavoriteFilms(),
    activeTab: 'adjust',
    mobileDeckTab: 'looks',
    uiAccent: loadUiAccent(),
    isComparingHold: false,
    splitCompareEnabled: false,
    splitComparePos: 0.5,
    splitAxis: 0,
    showHistogram: false,
    exportModalOpen: false,
    presetModalOpen: false,
    exportOptions: createDefaultExportOptions(),

    commitSnapshot: () => set(pushHistory(get().recipe)),

    undo: () => {
      const { past, future, recipe, selectedLayerId, studioMode } = get();
      if (past.length === 0) return;
      const previous = cloneRecipe(past[past.length - 1]);
      const nextMode = previous.layers.length > 1 ? 'layers' : studioMode;
      set({
        recipe: previous,
        past: past.slice(0, -1),
        future: [cloneRecipe(recipe), ...future].slice(0, MAX_HISTORY),
        // Invariant: NEVER leave 2+ layers in 'single' mode!
        studioMode: nextMode,
        selectedLayerId: syncSelected(previous.layers, selectedLayerId),
        soloLayerId: null,
        addLayerArmed: nextMode === 'layers',
        pendingLayer: null,
      });
    },

    redo: () => {
      const { past, future, recipe, selectedLayerId, studioMode } = get();
      if (future.length === 0) return;
      const next = cloneRecipe(future[0]);
      const nextMode = next.layers.length > 1 ? 'layers' : studioMode;
      set({
        recipe: next,
        past: [...past, cloneRecipe(recipe)].slice(-MAX_HISTORY),
        future: future.slice(1),
        studioMode: nextMode,
        selectedLayerId: syncSelected(next.layers, selectedLayerId),
        soloLayerId: null,
        addLayerArmed: nextMode === 'layers',
        pendingLayer: null,
      });
    },

    setStudioMode: (mode) => {
      const state = get();
      if (mode === state.studioMode) return;
      if (mode === 'layers') {
        // Arm stack preview workflow: browsing looks stages pendingLayer until confirmed via "+".
        set({
          studioMode: 'layers',
          activeTab: 'layers',
          addLayerArmed: true,
          pendingLayer: null,
        });
      } else {
        const { recipe, selectedLayerId } = state;
        const keep =
          recipe.layers.find((l) => l.id === selectedLayerId) ??
          recipe.layers[recipe.layers.length - 1] ??
          null;
        const nextLayers = keep ? [keep] : [];
        set({
          ...(recipe.layers.length > 1 ? pushHistory(recipe) : {}),
          studioMode: 'single',
          addLayerArmed: false,
          soloLayerId: null,
          pendingLayer: null,
          recipe: { ...recipe, layers: nextLayers },
          selectedLayerId: keep?.id ?? null,
          activeTab: state.activeTab === 'layers' ? 'adjust' : state.activeTab,
        });
      }
    },

    setAddLayerArmed: (addLayerArmed) => set({ addLayerArmed, pendingLayer: null }),
    setActiveCategory: (activeCategory) => set({ activeCategory }),
    setActiveFilmFamily: (activeFilmFamily) => set({ activeFilmFamily }),
    toggleFavoriteFilm: (stockId) => {
      if (stockId === 'none' || !VALID_FAVORITE_FILM_IDS.has(stockId)) return;
      const prev = get().favoriteFilms;
      const next = prev.includes(stockId)
        ? prev.filter((id) => id !== stockId)
        : [stockId, ...prev];
      persistFavoriteFilms(next);
      set({ favoriteFilms: next });
    },
    setActiveTab: (activeTab) => set({ activeTab }),
    setMobileDeckTab: (mobileDeckTab) =>
      set((s) => ({
        mobileDeckTab,
        activeTab:
          mobileDeckTab === 'crop'
            ? 'crop'
            : mobileDeckTab === 'stack'
              ? 'layers'
              : mobileDeckTab === 'looks'
                ? 'adjust'
                : s.activeTab === 'crop' || s.activeTab === 'layers'
                  ? 'adjust'
                  : s.activeTab,
      })),
    setUiAccent: (uiAccent) => {
      persistUiAccent(uiAccent);
      set({ uiAccent });
    },
    setComparingHold: (isComparingHold) => set({ isComparingHold }),
    toggleSplitCompare: () => set((s) => ({ splitCompareEnabled: !s.splitCompareEnabled })),
    toggleSplitAxis: () => set((s) => ({ splitAxis: s.splitAxis === 0 ? 1 : 0 })),
    setSplitComparePos: (splitComparePos) =>
      set({ splitComparePos: Math.min(0.98, Math.max(0.02, splitComparePos)) }),
    toggleHistogram: () => set((s) => ({ showHistogram: !s.showHistogram })),
    // WYSIWYG guard: anything that reads `recipe` (export, share link, saved preset) must see
    // exactly what is on screen, so a staged preview layer is committed before those flows open.
    setExportModalOpen: (exportModalOpen) => {
      if (exportModalOpen) get().commitPendingForOutput();
      set({ exportModalOpen });
    },
    setPresetModalOpen: (presetModalOpen) => {
      if (presetModalOpen) get().commitPendingForOutput();
      set({ presetModalOpen });
    },
    commitPendingForOutput: () => {
      if (!get().pendingLayer) return false;
      return get().confirmPendingLayer() === 'added';
    },
    updateExportOptions: (patch) => {
      if (patch.format) {
        try {
          localStorage.setItem(EXPORT_FORMAT_KEY, patch.format);
        } catch {
          // ignore
        }
      }
      set((s) => ({ exportOptions: { ...s.exportOptions, ...patch } }));
    },

    selectEffectFromDock: (id) => {
      const { recipe, studioMode, selectedLayerId, addLayerArmed, activeTab, pendingLayer } = get();

      if (studioMode === 'single') {
        const cur = recipe.layers[0];
        if (recipe.layers.length === 1 && cur?.kind === 'effect' && cur.effectId === id) {
          set({ activeTab: 'adjust', pendingLayer: null });
          return 'selected';
        }
        const nextLayer = createEffectLayer(id);
        set({
          ...pushHistory(recipe),
          recipe: { ...recipe, layers: [nextLayer] },
          selectedLayerId: nextLayer.id,
          soloLayerId: null,
          addLayerArmed: false,
          pendingLayer: null,
          activeTab: 'adjust',
        });
        return 'replaced';
      }

      // Layer Mode: browsing looks previews live on top of the stack (pendingLayer)
      // without adding until the user confirms with the prominent "+" button!
      const shouldStage = addLayerArmed || recipe.layers.length === 0;
      const keepTab = activeTab === 'layers' ? 'layers' : 'adjust';
      if (shouldStage) {
        if (recipe.layers.length >= MAX_LAYERS) return 'limit';
        if (pendingLayer?.kind === 'effect' && pendingLayer.effectId === id) {
          set({ pendingLayer: null });
          return 'cleared';
        }
        const preview = createEffectLayer(id);
        set({
          addLayerArmed: true,
          pendingLayer: preview,
          soloLayerId: null,
        });
        return 'preview';
      }

      const selIdx = recipe.layers.findIndex((l) => l.id === selectedLayerId);
      const targetIdx = selIdx >= 0 ? selIdx : recipe.layers.length - 1;
      const selLayer = recipe.layers[targetIdx];
      if (selLayer.kind === 'effect' && selLayer.effectId === id) {
        set({ activeTab: keepTab, pendingLayer: null });
        return 'selected';
      }

      const replaced = createEffectLayer(
        id,
        {},
        {
          id: selLayer.id,
          enabled: selLayer.enabled,
          opacity: selLayer.opacity,
          blendMode: selLayer.blendMode,
          mask: { ...selLayer.mask },
        }
      );
      const layers = [...recipe.layers];
      layers[targetIdx] = replaced;
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers },
        selectedLayerId: replaced.id,
        pendingLayer: null,
        activeTab: keepTab,
      });
      return 'replaced';
    },

    selectFilmFromDock: (stockId) => {
      const { recipe, studioMode, selectedLayerId, addLayerArmed, soloLayerId, activeTab, pendingLayer } = get();

      if (stockId === 'none') {
        if (studioMode === 'single') {
          if (recipe.layers.length === 0) return 'cleared';
          set({
            ...pushHistory(recipe),
            recipe: { ...recipe, layers: [] },
            selectedLayerId: null,
            soloLayerId: null,
            addLayerArmed: false,
            pendingLayer: null,
          });
          return 'cleared';
        }
        if (pendingLayer) {
          set({ pendingLayer: null });
          return 'cleared';
        }
        // In Layer Mode: remove selected film layer (or topmost film layer) cleanly without wiping effects
        const sel = recipe.layers.find((l) => l.id === selectedLayerId);
        const target =
          sel?.kind === 'film'
            ? sel
            : [...recipe.layers].reverse().find((l) => l.kind === 'film');
        if (target) {
          const layers = recipe.layers.filter((l) => l.id !== target.id);
          set({
            ...pushHistory(recipe),
            recipe: { ...recipe, layers },
            selectedLayerId: syncSelected(layers, selectedLayerId === target.id ? null : selectedLayerId),
            soloLayerId: soloLayerId === target.id ? null : soloLayerId,
            pendingLayer: null,
          });
        }
        return 'cleared';
      }

      if (studioMode === 'single') {
        const cur = recipe.layers[0];
        if (recipe.layers.length === 1 && cur?.kind === 'film' && cur.film?.stock === stockId) {
          set({ activeTab: 'adjust', pendingLayer: null });
          return 'selected';
        }
        const nextLayer = createFilmLayer(stockId);
        set({
          ...pushHistory(recipe),
          recipe: { ...recipe, layers: [nextLayer] },
          selectedLayerId: nextLayer.id,
          soloLayerId: null,
          addLayerArmed: false,
          pendingLayer: null,
          activeTab: 'adjust',
        });
        return 'replaced';
      }

      const shouldStage = addLayerArmed || recipe.layers.length === 0;
      const keepTab = activeTab === 'layers' ? 'layers' : 'adjust';
      if (shouldStage) {
        if (recipe.layers.length >= MAX_LAYERS) return 'limit';
        if (pendingLayer?.kind === 'film' && pendingLayer.film?.stock === stockId) {
          set({ pendingLayer: null });
          return 'cleared';
        }
        const preview = createFilmLayer(stockId);
        set({
          addLayerArmed: true,
          pendingLayer: preview,
          soloLayerId: null,
        });
        return 'preview';
      }

      const selIdx = recipe.layers.findIndex((l) => l.id === selectedLayerId);
      const targetIdx = selIdx >= 0 ? selIdx : recipe.layers.length - 1;
      const selLayer = recipe.layers[targetIdx];
      if (selLayer.kind === 'film' && selLayer.film?.stock === stockId) {
        set({ activeTab: keepTab, pendingLayer: null });
        return 'selected';
      }

      const replaced = createFilmLayer(
        stockId,
        {},
        {
          id: selLayer.id,
          enabled: selLayer.enabled,
          opacity: selLayer.opacity,
          blendMode: selLayer.blendMode,
          mask: { ...selLayer.mask },
        }
      );
      const layers = [...recipe.layers];
      layers[targetIdx] = replaced;
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers },
        selectedLayerId: replaced.id,
        pendingLayer: null,
        activeTab: keepTab,
      });
      return 'replaced';
    },

    confirmPendingLayer: () => {
      const { recipe, pendingLayer, activeTab } = get();
      if (!pendingLayer) return 'empty';
      if (recipe.layers.length >= MAX_LAYERS) return 'limit';
      const keepTab = activeTab === 'layers' ? 'layers' : 'adjust';
      set({
        ...pushHistory(recipe),
        studioMode: 'layers',
        addLayerArmed: true,
        pendingLayer: null,
        recipe: { ...recipe, layers: [...recipe.layers, pendingLayer] },
        selectedLayerId: pendingLayer.id,
        soloLayerId: null,
        activeTab: keepTab,
      });
      return 'added';
    },

    clearPendingLayer: () => set({ pendingLayer: null }),

    clearLayers: () => {
      const { recipe, studioMode } = get();
      if (recipe.layers.length === 0) {
        set({ addLayerArmed: studioMode === 'layers', soloLayerId: null, pendingLayer: null });
        return;
      }
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers: [] },
        selectedLayerId: null,
        soloLayerId: null,
        addLayerArmed: studioMode === 'layers',
        pendingLayer: null,
      });
    },

    // Selecting a layer to inspect/adjust its sliders MUST NOT silently disable "+ Empilhar"!
    selectLayer: (id) => set({ selectedLayerId: id }),

    changeFilmLayerStock: (layerId, stockId) => {
      if (stockId === 'none') return;
      const { recipe } = get();
      const idx = recipe.layers.findIndex((l) => l.id === layerId);
      if (idx < 0) return;
      const cur = recipe.layers[idx];
      if (cur.kind === 'film' && cur.film?.stock === stockId) return;
      const updated = createFilmLayer(
        stockId,
        {},
        {
          id: cur.id,
          enabled: cur.enabled,
          opacity: cur.opacity,
          blendMode: cur.blendMode,
          mask: { ...cur.mask },
        }
      );
      const layers = [...recipe.layers];
      layers[idx] = updated;
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers },
        selectedLayerId: updated.id,
      });
    },

    toggleLayerEnabled: (id) => {
      const { recipe } = get();
      set({
        ...pushHistory(recipe),
        recipe: {
          ...recipe,
          layers: recipe.layers.map((l) => (l.id === id ? { ...l, enabled: !l.enabled } : l)),
        },
      });
    },

    toggleSoloLayer: (id) =>
      set((s) => ({ soloLayerId: s.soloLayerId === id ? null : id })),

    moveLayer: (id, dir) => {
      const { recipe } = get();
      const idx = recipe.layers.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const target = dir === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= recipe.layers.length) return;
      const layers = [...recipe.layers];
      const [item] = layers.splice(idx, 1);
      layers.splice(target, 0, item);
      set({ ...pushHistory(recipe), recipe: { ...recipe, layers } });
    },

    duplicateLayer: (id) => {
      const { recipe } = get();
      if (recipe.layers.length >= MAX_LAYERS) return false;
      const idx = recipe.layers.findIndex((l) => l.id === id);
      if (idx < 0) return false;
      const src = recipe.layers[idx];
      const copy: EffectLayer = {
        ...src,
        id: genLayerId(src.kind),
        mask: { ...src.mask },
        effectParams: src.effectParams ? { ...src.effectParams } : undefined,
        film: src.film ? { ...src.film } : undefined,
      };
      const layers = [...recipe.layers];
      layers.splice(idx + 1, 0, copy);
      set({
        ...pushHistory(recipe),
        studioMode: 'layers',
        addLayerArmed: true,
        soloLayerId: null,
        recipe: { ...recipe, layers },
        selectedLayerId: copy.id,
      });
      return true;
    },

    removeLayer: (id) => {
      const { recipe, selectedLayerId, soloLayerId, studioMode } = get();
      const layers = recipe.layers.filter((l) => l.id !== id);
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers },
        selectedLayerId: syncSelected(layers, selectedLayerId === id ? null : selectedLayerId),
        soloLayerId: soloLayerId === id ? null : soloLayerId,
        addLayerArmed: studioMode === 'layers',
        pendingLayer: null,
      });
    },

    removeLayersByLutId: (lutId) => {
      const { recipe, selectedLayerId, soloLayerId } = get();
      const removedIds = new Set(
        recipe.layers.filter((l) => l.kind === 'lut' && l.lutId === lutId).map((l) => l.id)
      );
      if (removedIds.size === 0) return;
      const layers = recipe.layers.filter((l) => !removedIds.has(l.id));
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers },
        selectedLayerId: syncSelected(
          layers,
          selectedLayerId && removedIds.has(selectedLayerId) ? null : selectedLayerId
        ),
        soloLayerId: soloLayerId && removedIds.has(soloLayerId) ? null : soloLayerId,
      });
    },

    addLutLayer: (lutId, lutName, preserveStack = true) => {
      const { recipe, studioMode } = get();
      const layer = createLutLayer(lutId, lutName);
      if (studioMode === 'single' && !preserveStack) {
        set({
          ...pushHistory(recipe),
          recipe: { ...recipe, layers: [layer] },
          selectedLayerId: layer.id,
          soloLayerId: null,
          addLayerArmed: false,
          activeTab: 'adjust',
        });
        return true;
      }
      if (recipe.layers.length >= MAX_LAYERS) return false;
      const nextLayers = [...recipe.layers, layer];
      const nextMode = nextLayers.length > 1 ? 'layers' : studioMode;
      set({
        ...pushHistory(recipe),
        studioMode: nextMode,
        addLayerArmed: nextMode === 'layers',
        recipe: { ...recipe, layers: nextLayers },
        selectedLayerId: layer.id,
        soloLayerId: null,
        activeTab: 'adjust',
      });
      return true;
    },

    updateLayer: (id, patch, withSnapshot = false) => {
      const { recipe } = get();
      set({
        ...(withSnapshot ? pushHistory(recipe) : {}),
        recipe: {
          ...recipe,
          layers: recipe.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
        },
      });
    },

    updateLayerParam: (id, key, value) =>
      set((s) => ({
        recipe: {
          ...s.recipe,
          layers: s.recipe.layers.map((l) =>
            l.id === id
              ? { ...l, effectParams: { ...(l.effectParams ?? {}), [key]: value } }
              : l
          ),
        },
      })),

    updateLayerFilm: (id, patch) =>
      set((s) => ({
        recipe: {
          ...s.recipe,
          layers: s.recipe.layers.map((l) =>
            l.id === id && l.film ? { ...l, film: { ...l.film, ...patch } } : l
          ),
        },
      })),

    updateLayerMask: (id, patch) =>
      set((s) => ({
        recipe: {
          ...s.recipe,
          layers: s.recipe.layers.map((l) =>
            l.id === id ? { ...l, mask: { ...l.mask, ...patch } } : l
          ),
        },
      })),

    resetLayerParams: (id) => {
      const { recipe } = get();
      set({
        ...pushHistory(recipe),
        recipe: {
          ...recipe,
          layers: recipe.layers.map((l) => {
            if (l.id !== id) return l;
            if (l.kind === 'effect' && l.effectId) {
              return {
                ...l,
                opacity: 1,
                blendMode: 'normal',
                effectParams: getDefaultParamsForEffect(l.effectId),
              };
            }
            if (l.kind === 'film' && l.film) {
              return {
                ...l,
                opacity: 1,
                blendMode: 'normal',
                film: createFilmLayerParams(l.film.stock),
              };
            }
            return { ...l, opacity: 1, blendMode: 'normal' };
          }),
        },
      });
    },

    resetLayerMask: (id) => {
      const { recipe } = get();
      set({
        ...pushHistory(recipe),
        recipe: {
          ...recipe,
          layers: recipe.layers.map((l) =>
            l.id === id ? { ...l, mask: { ...DEFAULT_MASK } } : l
          ),
        },
      });
    },

    updatePre: (patch) =>
      set((s) => ({ recipe: { ...s.recipe, pre: { ...s.recipe.pre, ...patch } } })),

    updatePost: (patch) =>
      set((s) => ({ recipe: { ...s.recipe, post: { ...s.recipe.post, ...patch } } })),

    updateCrop: (patch) =>
      set((s) => ({ recipe: { ...s.recipe, crop: { ...s.recipe.crop, ...patch } } })),

    resetPre: () =>
      set((s) => ({ ...pushHistory(s.recipe), recipe: { ...s.recipe, pre: { ...DEFAULT_PRE } } })),

    resetPost: () =>
      set((s) => ({ ...pushHistory(s.recipe), recipe: { ...s.recipe, post: { ...DEFAULT_POST } } })),

    resetCrop: () =>
      set((s) => ({ ...pushHistory(s.recipe), recipe: { ...s.recipe, crop: { ...DEFAULT_CROP } } })),

    resetAll: () => {
      const { recipe: prev, studioMode } = get();
      set({
        ...pushHistory(prev),
        recipe: createDefaultRecipe(),
        selectedLayerId: null,
        soloLayerId: null,
        addLayerArmed: studioMode === 'layers',
        pendingLayer: null,
      });
    },

    randomizeCreative: () => {
      const { recipe: prev, studioMode } = get();
      const fxDef = EFFECTS[Math.floor(Math.random() * EFFECTS.length)];
      const params = getDefaultParamsForEffect(fxDef.id);
      for (const p of fxDef.params) {
        if (p.type === 'slider' && p.randomRange) {
          const [lo, hi] = p.randomRange;
          const step = p.step ?? 0.01;
          const val = lo + Math.random() * (hi - lo);
          const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
          params[p.key] = Number((Math.round(val / step) * step).toFixed(decimals));
        } else if (p.type === 'select' && p.options && p.options.length > 0) {
          const pool =
            fxDef.id === 'dithering' && p.key === 'algorithm'
              ? p.options.filter((o) => o.value !== 'floyd' && o.value !== 'atkinson')
              : p.options;
          params[p.key] = pool[Math.floor(Math.random() * pool.length)].value;
        }
      }

      const layers: EffectLayer[] = [];
      const filmChoices = FILM_STOCKS.filter((f) => f.id !== 'none' && f.id !== 'split-tone');
      if (Math.random() < 0.65) {
        const pickedFilm = filmChoices[Math.floor(Math.random() * filmChoices.length)];
        layers.push(createFilmLayer(pickedFilm.id, {}, { opacity: 0.8 }));
      }
      const fxLayer = createEffectLayer(fxDef.id, params);
      layers.push(fxLayer);

      const nextPost = { ...DEFAULT_POST };
      if (Math.random() < 0.45) {
        nextPost.grainEnabled = true;
        nextPost.grainIntensity = Number((0.14 + Math.random() * 0.2).toFixed(2));
      }
      if (Math.random() < 0.3) {
        nextPost.bloomEnabled = true;
        nextPost.bloomIntensity = Number((0.3 + Math.random() * 0.4).toFixed(2));
      }

      const nextMode = layers.length > 1 ? 'layers' : studioMode;
      set({
        ...pushHistory(prev),
        // Never silently downgrade 'layers' back to 'single'
        studioMode: nextMode,
        recipe: {
          version: 2,
          layers,
          pre: { ...prev.pre },
          post: nextPost,
          crop: { ...prev.crop },
        },
        selectedLayerId: fxLayer.id,
        soloLayerId: null,
        addLayerArmed: nextMode === 'layers',
        pendingLayer: null,
        activeTab: 'adjust',
      });
    },

    applyRecipe: (incoming) => {
      const { recipe: prev, studioMode } = get();
      const normalized = cloneRecipe(normalizeRecipe(incoming));
      const lastLayer = normalized.layers[normalized.layers.length - 1] ?? null;
      const nextMode = normalized.layers.length > 1 ? 'layers' : studioMode;
      set({
        ...pushHistory(prev),
        studioMode: nextMode,
        recipe: normalized,
        selectedLayerId: lastLayer?.id ?? null,
        soloLayerId: null,
        addLayerArmed: nextMode === 'layers',
        pendingLayer: null,
      });
    },

    hydrateRecipe: (incoming) => {
      const normalized = cloneRecipe(normalizeRecipe(incoming));
      const lastLayer = normalized.layers[normalized.layers.length - 1] ?? null;
      const nextMode = normalized.layers.length > 1 ? 'layers' : get().studioMode;
      set({
        recipe: normalized,
        past: [],
        future: [],
        studioMode: nextMode,
        selectedLayerId: lastLayer?.id ?? null,
        soloLayerId: null,
        addLayerArmed: nextMode === 'layers',
        pendingLayer: null,
      });
    },

    saveCustomPreset: (name) => {
      const trimmed = name.trim();
      if (!trimmed) return false;
      const recipe = cloneRecipe(get().recipe);
      const enabled = recipe.layers.filter((l) => l.enabled);
      const tag =
        enabled.length > 1
          ? `Camadas · ${enabled.length}×`
          : enabled.length === 1
            ? getLayerDisplayName(enabled[0])
            : 'Custom';
      const uid =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const newPreset: SavedPreset = {
        id: `user-${uid}`,
        name: trimmed.slice(0, 80),
        tag,
        builtIn: false,
        recipe,
      };
      const updated = [newPreset, ...get().customPresets].slice(0, MAX_CUSTOM_PRESETS);
      const persisted = persistCustomPresets(updated);
      set({ customPresets: updated });
      return persisted;
    },

    deleteCustomPreset: (id) => {
      const updated = get().customPresets.filter((p) => p.id !== id);
      persistCustomPresets(updated);
      set({ customPresets: updated });
    },

    importPresetsJson: (json) => {
      if (json.length > 2 * 1024 * 1024) return 0;
      const parsed = JSON.parse(json);
      const list = (Array.isArray(parsed) ? parsed : [parsed]).slice(0, 50);
      const valid: SavedPreset[] = [];
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!item || typeof item !== 'object' || typeof item.name !== 'string' || !item.recipe) {
          continue;
        }
        const safeName = item.name.trim().slice(0, 80);
        if (!safeName) continue;
        valid.push({
          id: `import-${Date.now()}-${i}`,
          name: safeName,
          tag: typeof item.tag === 'string' ? item.tag.trim().slice(0, 32) || 'Importado' : 'Importado',
          builtIn: false,
          recipe: normalizeRecipe(item.recipe),
        });
      }
      if (valid.length === 0) return 0;
      const updated = [...valid, ...get().customPresets].slice(0, 100);
      persistCustomPresets(updated);
      set({ customPresets: updated });
      return valid.length;
    },
  };
});

export function getSelectedLayer(
  layers: EffectLayer[],
  selectedLayerId: string | null
): EffectLayer | null {
  if (layers.length === 0) return null;
  if (!selectedLayerId) return layers[layers.length - 1];
  return layers.find((l) => l.id === selectedLayerId) ?? layers[layers.length - 1];
}

export function hasNonDefaultPre(pre: PreAdjustments): boolean {
  return (Object.keys(DEFAULT_PRE) as (keyof PreAdjustments)[]).some((k) => pre[k] !== DEFAULT_PRE[k]);
}

export function hasActivePost(post: PostSettings): boolean {
  return (
    post.halationEnabled ||
    post.bloomEnabled ||
    post.chromaticEnabled ||
    post.grainEnabled ||
    post.scanlinesEnabled ||
    post.vignetteEnabled
  );
}

export function hasNonDefaultCrop(crop: CropSettings): boolean {
  return (Object.keys(DEFAULT_CROP) as (keyof CropSettings)[]).some((k) => crop[k] !== DEFAULT_CROP[k]);
}
