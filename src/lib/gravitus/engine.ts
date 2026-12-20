import { DEFAULT_GRAVITUS_PARAMS, type GravitusParams } from './params';
import {
  extractWikiLinks,
  normalizeGravitusText,
} from './parser';
import { createEmptyDerivedCache } from './engineTypes';
import type {
  AutomationLease,
  DerivedNoteState,
  DerivedNoteType,
  DerivedOrbit,
  EvaluateGravitusInput,
  GravitusAutomationProposal,
  GravitusDerivedCache,
  GravitusEvaluationResult,
  GravitusGraph,
  GravitusReorgLogEntry,
  NoteGraphEntry,
  SystemPairAffinity,
} from './engineTypes';
import type { GravitusSystem } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const LEASE_TTL_MS = 10 * 60 * 1000;
const BLOCK_TTL_MS = 30 * DAY_MS;

function fnv1aHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/** Deterministic system ID derived from sorted member note IDs so devices converge. */
export function deterministicSystemId(memberIds: string[], prefix = 'sys'): string {
  const sorted = [...memberIds].sort().join('|');
  return `${prefix}-${fnv1aHash(sorted)}`;
}

/** Context-aware system assignment when creating a new note. */
export function inferNewNoteSystem(context?: {
  sourceNoteSystem?: string | null;
  activeSystem?: string | null;
}): string {
  if (context?.sourceNoteSystem?.trim()) return context.sourceNoteSystem.trim();
  if (context?.activeSystem?.trim()) return context.activeSystem.trim();
  return 'inbox';
}

export function buildGraph(
  notes: EvaluateGravitusInput['notes'],
): GravitusGraph {
  const active = notes.filter((n) => !n.deletedAt);
  const systemById = new Map<string, string>();
  const byNoteId = new Map<string, EvaluateGravitusInput['notes'][number]>();
  const byNormTitle = new Map<string, Array<EvaluateGravitusInput['notes'][number]>>();
  const byId: Record<string, NoteGraphEntry> = {};

  for (const n of active) {
    systemById.set(n.id, n.system);
    byNoteId.set(n.id, n);
    const norm = normalizeGravitusText(n.title);
    const bucket = byNormTitle.get(norm);
    if (bucket) bucket.push(n);
    else byNormTitle.set(norm, [n]);

    byId[n.id] = {
      id: n.id,
      outLinks: [],
      backlinks: [],
      internalLinks: [],
      crossLinksBySystem: {},
      ghostTargets: [],
    };
  }

  for (const n of active) {
    const entry = byId[n.id];
    const refs = extractWikiLinks(n.body);
    const outSet = new Set<string>();

    for (const ref of refs) {
      let resolvedId: string | null = null;
      if (byNoteId.has(ref.target)) {
        resolvedId = ref.target;
      } else {
        const candidates = byNormTitle.get(normalizeGravitusText(ref.target));
        if (candidates && candidates.length > 0) {
          const sameSys = candidates.find((c) => c.system === n.system);
          resolvedId = (sameSys ?? candidates[0]).id;
        }
      }

      if (!resolvedId) {
        entry.ghostTargets.push(ref.target);
        continue;
      }
      if (resolvedId === n.id) continue;
      if (outSet.has(resolvedId)) continue;
      outSet.add(resolvedId);
      entry.outLinks.push(resolvedId);

      const targetEntry = byId[resolvedId];
      if (targetEntry) {
        if (!targetEntry.backlinks.includes(n.id)) {
          targetEntry.backlinks.push(n.id);
        }
        const targetSys = systemById.get(resolvedId) ?? n.system;
        if (targetSys === n.system) {
          entry.internalLinks.push(resolvedId);
          targetEntry.internalLinks.push(n.id);
        } else {
          entry.crossLinksBySystem[targetSys] =
            (entry.crossLinksBySystem[targetSys] ?? 0) + 1;
          targetEntry.crossLinksBySystem[n.system] =
            (targetEntry.crossLinksBySystem[n.system] ?? 0) + 1;
        }
      }
    }
  }

  return { byId };
}

export function neighborWeights(graph: GravitusGraph, noteId: string): Record<string, number> {
  return { ...(graph.byId[noteId]?.crossLinksBySystem ?? {}) };
}

/** Deterministic label propagation for subcommunity detection. */
export function detectSubcommunities(
  memberIds: string[],
  graph: GravitusGraph,
  maxIterations = 8,
): string[][] {
  const memberSet = new Set(memberIds);
  const sorted = [...memberIds].sort();
  const labels = new Map<string, string>();
  for (const id of sorted) labels.set(id, id);

  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;
    for (const id of sorted) {
      const entry = graph.byId[id];
      if (!entry) continue;
      const counts = new Map<string, number>();
      const neighbors = [...entry.outLinks, ...entry.backlinks];
      for (const nb of neighbors) {
        if (!memberSet.has(nb)) continue;
        const lbl = labels.get(nb);
        if (!lbl) continue;
        counts.set(lbl, (counts.get(lbl) ?? 0) + 1);
      }
      if (counts.size === 0) continue;
      let bestLabel = labels.get(id)!;
      let bestCount = -1;
      for (const [lbl, cnt] of Array.from(counts.entries()).sort((a, b) =>
        a[0].localeCompare(b[0]),
      )) {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestLabel = lbl;
        }
      }
      if (bestLabel !== labels.get(id)) {
        labels.set(id, bestLabel);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const groups = new Map<string, string[]>();
  for (const id of sorted) {
    const lbl = labels.get(id)!;
    const list = groups.get(lbl) ?? [];
    list.push(id);
    groups.set(lbl, list);
  }
  return Array.from(groups.values());
}

function communityCohesion(memberIds: string[], graph: GravitusGraph): number {
  if (memberIds.length <= 1) return 0;
  const set = new Set(memberIds);
  let internal = 0;
  let total = 0;
  for (const id of memberIds) {
    const entry = graph.byId[id];
    if (!entry) continue;
    for (const out of entry.outLinks) {
      total += 1;
      if (set.has(out)) internal += 1;
    }
  }
  return total === 0 ? 0 : internal / total;
}

function canAcquireLease(
  lease: AutomationLease | null | undefined,
  deviceId: string,
  now: number,
): boolean {
  if (!lease) return true;
  if (lease.expiresAt <= now) return true;
  return lease.deviceId === deviceId;
}

function cloneCache(cache?: GravitusDerivedCache | null): GravitusDerivedCache {
  if (!cache) return createEmptyDerivedCache();
  return {
    evaluatedAt: cache.evaluatedAt ?? 0,
    orbitsByNote: { ...(cache.orbitsByNote ?? {}) },
    sunBySystem: Object.fromEntries(
      Object.entries(cache.sunBySystem ?? {}).map(([k, v]) => [k, { ...v, candidate: v.candidate ? { ...v.candidate } : undefined }]),
    ),
    pendingReclassify: Object.fromEntries(
      Object.entries(cache.pendingReclassify ?? {}).map(([k, v]) => [k, { ...v }]),
    ),
    pendingSupernovaSince: { ...(cache.pendingSupernovaSince ?? {}) },
    pendingFrontierSince: { ...(cache.pendingFrontierSince ?? {}) },
    lastStructuralChangeBySystem: Object.fromEntries(
      Object.entries(cache.lastStructuralChangeBySystem ?? {}).map(([k, v]) => [k, { ...v }]),
    ),
    blockedProposals: [...(cache.blockedProposals ?? [])],
    lease: cache.lease ? { ...cache.lease } : null,
  };
}

/**
 * Full Gravitus automatic evaluation engine (pure function with injectable clock `now`).
 */
export function evaluateGravitus(
  input: EvaluateGravitusInput,
  params: GravitusParams = DEFAULT_GRAVITUS_PARAMS,
): GravitusEvaluationResult {
  const startPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { now, deviceId, mode, vaultCreatedAt } = input;
  const runStructural = input.runStructural ?? true;

  const activeNotes = input.notes.filter((n) => !n.deletedAt);
  const noteById = new Map(activeNotes.map((n) => [n.id, n]));
  const workingSystemByNote = new Map(activeNotes.map((n) => [n.id, n.system]));
  const graph = buildGraph(activeNotes);
  const cache = cloneCache(input.cache);
  cache.blockedProposals = cache.blockedProposals.filter((b) => b.blockedUntil > now);
  const blockedSet = new Set(cache.blockedProposals.map((b) => b.key));

  // Group notes by system
  const notesBySystem = new Map<string, typeof activeNotes>();
  for (const n of activeNotes) {
    const list = notesBySystem.get(n.system) ?? [];
    list.push(n);
    notesBySystem.set(n.system, list);
  }

  const derivedByNote: Record<string, DerivedNoteState> = {};
  const newLogEntries: GravitusReorgLogEntry[] = [];
  const halfLifeMs = params.gravity.recencyHalfLifeDays * DAY_MS;

  // Step 1: Gravity, Sun election (with persistence) & Orbits (with hysteresis)
  for (const [sysId, sysNotes] of notesBySystem.entries()) {
    const rawStats = sysNotes.map((n) => {
      const entry = graph.byId[n.id];
      let weightedBacklinks = 0;
      for (const srcId of entry?.backlinks ?? []) {
        const srcSys = workingSystemByNote.get(srcId);
        weightedBacklinks +=
          srcSys && srcSys !== sysId ? params.gravity.crossSystemBacklinkMultiplier : 1;
      }
      const ageMs = Math.max(0, now - n.lastUsedAt);
      const recency = Math.pow(0.5, ageMs / halfLifeMs);
      return {
        note: n,
        weightedBacklinks,
        access: Math.max(0, n.accessScore),
        recency,
      };
    });

    const maxBl = Math.max(...rawStats.map((s) => s.weightedBacklinks), 0);
    const maxAc = Math.max(...rawStats.map((s) => s.access), 0);
    const maxRc = Math.max(...rawStats.map((s) => s.recency), 0);

    const scored = rawStats.map((s) => {
      const backlinksNorm = maxBl > 0 ? s.weightedBacklinks / maxBl : 0;
      const accessNorm = maxAc > 0 ? s.access / maxAc : 0;
      const recencyNorm = maxRc > 0 ? s.recency / maxRc : 0;
      const gravity =
        backlinksNorm * params.gravity.backlinksWeight +
        accessNorm * params.gravity.accessWeight +
        recencyNorm * params.gravity.recencyWeight;
      return {
        ...s,
        backlinksNorm,
        accessNorm,
        recencyNorm,
        gravity,
      };
    });

    // Deterministic sort: gravity DESC, backlinks DESC, oldest createdAt ASC, id ASC
    scored.sort((a, b) => {
      if (b.gravity !== a.gravity) return b.gravity - a.gravity;
      if (b.weightedBacklinks !== a.weightedBacklinks) {
        return b.weightedBacklinks - a.weightedBacklinks;
      }
      if (a.note.createdAt !== b.note.createdAt) return a.note.createdAt - b.note.createdAt;
      return a.note.id.localeCompare(b.note.id);
    });

    const gMax = scored[0]?.gravity || 1;
    const best = scored[0];

    // Sun election with hysteresis (>= 20% advantage for >= 7 days)
    let sunEntry = cache.sunBySystem[sysId];
    if (!sunEntry || !sysNotes.some((n) => n.id === sunEntry!.sunId)) {
      sunEntry = { sunId: best.note.id };
      cache.sunBySystem[sysId] = sunEntry;
    } else if (best.note.id !== sunEntry.sunId) {
      const currentSunScored = scored.find((s) => s.note.id === sunEntry!.sunId);
      const currentG = currentSunScored?.gravity ?? 0;
      const hasAdvantage =
        currentG <= 0 || (best.gravity - currentG) / currentG >= params.sun.minAdvantageRatio;
      if (hasAdvantage) {
        if (sunEntry.candidate?.candidateId === best.note.id) {
          const heldMs = now - sunEntry.candidate.sinceAt;
          if (heldMs >= params.sun.persistenceDays * DAY_MS) {
            const prevSunId = sunEntry.sunId;
            sunEntry.sunId = best.note.id;
            sunEntry.candidate = undefined;
            newLogEntries.push({
              id: `log-sun-${sysId}-${now}`,
              at: now,
              kind: 'new-sun',
              affectedNoteIds: [best.note.id, prevSunId],
              previousSystems: {},
              previousSunId: prevSunId,
              proposalKey: `sun:${sysId}:${best.note.id}`,
              reason: `"${best.note.title}" assumiu como novo Sol de ${sysId}.`,
            });
          }
        } else {
          sunEntry.candidate = { candidateId: best.note.id, sinceAt: now };
        }
      } else {
        sunEntry.candidate = undefined;
      }
    } else {
      sunEntry.candidate = undefined;
    }

    const activeSunId = sunEntry.sunId;
    const manualSunIds = new Set(sysNotes.filter((n) => n.isSun).map((n) => n.id));
    const sunIds = new Set<string>(manualSunIds.size > 0 ? manualSunIds : [activeSunId]);
    const nonSun = scored.filter((s) => !sunIds.has(s.note.id));
    const totalNonSun = nonSun.length;

    // Small-system rule (< 10 notes): deterministic top counts (1 -> orbit 1, next 2 -> orbit 2, rest -> orbit 3)
    const targetOrbitById = new Map<string, { orbit: DerivedOrbit; pct: number }>();
    for (const sId of sunIds) {
      targetOrbitById.set(sId, { orbit: 0, pct: 0 });
    }
    for (let i = 0; i < totalNonSun; i++) {
      const pct = totalNonSun > 0 ? i / totalNonSun : 0;
      let target: DerivedOrbit;
      if (totalNonSun < 10) {
        target = i < 1 ? 1 : i < 3 ? 2 : 3;
      } else if (pct < params.orbits.orbit1TopPercent) {
        target = 1;
      } else if (pct < params.orbits.orbit2TopPercent) {
        target = 2;
      } else {
        target = 3;
      }
      targetOrbitById.set(nonSun[i].note.id, { orbit: target, pct });
    }

    for (const item of scored) {
      const targetInfo = targetOrbitById.get(item.note.id) ?? { orbit: 3 as DerivedOrbit, pct: 1 };
      let finalOrbit: DerivedOrbit = targetInfo.orbit;
      const prevOrbitEntry = cache.orbitsByNote[item.note.id];

      if (sunIds.has(item.note.id)) {
        finalOrbit = 0;
      } else if (prevOrbitEntry && prevOrbitEntry.orbit !== 0 && prevOrbitEntry.orbit !== targetInfo.orbit) {
        const elapsedMs = now - prevOrbitEntry.lastOrbitChangeAt;
        const margin = params.orbits.hysteresisPercentMargin;
        const nearBoundary =
          totalNonSun >= 10 &&
          (Math.abs(targetInfo.pct - params.orbits.orbit1TopPercent) <= margin ||
            Math.abs(targetInfo.pct - params.orbits.orbit2TopPercent) <= margin);
        if (nearBoundary || elapsedMs < params.orbits.hysteresisDays * DAY_MS) {
          finalOrbit = prevOrbitEntry.orbit;
        }
      }

      if (!prevOrbitEntry || prevOrbitEntry.orbit !== finalOrbit) {
        cache.orbitsByNote[item.note.id] = { orbit: finalOrbit, lastOrbitChangeAt: now };
      }

      const inactiveDays = (now - item.note.lastUsedAt) / DAY_MS;
      let derivedType: DerivedNoteType;
      if (finalOrbit === 0) derivedType = 'sun';
      else if (finalOrbit === 3 && inactiveDays > params.orbits.archiveInactiveDays) {
        derivedType = 'archive';
      } else if (sysId === 'inbox') derivedType = 'inbox';
      else if (finalOrbit === 1) derivedType = 'evergreen';
      else derivedType = 'reference';

      const crossMap = neighborWeights(graph, item.note.id);
      const bridges = Object.keys(crossMap).sort();

      derivedByNote[item.note.id] = {
        id: item.note.id,
        system: sysId,
        gravity: Number(item.gravity.toFixed(4)),
        weight: Math.round((100 * item.gravity) / gMax),
        orbit: finalOrbit,
        role: finalOrbit === 0 ? 'sun' : 'planet',
        type: derivedType,
        bridges,
        neighborWeights: crossMap,
        components: {
          backlinksNorm: Number(item.backlinksNorm.toFixed(4)),
          accessNorm: Number(item.accessNorm.toFixed(4)),
          recencyNorm: Number(item.recencyNorm.toFixed(4)),
        },
      };
    }
  }

  // Step 2: Symmetric inter-system affinity, binaries & overlap zones
  const pairMap = new Map<
    string,
    {
      a: string;
      b: string;
      coreAffinity: number;
      edgeContacts: number;
      edgeNoteIdsA: Set<string>;
      edgeNoteIdsB: Set<string>;
      mixedContacts: number;
    }
  >();

  const coreCountBySys = new Map<string, number>();
  for (const d of Object.values(derivedByNote)) {
    if (d.orbit <= 1) {
      coreCountBySys.set(d.system, (coreCountBySys.get(d.system) ?? 0) + 1);
    }
  }

  for (const n of activeNotes) {
    const src = derivedByNote[n.id];
    const entry = graph.byId[n.id];
    if (!src || !entry) continue;
    for (const targetId of entry.outLinks) {
      const tgt = derivedByNote[targetId];
      if (!tgt || tgt.system === src.system) continue;
      const [a, b] = [src.system, tgt.system].sort();
      const key = `${a}::${b}`;
      let rec = pairMap.get(key);
      if (!rec) {
        rec = {
          a,
          b,
          coreAffinity: 0,
          edgeContacts: 0,
          edgeNoteIdsA: new Set(),
          edgeNoteIdsB: new Set(),
          mixedContacts: 0,
        };
        pairMap.set(key, rec);
      }
      const srcCore = src.orbit <= 1;
      const tgtCore = tgt.orbit <= 1;
      if (srcCore && tgtCore) {
        const sunSun = src.orbit === 0 && tgt.orbit === 0;
        rec.coreAffinity += sunSun ? 2 : 1;
      } else if (!srcCore && !tgtCore) {
        rec.edgeContacts += 1;
        if (src.system === a) {
          rec.edgeNoteIdsA.add(src.id);
          rec.edgeNoteIdsB.add(tgt.id);
        } else {
          rec.edgeNoteIdsA.add(tgt.id);
          rec.edgeNoteIdsB.add(src.id);
        }
      } else {
        rec.mixedContacts += 1;
      }
    }
  }

  const affinities: SystemPairAffinity[] = Array.from(pairMap.values()).map((rec) => {
    const minCore = Math.max(
      1,
      Math.min(coreCountBySys.get(rec.a) ?? 1, coreCountBySys.get(rec.b) ?? 1),
    );
    const coreAffinityN = rec.coreAffinity / minCore;
    const totalEdgeNotes = new Set([...rec.edgeNoteIdsA, ...rec.edgeNoteIdsB]).size;
    return {
      a: rec.a,
      b: rec.b,
      coreAffinity: rec.coreAffinity,
      coreAffinityN: Number(coreAffinityN.toFixed(4)),
      edgeContacts: rec.edgeContacts,
      edgeNoteIdsA: Array.from(rec.edgeNoteIdsA),
      edgeNoteIdsB: Array.from(rec.edgeNoteIdsB),
      mixedContacts: rec.mixedContacts,
      isBinary:
        rec.coreAffinity >= params.systems.binaryCoreAffinityMin &&
        coreAffinityN >= params.systems.binaryRelativeAffinityMin,
      hasOverlapZone: totalEdgeNotes >= params.systems.overlapMinBorderNotes,
    };
  });

  const binaries = affinities.filter((af) => af.isBinary);
  const overlapZones = affinities.filter((af) => af.hasOverlapZone);

  // Step 3: Structural Automation (Reclassification, Supernova, Frontier Merge)
  const updatedNotesSystem: Array<{ noteId: string; from: string; to: string }> = [];
  const createdSystems: GravitusSystem[] = [];
  const proposals: GravitusAutomationProposal[] = [];

  const vaultWarm = now - vaultCreatedAt >= params.automation.vaultWarmupDays * DAY_MS;
  const enoughNotes = activeNotes.length >= params.automation.vaultMinNotesForAutomation;
  const leaseOk = canAcquireLease(cache.lease, deviceId, now);

  if (runStructural && mode !== 'off' && vaultWarm && enoughNotes && leaseOk) {
    if (mode === 'auto') {
      cache.lease = { deviceId, expiresAt: now + LEASE_TTL_MS };
    }

    // 3a) Automatic note reclassification
    for (const n of activeNotes) {
      if (n.systemLocked) continue;
      const entry = graph.byId[n.id];
      if (!entry) continue;
      const internalCount = entry.internalLinks.length;
      if (n.system !== 'inbox' && internalCount >= 2) continue;

      const crossEntries = Object.entries(entry.crossLinksBySystem);
      const totalCross = crossEntries.reduce((acc, [, c]) => acc + c, 0);
      const totalResolved = internalCount + totalCross;
      if (totalResolved < params.automation.reclassifyMinResolvedLinks) continue;

      crossEntries.sort((a, b) => b[1] - a[1]);
      const [bestTarget, bestCount] = crossEntries[0] ?? [];
      if (!bestTarget || bestCount / totalResolved < params.automation.reclassifyMinCrossRatio) {
        delete cache.pendingReclassify[n.id];
        continue;
      }

      const proposalKey = `move:${n.id}:${bestTarget}`;
      if (blockedSet.has(proposalKey)) continue;

      const prevPending = cache.pendingReclassify[n.id];
      let confirmations = 1;
      let shouldRecord = true;
      if (prevPending && prevPending.targetSystem === bestTarget) {
        if (now - prevPending.lastEvaluatedAt >= params.automation.reclassifyMinIntervalHours * HOUR_MS) {
          confirmations = prevPending.confirmations + 1;
        } else {
          confirmations = prevPending.confirmations;
          shouldRecord = false;
        }
      }
      if (shouldRecord) {
        cache.pendingReclassify[n.id] = {
          targetSystem: bestTarget,
          confirmations,
          lastEvaluatedAt: now,
        };
      }

      if (confirmations >= params.automation.reclassifyConfirmEvaluations) {
        const lastSysChange = cache.lastStructuralChangeBySystem[n.system]?.lastChangeAt ?? 0;
        if (now - lastSysChange < WEEK_MS) continue;

        const reason = `"${n.title}" tem ${Math.round((bestCount / totalResolved) * 100)}% dos links em "${bestTarget}".`;
        if (mode === 'notify') {
          proposals.push({
            key: proposalKey,
            kind: 'move',
            targetSystemId: bestTarget,
            affectedNoteIds: [n.id],
            sourceSystemIds: [n.system],
            reason,
          });
        } else {
          updatedNotesSystem.push({ noteId: n.id, from: n.system, to: bestTarget });
          cache.lastStructuralChangeBySystem[n.system] = { lastChangeAt: now };
          delete cache.pendingReclassify[n.id];
          newLogEntries.push({
            id: `log-move-${n.id}-${now}`,
            at: now,
            kind: 'move',
            affectedNoteIds: [n.id],
            previousSystems: { [n.id]: n.system },
            proposalKey,
            reason,
          });
        }
      }
    }

    // 3b) Supernova detection
    for (const [sysId, sysNotes] of notesBySystem.entries()) {
      const orbit1Ids = sysNotes
        .filter((n) => derivedByNote[n.id]?.orbit === 1)
        .map((n) => n.id);
      const orbit1Limit = Math.max(
        params.automation.supernovaOrbit1MinCount,
        Math.ceil(sysNotes.length * params.automation.supernovaOrbit1Percent),
      );
      const overOrbit1 = orbit1Ids.length > orbit1Limit;
      const overTotal = sysNotes.length > params.automation.supernovaSystemMaxNotes;

      if (!overOrbit1 && !overTotal) {
        delete cache.pendingSupernovaSince[sysId];
        continue;
      }

      if (!cache.pendingSupernovaSince[sysId]) {
        cache.pendingSupernovaSince[sysId] = now;
      }
      const heldLongEnough =
        overTotal ||
        now - cache.pendingSupernovaSince[sysId] >=
          params.automation.supernovaPersistenceDays * DAY_MS;
      const lastSysChange = cache.lastStructuralChangeBySystem[sysId]?.lastChangeAt ?? 0;
      if (!heldLongEnough || now - lastSysChange < WEEK_MS) continue;

      const communities = detectSubcommunities(
        sysNotes.filter((n) => !n.systemLocked).map((n) => n.id),
        graph,
      ).filter(
        (c) =>
          c.length >= params.automation.supernovaMinSubcommunityNotes &&
          c.length < sysNotes.length &&
          communityCohesion(c, graph) >= params.automation.supernovaMinCohesion,
      );
      if (communities.length === 0) continue;

      communities.sort((a, b) => b.length - a.length);
      const chosen = communities[0];
      const newSysId = deterministicSystemId(chosen, 'auto');
      const proposalKey = `supernova:${sysId}:${newSysId}`;
      if (blockedSet.has(proposalKey)) continue;

      const leadId = [...chosen].sort(
        (a, b) => (derivedByNote[b]?.gravity ?? 0) - (derivedByNote[a]?.gravity ?? 0),
      )[0];
      const leadName = noteById.get(leadId)?.title || 'Novo Sistema';
      const reason = `${chosen.length} notas de ${sysId} viraram o sistema '${leadName}'.`;

      if (mode === 'notify') {
        proposals.push({
          key: proposalKey,
          kind: 'supernova',
          targetSystemId: newSysId,
          targetSystemName: leadName,
          affectedNoteIds: chosen,
          sourceSystemIds: [sysId],
          reason,
        });
      } else {
        const prevMap: Record<string, string> = {};
        for (const id of chosen) {
          prevMap[id] = sysId;
          updatedNotesSystem.push({ noteId: id, from: sysId, to: newSysId });
        }
        createdSystems.push({
          id: newSysId,
          name: leadName,
          colorIndex: (input.systems.length + createdSystems.length) % 8,
          origin: 'auto',
          createdAt: now,
          updatedAt: now,
        });
        cache.lastStructuralChangeBySystem[sysId] = { lastChangeAt: now };
        delete cache.pendingSupernovaSince[sysId];
        newLogEntries.push({
          id: `log-supernova-${newSysId}-${now}`,
          at: now,
          kind: 'supernova',
          affectedNoteIds: chosen,
          previousSystems: prevMap,
          createdSystemId: newSysId,
          proposalKey,
          reason,
        });
      }
    }

    // 3c) Frontier merge
    for (const af of affinities) {
      const pairKey = `${af.a}::${af.b}`;
      const borderIds = Array.from(new Set([...af.edgeNoteIdsA, ...af.edgeNoteIdsB])).filter(
        (id) => !noteById.get(id)?.systemLocked,
      );
      const meets =
        borderIds.length >= params.automation.frontierMergeMinBorderNotes &&
        af.edgeContacts >= params.automation.frontierMergeMinCrossLinks;

      if (!meets) {
        delete cache.pendingFrontierSince[pairKey];
        continue;
      }

      if (!cache.pendingFrontierSince[pairKey]) {
        cache.pendingFrontierSince[pairKey] = now;
      }
      if (
        now - cache.pendingFrontierSince[pairKey] <
        params.automation.frontierMergePersistenceDays * DAY_MS
      ) {
        continue;
      }
      const lastA = cache.lastStructuralChangeBySystem[af.a]?.lastChangeAt ?? 0;
      const lastB = cache.lastStructuralChangeBySystem[af.b]?.lastChangeAt ?? 0;
      if (now - lastA < WEEK_MS || now - lastB < WEEK_MS) continue;

      const newSysId = deterministicSystemId(borderIds, 'bridge');
      const proposalKey = `frontier:${pairKey}:${newSysId}`;
      if (blockedSet.has(proposalKey)) continue;

      const leadId = [...borderIds].sort(
        (a, b) => (derivedByNote[b]?.gravity ?? 0) - (derivedByNote[a]?.gravity ?? 0),
      )[0];
      const leadName = noteById.get(leadId)?.title || 'Fronteira';
      const reason = `${borderIds.length} notas na fronteira entre ${af.a} e ${af.b} viraram '${leadName}'.`;

      if (mode === 'notify') {
        proposals.push({
          key: proposalKey,
          kind: 'frontier-merge',
          targetSystemId: newSysId,
          targetSystemName: leadName,
          affectedNoteIds: borderIds,
          sourceSystemIds: [af.a, af.b],
          reason,
        });
      } else {
        const prevMap: Record<string, string> = {};
        for (const id of borderIds) {
          const prevSys = workingSystemByNote.get(id) ?? af.a;
          prevMap[id] = prevSys;
          updatedNotesSystem.push({ noteId: id, from: prevSys, to: newSysId });
        }
        createdSystems.push({
          id: newSysId,
          name: leadName,
          colorIndex: (input.systems.length + createdSystems.length) % 8,
          origin: 'auto',
          createdAt: now,
          updatedAt: now,
        });
        cache.lastStructuralChangeBySystem[af.a] = { lastChangeAt: now };
        cache.lastStructuralChangeBySystem[af.b] = { lastChangeAt: now };
        delete cache.pendingFrontierSince[pairKey];
        newLogEntries.push({
          id: `log-frontier-${newSysId}-${now}`,
          at: now,
          kind: 'frontier-merge',
          affectedNoteIds: borderIds,
          previousSystems: prevMap,
          createdSystemId: newSysId,
          proposalKey,
          reason,
        });
      }
    }
  }

  cache.evaluatedAt = now;
  const endPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    graph,
    derivedByNote,
    affinities,
    binaries,
    overlapZones,
    updatedNotesSystem,
    createdSystems,
    newLogEntries,
    proposals,
    cache,
    elapsedMs: Number((endPerf - startPerf).toFixed(2)),
  };
}

/**
 * Undoes a reorganization entry: restores previous systems, deletes empty auto system,
 * and blocks the exact same proposal for 30 days.
 */
export function undoReorganization(params: {
  notes: Array<{ id: string; system: string }>;
  systems: GravitusSystem[];
  logEntry: GravitusReorgLogEntry;
  cache: GravitusDerivedCache;
  now: number;
}): {
  updatedNotesSystem: Array<{ noteId: string; to: string }>;
  removedSystemId?: string;
  cache: GravitusDerivedCache;
  undoneEntry: GravitusReorgLogEntry;
} {
  const { notes, systems, logEntry, now } = params;
  const cache = cloneCache(params.cache);
  const updatedNotesSystem: Array<{ noteId: string; to: string }> = [];

  for (const [noteId, prevSys] of Object.entries(logEntry.previousSystems)) {
    updatedNotesSystem.push({ noteId, to: prevSys });
  }

  let removedSystemId: string | undefined;
  if (logEntry.createdSystemId) {
    const sys = systems.find((s) => s.id === logEntry.createdSystemId);
    if (sys && sys.origin === 'auto') {
      const movedBackIds = new Set(Object.keys(logEntry.previousSystems));
      const remainingCount = notes.filter(
        (n) => n.system === logEntry.createdSystemId && !movedBackIds.has(n.id),
      ).length;
      if (remainingCount === 0) {
        removedSystemId = sys.id;
      }
    }
  }

  if (logEntry.previousSunId && logEntry.kind === 'new-sun') {
    for (const [sysId, entry] of Object.entries(cache.sunBySystem)) {
      if (logEntry.affectedNoteIds.includes(entry.sunId)) {
        cache.sunBySystem[sysId] = { sunId: logEntry.previousSunId };
      }
    }
  }

  cache.blockedProposals = [
    ...cache.blockedProposals.filter((b) => b.key !== logEntry.proposalKey),
    { key: logEntry.proposalKey, blockedUntil: now + BLOCK_TTL_MS },
  ];

  return {
    updatedNotesSystem,
    removedSystemId,
    cache,
    undoneEntry: { ...logEntry, undone: true },
  };
}
