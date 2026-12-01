import { createDbOpener } from './idb';
import type { ParsedLut3D } from './LutLoader';

export interface StoredLutRecord {
  id: string;
  name: string;
  size: number;
  width: number;
  height: number;
  data: Uint8Array;
  layout?: '2d' | '3d';
  domainMin?: [number, number, number];
  domainMax?: [number, number, number];
  createdAt: number;
  /** False when IndexedDB is unavailable/quota-full (kept in memory for current session only) */
  persisted?: boolean;
}

const DB_NAME = 'openpics_luts_v1';
const STORE_NAME = 'luts';

const openDb = createDbOpener({ name: DB_NAME, store: STORE_NAME, keyPath: 'id', label: 'local de LUTs' });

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
      tx.onabort = () => reject(tx.error ?? new Error('Transação abortada'));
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
    layout: lut.layout,
    domainMin: lut.domainMin,
    domainMax: lut.domainMax,
    createdAt: Date.now(),
    persisted: true,
  };
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Gravação abortada'));
    });
  } catch {
    record.persisted = false;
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
      tx.onabort = () => reject(tx.error ?? new Error('Exclusão abortada'));
    });
  } catch {
    // ignore
  }
}
