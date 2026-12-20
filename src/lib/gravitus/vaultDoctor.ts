import type { GravitusReorgLogEntry } from './engineTypes';
import { normalizeGravitusText } from './parser';
import type { GravitusNote, GravitusSystem } from './types';

export interface VaultDoctorResult {
  notes: GravitusNote[];
  systems: GravitusSystem[];
  collectedOrphanBodyIds: string[];
  fixedBrokenSystemNoteIds: string[];
  removedEmptyAutoSystemIds: string[];
  duplicateTitleWarnings: Array<{ normalizedTitle: string; noteIds: string[] }>;
  logEntries: GravitusReorgLogEntry[];
}

/**
 * Automatic, safe, idempotent maintenance ("vault doctor").
 * - Removes empty systems with origin === 'auto'
 * - Collects orphan body IDs (not belonging to any active note)
 * - Redirects notes pointing to nonexistent systems back to 'inbox'
 * - Reports duplicate titles as informational warnings (never blocks)
 */
export function runVaultDoctor(params: {
  notes: GravitusNote[];
  systems: GravitusSystem[];
  loadedBodyIds: string[];
  now: number;
}): VaultDoctorResult {
  const { notes, systems, loadedBodyIds, now } = params;
  const activeNotes = notes.filter((n) => !n.deletedAt);
  const sysIdSet = new Set(systems.map((s) => s.id));
  const fixedBrokenSystemNoteIds: string[] = [];
  const logEntries: GravitusReorgLogEntry[] = [];

  // 1) Fix notes referencing nonexistent systems -> inbox
  const nextNotes = notes.map((n) => {
    if (n.deletedAt || sysIdSet.has(n.system)) return n;
    fixedBrokenSystemNoteIds.push(n.id);
    return { ...n, system: 'inbox', updatedAt: now };
  });

  if (fixedBrokenSystemNoteIds.length > 0) {
    if (!sysIdSet.has('inbox')) {
      sysIdSet.add('inbox');
    }
    logEntries.push({
      id: `doctor-broken-sys-${now}`,
      at: now,
      kind: 'move',
      affectedNoteIds: fixedBrokenSystemNoteIds,
      previousSystems: {},
      proposalKey: `doctor:broken-sys:${now}`,
      reason: `Doctor: ${fixedBrokenSystemNoteIds.length} nota(s) com sistema inexistente movida(s) para Caixa de entrada.`,
    });
  }

  // Ensure inbox exists if any note was redirected there
  let nextSystems = [...systems];
  if (fixedBrokenSystemNoteIds.length > 0 && !nextSystems.some((s) => s.id === 'inbox')) {
    nextSystems.push({
      id: 'inbox',
      name: 'Caixa de entrada',
      colorIndex: 0,
      origin: 'seed',
      createdAt: now,
      updatedAt: now,
    });
  }

  // 2) Remove empty auto-created systems
  const noteCountBySys = new Map<string, number>();
  for (const n of nextNotes) {
    if (n.deletedAt) continue;
    noteCountBySys.set(n.system, (noteCountBySys.get(n.system) ?? 0) + 1);
  }
  const removedEmptyAutoSystemIds: string[] = [];
  nextSystems = nextSystems.filter((s) => {
    if (s.origin === 'auto' && (noteCountBySys.get(s.id) ?? 0) === 0) {
      removedEmptyAutoSystemIds.push(s.id);
      return false;
    }
    return true;
  });

  // 3) Collect orphan body IDs
  const activeIdSet = new Set(activeNotes.map((n) => n.id));
  const collectedOrphanBodyIds = loadedBodyIds.filter((id) => !activeIdSet.has(id));

  // 4) Detect duplicate titles (informational warning only)
  const byTitle = new Map<string, string[]>();
  for (const n of activeNotes) {
    const key = normalizeGravitusText(n.title);
    if (!key) continue;
    const list = byTitle.get(key) ?? [];
    list.push(n.id);
    byTitle.set(key, list);
  }
  const duplicateTitleWarnings: Array<{ normalizedTitle: string; noteIds: string[] }> = [];
  for (const [normalizedTitle, noteIds] of byTitle.entries()) {
    if (noteIds.length > 1) {
      duplicateTitleWarnings.push({ normalizedTitle, noteIds });
    }
  }

  return {
    notes: nextNotes,
    systems: nextSystems,
    collectedOrphanBodyIds,
    fixedBrokenSystemNoteIds,
    removedEmptyAutoSystemIds,
    duplicateTitleWarnings,
    logEntries,
  };
}
