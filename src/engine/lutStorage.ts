import type { ParsedLut3D } from './LutLoader';

export interface StoredLutRecord {
  id: string;
  name: string;
  size: number;
  width: number;
  height: number;
  data: Uint8Array;
  createdAt: number;
}

const DB_NAME = 'openpics_luts_v1';
const STORE_NAME = 'luts';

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
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Erro ao abrir banco local de LUTs.'));
    };
  });
  return dbPromise;
}

export async function listStoredLuts(): Promise<StoredLutRecord[]> {
  try {
    const db = await openDb();
    return await new Promise<StoredLutRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = (req.result as StoredLutRecord[]).sort((a, b) => b.createdAt - a.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveLutRecord(lut: ParsedLut3D): Promise<StoredLutRecord> {
  const record: StoredLutRecord = {
    id: `lut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: lut.name,
    size: lut.size,
    width: lut.width,
    height: lut.height,
    data: lut.data,
    createdAt: Date.now(),
  };
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Keep in memory for current session if IndexedDB is blocked
  }
  return record;
}

export async function deleteLutRecord(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
