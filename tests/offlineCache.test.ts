import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllOfflineCaches,
  clearOfflineCacheForUser,
  createMemoryOfflineCacheAdapter,
  readOfflineDomain,
  setOfflineCacheAdapter,
  writeOfflineDomain,
} from '../src/lib/cloud/offlineCache';
import type { DriveEnvelope } from '../src/lib/cloud/merge';

function makeEnvelope<T>(data: T, updatedAt = 1000): DriveEnvelope<T> {
  return {
    v: 1,
    updatedAt,
    deviceId: 'test-device',
    data,
  };
}

describe('offlineCache (user-scoped isolation & offline-first dirty queue)', () => {
  beforeEach(() => {
    setOfflineCacheAdapter(createMemoryOfflineCacheAdapter());
  });

  afterEach(() => {
    setOfflineCacheAdapter(null);
  });

  it('strictly isolates cached domains by userId (zero cross-account leakage)', async () => {
    await writeOfflineDomain('user-henry', 'tasks.json', makeEnvelope([{ id: 't1', title: 'Henry task' }]), false);
    await writeOfflineDomain('user-guilherme', 'tasks.json', makeEnvelope([{ id: 't2', title: 'Guilherme task' }]), false);

    const henryRead = await readOfflineDomain<Array<{ id: string; title: string }>>('user-henry', 'tasks.json');
    const guilhermeRead = await readOfflineDomain<Array<{ id: string; title: string }>>('user-guilherme', 'tasks.json');
    const strangerRead = await readOfflineDomain<Array<{ id: string; title: string }>>('user-other', 'tasks.json');

    expect(henryRead?.envelope.data).toEqual([{ id: 't1', title: 'Henry task' }]);
    expect(guilhermeRead?.envelope.data).toEqual([{ id: 't2', title: 'Guilherme task' }]);
    expect(strangerRead).toBeNull();
  });

  it('tracks dirty flag for offline mutations and clears it when synced', async () => {
    await writeOfflineDomain('user-a', 'tasks.json', makeEnvelope({ items: ['offline-edit'] }), true);
    const pending = await readOfflineDomain<{ items: string[] }>('user-a', 'tasks.json');
    expect(pending?.dirty).toBe(true);
    expect(pending?.envelope.data.items).toEqual(['offline-edit']);

    await writeOfflineDomain('user-a', 'tasks.json', makeEnvelope({ items: ['offline-edit'] }, 2000), false);
    const synced = await readOfflineDomain<{ items: string[] }>('user-a', 'tasks.json');
    expect(synced?.dirty).toBe(false);
    expect(synced?.envelope.updatedAt).toBe(2000);
  });

  it('clearOfflineCacheForUser removes only that user and clearAllOfflineCaches wipes everything on logout', async () => {
    await writeOfflineDomain('user-a', 'tasks.json', makeEnvelope(['a1']), false);
    await writeOfflineDomain('user-a', 'notes.json', makeEnvelope(['a2']), false);
    await writeOfflineDomain('user-b', 'tasks.json', makeEnvelope(['b1']), false);

    const deleted = await clearOfflineCacheForUser('user-a');
    expect(deleted).toBe(2);
    expect(await readOfflineDomain('user-a', 'tasks.json')).toBeNull();
    expect(await readOfflineDomain('user-b', 'tasks.json')).not.toBeNull();

    await clearAllOfflineCaches();
    expect(await readOfflineDomain('user-b', 'tasks.json')).toBeNull();
  });

  it('rejects empty userId safely without throwing', async () => {
    await writeOfflineDomain('   ', 'tasks.json', makeEnvelope(['ignored']), true);
    expect(await readOfflineDomain('   ', 'tasks.json')).toBeNull();
    expect(await clearOfflineCacheForUser('')).toBe(0);
  });
});
