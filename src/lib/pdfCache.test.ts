import { describe, expect, it } from 'vitest';
import {
  buildPdfCacheKey,
  clearAllCachedPdfs,
  deleteCachedPdf,
  getCachedBookIds,
  getCachedPdf,
  hasCachedPdf,
  setCachedPdf,
  type CachedPdfEntry,
} from './pdfCache';

function createInMemoryIdbFactory(): IDBFactory {
  const storeMap = new Map<string, CachedPdfEntry>();

  const makeRequest = <T>(exec: () => T): IDBRequest<T> => {
    const req = {
      result: undefined as unknown as T,
      error: null,
      onsuccess: null as ((ev: Event) => void) | null,
      onerror: null as ((ev: Event) => void) | null,
    } as unknown as IDBRequest<T>;

    queueMicrotask(() => {
      try {
        (req as { result: T }).result = exec();
        req.onsuccess?.(new Event('success'));
      } catch (err) {
        (req as { error: DOMException }).error = err as DOMException;
        req.onerror?.(new Event('error'));
      }
    });

    return req;
  };

  const db = {
    objectStoreNames: {
      contains: () => true,
    },
    createObjectStore: () => ({}),
    close: () => {},
    transaction: () => {
      const tx = {
        oncomplete: null as ((ev: Event) => void) | null,
        onerror: null as ((ev: Event) => void) | null,
        objectStore: () => ({
          get: (key: string) => makeRequest(() => storeMap.get(key)),
          getKey: (key: string) => makeRequest(() => (storeMap.has(key) ? key : undefined)),
          getAllKeys: () => makeRequest(() => Array.from(storeMap.keys())),
          put: (value: CachedPdfEntry) =>
            makeRequest(() => {
              storeMap.set(value.cacheKey, value);
              return value.cacheKey;
            }),
          delete: (key: string) =>
            makeRequest(() => {
              storeMap.delete(key);
              return undefined;
            }),
          clear: () =>
            makeRequest(() => {
              storeMap.clear();
              return undefined;
            }),
        }),
      } as unknown as IDBTransaction;

      queueMicrotask(() => {
        tx.oncomplete?.(new Event('complete'));
      });

      return tx;
    },
  } as unknown as IDBDatabase;

  return {
    open: () => {
      const req = {
        result: db,
        error: null,
        onupgradeneeded: null as ((ev: IDBVersionChangeEvent) => void) | null,
        onsuccess: null as ((ev: Event) => void) | null,
        onerror: null as ((ev: Event) => void) | null,
      } as unknown as IDBOpenDBRequest;

      queueMicrotask(() => {
        req.onupgradeneeded?.(new Event('upgradeneeded') as IDBVersionChangeEvent);
        req.onsuccess?.(new Event('success'));
      });

      return req;
    },
  } as unknown as IDBFactory;
}

describe('pdfCache', () => {
  it('normalizes cache keys to lowercase', () => {
    expect(buildPdfCacheKey('USER-1', 'BOOK-A')).toBe('user-1:book-a');
  });

  it('stores, reads, deletes, and clears cached PDF bytes', async () => {
    const fakeIdb = createInMemoryIdbFactory();
    const bytes = new Uint8Array([37, 80, 68, 70]).buffer;

    expect(await hasCachedPdf('user-1', 'book-1', fakeIdb)).toBe(false);

    await setCachedPdf('user-1', 'book-1', bytes, fakeIdb);
    await setCachedPdf('user-1', 'book-2', bytes, fakeIdb);

    expect(await hasCachedPdf('USER-1', 'BOOK-1', fakeIdb)).toBe(true);
    const ids = await getCachedBookIds('USER-1', fakeIdb);
    expect(Array.from(ids).sort()).toEqual(['book-1', 'book-2']);
    const loaded = await getCachedPdf('user-1', 'book-1', fakeIdb);
    expect(loaded?.byteLength).toBe(4);

    await deleteCachedPdf('user-1', 'book-1', fakeIdb);
    expect(await hasCachedPdf('user-1', 'book-1', fakeIdb)).toBe(false);
    expect(await hasCachedPdf('user-1', 'book-2', fakeIdb)).toBe(true);

    await clearAllCachedPdfs(fakeIdb);
    expect(await hasCachedPdf('user-1', 'book-2', fakeIdb)).toBe(false);
  });
});
