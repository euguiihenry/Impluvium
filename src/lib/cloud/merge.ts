export interface DriveEnvelope<T> {
  v: 1;
  updatedAt: number;
  deviceId: string;
  data: T;
}

export interface Tombstone {
  id: string;
  deletedAt: number;
}

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function isValidEnvelope<T>(raw: unknown): raw is DriveEnvelope<T> {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.v === 1 &&
    typeof obj.updatedAt === 'number' &&
    Number.isFinite(obj.updatedAt) &&
    typeof obj.deviceId === 'string' &&
    'data' in obj &&
    obj.data !== undefined &&
    obj.data !== null
  );
}

function toTimestamp(val?: string | number): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function pruneTombstones(
  tombstones: Tombstone[],
  now = Date.now()
): Tombstone[] {
  const byId = new Map<string, Tombstone>();
  for (const t of tombstones) {
    if (!t?.id || typeof t.deletedAt !== 'number') continue;
    if (now - t.deletedAt > TOMBSTONE_TTL_MS) continue;
    const prev = byId.get(t.id);
    if (!prev || t.deletedAt > prev.deletedAt) {
      byId.set(t.id, t);
    }
  }
  return Array.from(byId.values());
}

export function mergeEntityLists<
  T extends { id: string; updatedAt?: string | number }
>(
  local: T[],
  remote: T[],
  localTombstones: Tombstone[] = [],
  remoteTombstones: Tombstone[] = [],
  now = Date.now()
): { items: T[]; tombstones: Tombstone[] } {
  const mergedTombstones = pruneTombstones([...localTombstones, ...remoteTombstones], now);
  const tombstoneMap = new Map<string, number>();
  for (const t of mergedTombstones) {
    tombstoneMap.set(t.id, t.deletedAt);
  }

  const byId = new Map<string, T>();
  for (const item of [...remote, ...local]) {
    if (!item?.id) continue;
    const itemTs = toTimestamp(item.updatedAt);
    const deletedAt = tombstoneMap.get(item.id);
    if (deletedAt !== undefined && deletedAt >= itemTs) {
      continue;
    }

    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    const existingTs = toTimestamp(existing.updatedAt);
    if (itemTs >= existingTs) {
      byId.set(item.id, item);
    }
  }

  return {
    items: Array.from(byId.values()),
    tombstones: mergedTombstones,
  };
}

export function mergeKeyedObjects<T extends Record<string, unknown>>(
  local: T,
  remote: T,
  localUpdatedAt: number,
  remoteUpdatedAt: number
): T {
  const winner = localUpdatedAt >= remoteUpdatedAt ? local : remote;
  const loser = localUpdatedAt >= remoteUpdatedAt ? remote : local;
  return {
    ...loser,
    ...winner,
  };
}
