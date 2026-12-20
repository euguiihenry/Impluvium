import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  CACHE_PREFIX,
  cacheGet,
  cacheSet,
  cacheRemove,
  clearUserLocalCaches,
  migrateLegacyStorage,
  type AllowedCacheKey,
} from '../src/lib/localCache';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

describe('localCache', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage());
  });

  it('stores and reads allowlisted keys with impluvium:v1: prefix and userId', () => {
    expect(cacheSet('active-module', 'notes', { userId: 'user-1' })).toBe(true);
    expect(localStorage.getItem(`${CACHE_PREFIX}user-1:active-module`)).toBeTruthy();
    expect(cacheGet<string>('active-module', { userId: 'user-1' })).toBe('notes');
    expect(cacheGet<string>('active-module', { userId: 'user-2' })).toBeUndefined();
    cacheRemove('active-module', 'user-1');
    expect(cacheGet<string>('active-module', { userId: 'user-1' })).toBeUndefined();
  });

  it('rejects keys outside the allowlist', () => {
    expect(() =>
      cacheSet('not-allowed-secret' as AllowedCacheKey, 'x')
    ).toThrow(/allowlist/i);
  });

  it('respects TTL and schema validation', () => {
    vi.useFakeTimers();
    try {
      cacheSet('drive-meta', { etag: 'abc' }, { ttlMs: 1000 });
      expect(
        cacheGet<{ etag: string }>('drive-meta', {
          validate: (v): v is { etag: string } =>
            typeof v === 'object' && v !== null && 'etag' in v,
        })
      ).toEqual({ etag: 'abc' });

      vi.advanceTimersByTime(1500);
      expect(cacheGet('drive-meta')).toBeUndefined();

      localStorage.setItem(`${CACHE_PREFIX}drive-meta`, '{corrupted');
      expect(cacheGet('drive-meta', { fallback: null })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clearUserLocalCaches removes sensitive and impluvium-prefixed keys but preserves theme', () => {
    localStorage.setItem('calc-prioridade-color-scheme', 'dark');
    localStorage.setItem(`${CACHE_PREFIX}theme`, JSON.stringify({ v: 1, value: 'dark' }));
    localStorage.setItem('calc-prioridade-tasks-v1', '[{"title":"segredo"}]');
    localStorage.setItem('impluvium-mood-entries-v1', '[{"mood":"sad"}]');
    localStorage.setItem('impluvium-google-accounts-v1', '[{"email":"a@b.com"}]');
    localStorage.setItem(`${CACHE_PREFIX}user-1:drive-meta`, '{"v":1,"value":{}}');

    const removed = clearUserLocalCaches();
    expect(removed).toBeGreaterThanOrEqual(4);
    expect(localStorage.getItem('calc-prioridade-tasks-v1')).toBeNull();
    expect(localStorage.getItem('impluvium-mood-entries-v1')).toBeNull();
    expect(localStorage.getItem('impluvium-google-accounts-v1')).toBeNull();
    expect(localStorage.getItem(`${CACHE_PREFIX}user-1:drive-meta`)).toBeNull();
    expect(localStorage.getItem('calc-prioridade-color-scheme')).toBe('dark');
  });

  it('migrateLegacyStorage strips legacy pluggyClientSecret from settings once', () => {
    localStorage.setItem(
      'calc-prioridade-settings-v1',
      JSON.stringify({
        googleClientId: 'gid-123',
        pluggyClientId: 'pid',
        pluggyClientSecret: 'super-secret',
      })
    );
    expect(migrateLegacyStorage()).toBe(true);
    const updated = JSON.parse(localStorage.getItem('calc-prioridade-settings-v1') || '{}');
    expect(updated).toEqual({ googleClientId: 'gid-123' });
    expect(migrateLegacyStorage()).toBe(false);
  });
});
