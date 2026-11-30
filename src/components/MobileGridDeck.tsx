import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Layers,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  SplitSquareHorizontal,
  Star,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  BLEND_MODE_LABELS,
  CROP_ASPECT_OPTIONS,
  CROP_BOUNDS,
  FILM_BOUNDS,
  getParamShortLabel,
  MASK_BOUNDS,
  MASK_MODE_LABELS,
  POST_BOUNDS,
  PRE_SLIDER_SPECS,
} from '../effects/controlSchemas';
import { FILM_STOCKS, getFilmStockById } from '../effects/filmStocks';
import {
  createFilmLayerParams,
  DEFAULT_MASK,
  DEFAULT_POST,
  DEFAULT_PRE,
  EFFECTS,
  getEffectById,
  getLayerDisplayName,
} from '../effects/registry';
import { computeCropGeometry } from '../engine/cropMath';
import type { StoredLutRecord } from '../engine/lutStorage';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import {
  getSelectedLayer,
  hasActivePost,
  hasNonDefaultCrop,
  hasNonDefaultPre,
  MAX_LAYERS,
  useEditorStore,
  type MobileDeckTab,
} from '../store/useEditorStore';
import type {
  BlendMode,
  EffectCategory,
  EffectId,
  FilmStockId,
  LoadedImageMeta,
  MaskSettings,
  PostSettings,
} from '../types/editor';
import { ColorRow, formatParamValue, SelectRow, TickDial, ToggleRow } from './SliderControl';
import { switchToSingleModeSafely } from '../store/modeGuards';
import { FilmCatalogModal } from './ui/FilmCatalogModal';

interface MobileGridDeckProps {
  thumbnails: ThumbnailMap;
  luts: StoredLutRecord[];
  imageMeta?: LoadedImageMeta | null;
  isLandscape?: boolean;
  onImportLutFile: (file: File) => void;
  onDeleteLut: (id: string) => void;
  onToast: (msg: string) => void;
}

type DialDomain = 'layer' | 'color' | 'post' | 'mask';
type PostGroupId = 'grain' | 'halation' | 'bloom' | 'chromatic' | 'vignette' | 'scanlines';

interface DialControlItem {
  id: string;
  code: string;
  label: string;
  chipVal: string;
  type: 'slider' | 'toggle' | 'select' | 'color';
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  onNumber?: (v: number) => void;
  checked?: boolean;
  onToggle?: (v: boolean) => void;
  selectValue?: string | number;
  options?: { value: string | number; label: string }[];
  onSelect?: (v: string) => void;
  colorValue?: string;
  onColor?: (hex: string) => void;
}

const CATEGORIES: { id: EffectCategory; label: string }[] = [
  { id: 'film', label: '35MM' },
  { id: 'all', label: 'Todos' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'retro', label: 'Retrô' },
  { id: 'geometry', label: 'Geo' },
  { id: 'tactile', label: 'Tátil' },
];

const POST_GROUPS: { id: PostGroupId; label: string; flag: keyof PostSettings }[] = [
  { id: 'grain', label: 'Grão', flag: 'grainEnabled' },
  { id: 'halation', label: 'Halo', flag: 'halationEnabled' },
  { id: 'bloom', label: 'Bloom', flag: 'bloomEnabled' },
  { id: 'chromatic', label: 'Cromát.', flag: 'chromaticEnabled' },
  { id: 'vignette', label: 'Vinheta', flag: 'vignetteEnabled' },
  { id: 'scanlines', label: 'CRT', flag: 'scanlinesEnabled' },
];

const BLEND_OPTIONS: { value: BlendMode; label: string }[] = (
  Object.keys(BLEND_MODE_LABELS) as BlendMode[]
).map((value) => ({ value, label: BLEND_MODE_LABELS[value] }));

export const MobileGridDeck = memo(function MobileGridDeck({
  thumbnails,
  luts,
  imageMeta,
  isLandscape = false,
  onImportLutFile,
  onDeleteLut,
  onToast,
}: MobileGridDeckProps) {
  const {
    recipe,
    pastLen,
    futureLen,
    studioMode,
    selectedLayerId,
    soloLayerId,
    addLayerArmed,
    pendingLayer,
    activeCategory,
    favoriteFilms,
    mobileDeckTab,
    splitCompareEnabled,
    showHistogram,
    undo,
    redo,
    setStudioMode,
    setAddLayerArmed,
    setActiveCategory,
    toggleFavoriteFilm,
    setMobileDeckTab,
    toggleSplitCompare,
    toggleHistogram,
    selectEffectFromDock,
    selectFilmFromDock,
    confirmPendingLayer,
    clearPendingLayer,
    selectLayer,
    toggleLayerEnabled,
    toggleSoloLayer,
    updateLayer,
    moveLayer,
    duplicateLayer,
    removeLayer,
    updateLayerParam,
    updateLayerFilm,
    resetLayerParams,
    updateLayerMask,
    resetLayerMask,
    addLutLayer,
    updatePre,
    updatePost,
    updateCrop,
    resetPre,
    resetPost,
    resetCrop,
    commitSnapshot,
  } = useEditorStore(
    useShallow((s) => ({
      recipe: s.recipe,
      pastLen: s.past.length,
      futureLen: s.future.length,
      studioMode: s.studioMode,
      selectedLayerId: s.selectedLayerId,
      soloLayerId: s.soloLayerId,
      addLayerArmed: s.addLayerArmed,
      pendingLayer: s.pendingLayer,
      activeCategory: s.activeCategory,
      favoriteFilms: s.favoriteFilms,
      mobileDeckTab: s.mobileDeckTab,
      splitCompareEnabled: s.splitCompareEnabled,
      showHistogram: s.showHistogram,
      undo: s.undo,
      redo: s.redo,
      setStudioMode: s.setStudioMode,
      setAddLayerArmed: s.setAddLayerArmed,
      setActiveCategory: s.setActiveCategory,
      toggleFavoriteFilm: s.toggleFavoriteFilm,
      setMobileDeckTab: s.setMobileDeckTab,
      toggleSplitCompare: s.toggleSplitCompare,
      toggleHistogram: s.toggleHistogram,
      selectEffectFromDock: s.selectEffectFromDock,
      selectFilmFromDock: s.selectFilmFromDock,
      confirmPendingLayer: s.confirmPendingLayer,
      clearPendingLayer: s.clearPendingLayer,
      selectLayer: s.selectLayer,
      toggleLayerEnabled: s.toggleLayerEnabled,
      toggleSoloLayer: s.toggleSoloLayer,
      updateLayer: s.updateLayer,
      moveLayer: s.moveLayer,
      duplicateLayer: s.duplicateLayer,
      removeLayer: s.removeLayer,
      updateLayerParam: s.updateLayerParam,
      updateLayerFilm: s.updateLayerFilm,
      resetLayerParams: s.resetLayerParams,
      updateLayerMask: s.updateLayerMask,
      resetLayerMask: s.resetLayerMask,
      addLutLayer: s.addLutLayer,
      updatePre: s.updatePre,
      updatePost: s.updatePost,
      updateCrop: s.updateCrop,
      resetPre: s.resetPre,
      resetPost: s.resetPost,
      resetCrop: s.resetCrop,
      commitSnapshot: s.commitSnapshot,
    }))
  );

  const [dialDomain, setDialDomain] = useState<DialDomain>('layer');
  const [postGroup, setPostGroup] = useState<PostGroupId>('grain');
  const [selectedControlId, setSelectedControlId] = useState<string>('');
  const [catalogOpen, setCatalogOpen] = useState(false);
  const lutInputRef = useRef<HTMLInputElement>(null);

  const selectedLayer = getSelectedLayer(recipe.layers, selectedLayerId);
  const selectedLayerIndex = selectedLayer
    ? recipe.layers.findIndex((l) => l.id === selectedLayer.id) + 1
    : 0;
  const activeEffectDef =
    selectedLayer?.kind === 'effect' && selectedLayer.effectId
      ? getEffectById(selectedLayer.effectId)
      : undefined;
  const activeFilmStock =
    selectedLayer?.kind === 'film' && selectedLayer.film && selectedLayer.film.stock !== 'none'
      ? getFilmStockById(selectedLayer.film.stock)
      : null;

  const favoriteFilmSet = useMemo(() => new Set<FilmStockId>(favoriteFilms), [favoriteFilms]);
  const atMaxLayers = recipe.layers.length >= MAX_LAYERS;

  const activeFilmIds = useMemo(
    () =>
      new Set(
        recipe.layers
          .filter((l) => l.enabled && l.kind === 'film' && l.film)
          .map((l) => l.film!.stock)
      ),
    [recipe.layers]
  );
  const activeEffectIds = useMemo(
    () =>
      new Set(
        recipe.layers
          .filter((l) => l.enabled && l.kind === 'effect' && l.effectId)
          .map((l) => l.effectId!)
      ),
    [recipe.layers]
  );

  // Curated quick film strip: Favorites + Featured (keeps mobile strip clean — full 68 in Catalog Modal!)
  const quickFilms = useMemo(() => {
    const picked: typeof FILM_STOCKS = [];
    const seen = new Set<FilmStockId>();
    if (activeFilmStock) {
      picked.push(activeFilmStock);
      seen.add(activeFilmStock.id);
    }
    for (const fid of favoriteFilms) {
      if (seen.has(fid)) continue;
      const st = getFilmStockById(fid);
      if (st.id !== 'none') {
        picked.push(st);
        seen.add(st.id);
      }
    }
    for (const st of FILM_STOCKS) {
      if (st.id === 'none' || !st.featured || seen.has(st.id)) continue;
      picked.push(st);
      seen.add(st.id);
    }
    return picked.slice(0, 14);
  }, [activeFilmStock, favoriteFilms]);

  const filteredEffects = useMemo(
    () =>
      activeCategory === 'all' || activeCategory === 'film'
        ? EFFECTS
        : EFFECTS.filter((e) => e.category === activeCategory),
    [activeCategory]
  );

  // Sync store activeTab with mobile dial domain so CanvasViewport shows Mask SVG / Crop grid properly
  const handleDeckTab = (tab: MobileDeckTab) => {
    setMobileDeckTab(tab);
    if (tab === 'dial') {
      useEditorStore
        .getState()
        .setActiveTab(
          dialDomain === 'mask'
            ? 'mask'
            : dialDomain === 'color'
              ? 'color'
              : dialDomain === 'post'
                ? 'post'
                : 'adjust'
        );
    }
  };

  const handleDialDomain = (domain: DialDomain) => {
    setDialDomain(domain);
    setSelectedControlId('');
    useEditorStore
      .getState()
      .setActiveTab(
        domain === 'mask'
          ? 'mask'
          : domain === 'color'
            ? 'color'
            : domain === 'post'
              ? 'post'
              : 'adjust'
      );
  };

  // Build schema-driven controls for 02 Ajuste
  const dialControls = useMemo<DialControlItem[]>(() => {
    if (dialDomain === 'layer') {
      if (!selectedLayer) return [];
      const items: DialControlItem[] = [
        {
          id: 'layer:opacity',
          code: 'MIX',
          label: 'Opacidade',
          chipVal: `${Math.round(selectedLayer.opacity * 100)}%`,
          type: 'slider',
          value: Math.round(selectedLayer.opacity * 100),
          min: 0,
          max: 100,
          step: 1,
          unit: '%',
          defaultValue: 100,
          onNumber: (v) => updateLayer(selectedLayer.id, { opacity: v / 100 }),
        },
        {
          id: 'layer:blend',
          code: 'MESCL.',
          label: 'Modo de Mesclagem',
          chipVal: BLEND_MODE_LABELS[selectedLayer.blendMode].slice(0, 6),
          type: 'select',
          selectValue: selectedLayer.blendMode,
          options: BLEND_OPTIONS,
          onSelect: (v) => updateLayer(selectedLayer.id, { blendMode: v as BlendMode }, true),
        },
      ];

      if (selectedLayer.kind === 'film' && selectedLayer.film) {
        const f = selectedLayer.film;
        const defs = createFilmLayerParams(f.stock);
        items.push(
          {
            id: 'film:warmth',
            code: 'CALOR',
            label: 'Calor / Balanço',
            chipVal: formatParamValue(f.warmth, 0.02, '', true),
            type: 'slider',
            value: f.warmth,
            ...FILM_BOUNDS.warmth,
            defaultValue: defs.warmth,
            onNumber: (v) => updateLayerFilm(selectedLayer.id, { warmth: v }),
          },
          {
            id: 'film:saturation',
            code: 'SAT.',
            label: 'Saturação de Emulsão',
            chipVal: formatParamValue(f.saturation, 0.02, '', true),
            type: 'slider',
            value: f.saturation,
            ...FILM_BOUNDS.saturation,
            defaultValue: defs.saturation,
            onNumber: (v) => updateLayerFilm(selectedLayer.id, { saturation: v }),
          },
          {
            id: 'film:contrast',
            code: 'CURVA',
            label: 'Curva S (Contraste)',
            chipVal: formatParamValue(f.contrast, 0.02, '', true),
            type: 'slider',
            value: f.contrast,
            ...FILM_BOUNDS.contrast,
            defaultValue: defs.contrast,
            onNumber: (v) => updateLayerFilm(selectedLayer.id, { contrast: v }),
          },
          {
            id: 'film:fade',
            code: 'FADE',
            label: 'Fade de Pretos',
            chipVal: formatParamValue(f.fade, 0.01),
            type: 'slider',
            value: f.fade,
            ...FILM_BOUNDS.fade,
            defaultValue: defs.fade,
            onNumber: (v) => updateLayerFilm(selectedLayer.id, { fade: v }),
          },
          {
            id: 'film:rolloff',
            code: 'LUZES',
            label: 'Highlight Roll-off',
            chipVal: formatParamValue(f.highlightRolloff, 0.02),
            type: 'slider',
            value: f.highlightRolloff,
            ...FILM_BOUNDS.highlightRolloff,
            defaultValue: defs.highlightRolloff,
            onNumber: (v) => updateLayerFilm(selectedLayer.id, { highlightRolloff: v }),
          },
          {
            id: 'film:halation',
            code: 'HALO',
            label: 'Halation da Película',
            chipVal: formatParamValue(f.halation, 0.02),
            type: 'slider',
            value: f.halation,
            ...FILM_BOUNDS.halation,
            defaultValue: defs.halation,
            onNumber: (v) => updateLayerFilm(selectedLayer.id, { halation: v }),
          }
        );

        if (activeFilmStock?.isDigicam) {
          items.push(
            {
              id: 'film:ccdSharp',
              code: 'CCD',
              label: 'Nitidez CCD',
              chipVal: formatParamValue(f.ccdSharpness, 0.02),
              type: 'slider',
              value: f.ccdSharpness,
              ...FILM_BOUNDS.ccdSharpness,
              defaultValue: defs.ccdSharpness,
              onNumber: (v) => updateLayerFilm(selectedLayer.id, { ccdSharpness: v }),
            },
            {
              id: 'film:ccdBloom',
              code: 'FLASH',
              label: 'Bloom CCD',
              chipVal: formatParamValue(f.ccdBloom, 0.02),
              type: 'slider',
              value: f.ccdBloom,
              ...FILM_BOUNDS.ccdBloom,
              defaultValue: defs.ccdBloom,
              onNumber: (v) => updateLayerFilm(selectedLayer.id, { ccdBloom: v }),
            }
          );
        }

        if (f.stock === 'split-tone') {
          items.push(
            {
              id: 'film:shHue',
              code: 'MAT.S',
              label: 'Matiz Sombras',
              chipVal: `${Math.round(f.shadowHue)}°`,
              type: 'slider',
              value: f.shadowHue,
              ...FILM_BOUNDS.shadowHue,
              unit: '°',
              defaultValue: defs.shadowHue,
              onNumber: (v) => updateLayerFilm(selectedLayer.id, { shadowHue: v }),
            },
            {
              id: 'film:shStr',
              code: 'FOR.S',
              label: 'Força Sombras',
              chipVal: formatParamValue(f.shadowStrength, 0.02),
              type: 'slider',
              value: f.shadowStrength,
              ...FILM_BOUNDS.shadowStrength,
              defaultValue: defs.shadowStrength,
              onNumber: (v) => updateLayerFilm(selectedLayer.id, { shadowStrength: v }),
            },
            {
              id: 'film:hiHue',
              code: 'MAT.L',
              label: 'Matiz Altas Luzes',
              chipVal: `${Math.round(f.highlightHue)}°`,
              type: 'slider',
              value: f.highlightHue,
              ...FILM_BOUNDS.highlightHue,
              unit: '°',
              defaultValue: defs.highlightHue,
              onNumber: (v) => updateLayerFilm(selectedLayer.id, { highlightHue: v }),
            },
            {
              id: 'film:hiStr',
              code: 'FOR.L',
              label: 'Força Altas Luzes',
              chipVal: formatParamValue(f.highlightStrength, 0.02),
              type: 'slider',
              value: f.highlightStrength,
              ...FILM_BOUNDS.highlightStrength,
              defaultValue: defs.highlightStrength,
              onNumber: (v) => updateLayerFilm(selectedLayer.id, { highlightStrength: v }),
            }
          );
        }
      } else if (selectedLayer.kind === 'effect' && activeEffectDef) {
        const params = selectedLayer.effectParams ?? {};
        for (const p of activeEffectDef.params) {
          if (p.visibleWhen && !p.visibleWhen(params)) continue;
          const rawVal = params[p.key] ?? p.defaultValue;
          const code = getParamShortLabel(p.key, p.shortLabel, p.label);

          if (p.type === 'slider') {
            const step = p.step ?? 0.01;
            const numVal = typeof rawVal === 'number' ? rawVal : Number(p.defaultValue);
            items.push({
              id: `fx:${p.key}`,
              code,
              label: p.label,
              chipVal: formatParamValue(numVal, step, p.unit ?? ''),
              type: 'slider',
              value: numVal,
              min: p.min ?? 0,
              max: p.max ?? 1,
              step,
              unit: p.unit ?? '',
              defaultValue: Number(p.defaultValue),
              onNumber: (v) => updateLayerParam(selectedLayer.id, p.key, v),
            });
          } else if (p.type === 'toggle') {
            const bVal = Boolean(rawVal);
            items.push({
              id: `fx:${p.key}`,
              code,
              label: p.label,
              chipVal: bVal ? 'ON' : 'OFF',
              type: 'toggle',
              checked: bVal,
              onToggle: (v) => {
                commitSnapshot();
                updateLayerParam(selectedLayer.id, p.key, v);
              },
            });
          } else if (p.type === 'select' && p.options) {
            const curOpt = p.options.find((o) => String(o.value) === String(rawVal));
            items.push({
              id: `fx:${p.key}`,
              code,
              label: p.label,
              chipVal: (curOpt?.label ?? String(rawVal)).slice(0, 6),
              type: 'select',
              selectValue: rawVal as string | number,
              options: p.options,
              onSelect: (v) => {
                commitSnapshot();
                const isNum = typeof p.defaultValue === 'number';
                updateLayerParam(selectedLayer.id, p.key, isNum ? Number(v) : v);
              },
            });
          } else if (p.type === 'color') {
            const hex = String(rawVal);
            items.push({
              id: `fx:${p.key}`,
              code,
              label: p.label,
              chipVal: hex.slice(0, 7),
              type: 'color',
              colorValue: hex,
              onColor: (c) => updateLayerParam(selectedLayer.id, p.key, c),
            });
          }
        }
      }
      return items;
    }

    if (dialDomain === 'color') {
      const pre = recipe.pre;
      const items: DialControlItem[] = PRE_SLIDER_SPECS.map((spec) => ({
        id: `pre:${spec.key}`,
        code: spec.shortLabel,
        label: spec.label,
        chipVal: formatParamValue(pre[spec.key], spec.step, spec.unit ?? '', Boolean(spec.bipolar)),
        type: 'slider',
        value: pre[spec.key],
        min: spec.min,
        max: spec.max,
        step: spec.step,
        unit: spec.unit ?? '',
        defaultValue: DEFAULT_PRE[spec.key],
        onNumber: (v) => updatePre({ [spec.key]: v }),
      }));
      items.push({
        id: 'pre:invert',
        code: 'NEG.',
        label: 'Inverter Negativo',
        chipVal: pre.invert ? 'ON' : 'OFF',
        type: 'toggle',
        checked: pre.invert,
        onToggle: (v) => {
          commitSnapshot();
          updatePre({ invert: v });
        },
      });
      return items;
    }

    if (dialDomain === 'post') {
      const post = recipe.post;
      if (postGroup === 'grain') {
        return [
          {
            id: 'post:grainOn',
            code: 'ON',
            label: 'Ativar Grão 35mm',
            chipVal: post.grainEnabled ? 'ON' : 'OFF',
            type: 'toggle',
            checked: post.grainEnabled,
            onToggle: (v) => {
              commitSnapshot();
              updatePost({ grainEnabled: v });
            },
          },
          {
            id: 'post:grainInt',
            code: 'FORÇA',
            label: 'Intensidade do Grão',
            chipVal: formatParamValue(post.grainIntensity, 0.01),
            type: 'slider',
            value: post.grainIntensity,
            ...POST_BOUNDS.grainIntensity,
            defaultValue: DEFAULT_POST.grainIntensity,
            onNumber: (v) => updatePost({ grainEnabled: true, grainIntensity: v }),
          },
          {
            id: 'post:grainSize',
            code: 'TAM.',
            label: 'Tamanho do Grão',
            chipVal: formatParamValue(post.grainSize, 0.05),
            type: 'slider',
            value: post.grainSize,
            ...POST_BOUNDS.grainSize,
            defaultValue: DEFAULT_POST.grainSize,
            onNumber: (v) => updatePost({ grainEnabled: true, grainSize: v }),
          },
          {
            id: 'post:grainCol',
            code: 'CROM.',
            label: 'Grão Cromático',
            chipVal: post.grainColor ? 'COR' : 'MONO',
            type: 'toggle',
            checked: post.grainColor,
            onToggle: (v) => {
              commitSnapshot();
              updatePost({ grainEnabled: true, grainColor: v });
            },
          },
        ];
      }
      if (postGroup === 'halation') {
        return [
          {
            id: 'post:halOn',
            code: 'ON',
            label: 'Ativar Halation Global',
            chipVal: post.halationEnabled ? 'ON' : 'OFF',
            type: 'toggle',
            checked: post.halationEnabled,
            onToggle: (v) => {
              commitSnapshot();
              updatePost({ halationEnabled: v });
            },
          },
          {
            id: 'post:halInt',
            code: 'FORÇA',
            label: 'Intensidade Halation',
            chipVal: formatParamValue(post.halationIntensity, 0.02),
            type: 'slider',
            value: post.halationIntensity,
            ...POST_BOUNDS.halationIntensity,
            defaultValue: DEFAULT_POST.halationIntensity,
            onNumber: (v) => updatePost({ halationEnabled: true, halationIntensity: v }),
          },
          {
            id: 'post:halThr',
            code: 'LIM.',
            label: 'Limiar de Luz',
            chipVal: formatParamValue(post.halationThreshold, 0.01),
            type: 'slider',
            value: post.halationThreshold,
            ...POST_BOUNDS.halationThreshold,
            defaultValue: DEFAULT_POST.halationThreshold,
            onNumber: (v) => updatePost({ halationEnabled: true, halationThreshold: v }),
          },
          {
            id: 'post:halRad',
            code: 'RAIO',
            label: 'Raio do Halo',
            chipVal: formatParamValue(post.halationRadius, 0.5, 'px'),
            type: 'slider',
            value: post.halationRadius,
            ...POST_BOUNDS.halationRadius,
            unit: 'px',
            defaultValue: DEFAULT_POST.halationRadius,
            onNumber: (v) => updatePost({ halationEnabled: true, halationRadius: v }),
          },
        ];
      }
      if (postGroup === 'bloom') {
        return [
          {
            id: 'post:blmOn',
            code: 'ON',
            label: 'Ativar Pro-Mist / Bloom',
            chipVal: post.bloomEnabled ? 'ON' : 'OFF',
            type: 'toggle',
            checked: post.bloomEnabled,
            onToggle: (v) => {
              commitSnapshot();
              updatePost({ bloomEnabled: v });
            },
          },
          {
            id: 'post:blmInt',
            code: 'FORÇA',
            label: 'Intensidade Bloom',
            chipVal: formatParamValue(post.bloomIntensity, 0.02),
            type: 'slider',
            value: post.bloomIntensity,
            ...POST_BOUNDS.bloomIntensity,
            defaultValue: DEFAULT_POST.bloomIntensity,
            onNumber: (v) => updatePost({ bloomEnabled: true, bloomIntensity: v }),
          },
          {
            id: 'post:blmThr',
            code: 'LIM.',
            label: 'Limiar Bloom',
            chipVal: formatParamValue(post.bloomThreshold, 0.01),
            type: 'slider',
            value: post.bloomThreshold,
            ...POST_BOUNDS.bloomThreshold,
            defaultValue: DEFAULT_POST.bloomThreshold,
            onNumber: (v) => updatePost({ bloomEnabled: true, bloomThreshold: v }),
          },
          {
            id: 'post:blmRad',
            code: 'RAIO',
            label: 'Raio Difusão',
            chipVal: formatParamValue(post.bloomRadius, 0.5, 'px'),
            type: 'slider',
            value: post.bloomRadius,
            ...POST_BOUNDS.bloomRadius,
            unit: 'px',
            defaultValue: DEFAULT_POST.bloomRadius,
            onNumber: (v) => updatePost({ bloomEnabled: true, bloomRadius: v }),
          },
        ];
      }
      if (postGroup === 'chromatic') {
        return [
          {
            id: 'post:chrOn',
            code: 'ON',
            label: 'Ativar Aberração Cromática',
            chipVal: post.chromaticEnabled ? 'ON' : 'OFF',
            type: 'toggle',
            checked: post.chromaticEnabled,
            onToggle: (v) => {
              commitSnapshot();
              updatePost({ chromaticEnabled: v });
            },
          },
          {
            id: 'post:chrOff',
            code: 'DESL.',
            label: 'Deslocamento RGB',
            chipVal: formatParamValue(post.chromaticOffset, 0.5, 'px'),
            type: 'slider',
            value: post.chromaticOffset,
            ...POST_BOUNDS.chromaticOffset,
            unit: 'px',
            defaultValue: DEFAULT_POST.chromaticOffset,
            onNumber: (v) => updatePost({ chromaticEnabled: true, chromaticOffset: v }),
          },
          {
            id: 'post:chrRad',
            code: 'MODO',
            label: 'Lente Radial',
            chipVal: post.chromaticRadial ? 'RAD.' : 'LIN.',
            type: 'toggle',
            checked: post.chromaticRadial,
            onToggle: (v) => {
              commitSnapshot();
              updatePost({ chromaticEnabled: true, chromaticRadial: v });
            },
          },
        ];
      }
      if (postGroup === 'vignette') {
        return [
          {
            id: 'post:vigOn',
            code: 'ON',
            label: 'Ativar Vinheta Óptica',
            chipVal: post.vignetteEnabled ? 'ON' : 'OFF',
            type: 'toggle',
            checked: post.vignetteEnabled,
            onToggle: (v) => {
              commitSnapshot();
              updatePost({ vignetteEnabled: v });
            },
          },
          {
            id: 'post:vigInt',
            code: 'FORÇA',
            label: 'Intensidade Vinheta',
            chipVal: formatParamValue(post.vignetteIntensity, 0.02),
            type: 'slider',
            value: post.vignetteIntensity,
            ...POST_BOUNDS.vignetteIntensity,
            defaultValue: DEFAULT_POST.vignetteIntensity,
            onNumber: (v) => updatePost({ vignetteEnabled: true, vignetteIntensity: v }),
          },
          {
            id: 'post:vigRad',
            code: 'RAIO',
            label: 'Abertura Vinheta',
            chipVal: formatParamValue(post.vignetteRadius, 0.02),
            type: 'slider',
            value: post.vignetteRadius,
            ...POST_BOUNDS.vignetteRadius,
            defaultValue: DEFAULT_POST.vignetteRadius,
            onNumber: (v) => updatePost({ vignetteEnabled: true, vignetteRadius: v }),
          },
        ];
      }
      return [
        {
          id: 'post:crtOn',
          code: 'ON',
          label: 'Ativar Scanlines & CRT',
          chipVal: post.scanlinesEnabled ? 'ON' : 'OFF',
          type: 'toggle',
          checked: post.scanlinesEnabled,
          onToggle: (v) => {
            commitSnapshot();
            updatePost({ scanlinesEnabled: v });
          },
        },
        {
          id: 'post:crtOp',
          code: 'LINHA',
          label: 'Opacidade Scanlines',
          chipVal: formatParamValue(post.scanlinesOpacity, 0.01),
          type: 'slider',
          value: post.scanlinesOpacity,
          ...POST_BOUNDS.scanlinesOpacity,
          defaultValue: DEFAULT_POST.scanlinesOpacity,
          onNumber: (v) => updatePost({ scanlinesEnabled: true, scanlinesOpacity: v }),
        },
        {
          id: 'post:crtSp',
          code: 'ESPAÇ',
          label: 'Espaçamento Linhas',
          chipVal: `${post.scanlinesSpacing}px`,
          type: 'slider',
          value: post.scanlinesSpacing,
          ...POST_BOUNDS.scanlinesSpacing,
          unit: 'px',
          defaultValue: DEFAULT_POST.scanlinesSpacing,
          onNumber: (v) => updatePost({ scanlinesEnabled: true, scanlinesSpacing: v }),
        },
        {
          id: 'post:crtCrv',
          code: 'CURV.',
          label: 'Curvatura de Tubo',
          chipVal: formatParamValue(post.crtCurve, 0.01),
          type: 'slider',
          value: post.crtCurve,
          ...POST_BOUNDS.crtCurve,
          defaultValue: DEFAULT_POST.crtCurve,
          onNumber: (v) => updatePost({ scanlinesEnabled: true, crtCurve: v }),
        },
      ];
    }

    // Mask domain
    if (!selectedLayer || selectedLayer.mask.mode === 'none') return [];
    const m = selectedLayer.mask;
    const maskItems: DialControlItem[] = [];
    if (m.mode === 'radial') {
      maskItems.push({
        id: 'mask:radius',
        code: 'RAIO',
        label: 'Raio da Máscara',
        chipVal: formatParamValue(m.radius, 0.01),
        type: 'slider',
        value: m.radius,
        ...MASK_BOUNDS.radius,
        defaultValue: DEFAULT_MASK.radius,
        onNumber: (v) => updateLayerMask(selectedLayer.id, { radius: v }),
      });
    }
    if (m.mode === 'linear') {
      maskItems.push({
        id: 'mask:angle',
        code: 'ÂNG.',
        label: 'Ângulo do Corte',
        chipVal: `${Math.round(m.angle)}°`,
        type: 'slider',
        value: m.angle,
        ...MASK_BOUNDS.angle,
        unit: '°',
        defaultValue: DEFAULT_MASK.angle,
        onNumber: (v) => updateLayerMask(selectedLayer.id, { angle: v }),
      });
    }
    if (m.mode === 'luma') {
      maskItems.push(
        {
          id: 'mask:lumaMin',
          code: 'MÍN.',
          label: 'Luminância Mínima',
          chipVal: formatParamValue(m.lumaMin, 0.01),
          type: 'slider',
          value: m.lumaMin,
          ...MASK_BOUNDS.lumaMin,
          defaultValue: DEFAULT_MASK.lumaMin,
          onNumber: (v) => updateLayerMask(selectedLayer.id, { lumaMin: v }),
        },
        {
          id: 'mask:lumaMax',
          code: 'MÁX.',
          label: 'Luminância Máxima',
          chipVal: formatParamValue(m.lumaMax, 0.01),
          type: 'slider',
          value: m.lumaMax,
          ...MASK_BOUNDS.lumaMax,
          defaultValue: DEFAULT_MASK.lumaMax,
          onNumber: (v) => updateLayerMask(selectedLayer.id, { lumaMax: v }),
        }
      );
    }
    maskItems.push(
      {
        id: 'mask:feather',
        code: 'SUAV.',
        label: 'Suavização (Feather)',
        chipVal: formatParamValue(m.feather, 0.01),
        type: 'slider',
        value: m.feather,
        ...MASK_BOUNDS.feather,
        defaultValue: DEFAULT_MASK.feather,
        onNumber: (v) => updateLayerMask(selectedLayer.id, { feather: v }),
      },
      {
        id: 'mask:invert',
        code: 'INV.',
        label: 'Inverter Máscara',
        chipVal: m.invert ? 'SIM' : 'NÃO',
        type: 'toggle',
        checked: m.invert,
        onToggle: (v) => {
          commitSnapshot();
          updateLayerMask(selectedLayer.id, { invert: v });
        },
      }
    );
    return maskItems;
  }, [
    activeEffectDef,
    activeFilmStock,
    commitSnapshot,
    dialDomain,
    postGroup,
    recipe.post,
    recipe.pre,
    selectedLayer,
    updateLayer,
    updateLayerFilm,
    updateLayerParam,
    updateLayerMask,
    updatePost,
    updatePre,
  ]);

  const activeControl = useMemo(() => {
    if (dialControls.length === 0) return null;
    return dialControls.find((c) => c.id === selectedControlId) ?? dialControls[0];
  }, [dialControls, selectedControlId]);

  useEffect(() => {
    if (activeControl && activeControl.id !== selectedControlId) {
      setSelectedControlId(activeControl.id);
    }
  }, [activeControl, selectedControlId]);

  const pendingLayerName = pendingLayer ? getLayerDisplayName(pendingLayer) : null;

  const handleConfirmPending = () => {
    if (!pendingLayer) {
      onToast('Toque em um filme ou efeito para testar antes de adicionar à pilha.');
      return;
    }
    const label = getLayerDisplayName(pendingLayer);
    const res = confirmPendingLayer();
    if (res === 'limit') {
      onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    } else if (res === 'added') {
      try {
        navigator.vibrate?.(12);
      } catch {
        // ignore
      }
      onToast(`${label} adicionado à pilha (${recipe.layers.length + 1}/${MAX_LAYERS}).`);
    }
  };

  const handlePickFilm = (stockId: FilmStockId) => {
    const res = selectFilmFromDock(stockId);
    setDialDomain('layer');
    setSelectedControlId('');
    if (res === 'limit') onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    else if (res === 'added') onToast(`Camada ${getFilmStockById(stockId).shortName} empilhada.`);
    else if (res === 'preview' && mobileDeckTab !== 'looks') handleDeckTab('looks');
  };

  const handlePickEffect = (id: EffectId) => {
    const res = selectEffectFromDock(id);
    setDialDomain('layer');
    setSelectedControlId('');
    if (res === 'limit') onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
    else if (res === 'added') onToast(`Efeito ${getEffectById(id)?.shortName ?? id} empilhado.`);
    else if (res === 'preview' && mobileDeckTab !== 'looks') handleDeckTab('looks');
  };

  const activeLookLabel = pendingLayerName
    ? `Prévia · ${pendingLayerName}`
    : selectedLayer
      ? getLayerDisplayName(selectedLayer)
      : 'Original';
  const isSelectedFilmFav = activeFilmStock ? favoriteFilmSet.has(activeFilmStock.id) : false;
  const preDirty = hasNonDefaultPre(recipe.pre);
  const postDirty = hasActivePost(recipe.post);
  const cropDirty = hasNonDefaultCrop(recipe.crop);
  const outDims = imageMeta ? computeCropGeometry(imageMeta.width, imageMeta.height, recipe.crop) : null;

  const navItems: { id: MobileDeckTab; label: string; dirty?: boolean }[] = [
    { id: 'looks', label: 'Looks', dirty: recipe.layers.some((l) => l.enabled) },
    { id: 'dial', label: 'Ajuste', dirty: preDirty || postDirty },
    { id: 'stack', label: 'Pilha', dirty: recipe.layers.length > 1 },
    { id: 'crop', label: 'Corte', dirty: cropDirty },
  ];

  const renderPanelContent = () => {
    if (mobileDeckTab === 'looks') {
      return (
        <div className="space-y-2 py-2">
          {/* Pinned Mode Pill + Scrollable Categories + Prominent Stack Confirm "+" Button */}
          <div className="flex items-center gap-1.5 px-3">
            <button
              type="button"
              onClick={() => {
                const next = studioMode === 'layers' ? 'single' : 'layers';
                if (next === 'single') {
                  if (!switchToSingleModeSafely()) return;
                } else {
                  setStudioMode(next);
                }
                onToast(
                  next === 'layers'
                    ? 'Modo Pilha: toque nos efeitos para testar e confirme no botão +.'
                    : 'Modo Simples ativo (1×).'
                );
              }}
              aria-label={studioMode === 'layers' ? 'Desativar modo pilha' : 'Ativar modo pilha'}
              className={`flex h-11 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-bold transition active:scale-95 ${
                studioMode === 'layers'
                  ? 'border-[var(--film-tone)] bg-[var(--film-soft)] text-[var(--film-tone)]'
                  : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>{studioMode === 'layers' ? `Pilha ${recipe.layers.length}` : '1×'}</span>
            </button>

            <div className="dock-scroll dock-fade-right flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
              {CATEGORIES.map((cat) => {
                const sel = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`h-11 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition active:scale-95 ${
                      sel
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {studioMode === 'layers' && (
              <div className="flex shrink-0 items-center gap-1">
                {pendingLayer && (
                  <button
                    type="button"
                    onClick={clearPendingLayer}
                    aria-label="Descartar prévia"
                    title="Descartar prévia"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)] transition hover:text-[var(--ink-1)] active:scale-95"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={atMaxLayers}
                  onClick={handleConfirmPending}
                  aria-label={
                    pendingLayerName
                      ? `Confirmar e adicionar ${pendingLayerName} à pilha`
                      : 'Adicionar prévia à pilha'
                  }
                  title={
                    pendingLayerName
                      ? `Adicionar ${pendingLayerName} à pilha`
                      : 'Toque em um look para testar e depois clique em + para adicionar'
                  }
                  className={`flex h-11 shrink-0 items-center justify-center gap-1 rounded-full font-bold transition active:scale-95 disabled:opacity-35 ${
                    pendingLayer
                      ? `${isLandscape ? 'w-11' : 'px-3.5'} bg-[var(--accent)] text-[var(--accent-ink)] ring-2 ring-[var(--accent)]/40 shadow-[0_0_18px_var(--accent-soft)]`
                      : 'w-11 border border-dashed border-[var(--accent-border)] bg-[var(--accent-soft)]/50 text-[var(--accent)]'
                  }`}
                >
                  <Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
                  {pendingLayer && !isLandscape && <span className="text-xs">Pilha</span>}
                </button>
              </div>
            )}
          </div>

          {/* 1 Clean Horizontal Card Strip: [⊞ 68] + Curated Films OR Category Effects */}
          <div
            className={
              isLandscape
                ? 'grid grid-cols-1 gap-2 px-3'
                : 'dock-scroll dock-fade-right flex items-stretch gap-2 overflow-x-auto px-3'
            }
          >
            {(activeCategory === 'film' || activeCategory === 'all') && (
              <button
                type="button"
                onClick={() => setCatalogOpen(true)}
                aria-label="Abrir catálogo completo com 68 películas 35mm"
                className="flex h-[54px] shrink-0 items-center gap-2 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 text-xs font-bold text-[var(--accent)] transition active:scale-95"
              >
                <Grid2x2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span className="font-mono-num">68</span>
              </button>
            )}

            {activeCategory === 'film'
              ? quickFilms.map((stock) => {
                  const active = activeFilmIds.has(stock.id);
                  const isPending = pendingLayer?.kind === 'film' && pendingLayer.film?.stock === stock.id;
                  const thumb = thumbnails[`film:${stock.id}`];
                  return (
                    <button
                      key={stock.id}
                      type="button"
                      onClick={() => handlePickFilm(stock.id)}
                      className={`flex h-[54px] shrink-0 items-center gap-2.5 rounded-2xl border pr-3.5 pl-1.5 text-left transition active:scale-95 ${
                        isPending
                          ? 'border-dashed border-[var(--accent)] bg-[var(--accent-soft)]'
                          : active
                            ? 'border-[var(--accent)] bg-white/[0.13]'
                            : 'border-[var(--border-subtle)] bg-[var(--pill-bg)]'
                      }`}
                    >
                      <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-0)]">
                        {thumb ? (
                          <img src={thumb} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <span
                            className="block h-full w-full"
                            style={{
                              background: `linear-gradient(135deg, ${stock.swatch[0]}, ${stock.swatch[1]} 65%, ${stock.swatch[2]})`,
                            }}
                          />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="max-w-[92px] truncate text-xs font-semibold text-[var(--ink-1)]">
                          {stock.shortName}
                        </div>
                        <div
                          className={`font-mono-num text-[11px] ${
                            isPending ? 'font-bold text-[var(--accent)]' : 'text-[var(--ink-3)]'
                          }`}
                        >
                          {isPending ? 'PRÉVIA' : favoriteFilmSet.has(stock.id) ? '★ 35MM' : '35MM'}
                        </div>
                      </div>
                    </button>
                  );
                })
              : (
                  <>
                    {activeCategory === 'all' &&
                      quickFilms.slice(0, 6).map((stock) => {
                        const active = activeFilmIds.has(stock.id);
                        const isPending = pendingLayer?.kind === 'film' && pendingLayer.film?.stock === stock.id;
                        const thumb = thumbnails[`film:${stock.id}`];
                        return (
                          <button
                            key={stock.id}
                            type="button"
                            onClick={() => handlePickFilm(stock.id)}
                            className={`flex h-[54px] shrink-0 items-center gap-2.5 rounded-2xl border pr-3.5 pl-1.5 text-left transition active:scale-95 ${
                              isPending
                                ? 'border-dashed border-[var(--accent)] bg-[var(--accent-soft)]'
                                : active
                                  ? 'border-[var(--accent)] bg-white/[0.13]'
                                  : 'border-[var(--border-subtle)] bg-[var(--pill-bg)]'
                            }`}
                          >
                            <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-0)]">
                              {thumb ? (
                                <img src={thumb} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <span
                                  className="block h-full w-full"
                                  style={{
                                    background: `linear-gradient(135deg, ${stock.swatch[0]}, ${stock.swatch[1]} 65%, ${stock.swatch[2]})`,
                                  }}
                                />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="max-w-[92px] truncate text-xs font-semibold text-[var(--ink-1)]">
                                {stock.shortName}
                              </div>
                              <div
                                className={`font-mono-num text-[11px] ${
                                  isPending ? 'font-bold text-[var(--accent)]' : 'text-[var(--film-tone)]'
                                }`}
                              >
                                {isPending ? 'PRÉVIA' : '35MM'}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    {filteredEffects.map((fx) => {
                      const active = activeEffectIds.has(fx.id);
                      const isPending = pendingLayer?.kind === 'effect' && pendingLayer.effectId === fx.id;
                      const thumb = thumbnails[`effect:${fx.id}`];
                      return (
                        <button
                          key={fx.id}
                          type="button"
                          onClick={() => handlePickEffect(fx.id)}
                          className={`flex h-[54px] shrink-0 items-center gap-2.5 rounded-2xl border pr-3.5 pl-1.5 text-left transition active:scale-95 ${
                            isPending
                              ? 'border-dashed border-[var(--accent)] bg-[var(--accent-soft)]'
                              : active
                                ? 'border-[var(--accent)] bg-white/[0.13]'
                                : 'border-[var(--border-subtle)] bg-[var(--pill-bg)]'
                          }`}
                        >
                          <span className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-2)]">
                            {thumb ? (
                              <img src={thumb} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <span className="flex h-full w-full items-center justify-center text-xs text-[var(--ink-3)]">
                                FX
                              </span>
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="max-w-[96px] truncate text-xs font-semibold text-[var(--ink-1)]">
                              {fx.shortName}
                            </div>
                            <div
                              className={`font-mono-num text-[11px] ${
                                isPending ? 'font-bold text-[var(--accent)]' : 'text-[var(--ink-3)]'
                              }`}
                            >
                              {isPending ? 'PRÉVIA' : fx.badge === 'CPU' ? 'CPU' : 'FX'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </>
                )}
          </div>
        </div>
      );
    }

    if (mobileDeckTab === 'dial') {
      return (
        <div className="space-y-1.5 py-2">
          {/* Domain Pills + Section Reset */}
          <div className="flex items-center justify-between gap-1.5 px-3">
            <div className="dock-scroll flex flex-1 items-center gap-1 overflow-x-auto">
              {(
                [
                  { id: 'layer', label: 'Camada' },
                  { id: 'color', label: 'Cor', dirty: preDirty },
                  { id: 'post', label: 'Acab.', dirty: postDirty },
                  {
                    id: 'mask',
                    label: 'Másc.',
                    dirty: Boolean(selectedLayer && selectedLayer.mask.mode !== 'none'),
                  },
                ] as { id: DialDomain; label: string; dirty?: boolean }[]
              ).map((d) => {
                const sel = dialDomain === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => handleDialDomain(d.id)}
                    className={`flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition active:scale-95 ${
                      sel
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)]'
                    }`}
                  >
                    <span>{d.label}</span>
                    {d.dirty && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                if (dialDomain === 'layer' && selectedLayer) resetLayerParams(selectedLayer.id);
                else if (dialDomain === 'color') resetPre();
                else if (dialDomain === 'post') resetPost();
                else if (selectedLayer) resetLayerMask(selectedLayer.id);
                onToast('Seção restaurada para o padrão.');
              }}
              aria-label="Resetar seção atual"
              className="kino-pill flex h-11 w-11 shrink-0 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)]"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          {/* Hidden Layer Warning Banner (prevents editing invisible layers blindly!) */}
          {dialDomain === 'layer' && selectedLayer && !selectedLayer.enabled && (
            <div className="mx-3 flex items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/12 px-3 py-1.5">
              <span className="text-xs font-semibold text-amber-200">
                Camada #{selectedLayerIndex} está oculta
              </span>
              <button
                type="button"
                onClick={() => toggleLayerEnabled(selectedLayer.id)}
                className="min-h-[36px] rounded-full bg-amber-400 px-3 text-xs font-bold text-black"
              >
                Mostrar
              </button>
            </div>
          )}

          {/* Post Sub-group Pills OR Mask Mode Pills */}
          {dialDomain === 'post' && (
            <div className="dock-scroll dock-fade-right flex items-center gap-1.5 overflow-x-auto px-3">
              {POST_GROUPS.map((g) => {
                const sel = postGroup === g.id;
                const enabled = Boolean(recipe.post[g.flag]);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setPostGroup(g.id);
                      setSelectedControlId('');
                    }}
                    className={`flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
                      sel
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)]'
                    }`}
                  >
                    <span>{g.label}</span>
                    {enabled && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />}
                  </button>
                );
              })}
            </div>
          )}

          {dialDomain === 'mask' && selectedLayer && (
            <div className="dock-scroll flex items-center gap-1.5 overflow-x-auto px-3">
              {(['none', 'radial', 'linear', 'luma'] as MaskSettings['mode'][]).map((mode) => {
                const sel = selectedLayer.mask.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      commitSnapshot();
                      updateLayerMask(selectedLayer.id, { mode });
                    }}
                    className={`h-10 shrink-0 rounded-full border px-3.5 text-xs font-semibold ${
                      sel
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)]'
                    }`}
                  >
                    {MASK_MODE_LABELS[mode]}
                  </button>
                );
              })}
            </div>
          )}

          {/* FIXED 100px CONTROL SLOT — ZERO LAYOUT SHIFT WHEN SWITCHING PARAMETERS! */}
          <div className="flex h-[100px] items-center justify-center">
            {activeControl ? (
              activeControl.type === 'slider' ? (
                <TickDial
                  code={activeControl.code}
                  label={activeControl.label}
                  value={activeControl.value ?? 0}
                  min={activeControl.min ?? 0}
                  max={activeControl.max ?? 1}
                  step={activeControl.step ?? 0.01}
                  unit={activeControl.unit ?? ''}
                  defaultValue={activeControl.defaultValue}
                  onStartDrag={commitSnapshot}
                  onChange={(v) => activeControl.onNumber?.(v)}
                />
              ) : activeControl.type === 'toggle' ? (
                <div className="w-full px-4">
                  <ToggleRow
                    label={activeControl.label}
                    checked={Boolean(activeControl.checked)}
                    onChange={(v) => activeControl.onToggle?.(v)}
                  />
                </div>
              ) : activeControl.type === 'select' && activeControl.options ? (
                <div className="w-full px-4">
                  <SelectRow
                    label={activeControl.label}
                    value={activeControl.selectValue ?? ''}
                    options={activeControl.options}
                    onChange={(v) => activeControl.onSelect?.(v)}
                  />
                </div>
              ) : (
                <div className="w-full px-4">
                  <ColorRow
                    label={activeControl.label}
                    value={activeControl.colorValue ?? '#ffffff'}
                    onStartEdit={commitSnapshot}
                    onChange={(hex) => activeControl.onColor?.(hex)}
                  />
                </div>
              )
            ) : (
              <div className="px-4 text-center text-xs text-[var(--ink-3)]">
                {dialDomain === 'mask'
                  ? 'Escolha Radial, Linear ou Luz para mascarar esta camada.'
                  : 'Escolha um filme ou efeito em Looks para ajustar seus parâmetros.'}
              </div>
            )}
          </div>

          {/* PT-BR Parameter Pills Row (>= 44px) */}
          {dialControls.length > 0 && (
            <div className="dock-scroll dock-fade-right flex items-center gap-1.5 overflow-x-auto px-3">
              {dialControls.map((ctrl) => {
                const sel = activeControl?.id === ctrl.id;
                return (
                  <button
                    key={ctrl.id}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => setSelectedControlId(ctrl.id)}
                    className={`flex h-11 min-w-[60px] shrink-0 flex-col items-center justify-center rounded-2xl border px-2.5 transition active:scale-95 ${
                      sel
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--pill-bg)]'
                    }`}
                  >
                    <span
                      className={`font-mono-num text-[11px] leading-tight font-bold ${
                        sel ? 'text-[var(--accent)]' : 'text-[var(--ink-3)]'
                      }`}
                    >
                      {ctrl.code}
                    </span>
                    <span
                      className={`font-mono-num text-[11px] leading-tight font-bold ${
                        sel ? 'text-[var(--ink-1)]' : 'text-[var(--ink-2)]'
                      }`}
                    >
                      {ctrl.chipVal}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (mobileDeckTab === 'stack') {
      return (
        <div className="space-y-2.5 px-3 py-2">
          <input
            ref={lutInputRef}
            type="file"
            accept=".cube,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportLutFile(file);
              e.target.value = '';
            }}
          />

          {/* Quick Stack Actions (all >= 44px) */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              disabled={atMaxLayers}
              onClick={() => {
                if (studioMode !== 'layers') setStudioMode('layers');
                setAddLayerArmed(true);
                setCatalogOpen(true);
              }}
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 text-xs font-bold text-[var(--accent-ink)] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Filme</span>
            </button>

            <button
              type="button"
              disabled={atMaxLayers}
              onClick={() => {
                if (studioMode !== 'layers') setStudioMode('layers');
                setAddLayerArmed(true);
                setActiveCategory('glitch');
                handleDeckTab('looks');
              }}
              className="kino-pill flex h-11 shrink-0 items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--ink-1)] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>FX</span>
            </button>

            <button
              type="button"
              onClick={() => lutInputRef.current?.click()}
              className="kino-pill flex h-11 shrink-0 items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--lut-tone)]"
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>.cube</span>
            </button>

            <span className="font-mono-num ml-auto shrink-0 text-xs text-[var(--ink-3)]">
              {recipe.layers.length}/{MAX_LAYERS}
            </span>
          </div>

          {/* Layer List */}
          <div className="studio-scroll max-h-[164px] space-y-1.5 overflow-y-auto pr-0.5">
            {recipe.layers.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-4 text-center text-xs text-[var(--ink-3)]">
                Nenhuma camada ativa. Toque em + Filme ou + FX para começar.
              </div>
            ) : (
              [...recipe.layers].reverse().map((layer, revIdx) => {
                const realIdx = recipe.layers.length - 1 - revIdx;
                const isSelected = selectedLayer?.id === layer.id;
                const isSolo = soloLayerId === layer.id;
                return (
                  <div
                    key={layer.id}
                    className={`rounded-2xl border p-2 transition ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-2)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleLayerEnabled(layer.id)}
                        aria-label={layer.enabled ? 'Ocultar camada' : 'Mostrar camada'}
                        className="kino-pill flex h-11 w-11 shrink-0 items-center justify-center text-[var(--ink-1)]"
                      >
                        {layer.enabled ? (
                          <Eye className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-4 w-4 text-amber-300" strokeWidth={1.5} aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => selectLayer(layer.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-bold text-[var(--ink-1)]">
                          #{realIdx + 1} {getLayerDisplayName(layer)}
                        </div>
                        <div className="font-mono-num text-[11px] text-[var(--ink-3)]">
                          {layer.enabled
                            ? `${Math.round(layer.opacity * 100)}% · ${BLEND_MODE_LABELS[layer.blendMode]}`
                            : 'OCULTA'}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          selectLayer(layer.id);
                          setDialDomain('layer');
                          handleDeckTab('dial');
                        }}
                        aria-label="Ajustar camada"
                        className="kino-pill flex h-11 items-center gap-1 px-3 text-xs font-semibold text-[var(--ink-1)]"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                        <span>Ajustar</span>
                      </button>
                    </div>

                    {isSelected && (
                      <div className="mt-1.5 flex items-center justify-between gap-1 border-t border-[var(--border-subtle)] pt-1.5">
                        <button
                          type="button"
                          aria-pressed={isSolo}
                          onClick={() => toggleSoloLayer(layer.id)}
                          aria-label="Isolar camada"
                          className={`flex h-11 flex-1 items-center justify-center rounded-full text-xs font-bold ${
                            isSolo
                              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                              : 'bg-[var(--pill-bg)] text-[var(--ink-2)]'
                          }`}
                        >
                          Solo
                        </button>
                        <button
                          type="button"
                          disabled={realIdx === recipe.layers.length - 1}
                          onClick={() => moveLayer(layer.id, 'up')}
                          aria-label="Subir camada"
                          className="kino-pill flex h-11 w-11 items-center justify-center text-[var(--ink-1)] disabled:opacity-30"
                        >
                          <ArrowUp className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={realIdx === 0}
                          onClick={() => moveLayer(layer.id, 'down')}
                          aria-label="Descer camada"
                          className="kino-pill flex h-11 w-11 items-center justify-center text-[var(--ink-1)] disabled:opacity-30"
                        >
                          <ArrowDown className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={atMaxLayers}
                          onClick={() => duplicateLayer(layer.id)}
                          aria-label="Duplicar camada"
                          className="kino-pill flex h-11 w-11 items-center justify-center text-[var(--ink-1)] disabled:opacity-30"
                        >
                          <Copy className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeLayer(layer.id)}
                          aria-label="Remover camada"
                          className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--danger-soft)] text-[var(--danger-tone)]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Stored .cube LUTs */}
          {luts.length > 0 && (
            <div className="dock-scroll flex items-center gap-2 overflow-x-auto pt-0.5">
              {luts.map((lut) => (
                <div
                  key={lut.id}
                  className="flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-2)] pl-3 pr-1"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const ok = addLutLayer(lut.id, lut.name);
                      onToast(ok ? `LUT ${lut.name} adicionada.` : `Limite de ${MAX_LAYERS} camadas.`);
                    }}
                    className="min-h-[44px] text-xs font-semibold text-[var(--lut-tone)]"
                  >
                    + {lut.name} ({lut.size}³)
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteLut(lut.id)}
                    aria-label={`Remover LUT ${lut.name}`}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--ink-3)] hover:text-[var(--danger-tone)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // 04 Corte
    return (
      <div className="space-y-2 py-2">
        {/* Aspect Ratio Pills (>= 44px) */}
        <div className="dock-scroll dock-fade-right flex items-center gap-1.5 overflow-x-auto px-3">
          {CROP_ASPECT_OPTIONS.map((opt) => {
            const sel = recipe.crop.aspect === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={sel}
                onClick={() => {
                  commitSnapshot();
                  updateCrop({ aspect: opt.value, panX: 0, panY: 0 });
                }}
                className={`font-mono-num h-11 min-w-[56px] shrink-0 rounded-full border px-3.5 text-xs font-bold transition active:scale-95 ${
                  sel
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-subtle)] bg-[var(--pill-bg)] text-[var(--ink-2)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Dedicated Horizon Straighten TickDial 2.0 (Direct Pan happens by dragging the photo!) */}
        <TickDial
          code="HORIZ."
          label="Endireitar Horizonte"
          value={recipe.crop.rotation}
          min={CROP_BOUNDS.rotation.min}
          max={CROP_BOUNDS.rotation.max}
          step={CROP_BOUNDS.rotation.step}
          unit="°"
          defaultValue={0}
          dragWidthPx={720}
          onStartDrag={commitSnapshot}
          onChange={(v) => updateCrop({ rotation: v })}
        />

        {/* Transform Pills + Live Dimensions (>= 44px) */}
        <div className="flex items-center justify-between gap-1.5 px-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                commitSnapshot();
                updateCrop({ quarterTurns: (recipe.crop.quarterTurns + 1) % 4 });
              }}
              aria-label="Girar 90 graus"
              className="kino-pill flex h-11 items-center gap-1 px-3 text-xs font-semibold text-[var(--ink-1)]"
            >
              <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span className="font-mono-num">90°</span>
            </button>
            <button
              type="button"
              aria-pressed={recipe.crop.flipH}
              onClick={() => {
                commitSnapshot();
                updateCrop({ flipH: !recipe.crop.flipH });
              }}
              aria-label="Espelhar horizontal"
              className={`kino-pill flex h-11 w-11 items-center justify-center ${
                recipe.crop.flipH
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--ink-1)]'
              }`}
            >
              <FlipHorizontal2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-pressed={recipe.crop.flipV}
              onClick={() => {
                commitSnapshot();
                updateCrop({ flipV: !recipe.crop.flipV });
              }}
              aria-label="Espelhar vertical"
              className={`kino-pill flex h-11 w-11 items-center justify-center ${
                recipe.crop.flipV
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--ink-1)]'
              }`}
            >
              <FlipVertical2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {outDims && (
              <span className="font-mono-num text-[11px] text-[var(--ink-3)]">
                {outDims.outWidth}×{outDims.outHeight}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                resetCrop();
                onToast('Enquadramento restaurado.');
              }}
              aria-label="Resetar recorte"
              className="kino-pill flex h-11 w-11 items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink-1)]"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <section
        aria-label="Controles do estúdio"
        className={
          isLandscape
            ? 'px-safe flex h-full w-[284px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--surface-1)]/92 backdrop-blur-md'
            : 'flex shrink-0 flex-col bg-gradient-to-t from-[var(--surface-1)] via-[var(--surface-1)]/95 to-transparent'
        }
      >
        {/* ─── FLOATING CAPSULE THUMB-ZONE UTILITY STRIP (Portrait) ─── */}
        {!isLandscape && (
          <div className="flex justify-center px-3 pt-1 pb-1">
            <div className="flex h-11 items-center gap-0.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-1)]/92 px-1 shadow-lg backdrop-blur-md">
              <button
                type="button"
                disabled={pastLen === 0}
                onClick={undo}
                aria-label="Desfazer"
                className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-1)] transition hover:bg-[var(--pill-hover)] active:scale-90 disabled:opacity-30"
              >
                <Undo2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={futureLen === 0}
                onClick={redo}
                aria-label="Refazer"
                className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-1)] transition hover:bg-[var(--pill-hover)] active:scale-90 disabled:opacity-30"
              >
                <Redo2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>

              <span className="h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

              <button
                type="button"
                onClick={() =>
                  pendingLayer
                    ? handleDeckTab('looks')
                    : activeFilmStock
                      ? setCatalogOpen(true)
                      : handleDeckTab('looks')
                }
                className="flex min-h-[44px] max-w-[136px] items-center gap-1.5 px-2.5 text-xs font-bold text-[var(--accent)]"
                title={pendingLayer ? 'Prévia ativa — clique em + para adicionar à pilha' : 'Trocar película ou efeito'}
              >
                <span className="truncate">{activeLookLabel}</span>
              </button>

              {pendingLayer && mobileDeckTab !== 'looks' && (
                <>
                  <button
                    type="button"
                    onClick={handleConfirmPending}
                    aria-label={`Confirmar e adicionar ${pendingLayerName} à pilha`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)] shadow-[0_0_16px_var(--accent-soft)] transition active:scale-90"
                  >
                    <Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={clearPendingLayer}
                    aria-label="Descartar prévia"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-2)] transition hover:text-[var(--ink-1)] active:scale-90"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </>
              )}

              <span className="h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

              <button
                type="button"
                aria-pressed={splitCompareEnabled}
                onClick={toggleSplitCompare}
                aria-label="Alternar comparação antes e depois"
                className={`flex h-11 w-11 items-center justify-center rounded-full transition active:scale-90 ${
                  splitCompareEnabled
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                }`}
              >
                <SplitSquareHorizontal className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>

              <button
                type="button"
                aria-pressed={showHistogram}
                onClick={toggleHistogram}
                aria-label="Alternar histograma RGB"
                className={`flex h-11 w-11 items-center justify-center rounded-full transition active:scale-90 ${
                  showHistogram
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                }`}
              >
                <BarChart3 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>

              {activeFilmStock && (
                <button
                  type="button"
                  aria-pressed={isSelectedFilmFav}
                  onClick={() => toggleFavoriteFilm(activeFilmStock.id)}
                  aria-label={isSelectedFilmFav ? 'Remover dos favoritos' : 'Favoritar película'}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--accent)] transition active:scale-90"
                >
                  <Star
                    className="h-4 w-4"
                    strokeWidth={1.5}
                    fill={isSelectedFilmFav ? 'var(--accent)' : 'none'}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Landscape Top Mode Tabs */}
        {isLandscape && (
          <nav
            aria-label="Modos do estúdio"
            className="grid shrink-0 grid-cols-4 gap-1 border-b border-[var(--border-subtle)] p-2"
          >
            {navItems.map((item) => {
              const sel = mobileDeckTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={sel ? 'page' : undefined}
                  onClick={() => handleDeckTab(item.id)}
                  className={`flex min-h-[40px] items-center justify-center gap-1 rounded-full text-xs font-semibold transition ${
                    sel
                      ? 'bg-white/[0.14] text-[var(--ink-1)]'
                      : 'text-[var(--ink-3)] hover:text-[var(--ink-2)]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.dirty && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Contextual Panel Content */}
        <div className={isLandscape ? 'studio-scroll min-h-0 flex-1 overflow-y-auto' : ''}>
          {renderPanelContent()}
        </div>

        {/* Portrait Bottom Capsule Navigation */}
        {!isLandscape && (
          <nav
            aria-label="Modos do estúdio"
            className="pb-safe grid grid-cols-4 gap-1 border-t border-[var(--border-subtle)] bg-[var(--surface-1)] px-2 pt-1.5"
          >
            {navItems.map((item) => {
              const sel = mobileDeckTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={sel ? 'page' : undefined}
                  onClick={() => handleDeckTab(item.id)}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition active:scale-95 ${
                    sel
                      ? 'bg-white/[0.14] text-[var(--ink-1)]'
                      : 'text-[var(--ink-3)] hover:text-[var(--ink-2)]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.dirty && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Stack append hint when armed */}
        {studioMode === 'layers' && addLayerArmed && mobileDeckTab === 'looks' && (
          <div className="sr-only" role="status">
            {pendingLayerName
              ? `Prévia de ${pendingLayerName} ativa. Toque em + para adicionar à pilha.`
              : 'Modo Pilha ativo: toque em um look para testar e confirme no botão +.'}
          </div>
        )}
      </section>

      {/* Full 68-Film 2-Column Catalog Modal */}
      <FilmCatalogModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        activeStockId={
          pendingLayer?.kind === 'film' && pendingLayer.film
            ? pendingLayer.film.stock
            : (activeFilmStock?.id ?? null)
        }
        thumbnails={thumbnails}
        onSelectStock={handlePickFilm}
      />
    </>
  );
});

export default MobileGridDeck;
