import { create } from 'zustand';
import { photoDateToParams, type PhotoDate } from '../engine/photoDate';
import { PICKABLE_FILMS } from '../effects/filmStocks';
import {
  hasNonDefaultHsl,
  hasNonDefaultToneCurve,
  isIdentityCurveChannel,
  sanitizeCurvePoints,
} from '../effects/controlSchemas';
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
  PICKABLE_EFFECTS,
  genLayerId,
  getDefaultParamsForEffect,
  getLayerDisplayName,
} from '../effects/registry';
import type {
  CropSettings,
  EditorRecipe,
  EffectId,
  EffectLayer,
  ExportOptions,
  FilmLayerParams,
  FilmStockId,
  HslAdjustments,
  HslChannelAdjustment,
  HslChannelId,
  MaskSettings,
  PostSettings,
  PreAdjustments,
  SavedPreset,
  ToneCurveChannel,
  ToneCurvePoint,
  ToneCurveSettings,
} from '../types/editor';
import { normalizeRecipe } from './recipeCodec';

/** The five editor sections (bottom tab bar on mobile, sidebar tabs on desktop). */
export type EditorTab = 'looks' | 'texture' | 'crop' | 'layers';

const CUSTOM_PRESETS_KEY = 'openpics_custom_presets_v1';
const EXPORT_FORMAT_KEY = 'openpics_export_format_v1';
const FAVORITE_FILMS_KEY = 'openpics_favorite_films_v1';
const MAX_HISTORY = 45;
const MAX_CUSTOM_PRESETS = 100;
export const MAX_LAYERS = 8;

// Retired films drop out of favourites: they are no longer in any picker.
const VALID_FAVORITE_FILM_IDS = new Set<string>(PICKABLE_FILMS.map((s) => s.id));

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

function loadInitialExportFormat(): ExportOptions['format'] {
  try {
    const saved = localStorage.getItem(EXPORT_FORMAT_KEY);
    if (saved === 'image/png' || saved === 'image/jpeg' || saved === 'image/webp') {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'image/jpeg';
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
        name: p.name.trim().slice(0, 80) || 'Meu estilo',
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

export type LookResult = 'applied' | 'added' | 'same' | 'removed' | 'limit';

interface EditorState {
  recipe: EditorRecipe;
  past: EditorRecipe[];
  future: EditorRecipe[];
  customPresets: SavedPreset[];

  selectedLayerId: string | null;
  soloLayerId: string | null;
  /**
   * Explicit, visible "add a layer" state: while true, the next look the user picks becomes a NEW
   * layer on top. Otherwise picking a look always replaces the look of the selected layer.
   */
  addingLayer: boolean;

  favoriteFilms: FilmStockId[];
  editorTab: EditorTab;
  lastTabViaKeyboard: boolean;
  maskEditingActive: boolean;
  lastTransitionTs: number;
  isComparingHold: boolean;
  splitCompareEnabled: boolean;
  splitComparePos: number;
  splitAxis: 0 | 1;
  showHistogram: boolean;
  exportModalOpen: boolean;
  presetModalOpen: boolean;
  exportOptions: ExportOptions;
  /** Day the open photo was taken (EXIF, else file date): the date stamp effect starts on it. */
  photoDate: PhotoDate | null;
  setPhotoDate: (date: PhotoDate | null) => void;

  // History (one snapshot per gesture / discrete action)
  commitSnapshot: () => void;
  beginGesture: () => void;
  endGesture: () => void;
  undo: () => void;
  redo: () => void;

  // UI
  setAddingLayer: (adding: boolean) => void;
  toggleFavoriteFilm: (stockId: FilmStockId) => void;
  setEditorTab: (tab: EditorTab, viaKeyboard?: boolean) => void;
  setMaskEditingActive: (active: boolean) => void;
  setComparingHold: (active: boolean) => void;
  toggleSplitCompare: () => void;
  toggleSplitAxis: () => void;
  setSplitComparePos: (pos: number) => void;
  toggleHistogram: () => void;
  setExportModalOpen: (open: boolean) => void;
  setPresetModalOpen: (open: boolean) => void;
  updateExportOptions: (patch: Partial<ExportOptions>) => void;

  // Looks: one tap = one predictable result (apply to the selected layer, or add when addingLayer)
  applyFilmLook: (stockId: FilmStockId) => LookResult;
  applyEffectLook: (id: EffectId) => LookResult;
  applyLutLook: (lutId: string, lutName: string) => LookResult;
  /** "Original": removes the selected layer's look (the layer itself). */
  removeSelectedLook: () => LookResult;
  clearLayers: () => void;

  // Layer stack operations
  selectLayer: (id: string | null) => void;
  toggleLayerEnabled: (id: string) => void;
  toggleSoloLayer: (id: string) => void;
  moveLayer: (id: string, dir: 'up' | 'down') => void;
  /** Drag to reorder: moves the layer to `toIndex` (bottom = 0) as one undo step. */
  reorderLayer: (id: string, toIndex: number) => void;
  renameLayer: (id: string, name: string) => void;
  duplicateLayer: (id: string) => boolean;
  removeLayer: (id: string) => void;
  removeLayersByLutId: (lutId: string) => void;
  /** Imported LUTs always land as a new layer on top. */
  addLutLayer: (lutId: string, lutName: string) => boolean;
  updateLayer: (id: string, patch: Partial<EffectLayer>, withSnapshot?: boolean) => void;
  updateLayerParam: (id: string, key: string, value: number | string | boolean) => void;
  updateLayerFilm: (id: string, patch: Partial<FilmLayerParams>) => void;
  updateLayerMask: (id: string, patch: Partial<MaskSettings>) => void;
  resetLayerParams: (id: string) => void;
  resetLayerMask: (id: string) => void;

  // Global Pre / Post / Crop / Pro Color
  updatePre: (patch: Partial<PreAdjustments>) => void;
  setHslChannel: (channel: HslChannelId, patch: Partial<HslChannelAdjustment>) => void;
  resetHsl: () => void;
  setToneCurve: (channel: ToneCurveChannel, points: ToneCurvePoint[]) => void;
  resetToneCurve: () => void;
  updatePost: (patch: Partial<PostSettings>) => void;
  updateCrop: (patch: Partial<CropSettings>) => void;
  resetPre: () => void;
  resetPost: () => void;
  /** Acabamento's "Tirar tudo": quick adjustments (and any hidden legacy ones) + finishing, one undo step. */
  resetFinish: () => void;
  resetCrop: () => void;
  resetAll: () => void;

  // Clipboard & A/B Snapshots
  copiedRecipe: EditorRecipe | null;
  copyRecipe: () => void;
  pasteRecipe: () => boolean;
  snapshotA: EditorRecipe | null;
  snapshotB: EditorRecipe | null;
  activeSnapshot: 'A' | 'B' | null;
  saveSnapshot: (slot: 'A' | 'B') => void;
  loadSnapshot: (slot: 'A' | 'B') => boolean;
  /**
   * One-button A/B: the first tap keeps the current edit as A and goes on editing B; each next
   * tap saves the version on screen and shows the other one. Returns the version now shown.
   */
  toggleAB: () => 'A' | 'B';
  clearSnapshots: () => void;
  stageZoom: number;
  setStageZoom: (zoom: number) => void;

  randomizeCreative: () => void;
  applyRecipe: (recipe: EditorRecipe) => void;
  /** Restores a saved session recipe as the starting point (no undo step back to the default). */
  hydrateRecipe: (recipe: EditorRecipe) => void;
  /** Starts a newly opened photo from "Original" (no looks), without an undo step. */
  startFresh: () => void;
  saveCustomPreset: (name: string) => boolean;
  deleteCustomPreset: (id: string) => void;
  restoreCustomPreset: (preset: SavedPreset) => void;
  importPresetsJson: (json: string) => number;
}

function createDefaultExportOptions(): ExportOptions {
  return {
    format: loadInitialExportFormat(),
    quality: 0.95,
    scaleMode: '1x',
    customWidth: 2400,
    borderEnabled: false,
    frameStyle: 'paper',
    borderColor: '#f4f1ea',
    borderRatio: 'auto',
    borderPadding: 0.06,
    borderCaption: true,
    customCaption: '',
    captionFont: 'mono',
    captionSize: 'medium',
    exifMode: 'strip-gps',
  };
}

/** The sample photo opens with a look so the app shows what it does; user photos open as "Original". */
const INITIAL_RECIPE: EditorRecipe = createDefaultRecipe();
const INITIAL_RECIPE_JSON = JSON.stringify(INITIAL_RECIPE);

/** True while the recipe is still the empty recipe the app boots with. */
export function isUntouchedDemoRecipe(recipe: EditorRecipe): boolean {
  return JSON.stringify(recipe) === INITIAL_RECIPE_JSON;
}

type LookSpec =
  | { kind: 'film'; stock: FilmStockId }
  | { kind: 'effect'; id: EffectId }
  | { kind: 'lut'; lutId: string; lutName: string };

function layerMatchesLook(layer: EffectLayer, look: LookSpec): boolean {
  if (look.kind === 'film') return layer.kind === 'film' && layer.film?.stock === look.stock;
  if (look.kind === 'effect') return layer.kind === 'effect' && layer.effectId === look.id;
  return layer.kind === 'lut' && layer.lutId === look.lutId;
}

/** The date stamp shows the day the photo was taken, not a fixed sample date. */
export function stampPhotoDate(layers: EffectLayer[], date: PhotoDate | null): EffectLayer[] {
  if (!date) return layers;
  return layers.map((l) =>
    l.kind === 'effect' && l.effectId === 'quartz-date'
      ? { ...l, effectParams: { ...l.effectParams, ...photoDateToParams(date) } }
      : l
  );
}

function createLayerForLook(look: LookSpec, keep?: Partial<EffectLayer>, date?: PhotoDate | null): EffectLayer {
  if (look.kind === 'film') return createFilmLayer(look.stock, {}, keep);
  if (look.kind === 'effect') {
    return createEffectLayer(look.id, look.id === 'quartz-date' && date ? photoDateToParams(date) : {}, keep);
  }
  const l = createLutLayer(look.lutId, look.lutName);
  return keep ? { ...l, ...keep } : l;
}

export const useEditorStore = create<EditorState>((set, get) => {
  const pushHistory = (prev: EditorRecipe) => ({
    past: [...get().past, cloneRecipe(prev)].slice(-MAX_HISTORY),
    future: [] as EditorRecipe[],
  });

  const syncSelected = (layers: EffectLayer[], preferredId: string | null) => {
    if (preferredId && layers.some((l) => l.id === preferredId)) return preferredId;
    return layers.length > 0 ? layers[layers.length - 1].id : null;
  };

  const applyLook = (look: LookSpec): LookResult => {
    const { recipe, selectedLayerId, addingLayer } = get();

    if (addingLayer || recipe.layers.length === 0) {
      if (recipe.layers.length >= MAX_LAYERS) return 'limit';
      const layer = createLayerForLook(look, undefined, get().photoDate);
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers: [...recipe.layers, layer] },
        selectedLayerId: layer.id,
        soloLayerId: null,
        addingLayer: false,
      });
      return 'added';
    }

    const found = recipe.layers.findIndex((l) => l.id === selectedLayerId);
    const idx = found >= 0 ? found : recipe.layers.length - 1;
    const target = recipe.layers[idx];
    if (layerMatchesLook(target, look)) return 'same';

    // Keep the layer's identity, intensity, blend and mask: only the look changes.
    const replaced = createLayerForLook(look, {
      id: target.id,
      enabled: target.enabled,
      opacity: target.opacity,
      blendMode: target.blendMode,
      mask: { ...target.mask },
    }, get().photoDate);
    const layers = [...recipe.layers];
    layers[idx] = replaced;
    set({
      ...pushHistory(recipe),
      recipe: { ...recipe, layers },
      selectedLayerId: replaced.id,
    });
    return 'applied';
  };

  let gestureActive = false;

  return {
    recipe: cloneRecipe(INITIAL_RECIPE),
    past: [],
    future: [],
    customPresets: loadCustomPresets(),

    selectedLayerId: null,
    soloLayerId: null,
    addingLayer: false,

    favoriteFilms: loadFavoriteFilms(),
    photoDate: null,
    setPhotoDate: (photoDate) => set({ photoDate }),
    editorTab: 'looks',
    lastTabViaKeyboard: false,
    maskEditingActive: false,
    lastTransitionTs: 0,
    isComparingHold: false,
    splitCompareEnabled: false,
    splitComparePos: 0.5,
    splitAxis: 0,
    showHistogram: false,
    exportModalOpen: false,
    presetModalOpen: false,
    exportOptions: createDefaultExportOptions(),
    copiedRecipe: null,
    snapshotA: null,
    snapshotB: null,
    activeSnapshot: null,
    stageZoom: 1,

    commitSnapshot: () => set(pushHistory(get().recipe)),
    beginGesture: () => {
      if (gestureActive) return;
      gestureActive = true;
      set(pushHistory(get().recipe));
    },
    endGesture: () => {
      gestureActive = false;
    },

    undo: () => {
      const { past, future, recipe, selectedLayerId } = get();
      if (past.length === 0) return;
      const previous = cloneRecipe(past[past.length - 1]);
      set({
        recipe: previous,
        past: past.slice(0, -1),
        future: [cloneRecipe(recipe), ...future].slice(0, MAX_HISTORY),
        selectedLayerId: syncSelected(previous.layers, selectedLayerId),
        soloLayerId: null,
        addingLayer: false,
      });
    },

    redo: () => {
      const { past, future, recipe, selectedLayerId } = get();
      if (future.length === 0) return;
      const next = cloneRecipe(future[0]);
      set({
        recipe: next,
        past: [...past, cloneRecipe(recipe)].slice(-MAX_HISTORY),
        future: future.slice(1),
        selectedLayerId: syncSelected(next.layers, selectedLayerId),
        soloLayerId: null,
        addingLayer: false,
      });
    },

    setAddingLayer: (addingLayer) => {
      if (addingLayer && get().recipe.layers.length >= MAX_LAYERS) return;
      set({ addingLayer });
    },
    toggleFavoriteFilm: (stockId) => {
      if (stockId === 'none' || !VALID_FAVORITE_FILM_IDS.has(stockId)) return;
      const prev = get().favoriteFilms;
      const next = prev.includes(stockId) ? prev.filter((id) => id !== stockId) : [stockId, ...prev];
      persistFavoriteFilms(next);
      set({ favoriteFilms: next });
    },
    setEditorTab: (editorTab, viaKeyboard = false) =>
      set((s) => ({
        editorTab,
        lastTabViaKeyboard: viaKeyboard,
        maskEditingActive: editorTab === 'layers' ? s.maskEditingActive : false,
        addingLayer: editorTab === 'looks' ? s.addingLayer : false,
      })),
    setMaskEditingActive: (maskEditingActive) => set({ maskEditingActive }),
    setComparingHold: (isComparingHold) => set({ isComparingHold }),
    toggleSplitCompare: () => set((s) => ({ splitCompareEnabled: !s.splitCompareEnabled })),
    toggleSplitAxis: () => set((s) => ({ splitAxis: s.splitAxis === 0 ? 1 : 0 })),
    setSplitComparePos: (splitComparePos) =>
      set({ splitComparePos: Math.min(0.98, Math.max(0.02, splitComparePos)) }),
    toggleHistogram: () => set((s) => ({ showHistogram: !s.showHistogram })),
    setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),
    setPresetModalOpen: (presetModalOpen) => set({ presetModalOpen }),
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

    applyFilmLook: (stockId) =>
      stockId === 'none' ? get().removeSelectedLook() : applyLook({ kind: 'film', stock: stockId }),
    applyEffectLook: (id) => applyLook({ kind: 'effect', id }),
    applyLutLook: (lutId, lutName) => applyLook({ kind: 'lut', lutId, lutName }),

    removeSelectedLook: () => {
      const { recipe, selectedLayerId, addingLayer } = get();
      if (addingLayer) {
        set({ addingLayer: false });
        return 'same';
      }
      if (recipe.layers.length === 0) return 'same';
      const target =
        recipe.layers.find((l) => l.id === selectedLayerId) ?? recipe.layers[recipe.layers.length - 1];
      get().removeLayer(target.id);
      return 'removed';
    },

    clearLayers: () => {
      const { recipe } = get();
      if (recipe.layers.length === 0) return;
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers: [] },
        selectedLayerId: null,
        soloLayerId: null,
        addingLayer: false,
      });
    },

    selectLayer: (id) => set({ selectedLayerId: id, addingLayer: false }),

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

    toggleSoloLayer: (id) => set((s) => ({ soloLayerId: s.soloLayerId === id ? null : id })),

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

    reorderLayer: (id, toIndex) => {
      const { recipe } = get();
      const idx = recipe.layers.findIndex((l) => l.id === id);
      const target = Math.max(0, Math.min(recipe.layers.length - 1, toIndex));
      if (idx < 0 || target === idx) return;
      const layers = [...recipe.layers];
      const [item] = layers.splice(idx, 1);
      layers.splice(target, 0, item);
      set({ ...pushHistory(recipe), recipe: { ...recipe, layers } });
    },

    renameLayer: (id, name) => {
      const { recipe } = get();
      const clean = name.trim().slice(0, 40);
      const layer = recipe.layers.find((l) => l.id === id);
      if (!layer || (layer.name ?? '') === clean) return;
      set({
        ...pushHistory(recipe),
        recipe: {
          ...recipe,
          layers: recipe.layers.map((l) => (l.id === id ? { ...l, name: clean || undefined } : l)),
        },
      });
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

    addLutLayer: (lutId, lutName) => {
      const { recipe } = get();
      if (recipe.layers.length >= MAX_LAYERS) return false;
      const layer = createLutLayer(lutId, lutName);
      set({
        ...pushHistory(recipe),
        recipe: { ...recipe, layers: [...recipe.layers, layer] },
        selectedLayerId: layer.id,
        soloLayerId: null,
        addingLayer: false,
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
            l.id === id ? { ...l, effectParams: { ...(l.effectParams ?? {}), [key]: value } } : l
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
          layers: s.recipe.layers.map((l) => (l.id === id ? { ...l, mask: { ...l.mask, ...patch } } : l)),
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
              return { ...l, opacity: 1, blendMode: 'normal', effectParams: getDefaultParamsForEffect(l.effectId) };
            }
            if (l.kind === 'film' && l.film) {
              return { ...l, opacity: 1, blendMode: 'normal', film: createFilmLayerParams(l.film.stock) };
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
          layers: recipe.layers.map((l) => (l.id === id ? { ...l, mask: { ...DEFAULT_MASK } } : l)),
        },
      });
    },

    updatePre: (patch) => set((s) => ({ recipe: { ...s.recipe, pre: { ...s.recipe.pre, ...patch } } })),
    setHslChannel: (channel, patch) =>
      set((s) => {
        const currMap: HslAdjustments = { ...(s.recipe.pre.hsl ?? {}) };
        const prevCh: HslChannelAdjustment = currMap[channel] ?? { hue: 0, saturation: 0, luminance: 0 };
        const nextCh: HslChannelAdjustment = { ...prevCh, ...patch };
        if (Math.abs(nextCh.hue) <= 0.5 && Math.abs(nextCh.saturation) <= 0.5 && Math.abs(nextCh.luminance) <= 0.5) {
          delete currMap[channel];
        } else {
          currMap[channel] = nextCh;
        }
        const nextPre: PreAdjustments = { ...s.recipe.pre };
        if (hasNonDefaultHsl(currMap)) {
          nextPre.hsl = currMap;
        } else {
          delete nextPre.hsl;
        }
        return { recipe: { ...s.recipe, pre: nextPre } };
      }),
    resetHsl: () =>
      set((s) => {
        const nextPre: PreAdjustments = { ...s.recipe.pre };
        delete nextPre.hsl;
        return { ...pushHistory(s.recipe), recipe: { ...s.recipe, pre: nextPre } };
      }),
    setToneCurve: (channel, points) =>
      set((s) => {
        const cleanPts = sanitizeCurvePoints(points);
        const nextCurve: ToneCurveSettings = { ...(s.recipe.pre.toneCurve ?? {}) };
        if (isIdentityCurveChannel(cleanPts)) {
          delete nextCurve[channel];
        } else {
          nextCurve[channel] = cleanPts;
        }
        const nextPre: PreAdjustments = { ...s.recipe.pre };
        if (hasNonDefaultToneCurve(nextCurve)) {
          nextPre.toneCurve = nextCurve;
        } else {
          delete nextPre.toneCurve;
        }
        return { recipe: { ...s.recipe, pre: nextPre } };
      }),
    resetToneCurve: () =>
      set((s) => {
        const nextPre: PreAdjustments = { ...s.recipe.pre };
        delete nextPre.toneCurve;
        return { ...pushHistory(s.recipe), recipe: { ...s.recipe, pre: nextPre } };
      }),
    updatePost: (patch) => set((s) => ({ recipe: { ...s.recipe, post: { ...s.recipe.post, ...patch } } })),
    updateCrop: (patch) => set((s) => ({ recipe: { ...s.recipe, crop: { ...s.recipe.crop, ...patch } } })),

    copyRecipe: () => {
      set({ copiedRecipe: cloneRecipe(get().recipe) });
    },
    pasteRecipe: () => {
      const { copiedRecipe, recipe: prev } = get();
      if (!copiedRecipe) return false;
      const cloned = cloneRecipe(copiedRecipe);
      // Preserve destination framing while transferring look layers, adjustments, and texture.
      const next: EditorRecipe = {
        ...cloned,
        crop: { ...prev.crop },
      };
      const lastLayer = next.layers[next.layers.length - 1] ?? null;
      set({
        ...pushHistory(prev),
        recipe: next,
        selectedLayerId: lastLayer?.id ?? null,
        soloLayerId: null,
        addingLayer: false,
        lastTransitionTs: Date.now(),
      });
      return true;
    },

    saveSnapshot: (slot) => {
      const snap = cloneRecipe(get().recipe);
      if (slot === 'A') {
        set({ snapshotA: snap, activeSnapshot: 'A' });
      } else {
        set({ snapshotB: snap, activeSnapshot: 'B' });
      }
    },
    toggleAB: () => {
      const st = get();
      const current = cloneRecipe(st.recipe);
      if (!st.activeSnapshot || !st.snapshotA) {
        set({ snapshotA: current, snapshotB: null, activeSnapshot: 'B' });
        return 'B';
      }
      const other = st.activeSnapshot === 'A' ? 'B' : 'A';
      set(st.activeSnapshot === 'A' ? { snapshotA: current } : { snapshotB: current });
      const target = other === 'A' ? get().snapshotA : get().snapshotB;
      if (!target) {
        // B was never kept yet: it is the edit on screen right now.
        set({ activeSnapshot: other });
        return other;
      }
      get().loadSnapshot(other);
      return other;
    },
    clearSnapshots: () => set({ snapshotA: null, snapshotB: null, activeSnapshot: null }),
    loadSnapshot: (slot) => {
      const st = get();
      const target = slot === 'A' ? st.snapshotA : st.snapshotB;
      if (!target) return false;
      const next = cloneRecipe(target);
      const lastLayer = next.layers[next.layers.length - 1] ?? null;
      set({
        ...pushHistory(st.recipe),
        recipe: next,
        activeSnapshot: slot,
        selectedLayerId: lastLayer?.id ?? null,
        soloLayerId: null,
        addingLayer: false,
        lastTransitionTs: Date.now(),
      });
      return true;
    },

    setStageZoom: (stageZoom) => set({ stageZoom }),

    resetPre: () => set((s) => ({ ...pushHistory(s.recipe), recipe: { ...s.recipe, pre: { ...DEFAULT_PRE } } })),
    resetPost: () => set((s) => ({ ...pushHistory(s.recipe), recipe: { ...s.recipe, post: { ...DEFAULT_POST } } })),
    resetFinish: () =>
      set((s) => ({ ...pushHistory(s.recipe), recipe: { ...s.recipe, pre: { ...DEFAULT_PRE }, post: { ...DEFAULT_POST } } })),
    resetCrop: () => set((s) => ({ ...pushHistory(s.recipe), recipe: { ...s.recipe, crop: { ...DEFAULT_CROP } } })),

    resetAll: () => {
      const { recipe: prev } = get();
      set({
        ...pushHistory(prev),
        recipe: createDefaultRecipe(),
        selectedLayerId: null,
        soloLayerId: null,
        addingLayer: false,
        lastTransitionTs: Date.now(),
      });
    },

    randomizeCreative: () => {
      const { recipe: prev } = get();
      // Exclude heavy CPU passes from quick explore mixes so iOS stays responsive
      const gpuEffects = PICKABLE_EFFECTS.filter((e) => e.id !== 'pixel-sort' && e.id !== 'dithering');
      const fxPool = gpuEffects.length > 0 ? gpuEffects : PICKABLE_EFFECTS;
      const fxDef = fxPool[Math.floor(Math.random() * fxPool.length)];
      const params = getDefaultParamsForEffect(fxDef.id);
      for (const p of fxDef.params) {
        if (p.type === 'slider' && p.randomRange) {
          const [lo, hi] = p.randomRange;
          const step = p.step ?? 0.01;
          const val = lo + Math.random() * (hi - lo);
          const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
          params[p.key] = Number((Math.round(val / step) * step).toFixed(decimals));
        } else if (p.type === 'select' && p.options && p.options.length > 0) {
          params[p.key] = p.options[Math.floor(Math.random() * p.options.length)].value;
        }
      }

      const layers: EffectLayer[] = [];
      const filmChoices = PICKABLE_FILMS.filter((f) => f.id !== 'split-tone');
      const featuredChoices = filmChoices.filter((f) => f.featured);
      const filmPool = featuredChoices.length > 0 && Math.random() < 0.7 ? featuredChoices : filmChoices;
      const pickedFilm = filmPool[Math.floor(Math.random() * filmPool.length)];
      const filmLayer = createFilmLayer(
        pickedFilm.id,
        {},
        { opacity: Number((0.78 + Math.random() * 0.22).toFixed(2)) }
      );
      layers.push(filmLayer);

      // Pair the film with one controlled GPU effect (22–45%) using a radial or luma mask
      const includeFx = Math.random() < 0.8;
      let focusLayerId = filmLayer.id;
      if (includeFx) {
        const useRadial = Math.random() < 0.55;
        const fxMask: MaskSettings = useRadial
          ? {
              mode: 'radial',
              invert: false,
              centerX: Number((0.38 + Math.random() * 0.24).toFixed(2)),
              centerY: Number((0.38 + Math.random() * 0.24).toFixed(2)),
              radius: Number((0.36 + Math.random() * 0.22).toFixed(2)),
              angle: 90,
              feather: 0.45,
              lumaMin: 0.35,
              lumaMax: 0.9,
            }
          : {
              mode: 'luma',
              invert: false,
              centerX: 0.5,
              centerY: 0.5,
              radius: 0.45,
              angle: 90,
              feather: 0.35,
              lumaMin: Number((0.35 + Math.random() * 0.2).toFixed(2)),
              lumaMax: 0.96,
            };
        const fxLayer = createEffectLayer(fxDef.id, params, {
          opacity: Number((0.22 + Math.random() * 0.23).toFixed(2)),
          mask: fxMask,
        });
        layers.push(fxLayer);
        focusLayerId = fxLayer.id;
      }

      const nextPost = { ...DEFAULT_POST };
      if (Math.random() < 0.35) {
        nextPost.bloomEnabled = true;
        nextPost.bloomIntensity = Number((0.22 + Math.random() * 0.3).toFixed(2));
      }

      set({
        ...pushHistory(prev),
        recipe: { version: 2, layers, pre: { ...prev.pre }, post: nextPost, crop: { ...prev.crop } },
        selectedLayerId: focusLayerId,
        soloLayerId: null,
        addingLayer: false,
        lastTransitionTs: Date.now(),
      });
    },

    applyRecipe: (incoming) => {
      const { recipe: prev } = get();
      const normalized = cloneRecipe(normalizeRecipe(incoming));
      const lastLayer = normalized.layers[normalized.layers.length - 1] ?? null;
      set({
        ...pushHistory(prev),
        recipe: normalized,
        selectedLayerId: lastLayer?.id ?? null,
        soloLayerId: null,
        addingLayer: false,
      });
    },

    hydrateRecipe: (incoming) => {
      const normalized = cloneRecipe(normalizeRecipe(incoming));
      const lastLayer = normalized.layers[normalized.layers.length - 1] ?? null;
      set({
        recipe: normalized,
        past: [],
        future: [],
        selectedLayerId: lastLayer?.id ?? null,
        soloLayerId: null,
        addingLayer: false,
      });
    },

    startFresh: () =>
      set({
        recipe: createDefaultRecipe(),
        past: [],
        future: [],
        selectedLayerId: null,
        soloLayerId: null,
        addingLayer: false,
      }),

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

    restoreCustomPreset: (preset) => {
      const prev = get().customPresets;
      if (prev.some((p) => p.id === preset.id)) return;
      const updated = [preset, ...prev];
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
  const baseDirty = (Object.keys(DEFAULT_PRE) as (keyof PreAdjustments)[]).some((k) => pre[k] !== DEFAULT_PRE[k]);
  return baseDirty || hasNonDefaultHsl(pre.hsl) || hasNonDefaultToneCurve(pre.toneCurve);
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
