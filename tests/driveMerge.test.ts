import { describe, expect, it } from 'vitest';
import {
  isValidEnvelope,
  mergeEntityLists,
  mergeKeyedObjects,
  pruneTombstones,
} from '../src/lib/cloud/merge';
import { canPushDomain } from '../src/lib/cloud/useDriveDomain';

interface TestNote {
  id: string;
  title: string;
  updatedAt?: string | number;
}

describe('Drive cloud merge & envelope validation', () => {
  it('merges lists by updatedAt (last-write-wins) and preserves new items from both sides', () => {
    const local: TestNote[] = [
      { id: '1', title: 'Local newer', updatedAt: '2026-12-17T12:00:00Z' },
      { id: '2', title: 'Only local', updatedAt: '2026-12-17T10:00:00Z' },
    ];
    const remote: TestNote[] = [
      { id: '1', title: 'Remote older', updatedAt: '2026-12-17T11:00:00Z' },
      { id: '3', title: 'Only remote', updatedAt: '2026-12-17T10:30:00Z' },
    ];

    const { items } = mergeEntityLists(local, remote);
    const byId = new Map(items.map((i) => [i.id, i]));
    expect(byId.size).toBe(3);
    expect(byId.get('1')?.title).toBe('Local newer');
    expect(byId.get('2')?.title).toBe('Only local');
    expect(byId.get('3')?.title).toBe('Only remote');
  });

  it('respects tombstones when deletedAt >= item updatedAt and prunes expired tombstones (>30 days)', () => {
    const now = Date.parse('2026-12-17T12:00:00Z');
    const local: TestNote[] = [
      { id: 'a', title: 'Should be deleted', updatedAt: '2026-12-16T10:00:00Z' },
      { id: 'b', title: 'Recreated after delete', updatedAt: '2026-12-17T11:00:00Z' },
    ];
    const remote: TestNote[] = [];
    const tombstones = [
      { id: 'a', deletedAt: Date.parse('2026-12-17T09:00:00Z') },
      { id: 'b', deletedAt: Date.parse('2026-12-17T08:00:00Z') },
      { id: 'old', deletedAt: now - 31 * 24 * 60 * 60 * 1000 },
    ];

    const { items, tombstones: pruned } = mergeEntityLists(local, remote, tombstones, [], now);
    expect(items.map((i) => i.id)).toEqual(['b']);
    expect(pruned.some((t) => t.id === 'old')).toBe(false);
    expect(pruneTombstones(tombstones, now).length).toBe(2);
  });

  it('merges keyed objects keeping latest updatedAt values', () => {
    const merged = mergeKeyedObjects(
      { theme: 'dark', a: 1 },
      { theme: 'light', b: 2 },
      200,
      100
    );
    expect(merged).toEqual({ theme: 'dark', a: 1, b: 2 });
  });

  it('rejects invalid or corrupted envelopes so remote is never overwritten by invalid data', () => {
    expect(isValidEnvelope(null)).toBe(false);
    expect(isValidEnvelope({})).toBe(false);
    expect(isValidEnvelope({ v: 2, updatedAt: 1, deviceId: 'd', data: [] })).toBe(false);
    expect(isValidEnvelope({ v: 1, updatedAt: 'bad', deviceId: 'd', data: [] })).toBe(false);
    expect(isValidEnvelope({ v: 1, updatedAt: 123, deviceId: 'd1', data: { ok: true } })).toBe(true);
  });

  it('disables push before initial pull completes and enables it only after ready for current account', () => {
    // Before pull completes (readyForAccount is null)
    expect(
      canPushDomain({
        enabled: true,
        hasAccount: true,
        readyForAccount: null,
        currentAccountId: 'acc-1',
        hash: 'new',
        lastPushedHash: 'old',
        pendingPush: false,
      })
    ).toBe(false);

    // Different account ready
    expect(
      canPushDomain({
        enabled: true,
        hasAccount: true,
        readyForAccount: 'acc-2',
        currentAccountId: 'acc-1',
        hash: 'new',
        lastPushedHash: 'old',
        pendingPush: false,
      })
    ).toBe(false);

    // Ready and hash unchanged with no pending push
    expect(
      canPushDomain({
        enabled: true,
        hasAccount: true,
        readyForAccount: 'acc-1',
        currentAccountId: 'acc-1',
        hash: 'same',
        lastPushedHash: 'same',
        pendingPush: false,
      })
    ).toBe(false);

    // Ready and hash changed
    expect(
      canPushDomain({
        enabled: true,
        hasAccount: true,
        readyForAccount: 'acc-1',
        currentAccountId: 'acc-1',
        hash: 'new',
        lastPushedHash: 'old',
        pendingPush: false,
      })
    ).toBe(true);
  });
});
