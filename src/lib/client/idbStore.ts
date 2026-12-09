/**
 * Petit magasin IndexedDB côté navigateur (caches d'index visuels, modèles) :
 * une base, un magasin d'objets, lecture et écriture. Un seul endroit qui
 * ouvre IndexedDB.
 */
export type IdbStore<T> = {
  get(key: IDBValidKey): Promise<T | null>;
  /** Clé incluse dans la valeur (`keyPath`) ou passée à part. */
  put(value: T, key?: IDBValidKey): Promise<void>;
};

export function createIdbStore<T>(opts: {
  dbName: string;
  storeName: string;
  version?: number;
  /** Clé lue dans la valeur (ex. `packId`) ; sinon clé passée à `put`. */
  keyPath?: string;
  /** Cache de confort : indisponible ou en erreur = absent, sans exception. */
  failSilently?: boolean;
}): IdbStore<T> {
  const open = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("indexedDB unavailable"));
        return;
      }
      const req = indexedDB.open(opts.dbName, opts.version ?? 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(opts.storeName)) {
          db.createObjectStore(
            opts.storeName,
            opts.keyPath ? { keyPath: opts.keyPath } : undefined,
          );
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("idb open failed"));
    });

  const get = async (key: IDBValidKey): Promise<T | null> => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(opts.storeName, "readonly");
        const req = tx.objectStore(opts.storeName).get(key);
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = () => reject(req.error);
        tx.onabort = () => reject(tx.error ?? new Error("idb read aborted"));
      });
    } finally {
      db.close();
    }
  };

  const put = async (value: T, key?: IDBValidKey): Promise<void> => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(opts.storeName, "readwrite");
        if (key === undefined) tx.objectStore(opts.storeName).put(value);
        else tx.objectStore(opts.storeName).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("idb write aborted"));
      });
    } finally {
      db.close();
    }
  };

  if (!opts.failSilently) return { get, put };
  return {
    get: (key) => get(key).catch(() => null),
    put: (value, key) => put(value, key).catch(() => undefined),
  };
}
