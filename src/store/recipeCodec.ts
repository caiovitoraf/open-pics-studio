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
  MaskSettings,
  PostSettings,
  PreAdjustments,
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
  '9:16',
  '3:2',
  '16:9',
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

function sanitizePre(incoming: unknown): PreAdjustments {
  const p = pickSafeObject(DEFAULT_PRE, incoming);
  return {
    exposure: clampNum(p.exposure, -2, 2),
    contrast: clampNum(p.contrast, -100, 100),
    highlights: clampNum(p.highlights, -100, 100),
    shadows: clampNum(p.shadows, -100, 100),
    gamma: clampNum(p.gamma, 0.36, 2.4),
    vibrance: clampNum(p.vibrance, -100, 100),
    saturation: clampNum(p.saturation, -100, 100),
    hue: clampNum(p.hue, -180, 180),
    temperature: clampNum(p.temperature, -100, 100),
    tint: clampNum(p.tint, -100, 100),
    sharpen: clampNum(p.sharpen, 0, 100),
    blur: clampNum(p.blur, 0, 8),
    invert: Boolean(p.invert),
  };
}

function sanitizePost(incoming: unknown): PostSettings {
  const p = pickSafeObject(DEFAULT_POST, incoming);
  return {
    halationEnabled: Boolean(p.halationEnabled),
    halationIntensity: clampNum(p.halationIntensity, 0, 1.5),
    halationThreshold: clampNum(p.halationThreshold, 0.35, 0.98),
    halationRadius: clampNum(p.halationRadius, 1, 24),
    bloomEnabled: Boolean(p.bloomEnabled),
    bloomIntensity: clampNum(p.bloomIntensity, 0, 2.0),
    bloomThreshold: clampNum(p.bloomThreshold, 0.1, 0.95),
    bloomRadius: clampNum(p.bloomRadius, 1, 24),
    chromaticEnabled: Boolean(p.chromaticEnabled),
    chromaticOffset: clampNum(p.chromaticOffset, 0, 35),
    chromaticRadial: Boolean(p.chromaticRadial),
    grainEnabled: Boolean(p.grainEnabled),
    grainIntensity: clampNum(p.grainIntensity, 0, 1.0),
    grainSize: clampNum(p.grainSize, 0.5, 4.0),
    grainColor: Boolean(p.grainColor),
    grainSeed: Math.round(clampNum(p.grainSeed, 1, 100)),
    scanlinesEnabled: Boolean(p.scanlinesEnabled),
    scanlinesOpacity: clampNum(p.scanlinesOpacity, 0, 0.85),
    scanlinesSpacing: Math.round(clampNum(p.scanlinesSpacing, 2, 16)),
    crtCurve: clampNum(p.crtCurve, 0, 0.35),
    vignetteEnabled: Boolean(p.vignetteEnabled),
    vignetteIntensity: clampNum(p.vignetteIntensity, 0, 1.0),
    vignetteRadius: clampNum(p.vignetteRadius, 0.15, 0.95),
  };
}

function sanitizeCrop(incoming: unknown): CropSettings {
  const c = pickSafeObject(DEFAULT_CROP, incoming);
  return {
    aspect: VALID_ASPECTS.has(c.aspect) ? c.aspect : 'original',
    rotation: clampNum(c.rotation, -45, 45),
    quarterTurns: ((Math.round(c.quarterTurns) % 4) + 4) % 4,
    flipH: Boolean(c.flipH),
    flipV: Boolean(c.flipV),
    panX: clampNum(c.panX, -1, 1),
    panY: clampNum(c.panY, -1, 1),
  };
}

function sanitizeMask(incoming: unknown): MaskSettings {
  const m = pickSafeObject(DEFAULT_MASK, incoming);
  return {
    mode: VALID_MASK_MODES.has(m.mode) ? m.mode : 'none',
    invert: Boolean(m.invert),
    centerX: clampNum(m.centerX, 0, 1),
    centerY: clampNum(m.centerY, 0, 1),
    radius: clampNum(m.radius, 0.05, 1.0),
    angle: ((m.angle % 360) + 360) % 360,
    feather: clampNum(m.feather, 0.01, 0.8),
    lumaMin: clampNum(m.lumaMin, 0, 1),
    lumaMax: clampNum(m.lumaMax, 0, 1),
  };
}

function sanitizeFilmParams(stockId: FilmStockId, incoming: unknown): FilmLayerParams {
  const def = createFilmLayerParams(stockId);
  const f = pickSafeObject(def, incoming);
  return {
    stock: stockId, // Always enforce validated stockId (never allow fp.stock override!)
    fade: clampNum(f.fade, 0, 0.35),
    highlightRolloff: clampNum(f.highlightRolloff, 0, 1),
    contrast: clampNum(f.contrast, -0.5, 0.85),
    warmth: clampNum(f.warmth, -1, 1),
    saturation: clampNum(f.saturation, -1, 1),
    halation: clampNum(f.halation, 0, 1.4),
    shadowHue: ((f.shadowHue % 360) + 360) % 360,
    shadowStrength: clampNum(f.shadowStrength, 0, 1),
    highlightHue: ((f.highlightHue % 360) + 360) % 360,
    highlightStrength: clampNum(f.highlightStrength, 0, 1),
    ccdSharpness: clampNum(f.ccdSharpness, 0, 1),
    ccdBloom: clampNum(f.ccdBloom, 0, 1),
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
  fp?: Record<string, number | string>;
}

interface CompactRecipe {
  v: 2;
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
      const filmDiff = diffObject(l.film, defFilm);
      if (filmDiff) delete (filmDiff as Partial<FilmLayerParams>).stock;
      const cl: CompactLayer = { k: 'f', s: l.film.stock };
      if (!l.enabled) cl.e = 0;
      if (l.opacity !== 1) cl.o = Number(l.opacity.toFixed(2));
      if (l.blendMode !== 'normal') cl.b = l.blendMode;
      if (maskDiff) cl.m = maskDiff;
      if (filmDiff && Object.keys(filmDiff).length > 0) {
        cl.fp = filmDiff as Record<string, number | string>;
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

  const payload: CompactRecipe = { v: 2, l: compactLayers };
  const preDiff = diffObject(recipe.pre, DEFAULT_PRE);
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

    if (parsed.v === 2 && Array.isArray(parsed.l)) {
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
          layers.push(createEffectLayer(cl.id, sanitizeEffectParams(cl.id, cl.p), common));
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
  const hash = window.location.hash;
  const match = hash.match(/recipe=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) {
    return { found: /(?:^|[#&])recipe=/.test(hash), recipe: null };
  }
  return { found: true, recipe: decodeRecipeFromToken(match[1]) };
}
