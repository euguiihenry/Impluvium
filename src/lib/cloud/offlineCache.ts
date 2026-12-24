/**
 * User-scoped IndexedDB offline cache (Clean Architecture + Security by Design).
 *
 * Isolation guarantees:
 * - Every record is keyed by `${userId}::${domain}` and verified against `record.userId === userId`.
 * - Never writes to `localStorage` or `sessionStorage`.
 * - Cleared completely on logout and account switch (`clearAllOfflineCaches`).
 * - Tracks `dirty` flag for offline-first mutations queued to sync when back online.
 */

import type { CloudDomainName } from './driveStore';
import type { DriveEnvelope } from './merge';
import { recordError, recordMetric } from '../observability';

export interface OfflineDomainRecord<T = unknown> {
  key: string;
  userId: string;
  domain: CloudDomainName;
  envelope: DriveEnvelope<T>;
  dirty: boolean;
  cachedAt: number;
}

export interface OfflineCacheAdapter {
  get<T>(key: string): Promise<OfflineDomainRecord<T> | null>;
  put<T>(record: OfflineDomainRecord<T>): Promise<void>;
  delete(key: string): Promise<void>;
  deleteByUser(userId: string): Promise<number>;
  clear(): Promise<void>;
}

const DB_NAME = 'impluvium-offline-cache-v1';
const DB_VERSION = 1;
const STORE_NAME = 'domains';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('by_user', 'userId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

const indexedDbAdapter: OfflineCacheAdapter = {
  async get<T>(key: string): Promise<OfflineDomainRecord<T> | null> {
    const db = await openOfflineDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve((req.result as OfflineDomainRecord<T> | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },

  async put<T>(record: OfflineDomainRecord<T>): Promise<void> {
    const db = await openOfflineDb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },

  async delete(key: string): Promise<void> {
    const db = await openOfflineDb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },

  async deleteByUser(userId: string): Promise<number> {
    const db = await openOfflineDb();
    if (!db) return 0;
    return new Promise((resolve) => {
      let deleted = 0;
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const index = store.index('by_user');
        const req = index.openCursor(IDBKeyRange.only(userId));
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            cursor.delete();
            deleted += 1;
            cursor.continue();
          }
        };
        tx.oncomplete = () => resolve(deleted);
        tx.onerror = () => resolve(deleted);
      } catch {
        resolve(deleted);
      }
    });
  },

  async clear(): Promise<void> {
    const db = await openOfflineDb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },
};

/** In-memory adapter for unit/integration tests (DIP). */
export function createMemoryOfflineCacheAdapter(): OfflineCacheAdapter {
  const map = new Map<string, OfflineDomainRecord<unknown>>();
  return {
    async get<T>(key: string) {
      return (map.get(key) as OfflineDomainRecord<T> | undefined) ?? null;
    },
    async put<T>(record: OfflineDomainRecord<T>) {
      map.set(record.key, record);
    },
    async delete(key: string) {
      map.delete(key);
    },
    async deleteByUser(userId: string) {
      let count = 0;
      for (const [k, rec] of map.entries()) {
        if (rec.userId === userId) {
          map.delete(k);
          count += 1;
        }
      }
      return count;
    },
    async clear() {
      map.clear();
    },
  };
}

let activeAdapter: OfflineCacheAdapter = indexedDbAdapter;

export function setOfflineCacheAdapter(adapter: OfflineCacheAdapter | null): void {
  activeAdapter = adapter ?? indexedDbAdapter;
}

export function buildOfflineKey(userId: string, domain: CloudDomainName): string {
  return `${userId.trim()}::${domain}`;
}

export async function readOfflineDomain<T>(
  userId: string,
  domain: CloudDomainName
): Promise<OfflineDomainRecord<T> | null> {
  const cleanUser = userId.trim();
  if (!cleanUser) return null;
  const startedAt = typeof performance !== 'undefined' ? performance.now() : 0;
  try {
    const rec = await activeAdapter.get<T>(buildOfflineKey(cleanUser, domain));
    if (!rec || rec.userId !== cleanUser || rec.domain !== domain) {
      return null;
    }
    if (typeof performance !== 'undefined') {
      recordMetric('offline_cache.hit', performance.now() - startedAt, 'ms', { domain });
    }
    return rec;
  } catch (err) {
    recordError('offline_cache.read', err, { domain });
    return null;
  }
}

export async function writeOfflineDomain<T>(
  userId: string,
  domain: CloudDomainName,
  envelope: DriveEnvelope<T>,
  dirty = false
): Promise<void> {
  const cleanUser = userId.trim();
  if (!cleanUser) return;
  const startedAt = typeof performance !== 'undefined' ? performance.now() : 0;
  try {
    await activeAdapter.put<T>({
      key: buildOfflineKey(cleanUser, domain),
      userId: cleanUser,
      domain,
      envelope,
      dirty,
      cachedAt: Date.now(),
    });
    if (typeof performance !== 'undefined') {
      recordMetric('offline_cache.write', performance.now() - startedAt, 'ms', {
        domain,
        dirty,
      });
    }
  } catch (err) {
    recordError('offline_cache.write', err, { domain });
  }
}

export async function clearOfflineCacheForUser(userId: string): Promise<number> {
  const cleanUser = userId.trim();
  if (!cleanUser) return 0;
  try {
    return await activeAdapter.deleteByUser(cleanUser);
  } catch (err) {
    recordError('offline_cache.clear_user', err);
    return 0;
  }
}

export async function clearAllOfflineCaches(): Promise<void> {
  try {
    await activeAdapter.clear();
  } catch (err) {
    recordError('offline_cache.clear_all', err);
  }
}
