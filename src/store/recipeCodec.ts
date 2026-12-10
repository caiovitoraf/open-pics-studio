import { FILM_STOCKS } from '../effects/filmStocks';
import {
  CROP_BOUNDS,
  FILM_BOUNDS,
  hasNonDefaultHsl,
  hasNonDefaultToneCurve,
  HSL_BOUNDS,
  HSL_CHANNELS_ORDER,
  isIdentityCurveChannel,
  MASK_BOUNDS,
  POST_BOUNDS,
  PRE_BOUNDS,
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
  EFFECTS,
  genLayerId,
  getDefaultParamsForEffect,
  getEffectById,
} from '../effects/registry';
import type {
  AspectRatioPreset,
  BlendMode,
  CropSettings,
  EditorRecipe,
  EffectId,
  EffectLayer,
  FilmLayerParams,
  FilmStockId,
  HslAdjustments,
  MaskSettings,
  PostSettings,
  PreAdjustments,
  ToneCurveChannel,
  ToneCurveSettings,
} from '../types/editor';

const MAX_LAYERS = 8;
const MAX_RECIPE_TOKEN_LEN = 16_384;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_EFFECT_IDS = new Set<string>(EFFECTS.map((e) => e.id));
const VALID_FILM_IDS = new Set<string>(FILM_STOCKS.map((s) => s.id));
const VALID_BLENDS = new Set<BlendMode>([
  'normal',
  'screen',
  'multiply',
  'overlay',
  'soft-light',
  'hard-light',
  'difference',
  'exclusion',
  'color',
]);
const VALID_ASPECTS = new Set<AspectRatioPreset>([
  'original',
  '1:1',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '2:3',
  '3:2',
  '1:2.39',
  '2.39:1',
]);
const VALID_MASK_MODES = new Set<MaskSettings['mode']>(['none', 'radial', 'linear', 'luma']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clampNum(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function pickSafeObject<T extends object>(defaults: T, incoming: unknown): T {
  const result = { ...defaults };
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return result;
  const src = incoming as Record<string, unknown>;
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    const k = String(key);
    if (FORBIDDEN_KEYS.has(k) || !Object.prototype.hasOwnProperty.call(src, k)) continue;
    const val = src[k];
    const defVal = defaults[key];
    if (typeof defVal === 'number') {
      if (typeof val === 'number' && Number.isFinite(val)) {
        result[key] = val as T[keyof T];
      }
    } else if (typeof defVal === 'boolean') {
      if (typeof val === 'boolean') {
        result[key] = val as T[keyof T];
      }
    } else if (typeof defVal === 'string') {
      if (typeof val === 'string' && val.length <= 64) {
        result[key] = val as T[keyof T];
      }
    }
  }
  return result;
}

function sanitizeHsl(incoming: unknown): HslAdjustments | undefined {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return undefined;
  const raw = incoming as Record<string, unknown>;
  const out: HslAdjustments = {};
  let any = false;
  for (const ch of HSL_CHANNELS_ORDER) {
    if (FORBIDDEN_KEYS.has(ch)) continue;
    const entry = raw[ch];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const hue = clampNum(typeof rec.hue === 'number' ? rec.hue : 0, HSL_BOUNDS.min, HSL_BOUNDS.max);
    const saturation = clampNum(
      typeof rec.saturation === 'number' ? rec.saturation : 0,
      HSL_BOUNDS.min,
      HSL_BOUNDS.max
    );
    const luminance = clampNum(
      typeof rec.luminance === 'number' ? rec.luminance : 0,
      HSL_BOUNDS.min,
      HSL_BOUNDS.max
    );
    if (Math.abs(hue) > 0.5 || Math.abs(saturation) > 0.5 || Math.abs(luminance) > 0.5) {
      out[ch] = {
        hue: Math.round(hue),
        saturation: Math.round(saturation),
        luminance: Math.round(luminance),
      };
      any = true;
    }
  }
  return any ? out : undefined;
}

function sanitizeToneCurve(incoming: unknown): ToneCurveSettings | undefined {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return undefined;
  const raw = incoming as Record<string, unknown>;
  const out: ToneCurveSettings = {};
  let any = false;
  for (const ch of ['rgb', 'r', 'g', 'b'] as ToneCurveChannel[]) {
    if (!Array.isArray(raw[ch])) continue;
    const pts = sanitizeCurvePoints(raw[ch]);
    if (!isIdentityCurveChannel(pts)) {
      out[ch] = pts;
      any = true;
    }
  }
  return any ? out : undefined;
}

function sanitizePre(incoming: unknown): PreAdjustments {
  const p = pickSafeObject(DEFAULT_PRE, incoming);
  const rawObj = incoming && typeof incoming === 'object' ? (incoming as Record<string, unknown>) : null;
  const hsl = rawObj ? sanitizeHsl(rawObj.hsl) : undefined;
  const toneCurve = rawObj ? sanitizeToneCurve(rawObj.toneCurve) : undefined;
  const res: PreAdjustments = {
    exposure: clampNum(p.exposure, PRE_BOUNDS.exposure.min, PRE_BOUNDS.exposure.max),
    contrast: clampNum(p.contrast, PRE_BOUNDS.contrast.min, PRE_BOUNDS.contrast.max),
    highlights: clampNum(p.highlights, PRE_BOUNDS.highlights.min, PRE_BOUNDS.highlights.max),
    shadows: clampNum(p.shadows, PRE_BOUNDS.shadows.min, PRE_BOUNDS.shadows.max),
    gamma: clampNum(p.gamma, PRE_BOUNDS.gamma.min, PRE_BOUNDS.gamma.max),
    vibrance: clampNum(p.vibrance, PRE_BOUNDS.vibrance.min, PRE_BOUNDS.vibrance.max),
    saturation: clampNum(p.saturation, PRE_BOUNDS.saturation.min, PRE_BOUNDS.saturation.max),
    hue: clampNum(p.hue, PRE_BOUNDS.hue.min, PRE_BOUNDS.hue.max),
    temperature: clampNum(p.temperature, PRE_BOUNDS.temperature.min, PRE_BOUNDS.temperature.max),
    tint: clampNum(p.tint, PRE_BOUNDS.tint.min, PRE_BOUNDS.tint.max),
    sharpen: clampNum(p.sharpen, PRE_BOUNDS.sharpen.min, PRE_BOUNDS.sharpen.max),
    blur: clampNum(p.blur, PRE_BOUNDS.blur.min, PRE_BOUNDS.blur.max),
    invert: Boolean(p.invert),
  };
  if (hsl) res.hsl = hsl;
  if (toneCurve) res.toneCurve = toneCurve;
  return res;
}

function sanitizePost(incoming: unknown): PostSettings {
  const p = pickSafeObject(DEFAULT_POST, incoming);
  return {
    halationEnabled: Boolean(p.halationEnabled),
    halationIntensity: clampNum(p.halationIntensity, POST_BOUNDS.halationIntensity.min, POST_BOUNDS.halationIntensity.max),
    halationThreshold: clampNum(p.halationThreshold, POST_BOUNDS.halationThreshold.min, POST_BOUNDS.halationThreshold.max),
    halationRadius: clampNum(p.halationRadius, POST_BOUNDS.halationRadius.min, POST_BOUNDS.halationRadius.max),
    bloomEnabled: Boolean(p.bloomEnabled),
    bloomIntensity: clampNum(p.bloomIntensity, POST_BOUNDS.bloomIntensity.min, POST_BOUNDS.bloomIntensity.max),
    bloomThreshold: clampNum(p.bloomThreshold, POST_BOUNDS.bloomThreshold.min, POST_BOUNDS.bloomThreshold.max),
    bloomRadius: clampNum(p.bloomRadius, POST_BOUNDS.bloomRadius.min, POST_BOUNDS.bloomRadius.max),
    chromaticEnabled: Boolean(p.chromaticEnabled),
    chromaticOffset: clampNum(p.chromaticOffset, POST_BOUNDS.chromaticOffset.min, POST_BOUNDS.chromaticOffset.max),
    chromaticRadial: Boolean(p.chromaticRadial),
    grainEnabled: Boolean(p.grainEnabled),
    grainIntensity: clampNum(p.grainIntensity, POST_BOUNDS.grainIntensity.min, POST_BOUNDS.grainIntensity.max),
    grainSize: clampNum(p.grainSize, POST_BOUNDS.grainSize.min, POST_BOUNDS.grainSize.max),
    grainColor: Boolean(p.grainColor),
    grainSeed: Math.round(clampNum(p.grainSeed, POST_BOUNDS.grainSeed.min, POST_BOUNDS.grainSeed.max)),
    scanlinesEnabled: Boolean(p.scanlinesEnabled),
    scanlinesOpacity: clampNum(p.scanlinesOpacity, POST_BOUNDS.scanlinesOpacity.min, POST_BOUNDS.scanlinesOpacity.max),
    scanlinesSpacing: Math.round(clampNum(p.scanlinesSpacing, POST_BOUNDS.scanlinesSpacing.min, POST_BOUNDS.scanlinesSpacing.max)),
    crtCurve: clampNum(p.crtCurve, POST_BOUNDS.crtCurve.min, POST_BOUNDS.crtCurve.max),
    vignetteEnabled: Boolean(p.vignetteEnabled),
    vignetteIntensity: clampNum(p.vignetteIntensity, POST_BOUNDS.vignetteIntensity.min, POST_BOUNDS.vignetteIntensity.max),
    vignetteRadius: clampNum(p.vignetteRadius, POST_BOUNDS.vignetteRadius.min, POST_BOUNDS.vignetteRadius.max),
  };
}

function sanitizeCrop(incoming: unknown): CropSettings {
  const c = pickSafeObject(DEFAULT_CROP, incoming);
  return {
    aspect: VALID_ASPECTS.has(c.aspect) ? c.aspect : 'original',
    rotation: clampNum(c.rotation, CROP_BOUNDS.rotation.min, CROP_BOUNDS.rotation.max),
    quarterTurns: ((Math.round(c.quarterTurns) % 4) + 4) % 4,
    flipH: Boolean(c.flipH),
    flipV: Boolean(c.flipV),
    panX: clampNum(c.panX, CROP_BOUNDS.panX.min, CROP_BOUNDS.panX.max),
    panY: clampNum(c.panY, CROP_BOUNDS.panY.min, CROP_BOUNDS.panY.max),
  };
}

function sanitizeMask(incoming: unknown): MaskSettings {
  const m = pickSafeObject(DEFAULT_MASK, incoming);
  return {
    mode: VALID_MASK_MODES.has(m.mode) ? m.mode : 'none',
    invert: Boolean(m.invert),
    centerX: clampNum(m.centerX, MASK_BOUNDS.centerX.min, MASK_BOUNDS.centerX.max),
    centerY: clampNum(m.centerY, MASK_BOUNDS.centerY.min, MASK_BOUNDS.centerY.max),
    radius: clampNum(m.radius, MASK_BOUNDS.radius.min, MASK_BOUNDS.radius.max),
    angle: ((m.angle % 360) + 360) % 360,
    feather: clampNum(m.feather, MASK_BOUNDS.feather.min, MASK_BOUNDS.feather.max),
    lumaMin: clampNum(m.lumaMin, MASK_BOUNDS.lumaMin.min, MASK_BOUNDS.lumaMin.max),
    lumaMax: clampNum(m.lumaMax, MASK_BOUNDS.lumaMax.min, MASK_BOUNDS.lumaMax.max),
  };
}

function sanitizeFilmParams(stockId: FilmStockId, incoming: unknown): FilmLayerParams {
  const def = createFilmLayerParams(stockId);
  const f = pickSafeObject(def, incoming);
  return {
    stock: stockId,
    fade: clampNum(f.fade, FILM_BOUNDS.fade.min, FILM_BOUNDS.fade.max),
    highlightRolloff: clampNum(f.highlightRolloff, FILM_BOUNDS.highlightRolloff.min, FILM_BOUNDS.highlightRolloff.max),
    contrast: clampNum(f.contrast, FILM_BOUNDS.contrast.min, FILM_BOUNDS.contrast.max),
    warmth: clampNum(f.warmth, FILM_BOUNDS.warmth.min, FILM_BOUNDS.warmth.max),
    saturation: clampNum(f.saturation, FILM_BOUNDS.saturation.min, FILM_BOUNDS.saturation.max),
    halation: clampNum(f.halation, FILM_BOUNDS.halation.min, FILM_BOUNDS.halation.max),
    grain: clampNum(f.grain, FILM_BOUNDS.grain.min, FILM_BOUNDS.grain.max),
    age: clampNum(f.age, FILM_BOUNDS.age.min, FILM_BOUNDS.age.max),
    glow: clampNum(f.glow, FILM_BOUNDS.glow.min, FILM_BOUNDS.glow.max),
    colorOnly: Boolean(f.colorOnly),
    shadowHue: ((f.shadowHue % 360) + 360) % 360,
    shadowStrength: clampNum(f.shadowStrength, FILM_BOUNDS.shadowStrength.min, FILM_BOUNDS.shadowStrength.max),
    highlightHue: ((f.highlightHue % 360) + 360) % 360,
    highlightStrength: clampNum(f.highlightStrength, FILM_BOUNDS.highlightStrength.min, FILM_BOUNDS.highlightStrength.max),
    ccdSharpness: clampNum(f.ccdSharpness, FILM_BOUNDS.ccdSharpness.min, FILM_BOUNDS.ccdSharpness.max),
    ccdBloom: clampNum(f.ccdBloom, FILM_BOUNDS.ccdBloom.min, FILM_BOUNDS.ccdBloom.max),
  };
}

function sanitizeEffectParams(
  effectId: EffectId,
  incoming: unknown
): Record<string, number | string | boolean> {
  const defaults = getDefaultParamsForEffect(effectId);
  const raw = pickSafeObject(defaults, incoming);
  const def = getEffectById(effectId);
  if (!def) return raw;

  for (const param of def.params) {
    const val = raw[param.key];
    if (param.type === 'slider' && typeof val === 'number') {
      const lo = param.min ?? -1e6;
      const hi = param.max ?? 1e6;
      raw[param.key] = clampNum(val, lo, hi);
    } else if (param.type === 'select' && param.options) {
      const allowed = param.options.some((o) => String(o.value) === String(val));
      if (!allowed) raw[param.key] = param.defaultValue;
    } else if (param.type === 'color') {
      if (typeof val !== 'string' || !HEX_COLOR_RE.test(val)) {
        raw[param.key] = param.defaultValue;
      }
    }
  }
  return raw;
}

function clampOpacity(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.min(1, Math.max(0, val)) : 1;
}

function safeBlend(val: unknown): BlendMode {
  return typeof val === 'string' && VALID_BLENDS.has(val as BlendMode)
    ? (val as BlendMode)
    : 'normal';
}

function diffObject<T extends object>(current: T, defaults: T): Partial<T> | undefined {
  const out: Partial<T> = {};
  let hasDiff = false;
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    if (current[key] !== defaults[key]) {
      out[key] = current[key];
      hasDiff = true;
    }
  }
  return hasDiff ? out : undefined;
}

interface CompactLayer {
  k: 'f' | 'e';
  e?: 0;
  o?: number;
  b?: string;
  m?: Partial<MaskSettings>;
  id?: EffectId;
  p?: Record<string, number | string | boolean>;
  s?: FilmStockId;
  fp?: Record<string, number | string | boolean>;
}

/**
 * Effect defaults as they were when v2 links were made. Links only carry values that differ
 * from the default, so a v2 link must be read against these, not the current ones
 * (defaults got stronger on 07/12/2026).
 */
const V2_EFFECT_DEFAULTS: Partial<Record<EffectId, Record<string, number | string | boolean>>> = {
  dithering: { colorMode: 'palette' },
  'pixel-sort': { threshold: 0.28, streakLength: 140 },
  'motion-trail': { strength: 0.06 },
  'wave-warp': { amplitude: 0.032 },
  'glass-refraction': { density: 26, refraction: 0.55 },
  kuwahara: { radius: 4, posterize: 0 },
};

interface CompactRecipe {
  v: 2 | 3;
  l: CompactLayer[];
  pre?: Partial<PreAdjustments>;
  post?: Partial<PostSettings>;
  crop?: Partial<CropSettings>;
}

/**
 * Safely normalizes & validates any v1 (legacy) or v2 (layered) recipe,
 * preserving local `kind: 'lut'` layers, clamping all values, and deduplicating layer IDs.
 */
export function normalizeRecipe(raw: unknown): EditorRecipe {
  const base = createDefaultRecipe();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  // Migrate legacy v1 recipe cleanly without spreading undefined values
  if (obj.version !== 2 && ('activeEffect' in obj || 'film' in obj)) {
    const layers: EffectLayer[] = [];
    const oldFilm = obj.film as Record<string, unknown> | undefined;
    if (
      oldFilm &&
      typeof oldFilm.stock === 'string' &&
      oldFilm.stock !== 'none' &&
      VALID_FILM_IDS.has(oldFilm.stock)
    ) {
      const stockId = oldFilm.stock as FilmStockId;
      layers.push(
        createFilmLayer(stockId, sanitizeFilmParams(stockId, oldFilm), {
          opacity: clampOpacity(oldFilm.mix),
        })
      );
    }

    const oldFx = obj.activeEffect;
    if (typeof oldFx === 'string' && oldFx !== 'none' && VALID_EFFECT_IDS.has(oldFx)) {
      const fxId = oldFx as EffectId;
      layers.push(
        createEffectLayer(fxId, sanitizeEffectParams(fxId, obj.effectParams), {
          opacity: clampOpacity(obj.effectMix),
          blendMode: safeBlend(obj.effectBlend),
          mask: sanitizeMask(obj.mask),
        })
      );
    }

    return {
      version: 2,
      layers: layers.slice(0, MAX_LAYERS),
      pre: sanitizePre(obj.pre),
      post: sanitizePost(obj.post),
      crop: sanitizeCrop(obj.crop),
    };
  }

  // Standard v2 recipe (validated, clamped, deduplicated IDs & capped)
  const rawLayers = Array.isArray(obj.layers) ? obj.layers : [];
  const layers: EffectLayer[] = [];
  const seenIds = new Set<string>();

  for (const item of rawLayers) {
    if (layers.length >= MAX_LAYERS) break;
    if (!item || typeof item !== 'object') continue;
    const l = item as Partial<EffectLayer>;
    let safeId =
      typeof l.id === 'string' && l.id.length <= 64 && l.id.trim().length > 0 ? l.id : undefined;
    if (safeId && seenIds.has(safeId)) {
      safeId = genLayerId(l.kind ?? 'l');
    }
    if (safeId) seenIds.add(safeId);

    const common: Partial<EffectLayer> = {
      id: safeId,
      enabled: l.enabled !== false,
      opacity: clampOpacity(l.opacity),
      blendMode: safeBlend(l.blendMode),
      mask: sanitizeMask(l.mask),
      name: typeof l.name === 'string' && l.name.trim() ? l.name.trim().slice(0, 40) : undefined,
    };

    if (
      l.kind === 'film' &&
      l.film?.stock &&
      VALID_FILM_IDS.has(l.film.stock) &&
      l.film.stock !== 'none'
    ) {
      const stockId = l.film.stock as FilmStockId;
      const created = createFilmLayer(stockId, sanitizeFilmParams(stockId, l.film), common);
      seenIds.add(created.id);
      layers.push(created);
    } else if (l.kind === 'effect' && l.effectId && VALID_EFFECT_IDS.has(l.effectId)) {
      const created = createEffectLayer(
        l.effectId,
        sanitizeEffectParams(l.effectId, l.effectParams),
        common
      );
      seenIds.add(created.id);
      layers.push(created);
    } else if (l.kind === 'lut' && typeof l.lutId === 'string' && l.lutId && l.lutId.length <= 64) {
      const created = createLutLayer(
        l.lutId,
        typeof l.lutName === 'string' ? l.lutName.trim().slice(0, 80) || 'LUT 3D' : 'LUT 3D',
        common
      );
      seenIds.add(created.id);
      layers.push(created);
    }
  }

  return {
    version: 2,
    layers,
    pre: sanitizePre(obj.pre),
    post: sanitizePost(obj.post),
    crop: sanitizeCrop(obj.crop),
  };
}

/**
 * Delta-encodes ONLY non-default fields so QR Codes stay compact (~150-350 chars).
 */
export function encodeRecipeToToken(recipe: EditorRecipe): string {
  const compactLayers: CompactLayer[] = [];
  for (const l of recipe.layers.slice(0, MAX_LAYERS)) {
    if (l.kind === 'lut') continue; // Binary .cube stays local
    const maskDiff = diffObject(l.mask, DEFAULT_MASK);
    if (l.kind === 'film' && l.film && l.film.stock !== 'none') {
      const defFilm = createFilmLayerParams(l.film.stock);
      const filmObj: FilmLayerParams = { ...defFilm, ...l.film, colorOnly: Boolean(l.film.colorOnly) };
      const filmDiff = diffObject(filmObj, defFilm);
      if (filmDiff) delete (filmDiff as Partial<FilmLayerParams>).stock;
      const cl: CompactLayer = { k: 'f', s: l.film.stock };
      if (!l.enabled) cl.e = 0;
      if (l.opacity !== 1) cl.o = Number(l.opacity.toFixed(2));
      if (l.blendMode !== 'normal') cl.b = l.blendMode;
      if (maskDiff) cl.m = maskDiff;
      if (filmDiff && Object.keys(filmDiff).length > 0) {
        cl.fp = filmDiff as Record<string, number | string | boolean>;
      }
      compactLayers.push(cl);
    } else if (l.kind === 'effect' && l.effectId) {
      const defParams = getDefaultParamsForEffect(l.effectId);
      const pDiff: Record<string, number | string | boolean> = {};
      let hasP = false;
      for (const [k, v] of Object.entries(l.effectParams ?? {})) {
        if (defParams[k] !== v) {
          pDiff[k] = typeof v === 'number' ? Number(v.toFixed(4)) : v;
          hasP = true;
        }
      }
      const cl: CompactLayer = { k: 'e', id: l.effectId };
      if (!l.enabled) cl.e = 0;
      if (l.opacity !== 1) cl.o = Number(l.opacity.toFixed(2));
      if (l.blendMode !== 'normal') cl.b = l.blendMode;
      if (maskDiff) cl.m = maskDiff;
      if (hasP) cl.p = pDiff;
      compactLayers.push(cl);
    }
  }

  const payload: CompactRecipe = { v: 3, l: compactLayers };
  let preDiff = diffObject(recipe.pre, DEFAULT_PRE);
  if (hasNonDefaultHsl(recipe.pre.hsl)) {
    preDiff = { ...(preDiff ?? {}), hsl: recipe.pre.hsl };
  }
  if (hasNonDefaultToneCurve(recipe.pre.toneCurve)) {
    preDiff = { ...(preDiff ?? {}), toneCurve: recipe.pre.toneCurve };
  }
  const postDiff = diffObject(recipe.post, DEFAULT_POST);
  const cropDiff = diffObject(recipe.crop, DEFAULT_CROP);
  if (preDiff) payload.pre = preDiff;
  if (postDiff) payload.post = postDiff;
  if (cropDiff) payload.crop = cropDiff;

  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeRecipeFromToken(token: string): EditorRecipe | null {
  try {
    if (!token || token.length > MAX_RECIPE_TOKEN_LEN) return null;
    const pad = token.length % 4 === 0 ? '' : '='.repeat(4 - (token.length % 4));
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<CompactRecipe> &
      Record<string, unknown>;

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    if ((parsed.v === 2 || parsed.v === 3) && Array.isArray(parsed.l)) {
      const legacy = parsed.v === 2;
      const layers: EffectLayer[] = [];
      for (const cl of parsed.l) {
        if (layers.length >= MAX_LAYERS) break;
        if (!cl || typeof cl !== 'object') continue;
        const common: Partial<EffectLayer> = {
          enabled: cl.e !== 0,
          opacity: clampOpacity(cl.o),
          blendMode: safeBlend(cl.b),
          mask: sanitizeMask(cl.m),
        };
        if (cl.k === 'f' && cl.s && VALID_FILM_IDS.has(cl.s) && cl.s !== 'none') {
          layers.push(createFilmLayer(cl.s, sanitizeFilmParams(cl.s, cl.fp), common));
        } else if (cl.k === 'e' && cl.id && VALID_EFFECT_IDS.has(cl.id)) {
          const incoming =
            legacy && V2_EFFECT_DEFAULTS[cl.id] && cl.p !== null && (cl.p === undefined || typeof cl.p === 'object')
              ? { ...V2_EFFECT_DEFAULTS[cl.id], ...(cl.p ?? {}) }
              : cl.p;
          layers.push(createEffectLayer(cl.id, sanitizeEffectParams(cl.id, incoming), common));
        }
      }
      return {
        version: 2,
        layers,
        pre: sanitizePre(parsed.pre),
        post: sanitizePost(parsed.post),
        crop: sanitizeCrop(parsed.crop),
      };
    }

    // Require an explicit recipe signature before normalizing legacy/full JSON payloads
    const hasRecipeSignature =
      (parsed.version === 2 && Array.isArray(parsed.layers)) ||
      'activeEffect' in parsed ||
      'film' in parsed;
    if (!hasRecipeSignature) {
      return null;
    }

    return normalizeRecipe(parsed);
  } catch {
    return null;
  }
}

export function buildRecipeShareUrl(recipe: EditorRecipe): string {
  const token = encodeRecipeToToken(recipe);
  const url = new URL(window.location.href);
  url.hash = `recipe=${token}`;
  return url.toString();
}

export function readRecipeFromCurrentUrl(): { found: boolean; recipe: EditorRecipe | null } {
  if (typeof window === 'undefined') return { found: false, recipe: null };
  const rawHash = window.location.hash.replace(/^#/, '');
  if (!rawHash) return { found: false, recipe: null };
  const params = new URLSearchParams(rawHash);
  if (!params.has('recipe')) return { found: false, recipe: null };
  const token = (params.get('recipe') ?? '').trim();
  if (!token) return { found: true, recipe: null };
  return { found: true, recipe: decodeRecipeFromToken(token) };
}
