import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Layers,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  FILM_FAMILIES,
  FILM_STOCKS,
  filterFilmStocks,
  getFilmStockById,
} from '../effects/filmStocks';
import {
  BLEND_OPTIONS,
  DEFAULT_MASK,
  DEFAULT_POST,
  DEFAULT_PRE,
  EFFECTS,
  getEffectById,
  getLayerDisplayName,
} from '../effects/registry';
import type { StoredLutRecord } from '../engine/lutStorage';
import type { ThumbnailMap } from '../engine/ThumbnailGenerator';
import {
  getSelectedLayer,
  MAX_LAYERS,
  useEditorStore,
  type MobileDeckTab,
} from '../store/useEditorStore';
import type { AspectRatioPreset, BlendMode, EffectCategory, FilmStockId } from '../types/editor';
import { ColorRow, formatParamValue, SelectRow, TickDial, ToggleRow } from './SliderControl';

interface MobileGridDeckProps {
  thumbnails: ThumbnailMap;
  luts: StoredLutRecord[];
  onImportLutFile: (file: File) => void;
  onDeleteLut: (id: string) => void;
  onToast: (msg: string) => void;
}

type DialDomain = 'layer' | 'color' | 'post' | 'mask';

interface DialControlItem {
  id: string;
  code: string;
  label: string;
  kind: 'slider' | 'select' | 'toggle' | 'color';
  value: number | string | boolean;
  displayValue: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  options?: { value: string | number; label: string }[];
  onStartDrag?: () => void;
  onChange: (val: number | string | boolean) => void;
}

const CATEGORIES: { id: EffectCategory; label: string }[] = [
  { id: 'all', label: 'TODOS' },
  { id: 'film', label: '35MM' },
  { id: 'glitch', label: 'GLITCH' },
  { id: 'retro', label: 'RETRÔ' },
  { id: 'geometry', label: 'GEO' },
  { id: 'tactile', label: 'TÁTIL' },
];

const ASPECT_OPTIONS: { id: AspectRatioPreset; label: string }[] = [
  { id: 'original', label: 'ORIG' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '9:16', label: '9:16' },
  { id: '3:2', label: '3:2' },
  { id: '16:9', label: '16:9' },
  { id: '2.39:1', label: '2.39' },
];

export function MobileGridDeck({
  thumbnails,
  luts,
  onImportLutFile,
  onDeleteLut,
  onToast,
}: MobileGridDeckProps) {
  const {
    recipe,
    studioMode,
    selectedLayerId,
    soloLayerId,
    addLayerArmed,
    activeCategory,
    activeFilmFamily,
    favoriteFilms,
    mobileDeckTab,
    setStudioMode,
    setAddLayerArmed,
    setActiveCategory,
    setActiveFilmFamily,
    toggleFavoriteFilm,
    setActiveTab,
    setMobileDeckTab,
    commitSnapshot,
    selectEffectFromDock,
    selectFilmFromDock,
    clearLayers,
    selectLayer,
    changeFilmLayerStock,
    toggleLayerEnabled,
    toggleSoloLayer,
    moveLayer,
    duplicateLayer,
    removeLayer,
    addLutLayer,
    updateLayer,
    updateLayerParam,
    updateLayerFilm,
    updateLayerMask,
    resetLayerParams,
    resetLayerMask,
    updatePre,
    updatePost,
    updateCrop,
    resetPre,
    resetPost,
    resetCrop,
  } = useEditorStore(
    useShallow((s) => ({
      recipe: s.recipe,
      studioMode: s.studioMode,
      selectedLayerId: s.selectedLayerId,
      soloLayerId: s.soloLayerId,
      addLayerArmed: s.addLayerArmed,
      activeCategory: s.activeCategory,
      activeFilmFamily: s.activeFilmFamily,
      favoriteFilms: s.favoriteFilms,
      mobileDeckTab: s.mobileDeckTab,
      setStudioMode: s.setStudioMode,
      setAddLayerArmed: s.setAddLayerArmed,
      setActiveCategory: s.setActiveCategory,
      setActiveFilmFamily: s.setActiveFilmFamily,
      toggleFavoriteFilm: s.toggleFavoriteFilm,
      setActiveTab: s.setActiveTab,
      setMobileDeckTab: s.setMobileDeckTab,
      commitSnapshot: s.commitSnapshot,
      selectEffectFromDock: s.selectEffectFromDock,
      selectFilmFromDock: s.selectFilmFromDock,
      clearLayers: s.clearLayers,
      selectLayer: s.selectLayer,
      changeFilmLayerStock: s.changeFilmLayerStock,
      toggleLayerEnabled: s.toggleLayerEnabled,
      toggleSoloLayer: s.toggleSoloLayer,
      moveLayer: s.moveLayer,
      duplicateLayer: s.duplicateLayer,
      removeLayer: s.removeLayer,
      addLutLayer: s.addLutLayer,
      updateLayer: s.updateLayer,
      updateLayerParam: s.updateLayerParam,
      updateLayerFilm: s.updateLayerFilm,
      updateLayerMask: s.updateLayerMask,
      resetLayerParams: s.resetLayerParams,
      resetLayerMask: s.resetLayerMask,
      updatePre: s.updatePre,
      updatePost: s.updatePost,
      updateCrop: s.updateCrop,
      resetPre: s.resetPre,
      resetPost: s.resetPost,
      resetCrop: s.resetCrop,
    }))
  );

  const [dialDomain, setDialDomain] = useState<DialDomain>('layer');
  const [selectedControlId, setSelectedControlId] = useState<string>('opacity');
  const [activePostGroup, setActivePostGroup] = useState<
    'halation' | 'bloom' | 'grain' | 'chromatic' | 'scanlines' | 'vignette'
  >('grain');
  const [cropDialTarget, setCropDialTarget] = useState<'rotation' | 'panX' | 'panY'>('rotation');
  const [filmQuery, setFilmQuery] = useState('');
  const lutInputRef = useRef<HTMLInputElement>(null);

  const selectedLayer = getSelectedLayer(recipe.layers, selectedLayerId);
  const selectedLayerIndex = selectedLayer
    ? recipe.layers.findIndex((l) => l.id === selectedLayer.id) + 1
    : 0;
  const activeLayersCount = recipe.layers.filter((l) => l.enabled).length;
  const atMaxLayers = recipe.layers.length >= MAX_LAYERS;
  const effectiveCropDial = recipe.crop.aspect === 'original' ? 'rotation' : cropDialTarget;

  const activeEffectIds = new Set(
    recipe.layers.filter((l) => l.enabled && l.kind === 'effect' && l.effectId).map((l) => l.effectId!)
  );
  const activeFilmIds = new Set(
    recipe.layers.filter((l) => l.enabled && l.kind === 'film' && l.film).map((l) => l.film!.stock)
  );
  const isRaw = recipe.layers.length === 0;

  const showFilmItems = activeCategory === 'film';
  const favoriteFilmSet = useMemo(() => new Set(favoriteFilms), [favoriteFilms]);
  const visibleFilmStocks = useMemo(
    () => (showFilmItems ? filterFilmStocks(activeFilmFamily, favoriteFilms, true, filmQuery) : []),
    [showFilmItems, activeFilmFamily, favoriteFilms, filmQuery]
  );
  const quickFilmStocks = useMemo(() => {
    const byId = new Map(FILM_STOCKS.map((s) => [s.id, s]));
    const favList = favoriteFilms
      .map((id) => byId.get(id))
      .filter((s): s is (typeof FILM_STOCKS)[number] => Boolean(s && s.id !== 'none'));
    const featuredList = FILM_STOCKS.filter(
      (s) => s.id !== 'none' && s.featured && !favoriteFilmSet.has(s.id)
    );
    return [...favList, ...featuredList].slice(0, 8);
  }, [favoriteFilms, favoriteFilmSet]);
  const filteredEffects =
    activeCategory === 'all'
      ? EFFECTS
      : activeCategory === 'film'
        ? []
        : EFFECTS.filter((e) => e.category === activeCategory);

  // Build unified parameter list for the active DialDomain
  const dialControls = useMemo<DialControlItem[]>(() => {
    if (dialDomain === 'layer') {
      if (!selectedLayer) return [];
      const list: DialControlItem[] = [
        {
          id: 'opacity',
          code: 'MIX',
          label: 'Opacidade',
          kind: 'slider',
          value: selectedLayer.opacity,
          displayValue: `${Math.round(selectedLayer.opacity * 100)}%`,
          min: 0,
          max: 1,
          step: 0.01,
          defaultValue: 1,
          onStartDrag: commitSnapshot,
          onChange: (v) => updateLayer(selectedLayer.id, { opacity: Number(v) }),
        },
        {
          id: 'blend',
          code: 'BLEND',
          label: 'Mesclagem',
          kind: 'select',
          value: selectedLayer.blendMode,
          displayValue: selectedLayer.blendMode.toUpperCase().slice(0, 6),
          options: BLEND_OPTIONS,
          onChange: (v) => updateLayer(selectedLayer.id, { blendMode: v as BlendMode }, true),
        },
      ];

      if (selectedLayer.kind === 'effect' && selectedLayer.effectId) {
        const fxDef = getEffectById(selectedLayer.effectId);
        const params = selectedLayer.effectParams ?? {};
        if (fxDef) {
          for (const p of fxDef.params) {
            if (p.visibleWhen && !p.visibleWhen(params)) continue;
            const val = params[p.key] ?? p.defaultValue;
            const code = p.key.replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toUpperCase();
            if (p.type === 'slider') {
              const step = p.step ?? 0.01;
              list.push({
                id: `fx:${p.key}`,
                code,
                label: p.label,
                kind: 'slider',
                value: Number(val),
                displayValue: formatParamValue(Number(val), step, p.unit ?? ''),
                min: p.min ?? 0,
                max: p.max ?? 1,
                step,
                unit: p.unit,
                defaultValue: Number(p.defaultValue),
                onStartDrag: commitSnapshot,
                onChange: (v) => updateLayerParam(selectedLayer.id, p.key, Number(v)),
              });
            } else if (p.type === 'select' && p.options) {
              const opt = p.options.find((o) => String(o.value) === String(val));
              list.push({
                id: `fx:${p.key}`,
                code,
                label: p.label,
                kind: 'select',
                value: String(val),
                displayValue: (opt?.label ?? String(val)).slice(0, 7).toUpperCase(),
                options: p.options,
                onChange: (v) => {
                  commitSnapshot();
                  updateLayerParam(selectedLayer.id, p.key, String(v));
                },
              });
            } else if (p.type === 'toggle') {
              list.push({
                id: `fx:${p.key}`,
                code,
                label: p.label,
                kind: 'toggle',
                value: Boolean(val),
                displayValue: val ? 'ON' : 'OFF',
                onChange: (v) => {
                  commitSnapshot();
                  updateLayerParam(selectedLayer.id, p.key, Boolean(v));
                },
              });
            } else if (p.type === 'color') {
              list.push({
                id: `fx:${p.key}`,
                code,
                label: p.label,
                kind: 'color',
                value: String(val),
                displayValue: String(val).toUpperCase(),
                onStartDrag: commitSnapshot,
                onChange: (v) => updateLayerParam(selectedLayer.id, p.key, String(v)),
              });
            }
          }
        }
      } else if (selectedLayer.kind === 'film' && selectedLayer.film) {
        const film = selectedLayer.film;
        const stockDef = getFilmStockById(film.stock);
        list.push(
          {
            id: 'film:contrast',
            code: 'CURVA',
            label: 'Contraste S',
            kind: 'slider',
            value: film.contrast,
            displayValue: formatParamValue(film.contrast, 0.01),
            min: -0.4,
            max: 0.85,
            step: 0.01,
            defaultValue: stockDef.defaultContrast,
            onStartDrag: commitSnapshot,
            onChange: (v) => updateLayerFilm(selectedLayer.id, { contrast: Number(v) }),
          },
          {
            id: 'film:rolloff',
            code: 'ROLL',
            label: 'Highlight Roll-off',
            kind: 'slider',
            value: film.highlightRolloff,
            displayValue: formatParamValue(film.highlightRolloff, 0.02),
            min: 0,
            max: 1,
            step: 0.02,
            defaultValue: stockDef.defaultRolloff,
            onStartDrag: commitSnapshot,
            onChange: (v) => updateLayerFilm(selectedLayer.id, { highlightRolloff: Number(v) }),
          },
          {
            id: 'film:fade',
            code: 'FADE',
            label: 'Pretos Levantados',
            kind: 'slider',
            value: film.fade,
            displayValue: formatParamValue(film.fade, 0.005),
            min: 0,
            max: 0.3,
            step: 0.005,
            defaultValue: stockDef.defaultFade,
            onStartDrag: commitSnapshot,
            onChange: (v) => updateLayerFilm(selectedLayer.id, { fade: Number(v) }),
          },
          {
            id: 'film:halation',
            code: 'HAL',
            label: 'Halation',
            kind: 'slider',
            value: film.halation,
            displayValue: formatParamValue(film.halation, 0.02),
            min: 0,
            max: 1.3,
            step: 0.02,
            defaultValue: stockDef.halationHint ?? 0,
            onStartDrag: commitSnapshot,
            onChange: (v) => updateLayerFilm(selectedLayer.id, { halation: Number(v) }),
          },
          {
            id: 'film:warmth',
            code: 'TEMP',
            label: 'Calor / Balanço',
            kind: 'slider',
            value: film.warmth,
            displayValue: formatParamValue(film.warmth, 0.02),
            min: -0.6,
            max: 0.6,
            step: 0.02,
            defaultValue: 0,
            onStartDrag: commitSnapshot,
            onChange: (v) => updateLayerFilm(selectedLayer.id, { warmth: Number(v) }),
          }
        );

        if (!stockDef.monochromeWeights) {
          list.push({
            id: 'film:sat',
            code: 'SAT',
            label: 'Saturação Emulsão',
            kind: 'slider',
            value: film.saturation,
            displayValue: formatParamValue(film.saturation, 0.02),
            min: -0.8,
            max: 0.8,
            step: 0.02,
            defaultValue: stockDef.defaultSaturation,
            onStartDrag: commitSnapshot,
            onChange: (v) => updateLayerFilm(selectedLayer.id, { saturation: Number(v) }),
          });
        }

        if (film.stock === 'split-tone') {
          list.push(
            {
              id: 'film:shHue',
              code: 'SH.H',
              label: 'Matiz Sombras',
              kind: 'slider',
              value: film.shadowHue,
              displayValue: `${Math.round(film.shadowHue)}°`,
              min: 0,
              max: 360,
              step: 1,
              unit: '°',
              defaultValue: 215,
              onStartDrag: commitSnapshot,
              onChange: (v) => updateLayerFilm(selectedLayer.id, { shadowHue: Number(v) }),
            },
            {
              id: 'film:shStr',
              code: 'SH.F',
              label: 'Força Sombras',
              kind: 'slider',
              value: film.shadowStrength,
              displayValue: formatParamValue(film.shadowStrength, 0.02),
              min: 0,
              max: 1,
              step: 0.02,
              defaultValue: 0.35,
              onStartDrag: commitSnapshot,
              onChange: (v) => updateLayerFilm(selectedLayer.id, { shadowStrength: Number(v) }),
            },
            {
              id: 'film:hiHue',
              code: 'HI.H',
              label: 'Matiz Altas Luzes',
              kind: 'slider',
              value: film.highlightHue,
              displayValue: `${Math.round(film.highlightHue)}°`,
              min: 0,
              max: 360,
              step: 1,
              unit: '°',
              defaultValue: 38,
              onStartDrag: commitSnapshot,
              onChange: (v) => updateLayerFilm(selectedLayer.id, { highlightHue: Number(v) }),
            },
            {
              id: 'film:hiStr',
              code: 'HI.F',
              label: 'Força Altas Luzes',
              kind: 'slider',
              value: film.highlightStrength,
              displayValue: formatParamValue(film.highlightStrength, 0.02),
              min: 0,
              max: 1,
              step: 0.02,
              defaultValue: 0.3,
              onStartDrag: commitSnapshot,
              onChange: (v) => updateLayerFilm(selectedLayer.id, { highlightStrength: Number(v) }),
            }
          );
        }

        if (stockDef.isDigicam) {
          list.push(
            {
              id: 'film:ccdSharp',
              code: 'SHRP',
              label: 'Micro-Nitidez CCD',
              kind: 'slider',
              value: film.ccdSharpness,
              displayValue: formatParamValue(film.ccdSharpness, 0.02),
              min: 0,
              max: 1,
              step: 0.02,
              defaultValue: stockDef.defaultCcdSharpness ?? 0.45,
              onStartDrag: commitSnapshot,
              onChange: (v) => updateLayerFilm(selectedLayer.id, { ccdSharpness: Number(v) }),
            },
            {
              id: 'film:ccdBloom',
              code: 'FLSH',
              label: 'Bloom Flash CCD',
              kind: 'slider',
              value: film.ccdBloom,
              displayValue: formatParamValue(film.ccdBloom, 0.02),
              min: 0,
              max: 1,
              step: 0.02,
              defaultValue: stockDef.defaultCcdBloom ?? 0.35,
              onStartDrag: commitSnapshot,
              onChange: (v) => updateLayerFilm(selectedLayer.id, { ccdBloom: Number(v) }),
            }
          );
        }
      }
      return list;
    }

    if (dialDomain === 'color') {
      const pre = recipe.pre;
      return [
        {
          id: 'pre:exp',
          code: 'EXP',
          label: 'Exposição',
          kind: 'slider',
          value: pre.exposure,
          displayValue: formatParamValue(pre.exposure, 0.05, ' EV'),
          min: -2,
          max: 2,
          step: 0.05,
          unit: ' EV',
          defaultValue: DEFAULT_PRE.exposure,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ exposure: Number(v) }),
        },
        {
          id: 'pre:con',
          code: 'CNTR',
          label: 'Contraste',
          kind: 'slider',
          value: pre.contrast,
          displayValue: String(Math.round(pre.contrast)),
          min: -80,
          max: 100,
          step: 1,
          defaultValue: DEFAULT_PRE.contrast,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ contrast: Number(v) }),
        },
        {
          id: 'pre:hi',
          code: 'HIGH',
          label: 'Altas Luzes',
          kind: 'slider',
          value: pre.highlights,
          displayValue: String(Math.round(pre.highlights)),
          min: -100,
          max: 100,
          step: 1,
          defaultValue: DEFAULT_PRE.highlights,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ highlights: Number(v) }),
        },
        {
          id: 'pre:sh',
          code: 'SHDW',
          label: 'Sombras',
          kind: 'slider',
          value: pre.shadows,
          displayValue: String(Math.round(pre.shadows)),
          min: -100,
          max: 100,
          step: 1,
          defaultValue: DEFAULT_PRE.shadows,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ shadows: Number(v) }),
        },
        {
          id: 'pre:gamma',
          code: 'GAMA',
          label: 'Gama',
          kind: 'slider',
          value: pre.gamma,
          displayValue: formatParamValue(pre.gamma, 0.02),
          min: 0.36,
          max: 2.4,
          step: 0.02,
          defaultValue: DEFAULT_PRE.gamma,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ gamma: Number(v) }),
        },
        {
          id: 'pre:vib',
          code: 'VIBR',
          label: 'Vibrance',
          kind: 'slider',
          value: pre.vibrance,
          displayValue: String(Math.round(pre.vibrance)),
          min: -100,
          max: 100,
          step: 1,
          defaultValue: DEFAULT_PRE.vibrance,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ vibrance: Number(v) }),
        },
        {
          id: 'pre:sat',
          code: 'SAT',
          label: 'Saturação',
          kind: 'slider',
          value: pre.saturation,
          displayValue: String(Math.round(pre.saturation)),
          min: -100,
          max: 100,
          step: 1,
          defaultValue: DEFAULT_PRE.saturation,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ saturation: Number(v) }),
        },
        {
          id: 'pre:temp',
          code: 'TEMP',
          label: 'Temperatura',
          kind: 'slider',
          value: pre.temperature,
          displayValue: String(Math.round(pre.temperature)),
          min: -100,
          max: 100,
          step: 1,
          defaultValue: DEFAULT_PRE.temperature,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ temperature: Number(v) }),
        },
        {
          id: 'pre:tint',
          code: 'TINT',
          label: 'Tint (V ↔ M)',
          kind: 'slider',
          value: pre.tint,
          displayValue: String(Math.round(pre.tint)),
          min: -100,
          max: 100,
          step: 1,
          defaultValue: DEFAULT_PRE.tint,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ tint: Number(v) }),
        },
        {
          id: 'pre:hue',
          code: 'HUE',
          label: 'Matiz',
          kind: 'slider',
          value: pre.hue,
          displayValue: `${Math.round(pre.hue)}°`,
          min: -180,
          max: 180,
          step: 1,
          unit: '°',
          defaultValue: DEFAULT_PRE.hue,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ hue: Number(v) }),
        },
        {
          id: 'pre:sharp',
          code: 'SHRP',
          label: 'Nitidez',
          kind: 'slider',
          value: pre.sharpen,
          displayValue: String(Math.round(pre.sharpen)),
          min: 0,
          max: 100,
          step: 1,
          defaultValue: DEFAULT_PRE.sharpen,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ sharpen: Number(v) }),
        },
        {
          id: 'pre:blur',
          code: 'BLUR',
          label: 'Desfoque Base',
          kind: 'slider',
          value: pre.blur,
          displayValue: formatParamValue(pre.blur, 0.1),
          min: 0,
          max: 8,
          step: 0.1,
          defaultValue: DEFAULT_PRE.blur,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePre({ blur: Number(v) }),
        },
        {
          id: 'pre:inv',
          code: 'NEG',
          label: 'Inverter Negativo',
          kind: 'toggle',
          value: pre.invert,
          displayValue: pre.invert ? 'ON' : 'OFF',
          onChange: (v) => {
            commitSnapshot();
            updatePre({ invert: Boolean(v) });
          },
        },
      ];
    }

    if (dialDomain === 'post') {
      const post = recipe.post;
      if (activePostGroup === 'halation') {
        return [
          {
            id: 'post:hal:on',
            code: 'ON',
            label: 'Halation 35mm',
            kind: 'toggle',
            value: post.halationEnabled,
            displayValue: post.halationEnabled ? 'ON' : 'OFF',
            onChange: (v) => {
              commitSnapshot();
              updatePost({ halationEnabled: Boolean(v) });
            },
          },
          {
            id: 'post:hal:int',
            code: 'INT',
            label: 'Intensidade Halation',
            kind: 'slider',
            value: post.halationIntensity,
            displayValue: formatParamValue(post.halationIntensity, 0.02),
            min: 0,
            max: 1.4,
            step: 0.02,
            defaultValue: DEFAULT_POST.halationIntensity,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ halationEnabled: true, halationIntensity: Number(v) }),
          },
          {
            id: 'post:hal:thr',
            code: 'LIM',
            label: 'Limiar de Luz',
            kind: 'slider',
            value: post.halationThreshold,
            displayValue: formatParamValue(post.halationThreshold, 0.02),
            min: 0.35,
            max: 0.95,
            step: 0.02,
            defaultValue: DEFAULT_POST.halationThreshold,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ halationEnabled: true, halationThreshold: Number(v) }),
          },
          {
            id: 'post:hal:rad',
            code: 'RAIO',
            label: 'Raio Halation',
            kind: 'slider',
            value: post.halationRadius,
            displayValue: String(Math.round(post.halationRadius)),
            min: 2,
            max: 24,
            step: 1,
            defaultValue: DEFAULT_POST.halationRadius,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ halationEnabled: true, halationRadius: Number(v) }),
          },
        ];
      }
      if (activePostGroup === 'bloom') {
        return [
          {
            id: 'post:blm:on',
            code: 'ON',
            label: 'Bloom / Glow',
            kind: 'toggle',
            value: post.bloomEnabled,
            displayValue: post.bloomEnabled ? 'ON' : 'OFF',
            onChange: (v) => {
              commitSnapshot();
              updatePost({ bloomEnabled: Boolean(v) });
            },
          },
          {
            id: 'post:blm:int',
            code: 'INT',
            label: 'Intensidade Bloom',
            kind: 'slider',
            value: post.bloomIntensity,
            displayValue: formatParamValue(post.bloomIntensity, 0.02),
            min: 0,
            max: 1.8,
            step: 0.02,
            defaultValue: DEFAULT_POST.bloomIntensity,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ bloomEnabled: true, bloomIntensity: Number(v) }),
          },
          {
            id: 'post:blm:thr',
            code: 'LIM',
            label: 'Limiar Bloom',
            kind: 'slider',
            value: post.bloomThreshold,
            displayValue: formatParamValue(post.bloomThreshold, 0.02),
            min: 0.1,
            max: 0.92,
            step: 0.02,
            defaultValue: DEFAULT_POST.bloomThreshold,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ bloomEnabled: true, bloomThreshold: Number(v) }),
          },
          {
            id: 'post:blm:rad',
            code: 'RAIO',
            label: 'Raio Bloom',
            kind: 'slider',
            value: post.bloomRadius,
            displayValue: String(Math.round(post.bloomRadius)),
            min: 2,
            max: 24,
            step: 1,
            defaultValue: DEFAULT_POST.bloomRadius,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ bloomEnabled: true, bloomRadius: Number(v) }),
          },
        ];
      }
      if (activePostGroup === 'grain') {
        return [
          {
            id: 'post:grn:on',
            code: 'ON',
            label: 'Grão de Filme',
            kind: 'toggle',
            value: post.grainEnabled,
            displayValue: post.grainEnabled ? 'ON' : 'OFF',
            onChange: (v) => {
              commitSnapshot();
              updatePost({ grainEnabled: Boolean(v) });
            },
          },
          {
            id: 'post:grn:int',
            code: 'INT',
            label: 'Intensidade Grão',
            kind: 'slider',
            value: post.grainIntensity,
            displayValue: formatParamValue(post.grainIntensity, 0.01),
            min: 0.02,
            max: 0.85,
            step: 0.01,
            defaultValue: DEFAULT_POST.grainIntensity,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ grainEnabled: true, grainIntensity: Number(v) }),
          },
          {
            id: 'post:grn:sz',
            code: 'TAM',
            label: 'Tamanho Grão',
            kind: 'slider',
            value: post.grainSize,
            displayValue: formatParamValue(post.grainSize, 0.05),
            min: 0.6,
            max: 3.5,
            step: 0.05,
            defaultValue: DEFAULT_POST.grainSize,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ grainEnabled: true, grainSize: Number(v) }),
          },
          {
            id: 'post:grn:seed',
            code: 'SEED',
            label: 'Seed Grão',
            kind: 'slider',
            value: post.grainSeed,
            displayValue: String(Math.round(post.grainSeed)),
            min: 1,
            max: 50,
            step: 1,
            defaultValue: DEFAULT_POST.grainSeed,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ grainEnabled: true, grainSeed: Number(v) }),
          },
          {
            id: 'post:grn:col',
            code: 'COR',
            label: 'Grão Cromático',
            kind: 'toggle',
            value: post.grainColor,
            displayValue: post.grainColor ? 'ON' : 'OFF',
            onChange: (v) => {
              commitSnapshot();
              updatePost({ grainEnabled: true, grainColor: Boolean(v) });
            },
          },
        ];
      }
      if (activePostGroup === 'chromatic') {
        return [
          {
            id: 'post:chr:on',
            code: 'ON',
            label: 'Aberração Cromática',
            kind: 'toggle',
            value: post.chromaticEnabled,
            displayValue: post.chromaticEnabled ? 'ON' : 'OFF',
            onChange: (v) => {
              commitSnapshot();
              updatePost({ chromaticEnabled: Boolean(v) });
            },
          },
          {
            id: 'post:chr:off',
            code: 'DESL',
            label: 'Deslocamento R/G/B',
            kind: 'slider',
            value: post.chromaticOffset,
            displayValue: formatParamValue(post.chromaticOffset, 0.5),
            min: 0.5,
            max: 30,
            step: 0.5,
            defaultValue: DEFAULT_POST.chromaticOffset,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ chromaticEnabled: true, chromaticOffset: Number(v) }),
          },
          {
            id: 'post:chr:rad',
            code: 'RAD',
            label: 'Modo Radial',
            kind: 'toggle',
            value: post.chromaticRadial,
            displayValue: post.chromaticRadial ? 'ON' : 'OFF',
            onChange: (v) => {
              commitSnapshot();
              updatePost({ chromaticEnabled: true, chromaticRadial: Boolean(v) });
            },
          },
        ];
      }
      if (activePostGroup === 'scanlines') {
        return [
          {
            id: 'post:crt:on',
            code: 'ON',
            label: 'Scanlines & CRT',
            kind: 'toggle',
            value: post.scanlinesEnabled,
            displayValue: post.scanlinesEnabled ? 'ON' : 'OFF',
            onChange: (v) => {
              commitSnapshot();
              updatePost({ scanlinesEnabled: Boolean(v) });
            },
          },
          {
            id: 'post:crt:op',
            code: 'OPAC',
            label: 'Opacidade CRT',
            kind: 'slider',
            value: post.scanlinesOpacity,
            displayValue: formatParamValue(post.scanlinesOpacity, 0.02),
            min: 0.02,
            max: 0.8,
            step: 0.02,
            defaultValue: DEFAULT_POST.scanlinesOpacity,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ scanlinesEnabled: true, scanlinesOpacity: Number(v) }),
          },
          {
            id: 'post:crt:sp',
            code: 'ESP',
            label: 'Espaçamento Linhas',
            kind: 'slider',
            value: post.scanlinesSpacing,
            displayValue: String(Math.round(post.scanlinesSpacing)),
            min: 2,
            max: 14,
            step: 1,
            defaultValue: DEFAULT_POST.scanlinesSpacing,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ scanlinesEnabled: true, scanlinesSpacing: Number(v) }),
          },
          {
            id: 'post:crt:crv',
            code: 'CURV',
            label: 'Curvatura CRT',
            kind: 'slider',
            value: post.crtCurve,
            displayValue: formatParamValue(post.crtCurve, 0.01),
            min: 0,
            max: 0.32,
            step: 0.01,
            defaultValue: DEFAULT_POST.crtCurve,
            onStartDrag: commitSnapshot,
            onChange: (v) => updatePost({ scanlinesEnabled: true, crtCurve: Number(v) }),
          },
        ];
      }
      // vignette
      return [
        {
          id: 'post:vig:on',
          code: 'ON',
          label: 'Vinheta Óptica',
          kind: 'toggle',
          value: post.vignetteEnabled,
          displayValue: post.vignetteEnabled ? 'ON' : 'OFF',
          onChange: (v) => {
            commitSnapshot();
            updatePost({ vignetteEnabled: Boolean(v) });
          },
        },
        {
          id: 'post:vig:int',
          code: 'INT',
          label: 'Intensidade Vinheta',
          kind: 'slider',
          value: post.vignetteIntensity,
          displayValue: formatParamValue(post.vignetteIntensity, 0.02),
          min: 0.05,
          max: 0.95,
          step: 0.02,
          defaultValue: DEFAULT_POST.vignetteIntensity,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePost({ vignetteEnabled: true, vignetteIntensity: Number(v) }),
        },
        {
          id: 'post:vig:rad',
          code: 'ABER',
          label: 'Abertura Vinheta',
          kind: 'slider',
          value: post.vignetteRadius,
          displayValue: formatParamValue(post.vignetteRadius, 0.02),
          min: 0.15,
          max: 0.9,
          step: 0.02,
          defaultValue: DEFAULT_POST.vignetteRadius,
          onStartDrag: commitSnapshot,
          onChange: (v) => updatePost({ vignetteEnabled: true, vignetteRadius: Number(v) }),
        },
      ];
    }

    // Mask domain
    if (!selectedLayer || selectedLayer.mask.mode === 'none') return [];
    const mask = selectedLayer.mask;
    const list: DialControlItem[] = [
      {
        id: 'mask:inv',
        code: 'INV',
        label: 'Inverter Máscara',
        kind: 'toggle',
        value: mask.invert,
        displayValue: mask.invert ? 'ON' : 'OFF',
        onChange: (v) => {
          commitSnapshot();
          updateLayerMask(selectedLayer.id, { invert: Boolean(v) });
        },
      },
      {
        id: 'mask:feather',
        code: 'SUAV',
        label: 'Suavidade (Feather)',
        kind: 'slider',
        value: mask.feather,
        displayValue: formatParamValue(mask.feather, 0.01),
        min: 0.01,
        max: 0.8,
        step: 0.01,
        defaultValue: DEFAULT_MASK.feather,
        onStartDrag: commitSnapshot,
        onChange: (v) => updateLayerMask(selectedLayer.id, { feather: Number(v) }),
      },
    ];

    if (mask.mode === 'radial') {
      list.splice(
        1,
        0,
        {
          id: 'mask:rad',
          code: 'RAIO',
          label: 'Raio Limpo',
          kind: 'slider',
          value: mask.radius,
          displayValue: formatParamValue(mask.radius, 0.01),
          min: 0.05,
          max: 0.95,
          step: 0.01,
          defaultValue: DEFAULT_MASK.radius,
          onStartDrag: commitSnapshot,
          onChange: (v) => updateLayerMask(selectedLayer.id, { radius: Number(v) }),
        },
        {
          id: 'mask:cx',
          code: 'POS X',
          label: 'Centro X',
          kind: 'slider',
          value: mask.centerX,
          displayValue: `${Math.round(mask.centerX * 100)}%`,
          min: 0,
          max: 1,
          step: 0.01,
          defaultValue: DEFAULT_MASK.centerX,
          onStartDrag: commitSnapshot,
          onChange: (v) => updateLayerMask(selectedLayer.id, { centerX: Number(v) }),
        },
        {
          id: 'mask:cy',
          code: 'POS Y',
          label: 'Centro Y',
          kind: 'slider',
          value: mask.centerY,
          displayValue: `${Math.round(mask.centerY * 100)}%`,
          min: 0,
          max: 1,
          step: 0.01,
          defaultValue: DEFAULT_MASK.centerY,
          onStartDrag: commitSnapshot,
          onChange: (v) => updateLayerMask(selectedLayer.id, { centerY: Number(v) }),
        }
      );
    } else if (mask.mode === 'linear') {
      list.splice(
        1,
        0,
        {
          id: 'mask:ang',
          code: 'ANG',
          label: 'Ângulo do Corte',
          kind: 'slider',
          value: mask.angle,
          displayValue: `${Math.round(mask.angle)}°`,
          min: 0,
          max: 360,
          step: 1,
          unit: '°',
          defaultValue: DEFAULT_MASK.angle,
          onStartDrag: commitSnapshot,
          onChange: (v) => updateLayerMask(selectedLayer.id, { angle: Number(v) }),
        },
        {
          id: 'mask:cx',
          code: 'POS X',
          label: 'Centro X',
          kind: 'slider',
          value: mask.centerX,
          displayValue: `${Math.round(mask.centerX * 100)}%`,
          min: 0,
          max: 1,
          step: 0.01,
          defaultValue: DEFAULT_MASK.centerX,
          onStartDrag: commitSnapshot,
          onChange: (v) => updateLayerMask(selectedLayer.id, { centerX: Number(v) }),
        },
        {
          id: 'mask:cy',
          code: 'POS Y',
          label: 'Centro Y',
          kind: 'slider',
          value: mask.centerY,
          displayValue: `${Math.round(mask.centerY * 100)}%`,
          min: 0,
          max: 1,
          step: 0.01,
          defaultValue: DEFAULT_MASK.centerY,
          onStartDrag: commitSnapshot,
          onChange: (v) => updateLayerMask(selectedLayer.id, { centerY: Number(v) }),
        }
      );
    } else if (mask.mode === 'luma') {
      list.splice(
        1,
        0,
        {
          id: 'mask:lmin',
          code: 'L.MIN',
          label: 'Luminância Mínima',
          kind: 'slider',
          value: mask.lumaMin,
          displayValue: formatParamValue(mask.lumaMin, 0.01),
          min: 0,
          max: 1,
          step: 0.01,
          defaultValue: DEFAULT_MASK.lumaMin,
          onStartDrag: commitSnapshot,
          onChange: (v) => updateLayerMask(selectedLayer.id, { lumaMin: Number(v) }),
        },
        {
          id: 'mask:lmax',
          code: 'L.MAX',
          label: 'Luminância Máxima',
          kind: 'slider',
          value: mask.lumaMax,
          displayValue: formatParamValue(mask.lumaMax, 0.01),
          min: 0,
          max: 1,
          step: 0.01,
          defaultValue: DEFAULT_MASK.lumaMax,
          onStartDrag: commitSnapshot,
          onChange: (v) => updateLayerMask(selectedLayer.id, { lumaMax: Number(v) }),
        }
      );
    }

    return list;
  }, [
    dialDomain,
    selectedLayer,
    recipe.pre,
    recipe.post,
    activePostGroup,
    commitSnapshot,
    updateLayer,
    updateLayerParam,
    updateLayerFilm,
    updateLayerMask,
    updatePre,
    updatePost,
  ]);

  const activeControl =
    dialControls.find((c) => c.id === selectedControlId) ??
    dialControls.find((c) => c.kind === 'slider') ??
    dialControls[0] ??
    null;

  const handleModeSwitch = (target: 'single' | 'layers') => {
    if (target === 'single' && recipe.layers.length > 1) {
      const kept = selectedLayer ? getLayerDisplayName(selectedLayer) : 'camada ativa';
      setStudioMode('single');
      onToast(`Modo Simples: mantida apenas "${kept}" (Desfazer restaura).`);
      return;
    }
    setStudioMode(target);
  };

  const handleSwitchDialDomain = (next: DialDomain) => {
    setDialDomain(next);
    setActiveTab(
      next === 'layer' ? 'adjust' : next === 'color' ? 'color' : next === 'post' ? 'post' : 'mask'
    );
  };

  const handleDeckTab = (tab: MobileDeckTab) => {
    setMobileDeckTab(tab);
    if (tab === 'dial') {
      setActiveTab(
        dialDomain === 'layer'
          ? 'adjust'
          : dialDomain === 'color'
            ? 'color'
            : dialDomain === 'post'
              ? 'post'
              : 'mask'
      );
    }
  };

  const activeLookLabel = selectedLayer
    ? getLayerDisplayName(selectedLayer).slice(0, 9).toUpperCase()
    : 'RAW';

  return (
    <section
      aria-label="Console tátil de edição"
      className="z-20 shrink-0 border-t border-[var(--border-strong)] bg-[var(--surface-0)] lg:hidden"
    >
      <input
        ref={lutInputRef}
        type="file"
        accept=".cube,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportLutFile(f);
          e.target.value = '';
        }}
      />

      {/* ─── CONTEXTUAL WORK TRAY (never overlays or covers the photo!) ─── */}
      {mobileDeckTab === 'looks' && (
        <div className="bg-[var(--surface-0)]">
          {/* Categories + Layer Arming Row */}
          <div className="dock-scroll flex items-center gap-1 overflow-x-auto border-b border-[var(--border-subtle)] px-2 py-1.5">
            <button
              type="button"
              aria-pressed={studioMode === 'layers'}
              onClick={() => handleModeSwitch(studioMode === 'layers' ? 'single' : 'layers')}
              className={`font-mono-num flex h-10 shrink-0 items-center gap-1 rounded-[2px] border px-2.5 text-[10px] font-semibold tracking-wider uppercase transition ${
                studioMode === 'layers'
                  ? 'border-[var(--film-tone)] bg-[#38bdf8]/15 text-[var(--film-tone)]'
                  : 'border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-2)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{studioMode === 'layers' ? `STK ${recipe.layers.length}` : '1×'}</span>
            </button>

            {studioMode === 'layers' && (
              <button
                type="button"
                disabled={atMaxLayers && addLayerArmed}
                aria-pressed={addLayerArmed && !atMaxLayers}
                onClick={() => setAddLayerArmed(atMaxLayers ? false : !addLayerArmed)}
                className={`font-mono-num flex h-10 shrink-0 items-center gap-1 rounded-[2px] border px-2.5 text-[10px] font-semibold tracking-wider uppercase transition ${
                  addLayerArmed && !atMaxLayers
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-1)]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {atMaxLayers
                    ? `MÁX ${MAX_LAYERS}/${MAX_LAYERS}`
                    : addLayerArmed
                      ? `EMPILHAR #${recipe.layers.length + 1}`
                      : selectedLayer
                        ? `TROCAR #${selectedLayerIndex}`
                        : 'EMPILHAR #1'}
                </span>
              </button>
            )}

            <div className="h-4 w-px shrink-0 bg-[var(--border-strong)]" />

            {CATEGORIES.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`font-mono-num flex h-10 shrink-0 items-center gap-1 rounded-[2px] border px-3 text-[10px] font-semibold tracking-wider uppercase transition ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--ink-2)]'
                  }`}
                >
                  {cat.id === 'film' && <Film className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* Film Family Sub-Filter Strip + Quick Search + Favorite Toggle */}
          {showFilmItems && (
            <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-0)]">
              <div className="flex items-center gap-1.5 px-2 pt-1.5 pb-1">
                <div className="relative flex min-w-0 flex-1 items-center">
                  <Search
                    className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--ink-3)]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={filmQuery}
                    onChange={(e) => setFilmQuery(e.target.value)}
                    placeholder="Buscar entre 68 filmes..."
                    aria-label="Buscar película por nome ou era"
                    className="font-mono-num h-9 w-full rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] pr-8 pl-8 text-[11px] text-[var(--ink-1)] placeholder:text-[var(--ink-3)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  {filmQuery && (
                    <button
                      type="button"
                      onClick={() => setFilmQuery('')}
                      aria-label="Limpar busca"
                      className="absolute right-1 flex h-7 w-7 items-center justify-center text-[var(--ink-2)]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {selectedLayer?.kind === 'film' &&
                  selectedLayer.film &&
                  selectedLayer.film.stock !== 'none' && (() => {
                    const stockId = selectedLayer.film.stock;
                    const isFav = favoriteFilmSet.has(stockId);
                    return (
                      <button
                        type="button"
                        aria-pressed={isFav}
                        onClick={() => toggleFavoriteFilm(stockId)}
                        aria-label={isFav ? 'Remover filme ativo dos favoritos' : 'Favoritar filme ativo'}
                        className={`font-mono-num flex h-9 shrink-0 items-center gap-1 rounded-[2px] border px-2.5 text-[10px] font-semibold uppercase transition ${
                          isFav
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-2)]'
                        }`}
                      >
                        <Star
                          className="h-3.5 w-3.5"
                          fill={isFav ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                        <span>{isFav ? 'FAV' : '+FAV'}</span>
                      </button>
                    );
                  })()}
              </div>
              <div
                role="group"
                aria-label="Famílias de película"
                className="dock-scroll flex items-center gap-1 overflow-x-auto px-2 pb-1.5"
              >
                {FILM_FAMILIES.map((fam) => {
                  const isActive = !filmQuery.trim() && activeFilmFamily === fam.id;
                  return (
                    <button
                      key={fam.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setFilmQuery('');
                        setActiveFilmFamily(fam.id);
                      }}
                      className={`font-mono-num flex h-9 shrink-0 items-center gap-1 rounded-[2px] border px-2.5 text-[10px] font-semibold tracking-wider uppercase transition ${
                        isActive
                          ? 'border-[var(--film-tone)] bg-[#38bdf8]/15 text-[var(--film-tone)]'
                          : 'border-transparent bg-[var(--surface-1)] text-[var(--ink-2)]'
                      }`}
                    >
                      <span>{fam.shortLabel}</span>
                      {fam.id === 'favorites' && favoriteFilms.length > 0 && (
                        <span>{favoriteFilms.length}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Flat Hairline Live Thumbnail Strip */}
          <div
            role="toolbar"
            aria-label={showFilmItems ? 'Perfis de película 35mm' : 'Efeitos digitais'}
            className="dock-scroll flex items-end gap-1.5 overflow-x-auto px-2 py-2"
          >
            {showFilmItems ? (
              <>
                {visibleFilmStocks.map((stock) => {
                  const selected = stock.id === 'none' ? isRaw : activeFilmIds.has(stock.id);
                  const isFav = favoriteFilmSet.has(stock.id);
                  const thumb = thumbnails[`film:${stock.id}`];
                  return (
                    <button
                      key={stock.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        const res = selectFilmFromDock(stock.id);
                        if (res === 'limit') {
                          onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
                        } else if (res === 'added') {
                          onToast(`Camada #${recipe.layers.length + 1}: ${stock.shortName}`);
                        }
                      }}
                      className="flex shrink-0 flex-col items-stretch text-left"
                    >
                      <div
                        className={`relative h-[58px] w-[58px] overflow-hidden border transition ${
                          selected
                            ? 'border-[var(--accent)]'
                            : 'border-[var(--border-strong)] bg-[var(--surface-1)]'
                        }`}
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={stock.name}
                            className="h-full w-full object-cover"
                            draggable={false}
                          />
                        ) : (
                          <div
                            className="h-full w-full"
                            style={{
                              background: `linear-gradient(135deg, ${stock.swatch[0]}, ${stock.swatch[1]})`,
                            }}
                          />
                        )}
                        {isFav && (
                          <span className="absolute top-0.5 right-0.5 bg-black/80 p-0.5 text-[var(--accent)]">
                            <Star className="h-2.5 w-2.5" fill="currentColor" aria-hidden="true" />
                          </span>
                        )}
                        <div className="absolute inset-x-0 bottom-0 flex h-[3px]">
                          <span className="flex-1" style={{ background: stock.swatch[0] }} />
                          <span className="flex-1" style={{ background: stock.swatch[1] }} />
                          <span className="flex-1" style={{ background: stock.swatch[2] }} />
                        </div>
                      </div>
                      <span
                        className={`font-mono-num mt-1 max-w-[58px] truncate text-[9px] font-semibold tracking-wide uppercase ${
                          selected ? 'text-[var(--accent)]' : 'text-[var(--ink-2)]'
                        }`}
                      >
                        {stock.shortName}
                      </span>
                    </button>
                  );
                })}
                {filmQuery.trim() && visibleFilmStocks.length <= 1 && (
                  <div className="font-mono-num flex h-[58px] items-center px-2 text-[10px] text-[var(--ink-2)]">
                    Nenhuma película para "{filmQuery.trim()}".
                  </div>
                )}
                {!filmQuery.trim() && activeFilmFamily === 'favorites' && favoriteFilms.length === 0 && (
                  <div className="font-mono-num flex h-[58px] items-center px-2 text-[10px] text-[var(--ink-2)]">
                    Toque em +FAV para fixar películas aqui.
                  </div>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={studioMode === 'single' ? isRaw : false}
                  onClick={() => {
                    if (studioMode === 'single') clearLayers();
                    else if (selectedLayer) removeLayer(selectedLayer.id);
                  }}
                  className="flex shrink-0 flex-col items-stretch text-left"
                >
                  <div
                    className={`relative flex h-[58px] w-[58px] items-center justify-center overflow-hidden border transition ${
                      studioMode === 'single' && isRaw
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-strong)] bg-[var(--surface-1)]'
                    }`}
                  >
                    {studioMode === 'layers' && selectedLayer ? (
                      <Trash2 className="h-4 w-4 text-[var(--danger-tone)]" aria-hidden="true" />
                    ) : thumbnails['effect:none'] ? (
                      <img
                        src={thumbnails['effect:none']}
                        alt="Limpo"
                        className="h-full w-full object-cover opacity-80"
                        draggable={false}
                      />
                    ) : (
                      <Sparkles className="h-4 w-4 text-[var(--ink-3)]" aria-hidden="true" />
                    )}
                    {studioMode === 'single' && (
                      <span className="font-mono-num absolute top-0.5 right-0.5 bg-black/85 px-1 text-[8px] font-semibold text-[var(--ink-1)]">
                        RAW
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono-num mt-1 max-w-[58px] truncate text-[9px] font-semibold uppercase ${
                      studioMode === 'single' && isRaw ? 'text-[var(--accent)]' : 'text-[var(--ink-2)]'
                    }`}
                  >
                    {studioMode === 'layers'
                      ? selectedLayer
                        ? `REM #${selectedLayerIndex}`
                        : 'LIMPO'
                      : 'LIMPO'}
                  </span>
                </button>

                {activeCategory === 'all' &&
                  quickFilmStocks.map((stock) => {
                    const selected = activeFilmIds.has(stock.id);
                    const thumb = thumbnails[`film:${stock.id}`];
                    return (
                      <button
                        key={`m-qfilm-${stock.id}`}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          const res = selectFilmFromDock(stock.id);
                          if (res === 'limit') {
                            onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
                          } else if (res === 'added') {
                            onToast(`Camada #${recipe.layers.length + 1}: ${stock.shortName}`);
                          }
                        }}
                        className="flex shrink-0 flex-col items-stretch text-left"
                      >
                        <div
                          className={`relative h-[58px] w-[58px] overflow-hidden border transition ${
                            selected
                              ? 'border-[var(--accent)]'
                              : 'border-[var(--border-strong)] bg-[var(--surface-1)]'
                          }`}
                        >
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={stock.name}
                              className="h-full w-full object-cover"
                              draggable={false}
                            />
                          ) : (
                            <div
                              className="h-full w-full"
                              style={{
                                background: `linear-gradient(135deg, ${stock.swatch[0]}, ${stock.swatch[1]})`,
                              }}
                            />
                          )}
                          <span className="font-mono-num absolute top-0.5 left-0.5 bg-[var(--film-tone)] px-1 text-[7.5px] font-bold text-black">
                            35MM
                          </span>
                        </div>
                        <span
                          className={`font-mono-num mt-1 max-w-[58px] truncate text-[9px] font-semibold uppercase ${
                            selected ? 'text-[var(--accent)]' : 'text-[var(--ink-2)]'
                          }`}
                        >
                          {stock.shortName}
                        </span>
                      </button>
                    );
                  })}

                {filteredEffects.map((fx) => {
                  const selected = activeEffectIds.has(fx.id);
                  const thumb = thumbnails[`effect:${fx.id}`];
                  return (
                    <button
                      key={fx.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        const res = selectEffectFromDock(fx.id);
                        if (res === 'limit') {
                          onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
                        } else if (res === 'added') {
                          onToast(`Camada #${recipe.layers.length + 1}: ${fx.shortName}`);
                        }
                      }}
                      className="flex shrink-0 flex-col items-stretch text-left"
                    >
                      <div
                        className={`relative h-[58px] w-[58px] overflow-hidden border transition ${
                          selected
                            ? 'border-[var(--accent)]'
                            : 'border-[var(--border-strong)] bg-[var(--surface-1)]'
                        }`}
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={fx.name}
                            className="h-full w-full object-cover"
                            draggable={false}
                          />
                        ) : (
                          <div className="font-mono-num flex h-full w-full items-center justify-center bg-[var(--surface-2)] text-[10px] font-semibold text-[var(--ink-3)]">
                            {fx.shortName.slice(0, 3)}
                          </div>
                        )}
                        {fx.badge && (
                          <span className="font-mono-num absolute top-0.5 right-0.5 bg-black/85 px-1 text-[7.5px] font-semibold text-[var(--accent)]">
                            {fx.badge}
                          </span>
                        )}
                      </div>
                      <span
                        className={`font-mono-num mt-1 max-w-[58px] truncate text-[9px] font-semibold uppercase ${
                          selected ? 'text-[var(--accent)]' : 'text-[var(--ink-2)]'
                        }`}
                      >
                        {fx.shortName}
                      </span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>
      )}

      {mobileDeckTab === 'dial' && (
        <div className="bg-[var(--surface-1)]">
          {/* Domain Selector Bar: CAMADA | COR | ACAB. | MÁSC. + Reset */}
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--surface-0)]">
            <div className="grid flex-1 grid-cols-4 divide-x divide-[var(--border-subtle)]">
              {(
                [
                  { id: 'layer', label: 'CAMADA' },
                  { id: 'color', label: 'COR' },
                  { id: 'post', label: 'ACAB.' },
                  { id: 'mask', label: 'MÁSC.' },
                ] as { id: DialDomain; label: string }[]
              ).map((dom) => {
                const active = dialDomain === dom.id;
                return (
                  <button
                    key={dom.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSwitchDialDomain(dom.id)}
                    className={`font-mono-num h-11 text-[10px] font-semibold tracking-wider uppercase transition ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--ink-2)]'
                    }`}
                  >
                    {dom.label}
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
                else if (dialDomain === 'mask' && selectedLayer) resetLayerMask(selectedLayer.id);
              }}
              aria-label="Resetar seção atual"
              title="Resetar seção atual"
              className="flex h-11 w-11 shrink-0 items-center justify-center border-l border-[var(--border-subtle)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Active Layer Identity, Quick Film Swap & Favorite Bar */}
          {dialDomain === 'layer' && selectedLayer && (
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-0)] px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="font-mono-num text-[10px] text-[var(--ink-3)]">
                  #{selectedLayerIndex}
                </span>
                <span className="font-mono-num border border-[var(--border-strong)] px-1 text-[9px] font-bold text-[var(--ink-2)]">
                  {selectedLayer.kind === 'film'
                    ? '35MM'
                    : selectedLayer.kind === 'lut'
                      ? 'LUT'
                      : 'FX'}
                </span>
                {selectedLayer.kind === 'film' && selectedLayer.film ? (
                  <select
                    aria-label="Trocar película da camada ativa"
                    value={selectedLayer.film.stock}
                    onChange={(e) =>
                      changeFilmLayerStock(selectedLayer.id, e.target.value as FilmStockId)
                    }
                    className="font-mono-num min-w-0 flex-1 truncate rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-1)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-1)]"
                  >
                    {FILM_STOCKS.filter((s) => s.id !== 'none').map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shortName} · {s.era}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="truncate text-xs font-semibold text-[var(--ink-1)]">
                    {getLayerDisplayName(selectedLayer)}
                  </span>
                )}
              </div>
              {selectedLayer.kind === 'film' &&
                selectedLayer.film &&
                selectedLayer.film.stock !== 'none' && (() => {
                  const sid = selectedLayer.film.stock;
                  const isFav = favoriteFilmSet.has(sid);
                  return (
                    <button
                      type="button"
                      aria-pressed={isFav}
                      onClick={() => toggleFavoriteFilm(sid)}
                      aria-label={isFav ? 'Remover dos favoritos' : 'Favoritar película'}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border ${
                        isFav
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--ink-2)]'
                      }`}
                    >
                      <Star
                        className="h-3.5 w-3.5"
                        fill={isFav ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })()}
            </div>
          )}

          {/* Sub-selector for Post groups or Mask modes */}
          {dialDomain === 'post' && (
            <div className="dock-scroll flex items-center gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--surface-0)] px-2 py-1.5">
              {(
                [
                  { id: 'grain', label: 'GRÃO', on: recipe.post.grainEnabled },
                  { id: 'halation', label: 'HALATION', on: recipe.post.halationEnabled },
                  { id: 'bloom', label: 'BLOOM', on: recipe.post.bloomEnabled },
                  { id: 'vignette', label: 'VINHETA', on: recipe.post.vignetteEnabled },
                  { id: 'chromatic', label: 'CROMÁT.', on: recipe.post.chromaticEnabled },
                  { id: 'scanlines', label: 'CRT', on: recipe.post.scanlinesEnabled },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={activePostGroup === g.id}
                  onClick={() => setActivePostGroup(g.id)}
                  className={`font-mono-num flex h-9 shrink-0 items-center gap-1.5 rounded-[2px] border px-2.5 text-[10px] font-semibold uppercase ${
                    activePostGroup === g.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-1)] text-[var(--ink-2)]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 ${
                      g.on ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  />
                  <span>{g.label}</span>
                </button>
              ))}
            </div>
          )}

          {dialDomain === 'mask' && selectedLayer && (
            <div className="grid grid-cols-4 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] bg-[var(--surface-0)]">
              {(
                [
                  { id: 'none', label: 'OFF' },
                  { id: 'radial', label: 'RADIAL' },
                  { id: 'linear', label: 'LINEAR' },
                  { id: 'luma', label: 'LUZ' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selectedLayer.mask.mode === m.id}
                  onClick={() => {
                    commitSnapshot();
                    updateLayerMask(selectedLayer.id, { mode: m.id });
                  }}
                  className={`font-mono-num h-10 text-[10px] font-semibold uppercase ${
                    selectedLayer.mask.mode === m.id
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--ink-2)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          {/* Active Control (TickDial / Select / Toggle / Color) */}
          {activeControl ? (
            <>
              {activeControl.kind === 'slider' ? (
                <TickDial
                  code={activeControl.code}
                  label={activeControl.label}
                  value={Number(activeControl.value)}
                  min={activeControl.min ?? 0}
                  max={activeControl.max ?? 1}
                  step={activeControl.step ?? 0.01}
                  unit={activeControl.unit}
                  defaultValue={activeControl.defaultValue}
                  onStartDrag={activeControl.onStartDrag}
                  onChange={(v) => activeControl.onChange(v)}
                />
              ) : activeControl.kind === 'select' && activeControl.options ? (
                <div className="px-3 py-2">
                  <SelectRow
                    label={activeControl.label}
                    value={String(activeControl.value)}
                    options={activeControl.options}
                    onChange={(v) => activeControl.onChange(v)}
                  />
                </div>
              ) : activeControl.kind === 'toggle' ? (
                <div className="px-3 py-2">
                  <ToggleRow
                    label={activeControl.label}
                    checked={Boolean(activeControl.value)}
                    onChange={(v) => activeControl.onChange(v)}
                  />
                </div>
              ) : (
                <div className="px-3 py-2">
                  <ColorRow
                    label={activeControl.label}
                    value={String(activeControl.value)}
                    onStartEdit={activeControl.onStartDrag}
                    onChange={(v) => activeControl.onChange(v)}
                  />
                </div>
              )}

              {/* Scrubbable Parameter Chips Strip */}
              <div className="dock-scroll flex divide-x divide-[var(--border-subtle)] overflow-x-auto border-t border-[var(--border-subtle)] bg-[var(--surface-0)]">
                {dialControls.map((ctrl) => {
                  const sel = ctrl.id === activeControl.id;
                  return (
                    <button
                      key={ctrl.id}
                      type="button"
                      aria-pressed={sel}
                      onClick={() => setSelectedControlId(ctrl.id)}
                      className={`shrink-0 px-3 py-1.5 text-center transition ${
                        sel
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--ink-2)]'
                      }`}
                    >
                      <div className="font-mono-num text-[9px] font-semibold tracking-wider uppercase">
                        {ctrl.code}
                      </div>
                      <div className="font-mono-num mt-0.5 text-[10px] opacity-90">
                        {ctrl.displayValue}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="px-3 py-4 text-center text-xs text-[var(--ink-2)]">
              {dialDomain === 'mask'
                ? selectedLayer
                  ? 'Escolha Radial, Linear ou Luz acima para mascarar esta camada.'
                  : 'Selecione um Look primeiro para aplicar máscara.'
                : 'Foto limpa (RAW). Escolha um estilo em LOOKS ou ajuste em COR.'}
            </div>
          )}
        </div>
      )}

      {mobileDeckTab === 'stack' && (
        <div className="bg-[var(--surface-1)]">
          {/* Quick Stack Actions */}
          <div className="grid grid-cols-4 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] bg-[var(--surface-0)]">
            <button
              type="button"
              aria-pressed={studioMode === 'layers'}
              onClick={() => handleModeSwitch(studioMode === 'layers' ? 'single' : 'layers')}
              className={`font-mono-num h-11 text-[10px] font-semibold uppercase ${
                studioMode === 'layers'
                  ? 'bg-[#38bdf8]/15 text-[var(--film-tone)]'
                  : 'bg-[var(--accent-soft)] text-[var(--accent)]'
              }`}
            >
              {studioMode === 'layers' ? 'STACK ON' : 'ATIVAR'}
            </button>
            <button
              type="button"
              disabled={atMaxLayers}
              onClick={() => {
                setStudioMode('layers');
                setAddLayerArmed(true);
                setActiveCategory('glitch');
                setMobileDeckTab('looks');
              }}
              className="font-mono-num flex h-11 items-center justify-center gap-1 text-[10px] font-semibold text-[var(--accent)] uppercase disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>FX</span>
            </button>
            <button
              type="button"
              disabled={atMaxLayers}
              onClick={() => {
                setStudioMode('layers');
                setAddLayerArmed(true);
                setActiveCategory('film');
                setMobileDeckTab('looks');
              }}
              className="font-mono-num flex h-11 items-center justify-center gap-1 text-[10px] font-semibold text-[var(--film-tone)] uppercase disabled:opacity-40"
            >
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              <span>35MM</span>
            </button>
            <button
              type="button"
              onClick={() => lutInputRef.current?.click()}
              className="font-mono-num flex h-11 items-center justify-center gap-1 text-[10px] font-semibold text-[var(--lut-tone)] uppercase"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>.CUBE</span>
            </button>
          </div>

          {/* Compact Scrollable Stack List (bounded height so photo stays unobstructed) */}
          <div className="studio-scroll max-h-[184px] divide-y divide-[var(--border-subtle)] overflow-y-auto">
            {recipe.layers.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-[var(--ink-2)]">
                Nenhuma camada ativa (RAW). Toque em +FX, +35MM ou LOOKS.
              </div>
            ) : (
              [...recipe.layers].reverse().map((layer, revIdx) => {
                const actualIdx = recipe.layers.length - 1 - revIdx;
                const isSel = selectedLayer?.id === layer.id;
                const isSolo = soloLayerId === layer.id;
                const kindBadge =
                  layer.kind === 'film' ? '35MM' : layer.kind === 'lut' ? 'LUT' : 'FX';

                return (
                  <div
                    key={layer.id}
                    className={`px-2 py-1.5 ${
                      isSel ? 'bg-[var(--accent-soft)]' : 'bg-[var(--surface-1)]'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-pressed={layer.enabled}
                        onClick={() => toggleLayerEnabled(layer.id)}
                        aria-label={layer.enabled ? 'Ocultar camada' : 'Mostrar camada'}
                        className="flex h-10 w-10 shrink-0 items-center justify-center text-[var(--ink-2)]"
                      >
                        {layer.enabled ? (
                          <Eye className="h-4 w-4 text-[var(--ink-1)]" aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-4 w-4 text-[var(--ink-3)]" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          selectLayer(layer.id);
                          setDialDomain('layer');
                          handleDeckTab('dial');
                        }}
                        className="min-w-0 flex-1 py-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num text-[10px] text-[var(--ink-3)]">
                            #{actualIdx + 1}
                          </span>
                          <span className="font-mono-num border border-[var(--border-strong)] px-1 text-[9px] font-semibold text-[var(--ink-2)]">
                            {kindBadge}
                          </span>
                          <span
                            className={`truncate text-xs font-medium ${
                              layer.enabled ? 'text-[var(--ink-1)]' : 'text-[var(--ink-3)] line-through'
                            }`}
                          >
                            {getLayerDisplayName(layer)}
                          </span>
                        </div>
                        <div className="font-mono-num mt-0.5 text-[9.5px] text-[var(--ink-3)]">
                          {Math.round(layer.opacity * 100)}% · {layer.blendMode}
                          {layer.mask.mode !== 'none' ? ` · másc:${layer.mask.mode}` : ''}
                        </div>
                      </button>

                      <button
                        type="button"
                        aria-pressed={isSolo}
                        onClick={() => toggleSoloLayer(layer.id)}
                        aria-label="Isolar camada"
                        className={`font-mono-num flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border text-[11px] font-bold ${
                          isSolo
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'border-[var(--border-subtle)] text-[var(--ink-2)]'
                        }`}
                      >
                        S
                      </button>
                    </div>

                    <div className="mt-1 flex items-center justify-between border-t border-[var(--border-subtle)] pt-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={actualIdx === recipe.layers.length - 1}
                          onClick={() => moveLayer(layer.id, 'up')}
                          aria-label="Subir camada"
                          className="flex h-10 w-10 items-center justify-center text-[var(--ink-2)] disabled:opacity-25"
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={actualIdx === 0}
                          onClick={() => moveLayer(layer.id, 'down')}
                          aria-label="Descer camada"
                          className="flex h-10 w-10 items-center justify-center text-[var(--ink-2)] disabled:opacity-25"
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={atMaxLayers}
                          onClick={() => {
                            if (!duplicateLayer(layer.id)) {
                              onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
                            }
                          }}
                          aria-label="Duplicar camada"
                          className="flex h-10 w-10 items-center justify-center text-[var(--ink-2)] disabled:opacity-25"
                        >
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeLayer(layer.id)}
                          aria-label="Remover camada"
                          className="flex h-10 w-10 items-center justify-center text-[var(--danger-tone)]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}

            {luts.length > 0 ? (
              <div className="dock-scroll flex items-center gap-1.5 overflow-x-auto bg-[var(--surface-0)] px-2 py-1.5">
                <span className="font-mono-num shrink-0 text-[9px] text-[var(--ink-3)] uppercase">
                  LUTS:
                </span>
                {luts.map((lut) => (
                  <div
                    key={lut.id}
                    className="flex shrink-0 items-center border border-[var(--border-strong)] bg-[var(--surface-1)]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (!addLutLayer(lut.id, lut.name, true)) {
                          onToast(`Limite de ${MAX_LAYERS} camadas atingido.`);
                        }
                      }}
                      className="font-mono-num h-9 px-2.5 text-[10px] text-[var(--lut-tone)]"
                    >
                      +{lut.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteLut(lut.id)}
                      aria-label={`Excluir LUT ${lut.name}`}
                      className="flex h-9 w-9 items-center justify-center border-l border-[var(--border-subtle)] text-[var(--ink-3)]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 bg-[var(--surface-0)] px-3 py-2 text-[10px] text-[var(--ink-3)]">
                <span>LUTs .cube 3D ficam salvas offline no dispositivo.</span>
                <button
                  type="button"
                  onClick={() => lutInputRef.current?.click()}
                  className="font-mono-num shrink-0 text-[10px] font-semibold text-[var(--lut-tone)] uppercase"
                >
                  + IMPORTAR
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {mobileDeckTab === 'crop' && (
        <div className="bg-[var(--surface-1)]">
          {/* Aspect Ratio Strip */}
          <div className="grid grid-cols-7 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] bg-[var(--surface-0)]">
            {ASPECT_OPTIONS.map((opt) => {
              const sel = recipe.crop.aspect === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => {
                    commitSnapshot();
                    if (opt.id === 'original') setCropDialTarget('rotation');
                    updateCrop({ aspect: opt.id });
                  }}
                  className={`font-mono-num h-11 text-[10px] font-semibold transition ${
                    sel
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--ink-2)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Crop TickDial (Horizon / Pan X / Pan Y) */}
          {effectiveCropDial === 'rotation' ? (
            <TickDial
              code="HORIZ"
              label="Endireitar Horizonte"
              value={recipe.crop.rotation}
              min={-45}
              max={45}
              step={0.5}
              unit="°"
              defaultValue={0}
              onStartDrag={commitSnapshot}
              onChange={(rotation) => updateCrop({ rotation })}
            />
          ) : effectiveCropDial === 'panX' ? (
            <TickDial
              code="PAN X"
              label="Deslocar Horizontal"
              value={recipe.crop.panX}
              min={-1}
              max={1}
              step={0.02}
              defaultValue={0}
              onStartDrag={commitSnapshot}
              onChange={(panX) => updateCrop({ panX })}
            />
          ) : (
            <TickDial
              code="PAN Y"
              label="Deslocar Vertical"
              value={recipe.crop.panY}
              min={-1}
              max={1}
              step={0.02}
              defaultValue={0}
              onStartDrag={commitSnapshot}
              onChange={(panY) => updateCrop({ panY })}
            />
          )}

          {/* Transform Actions Row */}
          <div className="grid grid-cols-5 divide-x divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] bg-[var(--surface-0)]">
            <button
              type="button"
              onClick={() => {
                commitSnapshot();
                updateCrop({ quarterTurns: (recipe.crop.quarterTurns + 1) % 4 });
              }}
              className="font-mono-num flex h-11 items-center justify-center gap-1 text-[10px] text-[var(--ink-1)]"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>90°</span>
            </button>
            <button
              type="button"
              aria-pressed={recipe.crop.flipH}
              onClick={() => {
                commitSnapshot();
                updateCrop({ flipH: !recipe.crop.flipH });
              }}
              className={`font-mono-num flex h-11 items-center justify-center gap-1 text-[10px] ${
                recipe.crop.flipH ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--ink-2)]'
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>H</span>
            </button>
            <button
              type="button"
              aria-pressed={recipe.crop.flipV}
              onClick={() => {
                commitSnapshot();
                updateCrop({ flipV: !recipe.crop.flipV });
              }}
              className={`font-mono-num flex h-11 items-center justify-center gap-1 text-[10px] ${
                recipe.crop.flipV ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--ink-2)]'
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>V</span>
            </button>
            <button
              type="button"
              disabled={recipe.crop.aspect === 'original'}
              onClick={() =>
                setCropDialTarget((cur) =>
                  cur === 'rotation' ? 'panX' : cur === 'panX' ? 'panY' : 'rotation'
                )
              }
              className={`font-mono-num h-11 text-[10px] font-semibold uppercase disabled:opacity-30 ${
                effectiveCropDial !== 'rotation'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--ink-2)]'
              }`}
            >
              {effectiveCropDial === 'rotation' ? 'PAN' : effectiveCropDial.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={() => {
                setCropDialTarget('rotation');
                resetCrop();
              }}
              aria-label="Resetar recorte"
              className="flex h-11 items-center justify-center text-[var(--ink-2)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* ─── MBL 4-CELL HARDWARE THUMB DECK ─── */}
      <nav
        aria-label="Modos do estúdio"
        className="pb-safe grid grid-cols-4 divide-x divide-[var(--border-subtle)] border-t border-[var(--border-strong)] bg-[var(--surface-0)]"
      >
        {(
          [
            { id: 'looks', idx: '01', label: 'LOOKS', val: activeLookLabel },
            {
              id: 'dial',
              idx: '02',
              label: 'DIAL',
              val: activeControl ? activeControl.code : dialDomain.toUpperCase(),
            },
            { id: 'stack', idx: '03', label: 'STACK', val: `${activeLayersCount} LYR` },
            {
              id: 'crop',
              idx: '04',
              label: 'FRAME',
              val: recipe.crop.aspect === 'original' ? 'ORIG' : recipe.crop.aspect,
            },
          ] as { id: MobileDeckTab; idx: string; label: string; val: string }[]
        ).map((cell) => {
          const sel = mobileDeckTab === cell.id;
          return (
            <button
              key={cell.id}
              type="button"
              aria-current={sel ? 'page' : undefined}
              onClick={() => handleDeckTab(cell.id)}
              className={`relative min-h-[50px] px-2.5 py-2 text-left transition ${
                sel ? 'bg-[var(--accent-soft)]' : 'bg-[var(--surface-0)] hover:bg-[var(--surface-1)]'
              }`}
            >
              {sel && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[2px] bg-[var(--accent)]"
                />
              )}
              <div className="font-mono-num flex items-center justify-between text-[9px] tracking-wider text-[var(--ink-3)] uppercase">
                <span>{cell.label}</span>
                <span>{cell.idx}</span>
              </div>
              <div
                className={`font-mono-num mt-1 truncate text-[11px] font-semibold uppercase ${
                  sel ? 'text-[var(--accent)]' : 'text-[var(--ink-1)]'
                }`}
              >
                {cell.val}
              </div>
            </button>
          );
        })}
      </nav>
    </section>
  );
}
