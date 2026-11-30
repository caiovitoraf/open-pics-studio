import type { SampleId } from '../engine/ImageLoader';
import type { EditorRecipe } from '../types/editor';
import { normalizeRecipe } from './recipeCodec';
import { useEditorStore } from './useEditorStore';

/**
 * Session persistence: keeps the open photo and the current recipe in IndexedDB so a reload
 * (PWA update, iOS evicting the tab, accidental refresh) brings the user back exactly where they were.
 * Everything stays on the device.
 */

const DB_NAME = 'openpics_session_v1';
const STORE_NAME = 'kv';
const RECIPE_KEY = 'recipe';
const IMAGE_KEY = 'image';
/** Sessions older than this are ignored on startup. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const RELOAD_FLAG_KEY = 'openpics-reload-reason';

export type SessionImage =
  | { kind: 'file'; blob: Blob; name: string; savedAt: number }
  | { kind: 'sample'; id: SampleId; savedAt: number };

interface SessionRecipeRecord {
  recipe: EditorRecipe;
  savedAt: number;
}

export interface RestoredSession {
  image: SessionImage | null;
  recipe: EditorRecipe | null;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onblocked = () => {
      dbPromise = null;
      reject(new Error('Banco de sessão bloqueado por outra aba.'));
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Erro ao abrir banco de sessão.'));
    };
  });
  return dbPromise;
}

async function put(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function get<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSessionRecipe(recipe: EditorRecipe): Promise<void> {
  try {
    const record: SessionRecipeRecord = { recipe, savedAt: Date.now() };
    await put(RECIPE_KEY, record);
  } catch {
    // Storage unavailable or full: persistence is best-effort.
  }
}

export async function saveSessionImageFile(blob: Blob, name: string): Promise<void> {
  try {
    await put(IMAGE_KEY, { kind: 'file', blob, name, savedAt: Date.now() } satisfies SessionImage);
  } catch {
    // ignore
  }
}

export async function saveSessionSample(id: SampleId): Promise<void> {
  try {
    await put(IMAGE_KEY, { kind: 'sample', id, savedAt: Date.now() } satisfies SessionImage);
  } catch {
    // ignore
  }
}

export async function loadSession(): Promise<RestoredSession> {
  try {
    const [image, recipeRec] = await Promise.all([
      get<SessionImage>(IMAGE_KEY),
      get<SessionRecipeRecord>(RECIPE_KEY),
    ]);
    const now = Date.now();
    const freshImage = image && now - image.savedAt < MAX_AGE_MS ? image : null;
    let recipe: EditorRecipe | null = null;
    if (recipeRec && now - recipeRec.savedAt < MAX_AGE_MS) {
      try {
        recipe = normalizeRecipe(recipeRec.recipe);
      } catch {
        recipe = null;
      }
    }
    return { image: freshImage, recipe };
  } catch {
    return { image: null, recipe: null };
  }
}

/** Saves the current recipe right now (used before a forced reload). */
export function flushSessionNow(): Promise<void> {
  return saveSessionRecipe(useEditorStore.getState().recipe);
}

/** Marks why the page is about to reload, so the next boot can tell the user. */
export function markReloadReason(reason: 'update'): void {
  try {
    sessionStorage.setItem(RELOAD_FLAG_KEY, reason);
  } catch {
    // ignore
  }
}

export function consumeReloadReason(): 'update' | null {
  try {
    const v = sessionStorage.getItem(RELOAD_FLAG_KEY);
    sessionStorage.removeItem(RELOAD_FLAG_KEY);
    return v === 'update' ? 'update' : null;
  } catch {
    return null;
  }
}

/**
 * Debounced autosave of the recipe + immediate flush when the app goes to background
 * (iOS may evict a backgrounded PWA without further notice). Returns an unsubscribe function.
 */
export function startRecipeAutosave(delayMs = 500): () => void {
  let timer: number | null = null;
  const flush = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    void flushSessionNow();
  };
  const unsubscribe = useEditorStore.subscribe((state, prev) => {
    if (state.recipe === prev.recipe) return;
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(flush, delayMs);
  });
  const onHide = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', flush);
  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', flush);
    if (timer !== null) window.clearTimeout(timer);
  };
}
