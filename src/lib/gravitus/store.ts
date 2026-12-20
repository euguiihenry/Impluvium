import type { QuickNote } from '../../hooks/usePriorityStore';
import { DEFAULT_GRAVITUS_PARAMS } from './params';
import {
  extractBodyTags,
  extractCleanSnippet,
  mergeUniqueTags,
  parseNoteFile,
} from './parser';
import type {
  GravitusIndexData,
  GravitusNote,
  GravitusNoteIndexItem,
  GravitusShardData,
  GravitusSystem,
  GravitusTombstone,
} from './types';

export const GRAVITUS_INDEX_FILE = 'gravitus-index.json';
export const GRAVITUS_BACKUP_FILE = 'notes-premigration-backup.json';

export const GRAVITUS_SEED_MARKDOWN = `---
id: 20261219-gravitus-manifesto
title: Teoria Gravitus
system: gravitus-core
role: sun
orbit: 0
weight: 100
last_reviewed: 2026-12-19
tags: [gravitus, pkm, pareto, manifesto]
---

# Teoria Gravitus

Sistema de gestão de conhecimento pessoal baseado em arquivos locais (\`.md\` + YAML + \`[[links]]\`) organizados em **sistemas solares concêntricos** regidos pela **gravidade informacional** e pelo **Princípio de Pareto (80/20)**.

## Axiomas Fundamentais

1. **Massa e Atração:** Nenhuma nota tem o mesmo peso. A importância de um conceito é determinada pela sua gravidade — calculada a partir de \`backlinks\`, frequência de acesso e recência.
2. **Sol Único por Domínio (\`role: sun\`):** Cada \`system\` orbita um único conceito-raiz (Hub/MOC). Se um tema ganhar densidade excessiva na órbita interna, ocorre uma *supernova* e ele se separa em um novo sistema conectado por ponte.
3. **Órbitas Concêntricas Ponderadas:**
   - **Órbita 0 (Sol):** Conceito-raiz / Hub do sistema.
   - **Órbita 1 (Interna — Top 10%):** Notas essenciais e ativas que resolvem a maior parte das consultas.
   - **Órbita 2 (Média):** Referências úteis, estudos específicos e templates sob demanda.
   - **Órbita 3 (Externa / Arquivo):** Capturas antigas, ideias frias e material de consulta rara.
4. **Decaimento Natural:** O tempo reduz a gravidade de notas sem uso, empurrando-as gradualmente para órbitas externas e mantendo o centro sempre limpo e atual.
5. **Pontes Inter-Sistemas:** Links entre sistemas diferentes conectam ideias sem distorcer a órbita local de cada planeta.`;

export function getShardNameForNote(
  noteId: string,
  shardCount = DEFAULT_GRAVITUS_PARAMS.storage.shardCount,
): string {
  let hash = 2166136261;
  for (let i = 0; i < noteId.length; i++) {
    hash ^= noteId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % shardCount;
  return `gravitus-shard-${String(idx).padStart(2, '0')}.json`;
}

export function noteToIndexItem(note: GravitusNote): GravitusNoteIndexItem {
  return {
    id: note.id,
    title: note.title,
    snippet: extractCleanSnippet(note.body),
    system: note.system,
    ...(note.systemLocked ? { systemLocked: true } : {}),
    tags: note.tags,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    lastUsedAt: note.lastUsedAt,
    accessScore: note.accessScore,
    shard: getShardNameForNote(note.id),
    ...(note.deletedAt ? { deletedAt: note.deletedAt } : {}),
  };
}

export function createInboxSystem(now = Date.now()): GravitusSystem {
  return {
    id: 'inbox',
    name: 'Caixa de entrada',
    colorIndex: 0,
    origin: 'seed',
    createdAt: now,
    updatedAt: now,
  };
}

export function createSeedVault(now = Date.now()): {
  system: GravitusSystem;
  note: GravitusNote;
} {
  const parsed = parseNoteFile(GRAVITUS_SEED_MARKDOWN);
  const system: GravitusSystem = {
    id: 'gravitus-core',
    name: 'Gravitus',
    colorIndex: 1,
    origin: 'seed',
    createdAt: now,
    updatedAt: now,
  };
  const note: GravitusNote = {
    id: parsed.meta.id || '20261219-gravitus-manifesto',
    title: parsed.meta.title || 'Teoria Gravitus',
    body: parsed.body,
    system: system.id,
    tags: mergeUniqueTags(parsed.meta.tags, extractBodyTags(parsed.body)),
    createdAt: now,
    updatedAt: now,
    lastUsedAt: now,
    accessScore: 1,
  };
  return { system, note };
}

function pruneTombstones(
  tombstones: GravitusTombstone[],
  now: number,
): GravitusTombstone[] {
  const ttl = DEFAULT_GRAVITUS_PARAMS.storage.tombstoneTtlMs;
  const byId = new Map<string, GravitusTombstone>();
  for (const t of tombstones) {
    if (!t?.id || typeof t.deletedAt !== 'number') continue;
    if (now - t.deletedAt > ttl) continue;
    const prev = byId.get(t.id);
    if (!prev || t.deletedAt > prev.deletedAt) {
      byId.set(t.id, t);
    }
  }
  return Array.from(byId.values());
}

function mergeByUpdatedAt<T extends { id: string; updatedAt: number }>(
  local: T[],
  remote: T[],
  localTombstones: GravitusTombstone[],
  remoteTombstones: GravitusTombstone[],
  now: number,
): { items: T[]; tombstones: GravitusTombstone[] } {
  const tombstones = pruneTombstones([...localTombstones, ...remoteTombstones], now);
  const tombMap = new Map(tombstones.map((t) => [t.id, t.deletedAt]));
  const byId = new Map<string, T>();

  for (const item of [...remote, ...local]) {
    if (!item?.id) continue;
    const deletedAt = tombMap.get(item.id);
    if (deletedAt !== undefined && deletedAt >= item.updatedAt) continue;
    const prev = byId.get(item.id);
    if (!prev || item.updatedAt >= prev.updatedAt) {
      byId.set(item.id, item);
    }
  }

  return { items: Array.from(byId.values()), tombstones };
}

export function mergeGravitusIndex(
  local: GravitusIndexData,
  remote: GravitusIndexData,
  now = Date.now(),
): GravitusIndexData {
  const mergedNotes = mergeByUpdatedAt(
    local.notes,
    remote.notes,
    local.noteTombstones,
    remote.noteTombstones,
    now,
  );
  const mergedSystems = mergeByUpdatedAt(
    local.systems,
    remote.systems,
    local.systemTombstones,
    remote.systemTombstones,
    now,
  );
  return {
    notes: mergedNotes.items,
    systems: mergedSystems.items,
    noteTombstones: mergedNotes.tombstones,
    systemTombstones: mergedSystems.tombstones,
  };
}

export function mergeGravitusShard(
  local: GravitusShardData,
  remote: GravitusShardData,
): GravitusShardData {
  const merged: GravitusShardData = { ...remote };
  for (const [id, entry] of Object.entries(local)) {
    const prev = merged[id];
    if (!prev || entry.updatedAt >= prev.updatedAt) {
      merged[id] = entry;
    }
  }
  return merged;
}

/**
 * Checks consistency between index entries and loaded bodies.
 * Never returns orphan bodies as active notes or drops notes silently.
 */
export function verifyIndexBodyConsistency(
  index: GravitusIndexData,
  bodiesById: Record<string, string | undefined>,
): {
  readyNotes: GravitusNote[];
  missingBodyIds: string[];
  orphanBodyIds: string[];
} {
  const activeIds = new Set<string>();
  const readyNotes: GravitusNote[] = [];
  const missingBodyIds: string[] = [];

  for (const item of index.notes) {
    if (item.deletedAt) continue;
    activeIds.add(item.id);
    const body = bodiesById[item.id];
    if (typeof body !== 'string') {
      missingBodyIds.push(item.id);
      continue;
    }
    readyNotes.push({
      id: item.id,
      title: item.title,
      body,
      system: item.system,
      systemLocked: item.systemLocked,
      tags: item.tags,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      lastUsedAt: item.lastUsedAt,
      accessScore: item.accessScore,
    });
  }

  const orphanBodyIds = Object.keys(bodiesById).filter((id) => !activeIds.has(id));
  return { readyNotes, missingBodyIds, orphanBodyIds };
}

/**
 * Throttled access tracker (1x/min per note) with exponential moving average.
 */
export function createAccessTracker(
  throttleMs = DEFAULT_GRAVITUS_PARAMS.access.throttleMs,
  alpha = DEFAULT_GRAVITUS_PARAMS.access.emaAlpha,
) {
  const lastRecordedByNote = new Map<string, number>();

  return function registerAccess(
    note: GravitusNote,
    now = Date.now(),
  ): { note: GravitusNote; updated: boolean } {
    const prev = lastRecordedByNote.get(note.id) ?? 0;
    if (now - prev < throttleMs) {
      return { note, updated: false };
    }
    lastRecordedByNote.set(note.id, now);
    const nextScore = note.accessScore * (1 - alpha) + 1 * alpha;
    return {
      note: {
        ...note,
        lastUsedAt: now,
        accessScore: Number(nextScore.toFixed(4)),
        updatedAt: note.updatedAt, // access does NOT bump content updatedAt for merge safety
      },
      updated: true,
    };
  };
}

/**
 * Idempotent migration from legacy QuickNote[] to Gravitus Notes + Systems.
 * Users with migrated notes do NOT receive the seed note automatically.
 * Completely empty vaults receive the "gravitus-core" system and "Teoria Gravitus".
 */
export function migrateQuickNotesToGravitus(
  quickNotes: QuickNote[],
  existingNotes: GravitusNote[] = [],
  existingSystems: GravitusSystem[] = [],
  now = Date.now(),
): {
  notes: GravitusNote[];
  systems: GravitusSystem[];
  migratedCount: number;
  seeded: boolean;
} {
  const systemsById = new Map(existingSystems.map((s) => [s.id, s]));
  const notesById = new Map(existingNotes.map((n) => [n.id, n]));
  let migratedCount = 0;

  if (quickNotes.length > 0) {
    if (!systemsById.has('inbox')) {
      systemsById.set('inbox', createInboxSystem(now));
    }
    for (const qn of quickNotes) {
      if (!qn?.id || notesById.has(qn.id)) continue;
      const parsed = parseNoteFile(qn.body || '');
      const firstLine = parsed.body.split(/\r?\n/).find((l) => l.trim())?.replace(/^#+\s*/, '').trim();
      const title = (qn.title || parsed.meta.title || firstLine || 'Sem título').trim();
      const ts = Date.parse(qn.updatedAt || '') || now;
      const note: GravitusNote = {
        id: qn.id,
        title,
        body: parsed.body,
        system: 'inbox',
        tags: mergeUniqueTags(parsed.meta.tags, extractBodyTags(parsed.body)),
        createdAt: ts,
        updatedAt: ts,
        lastUsedAt: ts,
        accessScore: 0,
      };
      notesById.set(note.id, note);
      migratedCount += 1;
    }
  }

  if (notesById.size === 0) {
    const seed = createSeedVault(now);
    systemsById.set(seed.system.id, seed.system);
    notesById.set(seed.note.id, seed.note);
    return {
      notes: Array.from(notesById.values()),
      systems: Array.from(systemsById.values()),
      migratedCount,
      seeded: true,
    };
  }

  return {
    notes: Array.from(notesById.values()),
    systems: Array.from(systemsById.values()),
    migratedCount,
    seeded: false,
  };
}
