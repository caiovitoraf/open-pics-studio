/**
 * Single tool schema for the whole editor (ARC-02).
 * Mobile and desktop render the SAME list, in the same order, with the same names.
 * Builders are pure: they read the recipe and return tools whose `apply` writes through the store.
 * History is handled by the renderer: one snapshot per gesture (range) or per discrete change.
 */
import type { LucideIcon } from 'lucide-react';
import {
  CalendarDays,
  History,
  Aperture,
  ArrowDown,
  ArrowUp,
  Blend,
  Circle,
  CircleDashed,
  Contrast,
  Copy,
  Dices,
  Droplets,
  Eye,
  Focus,
  Grip,
  Layers,
  Lightbulb,
  Moon,
  Palette,
  Pencil,
  Rainbow,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  SunMedium,
  Sunset,
  Thermometer,
  Trash2,
  Tv,
} from 'lucide-react';
import {
  BLEND_MODE_LABELS,
  CROP_BOUNDS,
  FILM_BOUNDS,
  MASK_BOUNDS,
  POST_BOUNDS,
  PRE_SLIDER_SPECS,
} from '../effects/controlSchemas';
import { getFilmStockById } from '../effects/filmStocks';
import { isoDateToPhotoDate, paramsToIsoDate, photoDateToParams } from '../engine/photoDate';
import { createFilmLayerParams, DEFAULT_MASK, DEFAULT_PRE, getEffectById } from '../effects/registry';
import type {
  BlendMode,
  EffectLayer,
  FilmLayerParams,
  MaskSettings,
  PostSettings,
  PreAdjustments,
  ToneCurveChannel,
  ToneCurvePoint,
  ToneCurveSettings,
} from '../types/editor';

export type ToolKind = 'range' | 'toggle' | 'choice' | 'color' | 'action' | 'curve' | 'date';
export type ToolValue = number | boolean | string;

export interface ToolItem {
  id: string;
  label: string;
  icon: LucideIcon;
  kind: ToolKind;
  // range
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  /** Physical ruler length (px) for the whole range; default depends on the step count. */
  rulerLength?: number;
  // toggle
  checked?: boolean;
  // choice
  options?: { value: string; label: string; color?: string }[];
  selected?: string;
  // color
  color?: string;
  // date ("YYYY-MM-DD"; apply receives the same format)
  date?: string;
  // curve
  toneCurve?: ToneCurveSettings;
  onChangeCurve?: (channel: ToneCurveChannel, points: ToneCurvePoint[]) => void;
  onResetCurve?: () => void;
  /** True when the value differs from its default (shown as a dot on the tool). */
  dirty: boolean;
  /** Destructive actions are styled in red. */
  danger?: boolean;
  /** Writes a value (range/toggle/choice/color) or runs the action. */
  apply: (v?: ToolValue) => void;
  /** Sub-parameters, shown when the tool is opened. */
  children?: ToolItem[];
}

const near = (a: number, b: number, step: number) => Math.abs(a - b) <= step * 0.5;

// ─── Ajustes rápidos (topo do Acabamento) ─────────────────────────────────

/** The only global adjustments left in the UI: the app is about styles, not raw editing. */
const QUICK_ADJUST: { key: 'exposure' | 'contrast' | 'saturation' | 'temperature'; label: string; icon: LucideIcon }[] = [
  { key: 'exposure', label: 'Brilho', icon: Sun },
  { key: 'contrast', label: 'Contraste', icon: Contrast },
  { key: 'saturation', label: 'Saturação', icon: Droplets },
  { key: 'temperature', label: 'Temperatura', icon: Thermometer },
];

/**
 * Brilho is stored as exposure in EV (−2…2) but shown on the same −100…100 scale as the
 * other quick adjustments, so nobody has to read "0.35 EV".
 */
const BRIGHTNESS_SCALE = 50;

export function buildQuickAdjustTools(
  pre: PreAdjustments,
  updatePre: (patch: Partial<PreAdjustments>) => void
): ToolItem[] {
  return QUICK_ADJUST.map(({ key, label, icon }) => {
    const spec = PRE_SLIDER_SPECS.find((sp) => sp.key === key)!;
    const def = DEFAULT_PRE[key];
    if (key === 'exposure') {
      const shown = Math.round(pre.exposure * BRIGHTNESS_SCALE);
      return {
        id: 'pre.exposure',
        label,
        icon,
        kind: 'range' as const,
        value: shown,
        min: Math.round(spec.min * BRIGHTNESS_SCALE),
        max: Math.round(spec.max * BRIGHTNESS_SCALE),
        step: 1,
        defaultValue: Math.round(def * BRIGHTNESS_SCALE),
        dirty: shown !== Math.round(def * BRIGHTNESS_SCALE),
        apply: (v?: ToolValue) => updatePre({ exposure: Number(v) / BRIGHTNESS_SCALE }),
      };
    }
    const value = pre[key];
    return {
      id: `pre.${key}`,
      label,
      icon,
      kind: 'range' as const,
      value,
      min: spec.min,
      max: spec.max,
      step: spec.step,
      defaultValue: def,
      dirty: !near(value, def, spec.step),
      apply: (v?: ToolValue) => updatePre({ [key]: Number(v) }),
    };
  });
}

/** Acabamento = the four quick adjustments, then the finishing effects. */
export function buildFinishTools(
  pre: PreAdjustments,
  post: PostSettings,
  updatePre: (patch: Partial<PreAdjustments>) => void,
  updatePost: (patch: Partial<PostSettings>) => void,
  filmHasHalation = false
): ToolItem[] {
  return [...buildQuickAdjustTools(pre, updatePre), ...buildTextureTools(post, updatePost, filmHasHalation)];
}

// ─── Textura (finishing effects) ───────────────────────────────────────────

type PostKey = keyof typeof POST_BOUNDS;

function postRange(
  post: PostSettings,
  key: PostKey,
  label: string,
  icon: LucideIcon,
  defaultValue: number,
  updatePost: (p: Partial<PostSettings>) => void,
  unit = ''
): ToolItem {
  const b = POST_BOUNDS[key];
  const value = post[key] as number;
  return {
    id: `post.${key}`,
    label,
    icon,
    kind: 'range',
    value,
    min: b.min,
    max: b.max,
    step: b.step,
    unit,
    defaultValue,
    dirty: !near(value, defaultValue, b.step),
    apply: (v) => updatePost({ [key]: Number(v) } as Partial<PostSettings>),
  };
}

/**
 * A finishing effect is ONE tool whose value is its strength: 0 = off. No separate on/off switch.
 */
function postEffect(
  post: PostSettings,
  enabledKey: keyof PostSettings,
  amountKey: PostKey,
  id: string,
  label: string,
  icon: LucideIcon,
  updatePost: (p: Partial<PostSettings>) => void,
  children: ToolItem[]
): ToolItem {
  const b = POST_BOUNDS[amountKey];
  const enabled = Boolean(post[enabledKey]);
  const value = enabled ? (post[amountKey] as number) : 0;
  return {
    id,
    label,
    icon,
    kind: 'range',
    value,
    min: 0,
    max: b.max,
    step: b.step,
    defaultValue: 0,
    dirty: value > 0,
    apply: (v) => {
      const n = Number(v);
      updatePost({ [enabledKey]: n > 0, [amountKey]: n } as Partial<PostSettings>);
    },
    children,
  };
}

export function buildTextureTools(
  post: PostSettings,
  updatePost: (patch: Partial<PostSettings>) => void,
  filmHasHalation = false
): ToolItem[] {
  return [
    postEffect(post, 'grainEnabled', 'grainIntensity', 'post.grain', 'Grão', Grip, updatePost, [
      postRange(post, 'grainSize', 'Tamanho do grão', Grip, 1.25, updatePost),
      {
        id: 'post.grainColor',
        label: 'Grão colorido',
        icon: Palette,
        kind: 'toggle',
        checked: post.grainColor,
        dirty: post.grainColor,
        apply: (v) => updatePost({ grainColor: Boolean(v) }),
      },
      postRange(post, 'grainSeed', 'Variação', Sparkles, 1, updatePost),
    ]),
    postEffect(
      post,
      'halationEnabled',
      'halationIntensity',
      'post.halation',
      filmHasHalation ? 'Halo extra' : 'Halo',
      Sunset,
      updatePost,
      [
        postRange(post, 'halationThreshold', 'A partir de qual luz', SunMedium, 0.84, updatePost),
        postRange(post, 'halationRadius', 'Espalhamento', CircleDashed, 10, updatePost, ' px'),
      ]
    ),
    postEffect(post, 'bloomEnabled', 'bloomIntensity', 'post.bloom', 'Bloom', Lightbulb, updatePost, [
      postRange(post, 'bloomThreshold', 'A partir de qual luz', SunMedium, 0.58, updatePost),
      postRange(post, 'bloomRadius', 'Espalhamento', CircleDashed, 10, updatePost, ' px'),
    ]),
    postEffect(post, 'vignetteEnabled', 'vignetteIntensity', 'post.vignette', 'Vinheta', Circle, updatePost, [
      postRange(post, 'vignetteRadius', 'Tamanho', Circle, 0.65, updatePost),
    ]),
    postEffect(post, 'chromaticEnabled', 'chromaticOffset', 'post.chromatic', 'Aberração', Rainbow, updatePost, [
      {
        id: 'post.chromaticRadial',
        label: 'Só nas bordas',
        icon: Aperture,
        kind: 'toggle',
        checked: post.chromaticRadial,
        dirty: !post.chromaticRadial,
        apply: (v) => updatePost({ chromaticRadial: Boolean(v) }),
      },
    ]),
    postEffect(post, 'scanlinesEnabled', 'scanlinesOpacity', 'post.scanlines', 'Linhas de TV', Tv, updatePost, [
      postRange(post, 'scanlinesSpacing', 'Espaçamento', SlidersHorizontal, 4, updatePost, ' px'),
      postRange(post, 'crtCurve', 'Curvatura da tela', Tv, 0, updatePost),
    ]),
  ];
}

// ─── Controles do look (filme / efeito / LUT da camada) ────────────────────

export interface LayerActions {
  updateLayer: (id: string, patch: Partial<EffectLayer>) => void;
  updateLayerFilm: (id: string, patch: Partial<FilmLayerParams>) => void;
  updateLayerParam: (id: string, key: string, value: number | string | boolean) => void;
  updateLayerMask: (id: string, patch: Partial<MaskSettings>) => void;
}

function intensityTool(layer: EffectLayer, a: LayerActions): ToolItem {
  const value = Math.round(layer.opacity * 100);
  return {
    id: 'layer.opacity',
    label: 'Intensidade',
    icon: SlidersHorizontal,
    kind: 'range',
    value,
    min: 0,
    max: 100,
    step: 1,
    unit: '%',
    defaultValue: 100,
    dirty: value !== 100,
    apply: (v) => a.updateLayer(layer.id, { opacity: Number(v) / 100 }),
  };
}

const FILM_TOOL_META: { key: Exclude<keyof FilmLayerParams, 'stock' | 'colorOnly'>; label: string; icon: LucideIcon; unit?: string }[] = [
  { key: 'age', label: 'Idade da foto', icon: History },
  { key: 'glow', label: 'Brilho das luzes', icon: Lightbulb },
  { key: 'warmth', label: 'Calor do filme', icon: Thermometer },
  { key: 'saturation', label: 'Cor do filme', icon: Droplets },
  { key: 'contrast', label: 'Contraste do filme', icon: Contrast },
  { key: 'fade', label: 'Desbotado', icon: CircleDashed },
  { key: 'highlightRolloff', label: 'Suavizar altas luzes', icon: SunMedium },
  { key: 'grain', label: 'Grão do filme', icon: Sparkles },
  { key: 'halation', label: 'Halo do filme', icon: Sunset },
];

export function buildLookTools(layer: EffectLayer, a: LayerActions): ToolItem[] {
  const tools: ToolItem[] = [intensityTool(layer, a)];

  if (layer.kind === 'film' && layer.film) {
    const f = layer.film;
    const defs = createFilmLayerParams(f.stock);
    const stock = getFilmStockById(f.stock);
    const filmRange = (key: Exclude<keyof FilmLayerParams, 'stock' | 'colorOnly'>, label: string, icon: LucideIcon, unit = ''): ToolItem => {
      const b = FILM_BOUNDS[key];
      const value = f[key];
      return {
        id: `film.${key}`,
        label,
        icon,
        kind: 'range',
        value,
        min: b.min,
        max: b.max,
        step: b.step,
        unit,
        defaultValue: defs[key],
        dirty: !near(value, defs[key], b.step),
        apply: (v) => a.updateLayerFilm(layer.id, { [key]: Number(v) }),
      };
    };
    tools.push({
      id: 'film.colorOnly',
      label: 'Só a cor',
      icon: Palette,
      kind: 'toggle',
      checked: Boolean(f.colorOnly),
      dirty: Boolean(f.colorOnly),
      apply: (v) => a.updateLayerFilm(layer.id, { colorOnly: Boolean(v) }),
    });
    for (const m of FILM_TOOL_META) {
      // Digital cameras were never paper prints: no aging.
      if ((m.key === 'age' || m.key === 'glow') && stock.isDigicam) continue;
      tools.push(filmRange(m.key, m.label, m.icon, m.unit));
    }
    if (stock.isDigicam) {
      tools.push(filmRange('ccdSharpness', 'Nitidez digital', Focus), filmRange('ccdBloom', 'Brilho do flash', Lightbulb));
    }
    if (f.stock === 'split-tone') {
      tools.push(
        filmRange('shadowHue', 'Cor das sombras', Palette, '°'),
        filmRange('shadowStrength', 'Força nas sombras', Moon),
        filmRange('highlightHue', 'Cor das luzes', Palette, '°'),
        filmRange('highlightStrength', 'Força nas luzes', SunMedium)
      );
    }
  } else if (layer.kind === 'effect' && layer.effectId) {
    const def = getEffectById(layer.effectId);
    const params = layer.effectParams ?? {};
    const isDateStamp = layer.effectId === 'quartz-date';
    for (const p of def?.params ?? []) {
      if (p.visibleWhen && !p.visibleWhen(params)) continue;
      if (isDateStamp && (p.key === 'month' || p.key === 'day')) continue;
      if (isDateStamp && p.key === 'year') {
        // One date picker instead of three rulers; it starts on the day the photo was taken.
        const num = (k: string, fb: number) => (typeof params[k] === 'number' ? (params[k] as number) : fb);
        tools.push({
          id: 'fx.date',
          label: 'Data',
          icon: CalendarDays,
          kind: 'date',
          date: paramsToIsoDate(num('year', 98), num('month', 11), num('day', 27)),
          dirty: false,
          apply: (v) => {
            const d = isoDateToPhotoDate(String(v));
            if (d) a.updateLayer(layer.id, { effectParams: { ...params, ...photoDateToParams(d) } });
          },
        });
        continue;
      }
      const raw = params[p.key] ?? p.defaultValue;
      const base = { id: `fx.${p.key}`, label: p.label, icon: SlidersHorizontal };
      if (p.type === 'slider') {
        const step = p.step ?? 0.01;
        const value = typeof raw === 'number' ? raw : Number(p.defaultValue);
        const defaultValue = Number(p.defaultValue);
        tools.push({
          ...base,
          kind: 'range',
          value,
          min: p.min ?? 0,
          max: p.max ?? 1,
          step,
          unit: p.unit ?? '',
          defaultValue,
          dirty: !near(value, defaultValue, step),
          apply: (v) => a.updateLayerParam(layer.id, p.key, Number(v)),
        });
      } else if (p.type === 'toggle') {
        tools.push({
          ...base,
          kind: 'toggle',
          checked: Boolean(raw),
          dirty: Boolean(raw) !== Boolean(p.defaultValue),
          apply: (v) => a.updateLayerParam(layer.id, p.key, Boolean(v)),
        });
      } else if (p.type === 'select' && p.options) {
        const isNum = typeof p.defaultValue === 'number';
        tools.push({
          ...base,
          kind: 'choice',
          options: p.options.map((o) => ({ value: String(o.value), label: o.label })),
          selected: String(raw),
          dirty: String(raw) !== String(p.defaultValue),
          apply: (v) => a.updateLayerParam(layer.id, p.key, isNum ? Number(v) : String(v)),
        });
      } else if (p.type === 'color') {
        tools.push({
          ...base,
          icon: Palette,
          kind: 'color',
          color: String(raw),
          dirty: String(raw).toLowerCase() !== String(p.defaultValue).toLowerCase(),
          apply: (v) => a.updateLayerParam(layer.id, p.key, String(v)),
        });
      }
    }
    if (def?.params.some((p) => p.key === 'seed')) {
      tools.push({
        id: 'fx.reseed',
        label: 'Sortear de novo',
        icon: Dices,
        kind: 'action',
        dirty: false,
        apply: () => a.updateLayerParam(layer.id, 'seed', Math.floor(Math.random() * 999) + 1),
      });
    }
  }
  return tools;
}

// ─── Camada (intensidade, mesclagem, máscara, organização) ────────────────

const MASK_OPTIONS: { value: MaskSettings['mode']; label: string }[] = [
  { value: 'none', label: 'Nenhuma' },
  { value: 'radial', label: 'Círculo' },
  { value: 'linear', label: 'Degradê' },
  { value: 'luma', label: 'Por luz' },
];

function maskRange(
  layer: EffectLayer,
  key: keyof typeof MASK_BOUNDS,
  label: string,
  icon: LucideIcon,
  a: LayerActions,
  unit = ''
): ToolItem {
  const b = MASK_BOUNDS[key];
  const value = layer.mask[key];
  const def = DEFAULT_MASK[key];
  return {
    id: `mask.${key}`,
    label,
    icon,
    kind: 'range',
    value,
    min: b.min,
    max: b.max,
    step: b.step,
    unit,
    defaultValue: def,
    dirty: !near(value, def, b.step),
    apply: (v) => a.updateLayerMask(layer.id, { [key]: Number(v) }),
  };
}

export interface LayerStackActions {
  moveUp?: () => void;
  moveDown?: () => void;
  duplicate?: () => void;
  rename?: () => void;
  toggleSolo: () => void;
  isSolo: boolean;
  remove: () => void;
}

export function buildLayerTools(layer: EffectLayer, a: LayerActions, stack: LayerStackActions): ToolItem[] {
  const m = layer.mask;
  const maskChildren: ToolItem[] = [];
  if (m.mode === 'radial') {
    maskChildren.push(maskRange(layer, 'radius', 'Tamanho', Circle, a));
  } else if (m.mode === 'linear') {
    maskChildren.push(maskRange(layer, 'angle', 'Ângulo', RotateCcw, a, '°'));
  } else if (m.mode === 'luma') {
    maskChildren.push(
      maskRange(layer, 'lumaMin', 'A partir de', Moon, a),
      maskRange(layer, 'lumaMax', 'Até', SunMedium, a)
    );
  }
  if (m.mode !== 'none') {
    maskChildren.push(maskRange(layer, 'feather', 'Suavidade da borda', CircleDashed, a), {
      id: 'mask.invert',
      label: 'Inverter',
      icon: Contrast,
      kind: 'toggle',
      checked: m.invert,
      dirty: m.invert,
      apply: (v) => a.updateLayerMask(layer.id, { invert: Boolean(v) }),
    });
  }

  const tools: ToolItem[] = [
    intensityTool(layer, a),
    {
      id: 'layer.blend',
      label: 'Mesclagem',
      icon: Blend,
      kind: 'choice',
      options: (Object.keys(BLEND_MODE_LABELS) as BlendMode[]).map((k) => ({ value: k, label: BLEND_MODE_LABELS[k] })),
      selected: layer.blendMode,
      dirty: layer.blendMode !== 'normal',
      apply: (v) => a.updateLayer(layer.id, { blendMode: v as BlendMode }),
    },
    {
      id: 'layer.mask',
      label: 'Máscara',
      icon: Aperture,
      kind: 'choice',
      options: MASK_OPTIONS,
      selected: m.mode,
      dirty: m.mode !== 'none',
      apply: (v) => a.updateLayerMask(layer.id, { mode: v as MaskSettings['mode'] }),
      children: maskChildren.length > 0 ? maskChildren : undefined,
    },
  ];

  if (stack.moveUp) tools.push({ id: 'stack.up', label: 'Subir', icon: ArrowUp, kind: 'action', dirty: false, apply: stack.moveUp });
  if (stack.moveDown) tools.push({ id: 'stack.down', label: 'Descer', icon: ArrowDown, kind: 'action', dirty: false, apply: stack.moveDown });
  if (stack.duplicate) tools.push({ id: 'stack.dup', label: 'Duplicar', icon: Copy, kind: 'action', dirty: false, apply: stack.duplicate });
  if (stack.rename) tools.push({ id: 'stack.rename', label: 'Renomear', icon: Pencil, kind: 'action', dirty: Boolean(layer.name), apply: stack.rename });
  tools.push(
    { id: 'stack.solo', label: stack.isSolo ? 'Ver todas' : 'Ver só esta', icon: stack.isSolo ? Layers : Eye, kind: 'action', dirty: stack.isSolo, apply: stack.toggleSolo },
    { id: 'stack.remove', label: 'Remover', icon: Trash2, kind: 'action', dirty: false, danger: true, apply: stack.remove }
  );
  return tools;
}

// ─── Cortar ────────────────────────────────────────────────────────────────

export const STRAIGHTEN = { ...CROP_BOUNDS.rotation, rulerLength: 720 };

export const FAVORITE_ICON = Star;
