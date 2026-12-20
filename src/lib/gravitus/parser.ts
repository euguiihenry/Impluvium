import type {
  GravitusExportSnapshot,
  GravitusNoteIndexItem,
  GravitusYamlFrontmatter,
  ParsedNoteFile,
  ResolvedWikiLink,
  WikiLinkRef,
} from './types';

export function normalizeGravitusText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function slugifySystemId(value: string): string {
  const norm = normalizeGravitusText(value)
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return norm || 'inbox';
}

function unquoteYamlScalar(raw: string): string {
  const t = raw.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return t;
}

function parseInlineArray(raw: string): string[] {
  const inner = raw.trim().slice(1, -1).trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map((part) => unquoteYamlScalar(part))
    .filter(Boolean);
}

/**
 * Pure frontmatter YAML parser tailored to Gravitus notes.
 * Never throws or drops the note body on malformed YAML — records warnings instead.
 */
export function parseNoteFile(raw: string): ParsedNoteFile {
  const warnings: string[] = [];
  const normalized = raw.replace(/\r\n/g, '\n');

  if (!normalized.startsWith('---\n')) {
    return { meta: {}, body: normalized.trim(), warnings };
  }

  const endIdx = normalized.indexOf('\n---', 4);
  if (endIdx === -1) {
    warnings.push('Frontmatter YAML sem delimitador de fechamento (---). Corpo preservado.');
    const stripped = normalized.slice(4).trim();
    return { meta: {}, body: stripped, warnings };
  }

  const yamlBlock = normalized.slice(4, endIdx);
  const afterFence = normalized.slice(endIdx + 4);
  const body = afterFence.replace(/^\n+/, '').trimEnd();

  const meta: GravitusYamlFrontmatter = {};
  const lines = yamlBlock.split('\n');
  let activeListKey: 'tags' | 'bridges' | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed.startsWith('- ') && activeListKey) {
      const val = unquoteYamlScalar(trimmed.slice(2));
      if (val) {
        meta[activeListKey] = [...(meta[activeListKey] ?? []), val];
      }
      continue;
    }

    activeListKey = null;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) {
      warnings.push(`Linha YAML inválida ignorada (linha ${i + 1}): "${trimmed}"`);
      continue;
    }

    const key = line.slice(0, colonIdx).trim();
    const rawVal = line.slice(colonIdx + 1).trim();

    if (key === 'tags' || key === 'bridges') {
      if (!rawVal) {
        meta[key] = [];
        activeListKey = key;
      } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
        meta[key] = parseInlineArray(rawVal);
      } else if (rawVal.startsWith('[')) {
        warnings.push(`Lista YAML malformada em "${key}" (linha ${i + 1}).`);
      } else {
        meta[key] = [unquoteYamlScalar(rawVal)].filter(Boolean);
      }
      continue;
    }

    if (key === 'id' || key === 'title' || key === 'system' || key === 'last_reviewed' || key === 'last_used' || key === 'type' || key === 'role') {
      meta[key] = unquoteYamlScalar(rawVal);
      continue;
    }

    if (key === 'orbit' || key === 'weight') {
      // Parsed only for inspection/round-trip; NEVER trusted as source of truth on import.
      const n = Number(rawVal);
      if (Number.isFinite(n)) {
        meta[key] = n;
      } else {
        warnings.push(`Valor numérico inválido em "${key}" (linha ${i + 1}).`);
      }
    }
  }

  return { meta, body, warnings };
}

function escapeYamlScalar(value: string): string {
  if (/[:#[\]{}&*!|>'"%@`]|^\s|\s$/.test(value)) {
    return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return value;
}

/** Serializes a note with Gravitus export YAML snapshot. */
export function serializeNoteFile(
  meta: Partial<GravitusExportSnapshot> & { id: string; title: string; system: string; tags: string[]; last_reviewed?: string },
  body: string,
): string {
  const lines: string[] = [
    '---',
    `id: ${escapeYamlScalar(meta.id)}`,
    `title: ${escapeYamlScalar(meta.title)}`,
  ];
  if (meta.type) lines.push(`type: ${escapeYamlScalar(meta.type)}`);
  lines.push(`system: ${escapeYamlScalar(meta.system)}`);
  if (meta.role) lines.push(`role: ${escapeYamlScalar(meta.role)}`);
  if (typeof meta.orbit === 'number') lines.push(`orbit: ${meta.orbit}`);
  if (typeof meta.weight === 'number') lines.push(`weight: ${meta.weight}`);
  if (meta.bridges && meta.bridges.length > 0) {
    lines.push(`bridges: [${meta.bridges.map(escapeYamlScalar).join(', ')}]`);
  }
  if (meta.last_used) lines.push(`last_used: ${escapeYamlScalar(meta.last_used)}`);
  if (meta.last_reviewed) lines.push(`last_reviewed: ${escapeYamlScalar(meta.last_reviewed)}`);
  lines.push(`tags: [${meta.tags.map(escapeYamlScalar).join(', ')}]`);
  lines.push('---', '');

  const cleanBody = body.replace(/\r\n/g, '\n').trimEnd();
  return cleanBody ? `${lines.join('\n')}${cleanBody}\n` : `${lines.join('\n')}\n`;
}

/** Strips fenced code blocks and inline code so [[links]] and #tags inside code are ignored. */
function stripCodeRegions(markdown: string): string {
  const withoutFenced = markdown.replace(/```[\s\S]*?```/g, ' ').replace(/~~~[\s\S]*?~~~/g, ' ');
  return withoutFenced.replace(/`[^`\n]+`/g, ' ');
}

/** Extracts [[Title]], [[Title|alias]] and [[Title#section]] references outside code. */
export function extractWikiLinks(body: string): WikiLinkRef[] {
  const clean = stripCodeRegions(body);
  const refs: WikiLinkRef[] = [];
  const regex = /\[\[([^\]\n]+)\]\]/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(clean)) !== null) {
    const rawInner = match[1].trim();
    if (!rawInner) continue;
    const pipeIdx = rawInner.indexOf('|');
    const beforeAlias = (pipeIdx >= 0 ? rawInner.slice(0, pipeIdx) : rawInner).trim();
    const alias = pipeIdx >= 0 ? rawInner.slice(pipeIdx + 1).trim() || undefined : undefined;

    const hashIdx = beforeAlias.indexOf('#');
    const target = (hashIdx >= 0 ? beforeAlias.slice(0, hashIdx) : beforeAlias).trim();
    const section = hashIdx >= 0 ? beforeAlias.slice(hashIdx + 1).trim() || undefined : undefined;
    if (!target) continue;

    refs.push({ raw: match[0], target, alias, section });
  }
  return refs;
}

/**
 * Resolves wiki links against active notes.
 * Priority: exact id -> normalized title (same system wins ties) -> ghost.
 */
export function resolveWikiLinks(
  sourceSystem: string,
  body: string,
  allNotes: Pick<GravitusNoteIndexItem, 'id' | 'title' | 'system' | 'deletedAt'>[],
): ResolvedWikiLink[] {
  const refs = extractWikiLinks(body);
  const active = allNotes.filter((n) => !n.deletedAt);
  const byId = new Map<string, Pick<GravitusNoteIndexItem, 'id' | 'title' | 'system'>>();
  const byNormTitle = new Map<string, Array<Pick<GravitusNoteIndexItem, 'id' | 'title' | 'system'>>>();

  for (const n of active) {
    byId.set(n.id, n);
    const key = normalizeGravitusText(n.title);
    const list = byNormTitle.get(key) ?? [];
    list.push(n);
    byNormTitle.set(key, list);
  }

  return refs.map((ref) => {
    const idMatch = byId.get(ref.target);
    if (idMatch) {
      return { ...ref, resolvedId: idMatch.id, ghost: false };
    }
    const candidates = byNormTitle.get(normalizeGravitusText(ref.target));
    if (candidates && candidates.length > 0) {
      const sameSystem = candidates.find((c) => c.system === sourceSystem);
      return { ...ref, resolvedId: (sameSystem ?? candidates[0]).id, ghost: false };
    }
    return { ...ref, resolvedId: null, ghost: true };
  });
}

/** Extracts #tag tokens from Markdown body (ignoring headings and code blocks). */
export function extractBodyTags(body: string): string[] {
  const clean = stripCodeRegions(body);
  const tags = new Set<string>();
  const regex = /(?:^|[\s(])#([a-zA-ZÀ-ÿ0-9][a-zA-ZÀ-ÿ0-9_-]*)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(clean)) !== null) {
    tags.add(normalizeGravitusText(match[1]).replace(/\s+/g, '-'));
  }
  return Array.from(tags);
}

export function mergeUniqueTags(yamlTags: string[] = [], bodyTags: string[] = []): string[] {
  const out = new Set<string>();
  for (const t of [...yamlTags, ...bodyTags]) {
    const clean = t.trim().toLowerCase().replace(/^#/, '');
    if (clean) out.add(clean);
  }
  return Array.from(out);
}

/** Clean plain-text snippet (no frontmatter, markdown or separators like "====", max ~160 chars). */
export function extractCleanSnippet(body: string, maxChars = 160): string {
  if (!body) return '';
  const withoutFrontmatter = body.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  const cleaned = withoutFrontmatter
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^[=\-_*#`~]{2,}$/.test(line))
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/^[-*+]\s+\[[ xX]\]\s+/, '')
        .replace(/^[-*+>]\s+/, '')
        .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
        .replace(/\[\[([^\]#]+)(?:#[^\]]+)?\]\]/g, '$1')
        .replace(/[*_`~]/g, ''),
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars).trimEnd()}…`;
}
