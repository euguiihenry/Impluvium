import { describe, expect, it } from 'vitest';
import {
  ORBIT_RADII,
  computeGalaxyLayout,
  computeSystemNodePositions,
  stableAngleForId,
} from '../src/lib/gravitus/graphLayout';
import type { DerivedNoteState, SystemPairAffinity } from '../src/lib/gravitus/engineTypes';
import type { GravitusSystem } from '../src/lib/gravitus/types';

function makeSys(id: string): GravitusSystem {
  return { id, name: id, colorIndex: 0, origin: 'user', createdAt: 1, updatedAt: 1 };
}

describe('Gravitus G4 deterministic graph layout', () => {
  it('produces identical positions for identical inputs', () => {
    const systems = [makeSys('alpha'), makeSys('beta'), makeSys('gamma')];
    const affinities: SystemPairAffinity[] = [
      {
        a: 'alpha',
        b: 'beta',
        coreAffinity: 4,
        coreAffinityN: 0.5,
        edgeContacts: 1,
        edgeNoteIdsA: [],
        edgeNoteIdsB: [],
        mixedContacts: 0,
        isBinary: true,
        hasOverlapZone: false,
      },
    ];
    const r1 = computeGalaxyLayout({ systems, affinities });
    const r2 = computeGalaxyLayout({ systems, affinities });
    expect(r1.positions).toEqual(r2.positions);
    expect(stableAngleForId('note-1')).toBe(stableAngleForId('note-1'));
  });

  it('reuses cached galaxy layout when affinity signature is unchanged (hysteresis)', () => {
    const systems = [makeSys('a'), makeSys('b')];
    const affinities: SystemPairAffinity[] = [
      {
        a: 'a',
        b: 'b',
        coreAffinity: 1,
        coreAffinityN: 0.11,
        edgeContacts: 0,
        edgeNoteIdsA: [],
        edgeNoteIdsB: [],
        mixedContacts: 0,
        isBinary: false,
        hasOverlapZone: false,
      },
    ];
    const first = computeGalaxyLayout({ systems, affinities });
    expect(first.reusedCache).toBe(false);

    // Tiny change within same bucket (0.11 -> 0.13 both round to 1)
    const second = computeGalaxyLayout({
      systems,
      affinities: [{ ...affinities[0], coreAffinityN: 0.13 }],
      cache: first.cache,
    });
    expect(second.reusedCache).toBe(true);
    expect(second.positions).toEqual(first.positions);
  });

  it('orients bridge planets toward the neighboring system', () => {
    const systemPositions = {
      west: { x: 0, y: 0 },
      east: { x: 500, y: 0 },
    };
    const derivedByNote: Record<string, DerivedNoteState> = {
      sun: {
        id: 'sun',
        system: 'west',
        gravity: 1,
        weight: 100,
        orbit: 0,
        role: 'sun',
        type: 'sun',
        bridges: [],
        neighborWeights: {},
        components: { backlinksNorm: 1, accessNorm: 1, recencyNorm: 1 },
      },
      bridge: {
        id: 'bridge',
        system: 'west',
        gravity: 0.5,
        weight: 50,
        orbit: 2,
        role: 'planet',
        type: 'reference',
        bridges: ['east'],
        neighborWeights: { east: 3 },
        components: { backlinksNorm: 0.5, accessNorm: 0.5, recencyNorm: 0.5 },
      },
    };
    const nodes = computeSystemNodePositions({ derivedByNote, systemPositions });
    expect(nodes.sun.x).toBe(0);
    expect(nodes.sun.y).toBe(0);
    // Bridge planet must lie on the positive X side (facing east neighbor)
    expect(nodes.bridge.x).toBeGreaterThan(0);
    expect(Math.hypot(nodes.bridge.x, nodes.bridge.y)).toBeCloseTo(ORBIT_RADII[2], 0);
  });

  it('places multi-Sun Tipo S systems far apart with close local planet orbits', () => {
    const systemPositions = { area: { x: 0, y: 0 } };
    const systems: GravitusSystem[] = [
      { id: 'area', name: 'Área', colorIndex: 0, origin: 'user', orbitType: 'S', createdAt: 1, updatedAt: 1 },
    ];
    const derivedByNote: Record<string, DerivedNoteState> = {
      sunA: {
        id: 'sunA', system: 'area', gravity: 1, weight: 100, orbit: 0, role: 'sun', type: 'sun',
        bridges: [], neighborWeights: {}, components: { backlinksNorm: 1, accessNorm: 1, recencyNorm: 1 },
      },
      sunB: {
        id: 'sunB', system: 'area', gravity: 1, weight: 100, orbit: 0, role: 'sun', type: 'sun',
        bridges: [], neighborWeights: {}, components: { backlinksNorm: 1, accessNorm: 1, recencyNorm: 1 },
      },
      p1: {
        id: 'p1', system: 'area', gravity: 0.5, weight: 50, orbit: 1, role: 'planet', type: 'evergreen',
        bridges: [], neighborWeights: {}, components: { backlinksNorm: 0.5, accessNorm: 0.5, recencyNorm: 0.5 },
      },
    };
    const nodes = computeSystemNodePositions({ derivedByNote, systemPositions, systems });
    const sunDist = Math.hypot(nodes.sunA.x - nodes.sunB.x, nodes.sunA.y - nodes.sunB.y);
    expect(sunDist).toBeGreaterThan(250);
    expect(nodes.p1.hostSunId).toBeDefined();
    expect(nodes.p1.orbitRadius).toBeLessThan(ORBIT_RADII[1]);
  });

  it('places multi-Sun Tipo P (circumbinary) systems close around a barycenter with outer planets', () => {
    const systemPositions = { bin: { x: 0, y: 0 } };
    const systems: GravitusSystem[] = [
      { id: 'bin', name: 'Binária', colorIndex: 0, origin: 'user', orbitType: 'P', createdAt: 1, updatedAt: 1 },
    ];
    const derivedByNote: Record<string, DerivedNoteState> = {
      sunA: {
        id: 'sunA', system: 'bin', gravity: 1, weight: 100, orbit: 0, role: 'sun', type: 'sun',
        bridges: [], neighborWeights: {}, components: { backlinksNorm: 1, accessNorm: 1, recencyNorm: 1 },
      },
      sunB: {
        id: 'sunB', system: 'bin', gravity: 1, weight: 100, orbit: 0, role: 'sun', type: 'sun',
        bridges: [], neighborWeights: {}, components: { backlinksNorm: 1, accessNorm: 1, recencyNorm: 1 },
      },
      p1: {
        id: 'p1', system: 'bin', gravity: 0.5, weight: 50, orbit: 1, role: 'planet', type: 'evergreen',
        bridges: [], neighborWeights: {}, components: { backlinksNorm: 0.5, accessNorm: 0.5, recencyNorm: 0.5 },
      },
    };
    const nodes = computeSystemNodePositions({ derivedByNote, systemPositions, systems });
    const sunDist = Math.hypot(nodes.sunA.x - nodes.sunB.x, nodes.sunA.y - nodes.sunB.y);
    expect(sunDist).toBeLessThan(80);
    // Planet orbits shared barycenter outside both Suns
    expect(nodes.p1.centerX).toBe(0);
    expect(nodes.p1.centerY).toBe(0);
    expect(nodes.p1.orbitRadius).toBeGreaterThan(nodes.sunA.orbitRadius);
  });
});
