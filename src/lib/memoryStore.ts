/**
 * Volatile in-memory key-value store (RAM only).
 * Never persists to browser localStorage, sessionStorage, or IndexedDB.
 * Used solely for intra-session communication between modules while Google Drive
 * (appDataFolder) serves as the single source of truth.
 */
const store = new Map<string, string>();

export const memoryStore = {
  getItem(key: string): string | null {
    return store.has(key) ? store.get(key)! : null;
  },
  setItem(key: string, value: string): void {
    store.set(key, value);
  },
  removeItem(key: string): void {
    store.delete(key);
  },
  clear(): void {
    store.clear();
  },
};
