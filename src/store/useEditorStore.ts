import { create } from 'zustand';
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

const CUSTOM_PRESETS_KEY = 'openpics_custom_presets_v1';
const MAX_HISTORY = 45;
export const MAX_LAYERS = 8;

function loadCustomPresets(): SavedPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.name === 'string' && p.recipe)
      .map((p) => ({ ...p, recipe: normalizeRecipe(p.recipe) }));
  } catch {
    return [];
  }
}

function persistCustomPresets(presets: SavedPreset[]): void {
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore quota errors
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

  activeCategory: EffectCategory;
  activeTab: PanelTab;
  mobileSheetOpen: boolean;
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
  setActiveTab: (tab: PanelTab) => void;
  setMobileSheetOpen: (open: boolean) => void;
  setComparingHold: (active: boolean) => void;
  toggleSplitCompare: () => void;
  toggleSplitAxis: () => void;
  setSplitComparePos: (pos: number) => void;
  toggleHistogram: () => void;
  setExportModalOpen: (open: boolean) => void;
  setPresetModalOpen: (open: boolean) => void;
  updateExportOptions: (patch: Partial<ExportOptions>) => void;

  // Dock selection (100% consistent & symmetric!)
  selectEffectFromDock: (id: EffectId) => boolean;
  selectFilmFromDock: (stockId: FilmStockId) => boolean;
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
  saveCustomPreset: (name: string) => void;
  deleteCustomPreset: (id: string) => void;
  importPresetsJson: (json: string) => number;
}

const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: 'image/png',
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

    activeCategory: 'all',
    activeTab: 'adjust',
    mobileSheetOpen: false,
    isComparingHold: false,
    splitCompareEnabled: false,
    splitComparePos: 0.5,
    splitAxis: 0,
    showHistogram: false,
    exportModalOpen: false,
    presetModalOpen: false,
    exportOptions: DEFAULT_EXPORT_OPTIONS,

    commitSnapshot: () => set(pushHistory(get().recipe)),

    undo: () => {
      const { past, future, recipe, selectedLayerId, studioMode } = get();
      if (past.length === 0) return;
      const previous = cloneRecipe(past[past.length - 1]);
      set({
        recipe: previous,
        past: past.slice(0, -1),
        future: [cloneRecipe(recipe), ...future].slice(0, MAX_HISTORY),
        // Invariant: NEVER leave 2+ layers in 'single' mode!
        studioMode: previous.layers.length > 1 ? 'layers' : studioMode,
        selectedLayerId: syncSelected(previous.layers, selectedLayerId),
        soloLayerId: null,
        addLayerArmed: false,
      });
    },

    redo: () => {
      const { past, future, recipe, selectedLayerId, studioMode } = get();
      if (future.length === 0) return;
      const next = cloneRecipe(future[0]);
      set({
        recipe: next,
        past: [...past, cloneRecipe(recipe)].slice(-MAX_HISTORY),
        future: future.slice(1),
        studioMode: next.layers.length > 1 ? 'layers' : studioMode,
        selectedLayerId: syncSelected(next.layers, selectedLayerId),
        soloLayerId: null,
        addLayerArmed: false,
      });
    },

    setStudioMode: (mode) => {
      const state = get();
      if (mode === state.studioMode) return;
      if (mode === 'layers') {
        // Auto-arm "+ Nova camada" when entering Camadas with 1 existing layer so browsing
        // filters immediately builds Layer 2 instead of overwriting Layer 1!
        set({
          studioMode: 'layers',
          activeTab: 'layers',
          addLayerArmed: state.recipe.layers.length === 1,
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
          recipe: { ...recipe, layers: nextLayers },
          selectedLayerId: keep?.id ?? null,
          activeTab: state.activeTab === 'layers' ? 'adjust' : state.activeTab,
        });
      }
    },

    setAddLayerArmed: (addLayerArmed) => set({ addLayerArmed }),
    setActiveCategory: (activeCategory) => set({ activeCategory }),
    setActiveTab: (activeTab) => set({ activeTab }),
    setMobileSheetOpen: (mobileSheetOpen) => set({ mobileSheetOpen }),
    setComparingHold: (isComparingHold) => set({ isComparingHold }),
    toggleSplitCompare: () => set((s) => ({ splitCompareEnabled: !s.splitCompareEnabled })),
    toggleSplitAxis: () => set((s) => ({ splitAxis: s.splitAxis === 0 ? 1 : 0 })),
    setSplitComparePos: (splitComparePos) =>
      set({ splitComparePos: Math.min(0.98, Math.max(0.02, splitComparePos)) }),
    toggleHistogram: () => set((s) => ({ showHistogram: !s.showHistogram })),
    setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),
    setPresetModalOpen: (presetModalOpen) => set({ presetModalOpen }),
    updateExportOptions: (patch) =>
      set((s) => ({ exportOptions: { ...s.exportOptions, ...patch } })),

    selectEffectFromDock: (id) => {
      const { recipe, studioMode, selectedLayerId, addLayerArmed } = get();

      if (studioMode === 'single') {
        const cur = recipe.layers[0];
        if (recipe.layers.length === 1 && cur?.kind === 'effect' && cur.effectId === id) {
          set({ activeTab: 'adjust' });
          return true;
        }
        const nextLayer = createEffectLayer(id);
        set({
          ...pushHistory(recipe),
          recipe: { ...recipe, layers: [nextLayer] },
          selectedLayerId: nextLayer.id,
          soloLayerId: null,
          addLayerArmed: false,
          activeTab: 'adjust',
        });
        return true;
      }

      // Layer Mode: 100% consistent — append ONLY when armed or stack empty; otherwise replace selected layer!
      const shouldAppend = addLayerArmed || recipe.layers.length === 0;
      if (shouldAppend) {
        if (recipe.layers.length >= MAX_LAYERS) return false;
        const added = createEffectLayer(id);
        set({
          ...pushHistory(recipe),
          addLayerArmed: false,
          recipe: { ...recipe, layers: [...recipe.layers, added] },
          selectedLayerId: added.id,
          soloLayerId: null,
          activeTab: 'adjust',
        });
        return true;
      }

      const selIdx = recipe.layers.findIndex((l) => l.id === selectedLayerId);
      const targetIdx = selIdx >= 0 ? selIdx : recipe.layers.length - 1;
      const selLayer = recipe.layers[targetIdx];
      if (selLayer.kind === 'effect' && selLayer.effectId === id) {
        set({ activeTab: 'adjust' });
        return true;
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
        activeTab: 'adjust',
      });
      return true;
    },

    selectFilmFromDock: (stockId) => {
      const { recipe, studioMode, selectedLayerId, addLayerArmed, soloLayerId } = get();

      if (stockId === 'none') {
        if (studioMode === 'single') {
          if (recipe.layers.length === 0) return true;
          set({
            ...pushHistory(recipe),
            recipe: { ...recipe, layers: [] },
            selectedLayerId: null,
            soloLayerId: null,
            addLayerArmed: false,
          });
          return true;
        }
        // In Layer Mode: cancel addLayerArmed or remove only selected film layer (clearing solo!)
        if (addLayerArmed) {
          set({ addLayerArmed: false });
          return true;
        }
        const sel = recipe.layers.find((l) => l.id === selectedLayerId);
        if (sel?.kind === 'film') {
          const layers = recipe.layers.filter((l) => l.id !== sel.id);
          set({
            ...pushHistory(recipe),
            recipe: { ...recipe, layers },
            selectedLayerId: syncSelected(layers, null),
            soloLayerId: soloLayerId === sel.id ? null : soloLayerId,
          });
        }
        return true;
      }

      if (studioMode === 'single') {
        const cur = recipe.layers[0];
        if (recipe.layers.length === 1 && cur?.kind === 'film' && cur.film?.stock === stockId) {
          set({ activeTab: 'adjust' });
          return true;
        }
        const nextLayer = createFilmLayer(stockId);
        set({
          ...pushHistory(recipe),
          recipe: { ...recipe, layers: [nextLayer] },
          selectedLayerId: nextLayer.id,
          soloLayerId: null,
          addLayerArmed: false,
          activeTab: 'adjust',
        });
        return true;
      }

      const shouldAppend = addLayerArmed || recipe.layers.length === 0;
      if (shouldAppend) {
        if (recipe.layers.length >= MAX_LAYERS) return false;
        const added = createFilmLayer(stockId);
        set({
          ...pushHistory(recipe),
          addLayerArmed: false,
          recipe: { ...recipe, layers: [...recipe.layers, added] },
          selectedLayerId: added.id,
          soloLayerId: null,
          activeTab: 'adjust',
        });
        return true;
      }

      const selIdx = recipe.layers.findIndex((l) => l.id === selectedLayerId);
      const targetIdx = selIdx >= 0 ? selIdx : recipe.layers.length - 1;
      const selLayer = recipe.layers[targetIdx];
      if (selLayer.kind === 'film' && selLayer.film?.stock === stockId) {
        set({ activeTab: 'adjust' });
        return true;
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
        activeTab: 'adjust',
      });
      return true;
    },

    clearLayers: () => {
      const { recipe } = get();
      if (recipe.layers.length === 0) {
        set({ addLayerArmed: false, soloLayerId: null });
        return;
      }
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers: [] },
        selectedLayerId: null,
        soloLayerId: null,
        addLayerArmed: false,
      });
    },

    selectLayer: (id) => set({ selectedLayerId: id, addLayerArmed: false }),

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
        addLayerArmed: false,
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
        addLayerArmed: false,
        soloLayerId: null,
        recipe: { ...recipe, layers },
        selectedLayerId: copy.id,
      });
      return true;
    },

    removeLayer: (id) => {
      const { recipe, selectedLayerId, soloLayerId } = get();
      const layers = recipe.layers.filter((l) => l.id !== id);
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers },
        selectedLayerId: syncSelected(layers, selectedLayerId === id ? null : selectedLayerId),
        soloLayerId: soloLayerId === id ? null : soloLayerId,
        addLayerArmed: false,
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
      set({
        ...pushHistory(recipe),
        studioMode: nextLayers.length > 1 ? 'layers' : studioMode,
        addLayerArmed: false,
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
      const prev = get().recipe;
      set({
        ...pushHistory(prev),
        recipe: createDefaultRecipe(),
        selectedLayerId: null,
        soloLayerId: null,
        addLayerArmed: false,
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
          params[p.key] = Math.round(val / step) * step;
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

      set({
        ...pushHistory(prev),
        // Never silently downgrade 'layers' back to 'single'
        studioMode: layers.length > 1 ? 'layers' : studioMode,
        recipe: {
          version: 2,
          layers,
          pre: { ...prev.pre },
          post: nextPost,
          crop: { ...prev.crop },
        },
        selectedLayerId: fxLayer.id,
        soloLayerId: null,
        addLayerArmed: false,
        activeTab: 'adjust',
      });
    },

    applyRecipe: (incoming) => {
      const { recipe: prev, studioMode } = get();
      const normalized = cloneRecipe(normalizeRecipe(incoming));
      const lastLayer = normalized.layers[normalized.layers.length - 1] ?? null;
      set({
        ...pushHistory(prev),
        studioMode: normalized.layers.length > 1 ? 'layers' : studioMode,
        recipe: normalized,
        selectedLayerId: lastLayer?.id ?? null,
        soloLayerId: null,
        addLayerArmed: false,
      });
    },

    saveCustomPreset: (name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const recipe = cloneRecipe(get().recipe);
      const enabled = recipe.layers.filter((l) => l.enabled);
      const tag =
        enabled.length > 1
          ? `Camadas · ${enabled.length}×`
          : enabled.length === 1
            ? getLayerDisplayName(enabled[0])
            : 'Custom';
      const newPreset: SavedPreset = {
        id: `user-${Date.now()}`,
        name: trimmed,
        tag,
        builtIn: false,
        recipe,
      };
      const updated = [newPreset, ...get().customPresets];
      persistCustomPresets(updated);
      set({ customPresets: updated });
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
