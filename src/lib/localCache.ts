import { invalidateDriveIndexCache } from './cloud/driveStore';

export const CACHE_PREFIX = 'impluvium:v1:';
export const CACHE_SCHEMA_VERSION = 1;
const CACHE_SCHEMA_FLAG_KEY = `${CACHE_PREFIX}cache-schema-version`;
const STATIC_SW_CACHE_NAME = 'impluvium-pwa-v1';

/**
 * Explicit allowlist of non-personal UI preferences & lightweight cache metadata
 * permitted in localStorage. No user content, tokens, secrets, or emails allowed.
 */
export const ALLOWED_CACHE_KEYS = [
  'cache-schema-version',
  'theme',
  'theme-updated-at',
  'active-module',
  'sidebar-collapsed',
  'alarm-volume',
  'cal-prefs',
  'focus-prefs',
  'ratio-prefs',
  'gravitus-mode',
  'device-id',
  'drive-meta',
] as const;

export type AllowedCacheKey = (typeof ALLOWED_CACHE_KEYS)[number];

const ALLOWED_SET = new Set<string>(ALLOWED_CACHE_KEYS);

/** Non-personal UI keys preserved even on logout / session reset. */
const PRESERVED_ON_LOGOUT_KEYS = new Set<string>([
  'calc-prioridade-color-scheme',
  `${CACHE_PREFIX}theme`,
  `${CACHE_PREFIX}cache-schema-version`,
  `${CACHE_PREFIX}device-id`,
]);

/** Legacy localStorage keys that hold user data or secrets (must be cleared on logout). */
export const LEGACY_SENSITIVE_KEYS = [
  'calc-prioridade-tasks-v1',
  'calc-prioridade-filters-v1',
  'calc-prioridade-labels-v1',
  'impluvium-categories-v1',
  'hub-quick-notes-v1',
  'calc-prioridade-settings-v1',
  'impluvium-google-accounts-v1',
  'impluvium-alarms-v1',
  'impluvium-mood-entries-v1',
  'impluvium-mood-report-cfg-v1',
  'impluvium-finance-ignored-tx-v1',
  'impluvium-gravitus-ui-v1',
  'impluvium-gravitus-galaxy-cache-v1',
  'impluvium-cronos-entries-v1',
  'impluvium-cronos-active-v1',
  'impluvium-cycles-v1',
  'impluvium-projects-goals-v1',
  'impluvium-finance-ledger-v1',
  'impluvium-ratio-calendar-id-v1',
  'impluvium-ratio-mirror-enabled-v1',
] as const;

interface Envelope<T> {
  v: 1;
  value: T;
  expiresAt?: number;
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function isDev(): boolean {
  try {
    return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  } catch {
    return false;
  }
}

function buildKey(key: AllowedCacheKey, userId?: string): string {
  if (!ALLOWED_SET.has(key)) {
    const msg = `[localCache] Chave fora da allowlist: ${String(key)}`;
    if (isDev()) throw new Error(msg);
    return '';
  }
  const safeUser = userId ? `${encodeURIComponent(userId.trim())}:` : '';
  return `${CACHE_PREFIX}${safeUser}${key}`;
}

export interface CacheGetOptions<T> {
  userId?: string;
  validate?: (raw: unknown) => raw is T;
  fallback?: T;
}

export interface CacheSetOptions {
  userId?: string;
  ttlMs?: number;
}

export function cacheGet<T>(
  key: AllowedCacheKey,
  options: CacheGetOptions<T> = {}
): T | undefined {
  const fullKey = buildKey(key, options.userId);
  if (!fullKey) return options.fallback;

  const storage = getStorage();
  if (!storage) return options.fallback;

  try {
    const raw = storage.getItem(fullKey);
    if (!raw) return options.fallback;

    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      storage.removeItem(fullKey);
      return options.fallback;
    }

    const env = parsed as Partial<Envelope<T>>;
    if (env.v !== 1 || !('value' in env)) {
      storage.removeItem(fullKey);
      return options.fallback;
    }

    if (typeof env.expiresAt === 'number' && Date.now() > env.expiresAt) {
      storage.removeItem(fullKey);
      return options.fallback;
    }

    if (options.validate && !options.validate(env.value)) {
      storage.removeItem(fullKey);
      return options.fallback;
    }

    return env.value as T;
  } catch {
    return options.fallback;
  }
}

export function cacheSet<T>(
  key: AllowedCacheKey,
  value: T,
  options: CacheSetOptions = {}
): boolean {
  const fullKey = buildKey(key, options.userId);
  if (!fullKey) return false;

  const storage = getStorage();
  if (!storage) return false;

  try {
    const env: Envelope<T> = {
      v: 1,
      value,
      ...(typeof options.ttlMs === 'number' && options.ttlMs > 0
        ? { expiresAt: Date.now() + options.ttlMs }
        : {}),
    };
    storage.setItem(fullKey, JSON.stringify(env));
    return true;
  } catch {
    return false;
  }
}

export function cacheRemove(key: AllowedCacheKey, userId?: string): void {
  const fullKey = buildKey(key, userId);
  if (!fullKey) return;

  const storage = getStorage();
  if (!storage) return;

  try {
    storage.removeItem(fullKey);
  } catch {
    // Ignore storage errors
  }
}

/**
 * One-time boot migration that clears legacy sensitive settings blobs
 * (e.g., older calc-prioridade-settings-v1 entries that may have stored pluggyClientSecret).
 */
export function migrateLegacyStorage(): boolean {
  const storage = getStorage();
  if (!storage) return false;

  try {
    const current = storage.getItem(CACHE_SCHEMA_FLAG_KEY);
    if (current === String(CACHE_SCHEMA_VERSION)) return false;

    // Strip any secret field that older builds might have saved in settings
    const rawSettings = storage.getItem('calc-prioridade-settings-v1');
    if (rawSettings) {
      try {
        const parsed = JSON.parse(rawSettings) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && ('pluggyClientSecret' in parsed || 'pluggyClientId' in parsed)) {
          const googleClientId = typeof parsed.googleClientId === 'string' ? parsed.googleClientId : '';
          storage.setItem('calc-prioridade-settings-v1', JSON.stringify({ googleClientId }));
        }
      } catch {
        storage.removeItem('calc-prioridade-settings-v1');
      }
    }

    storage.setItem(CACHE_SCHEMA_FLAG_KEY, String(CACHE_SCHEMA_VERSION));
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears all user-scoped localStorage entries (`impluvium:` prefix and legacy sensitive keys),
 * invalidates in-memory Drive caches, and removes any non-static Service Worker caches.
 * Preserves only non-personal UI preferences (theme, schema flag, random device id).
 */
export function clearUserLocalCaches(options: { preserveTheme?: boolean } = {}): number {
  const preserveTheme = options.preserveTheme ?? true;
  let removed = 0;

  const storage = getStorage();
  if (storage) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (!key) continue;

        if (PRESERVED_ON_LOGOUT_KEYS.has(key)) {
          if (!preserveTheme && (key === 'calc-prioridade-color-scheme' || key === `${CACHE_PREFIX}theme`)) {
            toRemove.push(key);
          }
          continue;
        }

        if (
          key.startsWith('impluvium:') ||
          key.startsWith('impluvium-') ||
          (LEGACY_SENSITIVE_KEYS as readonly string[]).includes(key)
        ) {
          toRemove.push(key);
        }
      }

      for (const key of toRemove) {
        storage.removeItem(key);
        removed += 1;
      }
    } catch {
      // Ignore storage errors
    }
  }

  // Invalidate in-memory Drive index & envelope caches
  invalidateDriveIndexCache();

  // Remove any Service Worker caches other than the static app-shell cache
  try {
    if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
      void caches.keys().then((names) =>
        Promise.all(
          names
            .filter((name) => name !== STATIC_SW_CACHE_NAME)
            .map((name) => caches.delete(name))
        )
      );
    }
  } catch {
    // Ignore Cache Storage API errors
  }

  return removed;
}
