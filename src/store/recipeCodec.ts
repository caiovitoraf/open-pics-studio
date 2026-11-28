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
  getDefaultParamsForEffect,
} from '../effects/registry';
import type {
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

function sanitizeEffectParams(
  effectId: EffectId,
  incoming: unknown
): Record<string, number | string | boolean> {
  const defaults = getDefaultParamsForEffect(effectId);
  return pickSafeObject(defaults, incoming);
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
 * preserving local `kind: 'lut'` layers and preventing undefined/NaN leaks.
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
      const filmOverrides: Partial<FilmLayerParams> = {};
      if (typeof oldFilm.fade === 'number' && Number.isFinite(oldFilm.fade)) filmOverrides.fade = oldFilm.fade;
      if (typeof oldFilm.highlightRolloff === 'number' && Number.isFinite(oldFilm.highlightRolloff)) {
        filmOverrides.highlightRolloff = oldFilm.highlightRolloff;
      }
      if (typeof oldFilm.contrast === 'number' && Number.isFinite(oldFilm.contrast)) {
        filmOverrides.contrast = oldFilm.contrast;
      }
      if (typeof oldFilm.warmth === 'number' && Number.isFinite(oldFilm.warmth)) {
        filmOverrides.warmth = oldFilm.warmth;
      }
      if (typeof oldFilm.saturation === 'number' && Number.isFinite(oldFilm.saturation)) {
        filmOverrides.saturation = oldFilm.saturation;
      }
      layers.push(
        createFilmLayer(oldFilm.stock as FilmStockId, filmOverrides, {
          opacity: clampOpacity(oldFilm.mix),
        })
      );
    }

    const oldFx = obj.activeEffect;
    if (typeof oldFx === 'string' && oldFx !== 'none' && VALID_EFFECT_IDS.has(oldFx)) {
      const fxId = oldFx as EffectId;
      layers.push(
        createEffectLayer(
          fxId,
          sanitizeEffectParams(fxId, obj.effectParams),
          {
            opacity: clampOpacity(obj.effectMix),
            blendMode: safeBlend(obj.effectBlend),
            mask: pickSafeObject(DEFAULT_MASK, obj.mask),
          }
        )
      );
    }

    return {
      version: 2,
      layers: layers.slice(0, MAX_LAYERS),
      pre: pickSafeObject(DEFAULT_PRE, obj.pre),
      post: pickSafeObject(DEFAULT_POST, obj.post),
      crop: pickSafeObject(DEFAULT_CROP, obj.crop),
    };
  }

  // Standard v2 recipe (validated & capped)
  const rawLayers = Array.isArray(obj.layers) ? obj.layers : [];
  const layers: EffectLayer[] = [];
  for (const item of rawLayers) {
    if (layers.length >= MAX_LAYERS) break;
    if (!item || typeof item !== 'object') continue;
    const l = item as Partial<EffectLayer>;
    const common: Partial<EffectLayer> = {
      id: typeof l.id === 'string' && l.id.length <= 64 && l.id ? l.id : undefined,
      enabled: l.enabled !== false,
      opacity: clampOpacity(l.opacity),
      blendMode: safeBlend(l.blendMode),
      mask: pickSafeObject(DEFAULT_MASK, l.mask),
    };

    if (l.kind === 'film' && l.film?.stock && VALID_FILM_IDS.has(l.film.stock) && l.film.stock !== 'none') {
      const defFilm = createFilmLayerParams(l.film.stock);
      layers.push(createFilmLayer(l.film.stock, pickSafeObject(defFilm, l.film), common));
    } else if (l.kind === 'effect' && l.effectId && VALID_EFFECT_IDS.has(l.effectId)) {
      layers.push(createEffectLayer(l.effectId, sanitizeEffectParams(l.effectId, l.effectParams), common));
    } else if (l.kind === 'lut' && typeof l.lutId === 'string' && l.lutId && l.lutId.length <= 64) {
      layers.push(
        createLutLayer(
          l.lutId,
          typeof l.lutName === 'string' ? l.lutName.trim().slice(0, 80) || 'LUT 3D' : 'LUT 3D',
          common
        )
      );
    }
  }

  return {
    version: 2,
    layers,
    pre: pickSafeObject(DEFAULT_PRE, obj.pre),
    post: pickSafeObject(DEFAULT_POST, obj.post),
    crop: pickSafeObject(DEFAULT_CROP, obj.crop),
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
      const cl: CompactLayer = { k: 'f', s: l.film.stock };
      if (!l.enabled) cl.e = 0;
      if (l.opacity !== 1) cl.o = Number(l.opacity.toFixed(2));
      if (l.blendMode !== 'normal') cl.b = l.blendMode;
      if (maskDiff) cl.m = maskDiff;
      if (filmDiff) cl.fp = filmDiff as Record<string, number | string>;
      compactLayers.push(cl);
    } else if (l.kind === 'effect' && l.effectId) {
      const defParams = getDefaultParamsForEffect(l.effectId);
      const pDiff: Record<string, number | string | boolean> = {};
      let hasP = false;
      for (const [k, v] of Object.entries(l.effectParams ?? {})) {
        if (defParams[k] !== v) {
          pDiff[k] = v;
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
          mask: pickSafeObject(DEFAULT_MASK, cl.m),
        };
        if (cl.k === 'f' && cl.s && VALID_FILM_IDS.has(cl.s) && cl.s !== 'none') {
          const defFilm = createFilmLayerParams(cl.s);
          layers.push(createFilmLayer(cl.s, pickSafeObject(defFilm, cl.fp), common));
        } else if (cl.k === 'e' && cl.id && VALID_EFFECT_IDS.has(cl.id)) {
          layers.push(createEffectLayer(cl.id, sanitizeEffectParams(cl.id, cl.p), common));
        }
      }
      return {
        version: 2,
        layers,
        pre: pickSafeObject(DEFAULT_PRE, parsed.pre),
        post: pickSafeObject(DEFAULT_POST, parsed.post),
        crop: pickSafeObject(DEFAULT_CROP, parsed.crop),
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

export function readRecipeFromCurrentUrl(): EditorRecipe | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  const match = hash.match(/recipe=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) return null;
  return decodeRecipeFromToken(match[1]);
}
