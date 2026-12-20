import type {
  DerivedNoteState,
  DerivedOrbit,
  GravitusGraph,
  SystemPairAffinity,
} from './engineTypes';
import type { GravitusSystem } from './types';

/** Non-linear orbit radii ratio: 0 : 1 : 2.2 : 4 */
export const ORBIT_RADIUS_BASE = 72;
export const ORBIT_RADII: Record<DerivedOrbit, number> = {
  0: 0,
  1: Math.round(ORBIT_RADIUS_BASE * 1), // 72
  2: Math.round(ORBIT_RADIUS_BASE * 2.2), // 158
  3: Math.round(ORBIT_RADIUS_BASE * 4), // 288
};

export interface Point2D {
  x: number;
  y: number;
}

export interface GalaxyLayoutCache {
  signature: string;
  systemPositions: Record<string, Point2D>;
}

export interface GraphNodePosition {
  id: string;
  system: string;
  orbit: DerivedOrbit;
  x: number;
  y: number;
  radius: number;
  angle: number;
  /** Center point this node orbits around (barycenter for Tipo P, host Sun for Tipo S). */
  centerX: number;
  centerY: number;
  orbitRadius: number;
  hostSunId?: string;
}

function stableHash01(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10_000) / 10_000;
}

/** Deterministic base angle in radians [0, 2π) from a note or system ID. */
export function stableAngleForId(id: string): number {
  return stableHash01(id) * Math.PI * 2;
}

/** Computes a deterministic signature of systems and affinities for layout hysteresis. */
export function computeAffinitySignature(
  systemIds: string[],
  affinities: SystemPairAffinity[],
): string {
  const sysKey = [...systemIds].sort().join(',');
  const afKey = affinities
    .map((a) => `${a.a}:${a.b}:${Math.round(a.coreAffinityN * 10)}:${a.isBinary ? 1 : 0}`)
    .sort()
    .join('|');
  return `${sysKey}#${afKey}`;
}

/**
 * Deterministic galaxy layout with fixed seed + constrained force simulation.
 * Uses cache with hysteresis: reuses cached positions if system set & affinity bucket are unchanged.
 */
export function computeGalaxyLayout(params: {
  systems: GravitusSystem[];
  affinities: SystemPairAffinity[];
  cache?: GalaxyLayoutCache | null;
}): { positions: Record<string, Point2D>; cache: GalaxyLayoutCache; reusedCache: boolean } {
  const { systems, affinities, cache } = params;
  const sysIds = systems.map((s) => s.id).sort();
  const signature = computeAffinitySignature(sysIds, affinities);

  if (
    cache &&
    cache.signature === signature &&
    sysIds.every((id) => Boolean(cache.systemPositions[id]))
  ) {
    return {
      positions: { ...cache.systemPositions },
      cache,
      reusedCache: true,
    };
  }

  const count = sysIds.length;
  const positions: Record<string, Point2D> = {};
  if (count === 0) {
    return { positions, cache: { signature, systemPositions: positions }, reusedCache: false };
  }
  if (count === 1) {
    positions[sysIds[0]] = { x: 0, y: 0 };
    return { positions, cache: { signature, systemPositions: positions }, reusedCache: false };
  }

  // Deterministic initial circle placement
  const initRadius = Math.max(320, count * 170);
  sysIds.forEach((id, idx) => {
    const angle = (idx / count) * Math.PI * 2 + stableHash01(id) * 0.25;
    positions[id] = {
      x: Math.cos(angle) * initRadius,
      y: Math.sin(angle) * initRadius,
    };
  });

  // Lookup target distance by affinity (higher affinity -> closer Suns)
  const desiredDist = new Map<string, number>();
  for (const af of affinities) {
    const factor = Math.max(0.42, 1 - Math.min(0.58, af.coreAffinityN * 0.6));
    const base = af.isBinary ? 340 : 540;
    desiredDist.set(`${af.a}::${af.b}`, base * factor);
  }

  // Deterministic force relaxation (fixed iteration count)
  const minSeparation = 480;
  for (let iter = 0; iter < 60; iter++) {
    const forces: Record<string, Point2D> = {};
    for (const id of sysIds) forces[id] = { x: 0, y: 0 };

    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const a = sysIds[i];
        const b = sysIds[j];
        const pa = positions[a];
        const pb = positions[b];
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const dist = Math.hypot(dx, dy) || 1;
        const nx = dx / dist;
        const ny = dy / dist;

        const key = `${a}::${b}`;
        const target = desiredDist.get(key) ?? 560;
        const spring = (dist - target) * 0.04;
        forces[a].x += nx * spring;
        forces[a].y += ny * spring;
        forces[b].x -= nx * spring;
        forces[b].y -= ny * spring;

        if (dist < minSeparation) {
          const push = (minSeparation - dist) * 0.3;
          forces[a].x -= nx * push;
          forces[a].y -= ny * push;
          forces[b].x += nx * push;
          forces[b].y += ny * push;
        }
      }
    }

    for (const id of sysIds) {
      positions[id].x += forces[id].x;
      positions[id].y += forces[id].y;
    }
  }

  // Center around origin for clean initial camera framing
  const avgX = sysIds.reduce((acc, id) => acc + positions[id].x, 0) / count;
  const avgY = sysIds.reduce((acc, id) => acc + positions[id].y, 0) / count;
  for (const id of sysIds) {
    positions[id] = {
      x: Number((positions[id].x - avgX).toFixed(2)),
      y: Number((positions[id].y - avgY).toFixed(2)),
    };
  }

  return {
    positions,
    cache: { signature, systemPositions: { ...positions } },
    reusedCache: false,
  };
}

/**
 * Computes deterministic node positions inside each solar system.
 * Supports multi-Sun systems:
 * - Tipo S (satellite): Suns sit far apart; each planet orbits close to its own host Sun.
 * - Tipo P (circumbinary): Suns sit close around a shared barycenter; planets orbit outside both.
 * Notes connected to neighboring systems rotate toward the weighted average neighbor direction.
 */
export function computeSystemNodePositions(params: {
  derivedByNote: Record<string, DerivedNoteState>;
  systemPositions: Record<string, Point2D>;
  systems?: GravitusSystem[];
  graph?: GravitusGraph;
  hostSunByNote?: Record<string, string | undefined>;
}): Record<string, GraphNodePosition> {
  const { derivedByNote, systemPositions, systems = [], graph, hostSunByNote = {} } = params;
  const sysById = new Map(systems.map((s) => [s.id, s]));
  const out: Record<string, GraphNodePosition> = {};

  // Group derived notes by system
  const bySystem = new Map<string, DerivedNoteState[]>();
  for (const d of Object.values(derivedByNote)) {
    const list = bySystem.get(d.system) ?? [];
    list.push(d);
    bySystem.set(d.system, list);
  }

  for (const [sysId, sysNotes] of bySystem.entries()) {
    const center = systemPositions[sysId] ?? { x: 0, y: 0 };
    const orbitType = sysById.get(sysId)?.orbitType ?? 'S';
    const suns = sysNotes
      .filter((d) => d.orbit === 0)
      .sort((a, b) => a.id.localeCompare(b.id));
    const planets = sysNotes.filter((d) => d.orbit > 0);
    const multiSun = suns.length >= 2;

    // Position Suns
    const sunPosById = new Map<string, Point2D>();
    if (!multiSun) {
      for (const s of suns) {
        sunPosById.set(s.id, center);
        out[s.id] = {
          id: s.id,
          system: sysId,
          orbit: 0,
          x: Number(center.x.toFixed(2)),
          y: Number(center.y.toFixed(2)),
          radius: 18,
          angle: 0,
          centerX: center.x,
          centerY: center.y,
          orbitRadius: 0,
        };
      }
    } else if (orbitType === 'P') {
      // Circumbinary: Suns close around shared barycenter
      const binaryR = 24;
      suns.forEach((s, idx) => {
        const angle = (idx / suns.length) * Math.PI * 2;
        const sx = center.x + Math.cos(angle) * binaryR;
        const sy = center.y + Math.sin(angle) * binaryR;
        sunPosById.set(s.id, { x: sx, y: sy });
        out[s.id] = {
          id: s.id,
          system: sysId,
          orbit: 0,
          x: Number(sx.toFixed(2)),
          y: Number(sy.toFixed(2)),
          radius: 15,
          angle,
          centerX: center.x,
          centerY: center.y,
          orbitRadius: binaryR,
        };
      });
    } else {
      // Tipo S (Separados): Suns well spaced as independent mini-solar systems
      const spreadR = Math.max(260, suns.length * 105);
      suns.forEach((s, idx) => {
        const angle = (idx / suns.length) * Math.PI * 2;
        const sx = center.x + Math.cos(angle) * spreadR;
        const sy = center.y + Math.sin(angle) * spreadR;
        sunPosById.set(s.id, { x: sx, y: sy });
        out[s.id] = {
          id: s.id,
          system: sysId,
          orbit: 0,
          x: Number(sx.toFixed(2)),
          y: Number(sy.toFixed(2)),
          radius: 16,
          angle,
          centerX: center.x,
          centerY: center.y,
          orbitRadius: spreadR,
        };
      });
    }

    // Position Planets
    for (const d of planets) {
      let hostSunId: string | undefined;
      let localCenter = center;
      let orbitR = ORBIT_RADII[d.orbit];

      if (multiSun && orbitType === 'S') {
        // Priority: 1) explicit hostSunId, 2) linked Sun, 3) deterministic fallback
        const explicitId = hostSunByNote[d.id];
        const explicitSun = explicitId ? suns.find((s) => s.id === explicitId) : undefined;
        const entry = graph?.byId[d.id];
        const linkedSun = entry
          ? suns.find(
              (s) => entry.outLinks.includes(s.id) || entry.backlinks.includes(s.id),
            )
          : undefined;
        const chosenSun =
          explicitSun ?? linkedSun ?? suns[Math.floor(stableHash01(d.id) * suns.length)];
        hostSunId = chosenSun.id;
        localCenter = sunPosById.get(chosenSun.id) ?? center;
        orbitR = Math.max(58, Math.round(ORBIT_RADII[d.orbit] * 0.68));
      } else if (multiSun && orbitType === 'P') {
        // Circumbinary planets orbit strictly outside the inner binary pair
        orbitR = Math.max(ORBIT_RADII[d.orbit] + 28, 92);
      }

      let angle = stableAngleForId(d.id);

      // Pull planets with cross-system links toward the weighted neighbor vector
      if (d.neighborWeights) {
        const entries = Object.entries(d.neighborWeights);
        if (entries.length > 0) {
          let vx = 0;
          let vy = 0;
          for (const [nbSys, weight] of entries) {
            const nbPos = systemPositions[nbSys];
            if (!nbPos) continue;
            const dx = nbPos.x - localCenter.x;
            const dy = nbPos.y - localCenter.y;
            const len = Math.hypot(dx, dy);
            if (len > 0) {
              vx += (dx / len) * weight;
              vy += (dy / len) * weight;
            }
          }
          if (vx !== 0 || vy !== 0) {
            const targetAngle = Math.atan2(vy, vx);
            const jitter = (stableHash01(`${d.id}:j`) - 0.5) * 0.45;
            angle = targetAngle + jitter;
          }
        }
      }

      const radius = Math.max(4, Math.min(12, 4 + (d.weight / 100) * 7));
      out[d.id] = {
        id: d.id,
        system: sysId,
        orbit: d.orbit,
        x: Number((localCenter.x + Math.cos(angle) * orbitR).toFixed(2)),
        y: Number((localCenter.y + Math.sin(angle) * orbitR).toFixed(2)),
        radius,
        angle,
        centerX: localCenter.x,
        centerY: localCenter.y,
        orbitRadius: orbitR,
        ...(hostSunId ? { hostSunId } : {}),
      };
    }
  }

  return out;
}
