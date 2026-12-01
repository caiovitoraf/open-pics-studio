/**
 * One way to open the app's small IndexedDB databases (LUTs, session). Caches the connection,
 * drops it when another tab upgrades the schema, and never leaves a rejected promise cached.
 */
export function createDbOpener(options: {
  name: string;
  store: string;
  /** Object store key path; omit for an out-of-line key/value store. */
  keyPath?: string;
  /** Plain-language name used in error messages ("de LUTs", "de sessão"). */
  label: string;
}): () => Promise<IDBDatabase> {
  let dbPromise: Promise<IDBDatabase> | null = null;

  return function openDb(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB indisponível'));
        return;
      }
      const req = indexedDB.open(options.name, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(options.store)) {
          db.createObjectStore(options.store, options.keyPath ? { keyPath: options.keyPath } : undefined);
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
      req.onblocked = () => {
        dbPromise = null;
        reject(new Error(`Banco ${options.label} bloqueado por outra aba.`));
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error(`Erro ao abrir banco ${options.label}.`));
      };
    });
    return dbPromise;
  };
}
