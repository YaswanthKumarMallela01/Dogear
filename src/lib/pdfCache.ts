const DB_NAME = 'dogear-pdf-cache';
const DB_VERSION = 1;
const STORE_NAME = 'pdfs';

export interface CachedPdfEntry {
  cacheKey: string;
  userId: string;
  bookId: string;
  byteLength: number;
  bytes: ArrayBuffer;
  cachedAt: string;
}

export function buildPdfCacheKey(userId: string, bookId: string): string {
  return `${userId.toLowerCase()}:${bookId.toLowerCase()}`;
}

function getIndexedDbFactory(factory?: IDBFactory): IDBFactory | null {
  if (factory) return factory;
  if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis && globalThis.indexedDB) {
    return globalThis.indexedDB;
  }
  return null;
}

function openCacheDatabase(factory?: IDBFactory): Promise<IDBDatabase | null> {
  const idb = getIndexedDbFactory(factory);
  if (!idb) return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const request = idb.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedPdf(
  userId: string,
  bookId: string,
  factory?: IDBFactory,
): Promise<ArrayBuffer | null> {
  const db = await openCacheDatabase(factory);
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(buildPdfCacheKey(userId, bookId));

      req.onsuccess = () => {
        const record = req.result as CachedPdfEntry | undefined;
        resolve(record?.bytes ?? null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function hasCachedPdf(
  userId: string,
  bookId: string,
  factory?: IDBFactory,
): Promise<boolean> {
  const db = await openCacheDatabase(factory);
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getKey(buildPdfCacheKey(userId, bookId));

      req.onsuccess = () => resolve(req.result !== undefined);
      req.onerror = () => resolve(false);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(false);
    }
  });
}

/**
 * Reads all cached book IDs for a user in a single IndexedDB open/transaction.
 */
export async function getCachedBookIds(
  userId: string,
  factory?: IDBFactory,
): Promise<Set<string>> {
  const db = await openCacheDatabase(factory);
  if (!db) return new Set();
  const prefix = `${userId.toLowerCase()}:`;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();

      req.onsuccess = () => {
        const result = new Set<string>();
        for (const key of req.result ?? []) {
          if (typeof key === 'string' && key.startsWith(prefix)) {
            result.add(key.slice(prefix.length));
          }
        }
        resolve(result);
      };
      req.onerror = () => resolve(new Set());
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(new Set());
    }
  });
}

export async function setCachedPdf(
  userId: string,
  bookId: string,
  bytes: ArrayBuffer,
  factory?: IDBFactory,
): Promise<boolean> {
  const db = await openCacheDatabase(factory);
  if (!db) return false;

  const entry: CachedPdfEntry = {
    cacheKey: buildPdfCacheKey(userId, bookId),
    userId,
    bookId,
    byteLength: bytes.byteLength,
    bytes: bytes.slice(0),
    cachedAt: new Date().toISOString(),
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(entry);

      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function deleteCachedPdf(
  userId: string,
  bookId: string,
  factory?: IDBFactory,
): Promise<void> {
  const db = await openCacheDatabase(factory);
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(buildPdfCacheKey(userId, bookId));

      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearAllCachedPdfs(factory?: IDBFactory): Promise<void> {
  const db = await openCacheDatabase(factory);
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();

      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve();
    }
  });
}
