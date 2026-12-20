import { describe, expect, it } from 'vitest';
import {
  deterministicSystemId,
  evaluateGravitus,
  inferNewNoteSystem,
  undoReorganization,
} from '../src/lib/gravitus/engine';
import { createEmptyDerivedCache } from '../src/lib/gravitus/engineTypes';
import type { GravitusSystem } from '../src/lib/gravitus/types';

const DAY = 24 * 60 * 60 * 1000;
const BASE_NOW = Date.parse('2026-12-19T12:00:00.000Z');
const WARM_VAULT = BASE_NOW - 30 * DAY;

function makeSystem(id: string, origin: GravitusSystem['origin'] = 'user'): GravitusSystem {
  return { id, name: id, colorIndex: 0, origin, createdAt: WARM_VAULT, updatedAt: WARM_VAULT };
}

function makeNote(id: string, system: string, body = '', overrides: Partial<{
  title: string;
  systemLocked: boolean;
  createdAt: number;
  lastUsedAt: number;
  accessScore: number;
}> = {}) {
  return {
    id,
    title: overrides.title ?? `Nota ${id}`,
    body,
    system,
    systemLocked: overrides.systemLocked,
    createdAt: overrides.createdAt ?? WARM_VAULT,
    lastUsedAt: overrides.lastUsedAt ?? BASE_NOW,
    accessScore: overrides.accessScore ?? 0.2,
  };
}

describe('Gravitus engine — gravity, orbits, sun & decay', () => {
  it('assigns orbits deterministically for small systems (<10 notes)', () => {
    const notes = [
      makeNote('s1', 'core', '[[s2]]', { accessScore: 1 }),
      makeNote('s2', 'core', '[[s1]]', { accessScore: 0.7 }),
      makeNote('s3', 'core', '[[s1]]', { accessScore: 0.5 }),
      makeNote('s4', 'core', '[[s1]]', { accessScore: 0.4 }),
      makeNote('s5', 'core', '', { accessScore: 0.1, lastUsedAt: BASE_NOW - 200 * DAY }),
    ];
    const res = evaluateGravitus({
      notes,
      systems: [makeSystem('core')],
      cache: createEmptyDerivedCache(),
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'off',
      now: BASE_NOW,
    });
    expect(res.derivedByNote.s1.orbit).toBe(0);
    expect(res.derivedByNote.s1.role).toBe('sun');
    expect(res.derivedByNote.s2.orbit).toBe(1);
    expect(res.derivedByNote.s5.orbit).toBe(3);
    expect(res.derivedByNote.s5.type).toBe('archive');
  });

  it('prevents sun flapping until candidate holds >=20% lead for >=7 days', () => {
    const notes = [
      makeNote('sun', 'dev', '', { accessScore: 0.8 }),
      makeNote('chal', 'dev', '[[sun]]', { accessScore: 0.2 }),
    ];
    const r0 = evaluateGravitus({
      notes,
      systems: [makeSystem('dev')],
      cache: createEmptyDerivedCache(),
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'off',
      now: BASE_NOW,
    });
    expect(r0.derivedByNote.sun.role).toBe('sun');

    // Challenger surges far ahead on day 1
    const surging = [
      makeNote('sun', 'dev', '[[chal]]', { accessScore: 0.1, lastUsedAt: BASE_NOW - 90 * DAY }),
      makeNote('chal', 'dev', '', { accessScore: 1.0, lastUsedAt: BASE_NOW + 1 * DAY }),
    ];
    const r1 = evaluateGravitus({
      notes: surging,
      systems: [makeSystem('dev')],
      cache: r0.cache,
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'off',
      now: BASE_NOW + 1 * DAY,
    });
    expect(r1.derivedByNote.sun.role).toBe('sun'); // not yet 7 days

    const r8 = evaluateGravitus({
      notes: surging,
      systems: [makeSystem('dev')],
      cache: r1.cache,
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'off',
      now: BASE_NOW + 8 * DAY,
    });
    expect(r8.derivedByNote.chal.role).toBe('sun');
    expect(r8.newLogEntries.some((l) => l.kind === 'new-sun')).toBe(true);
  });

  it('prevents orbit oscillation within hysteresis window (7 days)', () => {
    const notes = Array.from({ length: 12 }, (_, i) =>
      makeNote(`n${i}`, 's', '', { accessScore: 1 - i * 0.07 }),
    );
    const r0 = evaluateGravitus({
      notes,
      systems: [makeSystem('s')],
      cache: createEmptyDerivedCache(),
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'off',
      now: BASE_NOW,
    });
    const prevOrbit = r0.derivedByNote.n2.orbit;

    // Slight perturbation 2 days later
    const shifted = notes.map((n) => (n.id === 'n2' ? { ...n, accessScore: 0.01 } : n));
    const r2 = evaluateGravitus({
      notes: shifted,
      systems: [makeSystem('s')],
      cache: r0.cache,
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'off',
      now: BASE_NOW + 2 * DAY,
    });
    expect(r2.derivedByNote.n2.orbit).toBe(prevOrbit);
  });
});

describe('Gravitus engine — automation, lease, deterministic IDs & undo', () => {
  it('inherits system on note creation based on context', () => {
    expect(inferNewNoteSystem({ sourceNoteSystem: 'dev', activeSystem: 'life' })).toBe('dev');
    expect(inferNewNoteSystem({ activeSystem: 'life' })).toBe('life');
    expect(inferNewNoteSystem()).toBe('inbox');
  });

  it('reclassifies only after 2 confirmations >=24h apart and never moves locked notes', () => {
    const filler = Array.from({ length: 28 }, (_, i) => makeNote(`f${i}`, 'dev', '[[t1]]'));
    const notes = [
      ...filler,
      makeNote('t1', 'dev', '[[t2]]'),
      makeNote('t2', 'dev', '[[t1]] [[f0]]'),
      makeNote('loose', 'inbox', '[[t1]] [[t2]]'),
      makeNote('locked', 'inbox', '[[t1]] [[t2]]', { systemLocked: true }),
    ];
    const systems = [makeSystem('dev'), makeSystem('inbox', 'seed')];

    const r1 = evaluateGravitus({
      notes,
      systems,
      cache: createEmptyDerivedCache(),
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'auto',
      now: BASE_NOW,
    });
    expect(r1.updatedNotesSystem).toEqual([]); // first confirmation only

    // Same day (<24h): still no move
    const rSameDay = evaluateGravitus({
      notes,
      systems,
      cache: r1.cache,
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'auto',
      now: BASE_NOW + 6 * 60 * 60 * 1000,
    });
    expect(rSameDay.updatedNotesSystem).toEqual([]);

    // Next day (>=24h): moves loose, respects locked
    const r2 = evaluateGravitus({
      notes,
      systems,
      cache: rSameDay.cache,
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'auto',
      now: BASE_NOW + 2 * DAY,
    });
    expect(r2.updatedNotesSystem).toEqual([{ noteId: 'loose', from: 'inbox', to: 'dev' }]);
    expect(r2.updatedNotesSystem.some((u) => u.noteId === 'locked')).toBe(false);
  });

  it('supports notify mode (proposals only), multi-device lease, and undo blocking 30d', () => {
    const filler = Array.from({ length: 28 }, (_, i) => makeNote(`f${i}`, 'dev', '[[t1]]'));
    const notes = [
      ...filler,
      makeNote('t1', 'dev', '[[t2]]'),
      makeNote('t2', 'dev', '[[t1]] [[f0]]'),
      makeNote('loose', 'inbox', '[[t1]] [[t2]]'),
    ];
    const systems = [makeSystem('dev'), makeSystem('inbox', 'seed')];

    const r1 = evaluateGravitus({
      notes,
      systems,
      cache: createEmptyDerivedCache(),
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'notify',
      now: BASE_NOW,
    });
    const r2 = evaluateGravitus({
      notes,
      systems,
      cache: r1.cache,
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'notify',
      now: BASE_NOW + 2 * DAY,
    });
    expect(r2.updatedNotesSystem).toEqual([]);
    expect(r2.proposals).toHaveLength(1);

    // Lease owned by d1 blocks d2
    const leaseCache = {
      ...r2.cache,
      lease: { deviceId: 'd1', expiresAt: BASE_NOW + 10 * DAY },
    };
    const rBlocked = evaluateGravitus({
      notes,
      systems,
      cache: leaseCache,
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd2',
      mode: 'auto',
      now: BASE_NOW + 3 * DAY,
    });
    expect(rBlocked.updatedNotesSystem).toEqual([]);

    // Deterministic system id independent of order
    expect(deterministicSystemId(['b', 'a', 'c'])).toBe(deterministicSystemId(['c', 'a', 'b']));

    // Undo restores previous system, deletes empty auto system & blocks proposal 30d
    const undoRes = undoReorganization({
      notes: [makeNote('m1', 'auto-1')],
      systems: [makeSystem('auto-1', 'auto')],
      logEntry: {
        id: 'log-1',
        at: BASE_NOW,
        kind: 'supernova',
        affectedNoteIds: ['m1'],
        previousSystems: { m1: 'dev' },
        createdSystemId: 'auto-1',
        proposalKey: 'supernova:dev:auto-1',
        reason: 'teste',
      },
      cache: createEmptyDerivedCache(),
      now: BASE_NOW,
    });
    expect(undoRes.updatedNotesSystem).toEqual([{ noteId: 'm1', to: 'dev' }]);
    expect(undoRes.removedSystemId).toBe('auto-1');
    expect(undoRes.cache.blockedProposals[0].key).toBe('supernova:dev:auto-1');
  });

  it('triggers supernova on oversized system with cohesive subcommunity', () => {
    const cluster = Array.from({ length: 6 }, (_, i) => {
      const others = Array.from({ length: 6 }, (_, j) => (i !== j ? `[[c${j}]]` : '')).join(' ');
      return makeNote(`c${i}`, 'mega', others, { accessScore: 0.9 });
    });
    const rest = Array.from({ length: 150 }, (_, i) => makeNote(`r${i}`, 'mega', '[[r0]]'));
    const notes = [...cluster, ...rest];
    const res = evaluateGravitus({
      notes,
      systems: [makeSystem('mega')],
      cache: createEmptyDerivedCache(),
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'auto',
      now: BASE_NOW,
    });
    expect(res.createdSystems).toHaveLength(1);
    expect(res.createdSystems[0].origin).toBe('auto');
    expect(res.newLogEntries.some((l) => l.kind === 'supernova')).toBe(true);
  });

  it('supports multiple manually defined Suns (orbit 0) in the same system', () => {
    const notes = [
      { ...makeNote('s1', 'area'), isSun: true },
      { ...makeNote('s2', 'area'), isSun: true },
      makeNote('p1', 'area', '[[s1]] [[s2]]'),
    ];
    const res = evaluateGravitus({
      notes,
      systems: [makeSystem('area')],
      cache: createEmptyDerivedCache(),
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'off',
      now: BASE_NOW,
    });
    expect(res.derivedByNote.s1.orbit).toBe(0);
    expect(res.derivedByNote.s1.role).toBe('sun');
    expect(res.derivedByNote.s2.orbit).toBe(0);
    expect(res.derivedByNote.s2.role).toBe('sun');
    expect(res.derivedByNote.p1.orbit).toBeGreaterThan(0);
  });

  it('evaluates 2,000 notes within acceptable time budget (< 200ms)', () => {
    const notes = Array.from({ length: 2000 }, (_, i) =>
      makeNote(
        `n${i}`,
        `sys-${i % 10}`,
        `[[n${(i + 1) % 2000}]] [[n${(i + 7) % 2000}]]`,
        {
          accessScore: (i % 100) / 100,
          lastUsedAt: BASE_NOW - (i % 120) * DAY,
        },
      ),
    );
    const systems = Array.from({ length: 10 }, (_, i) => makeSystem(`sys-${i}`));
    const res = evaluateGravitus({
      notes,
      systems,
      cache: createEmptyDerivedCache(),
      vaultCreatedAt: WARM_VAULT,
      deviceId: 'd1',
      mode: 'off',
      now: BASE_NOW,
      runStructural: false,
    });
    expect(Object.keys(res.derivedByNote)).toHaveLength(2000);
    expect(res.elapsedMs).toBeLessThan(200);
  });
});
