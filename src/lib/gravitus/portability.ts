import type { DerivedNoteState } from './engineTypes';
import {
  extractBodyTags,
  mergeUniqueTags,
  normalizeGravitusText,
  parseNoteFile,
  serializeNoteFile,
  slugifySystemId,
} from './parser';
import type { GravitusNote, GravitusSystem } from './types';

export const IMPORT_LIMITS = {
  maxFiles: 2000,
  maxFileBytes: 2 * 1024 * 1024,
  maxTotalBytes: 25 * 1024 * 1024,
} as const;

export interface VaultMarkdownFile {
  path: string;
  content: string;
}

export interface ImportReport {
  created: number;
  updated: number;
  ignored: number;
  notesToAdd: GravitusNote[];
  notesToUpdate: GravitusNote[];
  systemsToCreate: GravitusSystem[];
  warnings: string[];
}

/** Sanitizes a note title into a filesystem-safe filename (without .md). */
export function sanitizeVaultFileName(title: string): string {
  const cleaned = normalizeGravitusText(title)
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return cleaned || 'nota';
}

/**
 * Exports the entire vault as canonical Gravitus Markdown files organized in folders by system.
 * Guarantees collision-free file paths within each folder.
 */
export function exportVaultAsMarkdownFiles(
  notes: GravitusNote[],
  systems: GravitusSystem[],
  derivedByNote: Record<string, DerivedNoteState>,
): VaultMarkdownFile[] {
  const sysById = new Map(systems.map((s) => [s.id, s]));
  const usedPaths = new Set<string>();
  const files: VaultMarkdownFile[] = [];

  for (const note of notes) {
    if (note.deletedAt) continue;
    const derived = derivedByNote[note.id];
    const folder = slugifySystemId(sysById.get(note.system)?.id ?? note.system ?? 'inbox');
    const baseName = sanitizeVaultFileName(note.title || note.id);

    let candidate = `${folder}/${baseName}.md`;
    let suffix = 2;
    while (usedPaths.has(candidate)) {
      candidate = `${folder}/${baseName}-${suffix}.md`;
      suffix += 1;
    }
    usedPaths.add(candidate);

    const lastUsedIso = new Date(note.lastUsedAt || note.updatedAt).toISOString().slice(0, 10);
    const content = serializeNoteFile(
      {
        id: note.id,
        title: note.title,
        type: derived?.type ?? 'reference',
        system: note.system,
        role: derived?.role ?? 'planet',
        orbit: derived?.orbit ?? 3,
        weight: derived?.weight ?? 0,
        bridges: derived?.bridges ?? [],
        last_used: lastUsedIso,
        tags: note.tags,
      },
      note.body,
    );

    files.push({ path: candidate, content });
  }

  return files;
}

/** Standard CRC-32 used by the pure TypeScript ZIP (STORE) builder. */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pure, zero-dependency, offline-safe ZIP archive builder (STORE method).
 */
export function buildStoredZip(files: VaultMarkdownFile[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const dataBytes = encoder.encode(file.content);
    const checksum = crc32(dataBytes);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + name)
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); // UTF-8
    cv.setUint16(10, 0, true); // STORE
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + endRecord.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, endRecord]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

/**
 * Tolerant importer for Gravitus, Obsidian, and Logseq Markdown files.
 * System resolution: YAML `system` -> folder name -> 'inbox'.
 * Always IGNORES orbit, weight, bridges from imported frontmatter (recalculated by engine).
 */
export function importMarkdownEntries(
  entries: VaultMarkdownFile[],
  existingNotes: GravitusNote[],
  existingSystems: GravitusSystem[],
  now = Date.now(),
): ImportReport {
  const byId = new Map(existingNotes.map((n) => [n.id, n]));
  const byNormTitle = new Map(
    existingNotes.map((n) => [normalizeGravitusText(n.title), n]),
  );
  const sysById = new Map(existingSystems.map((s) => [s.id, s]));

  const notesToAdd: GravitusNote[] = [];
  const notesToUpdate: GravitusNote[] = [];
  const systemsToCreate: GravitusSystem[] = [];
  const warnings: string[] = [];
  let created = 0;
  let updated = 0;
  let ignored = 0;
  let processedFiles = 0;
  let totalBytes = 0;

  for (const entry of entries) {
    if (!entry.path.toLowerCase().endsWith('.md')) {
      ignored += 1;
      continue;
    }

    if (processedFiles >= IMPORT_LIMITS.maxFiles) {
      warnings.push(
        `Limite de ${IMPORT_LIMITS.maxFiles} arquivos atingido. Arquivos extras foram ignorados.`
      );
      ignored += 1;
      continue;
    }

    const entryBytes = entry.content.length;
    if (entryBytes > IMPORT_LIMITS.maxFileBytes) {
      warnings.push(
        `${entry.path}: arquivo excede o limite de 2 MB e foi ignorado.`
      );
      ignored += 1;
      continue;
    }

    if (totalBytes + entryBytes > IMPORT_LIMITS.maxTotalBytes) {
      warnings.push(
        `Limite total de importação (25 MB) atingido. ${entry.path} foi ignorado.`
      );
      ignored += 1;
      continue;
    }

    processedFiles += 1;
    totalBytes += entryBytes;

    const parsed = parseNoteFile(entry.content);
    if (parsed.warnings.length > 0) {
      warnings.push(`${entry.path}: ${parsed.warnings.join(' ')}`);
    }

    const segments = entry.path.replace(/\\/g, '/').split('/').filter(Boolean);
    const fileStem = (segments[segments.length - 1] || 'nota').replace(/\.md$/i, '');
    const folderName = segments.length > 1 ? segments[segments.length - 2] : '';

    // Support Logseq heading/bullet style & Obsidian frontmatter
    const title = (parsed.meta.title || fileStem.replace(/[-_]+/g, ' ')).trim();
    const systemSlug = parsed.meta.system
      ? slugifySystemId(parsed.meta.system)
      : folderName
        ? slugifySystemId(folderName)
        : 'inbox';

    if (!sysById.has(systemSlug)) {
      const createdSys: GravitusSystem = {
        id: systemSlug,
        name: folderName && !parsed.meta.system ? folderName : systemSlug,
        colorIndex: sysById.size % 8,
        origin: 'user',
        createdAt: now,
        updatedAt: now,
      };
      sysById.set(systemSlug, createdSys);
      systemsToCreate.push(createdSys);
    }

    const lastReviewedTs = parsed.meta.last_reviewed
      ? Date.parse(parsed.meta.last_reviewed)
      : NaN;
    const lastUsedTs = parsed.meta.last_used ? Date.parse(parsed.meta.last_used) : NaN;
    const ts = Number.isFinite(lastUsedTs)
      ? lastUsedTs
      : Number.isFinite(lastReviewedTs)
        ? lastReviewedTs
        : now;

    const tags = mergeUniqueTags(parsed.meta.tags ?? [], extractBodyTags(parsed.body));
    const existing =
      (parsed.meta.id ? byId.get(parsed.meta.id) : undefined) ??
      byNormTitle.get(normalizeGravitusText(title));

    if (existing) {
      if (existing.body === parsed.body && existing.title === title) {
        ignored += 1;
        continue;
      }
      const next: GravitusNote = {
        ...existing,
        title,
        body: parsed.body,
        tags,
        updatedAt: now,
        lastUsedAt: Math.max(existing.lastUsedAt, ts),
      };
      byId.set(next.id, next);
      byNormTitle.set(normalizeGravitusText(title), next);
      notesToUpdate.push(next);
      updated += 1;
    } else {
      const id = parsed.meta.id || `imp-${slugifySystemId(title)}-${notesToAdd.length + 1}`;
      const next: GravitusNote = {
        id,
        title,
        body: parsed.body,
        system: systemSlug,
        tags,
        createdAt: ts,
        updatedAt: now,
        lastUsedAt: ts,
        accessScore: 0,
      };
      byId.set(next.id, next);
      byNormTitle.set(normalizeGravitusText(title), next);
      notesToAdd.push(next);
      created += 1;
    }
  }

  return {
    created,
    updated,
    ignored,
    notesToAdd,
    notesToUpdate,
    systemsToCreate,
    warnings,
  };
}
