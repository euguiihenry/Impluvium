import { describe, expect, it } from 'vitest';
import {
  extractBodyTags,
  extractCleanSnippet,
  extractWikiLinks,
  mergeUniqueTags,
  parseNoteFile,
  resolveWikiLinks,
  serializeNoteFile,
} from '../src/lib/gravitus/parser';
import {
  GRAVITUS_SEED_MARKDOWN,
  createAccessTracker,
  mergeGravitusIndex,
  mergeGravitusShard,
  migrateQuickNotesToGravitus,
  noteToIndexItem,
  verifyIndexBodyConsistency,
} from '../src/lib/gravitus/store';
import type { GravitusIndexData, GravitusNoteIndexItem } from '../src/lib/gravitus/types';

describe('Gravitus parser & frontmatter', () => {
  it('round-trips frontmatter including last_reviewed, tags and export fields', () => {
    const raw = serializeNoteFile(
      {
        id: '20261219-test',
        title: 'Nota de Teste: Órbita 1',
        type: 'evergreen',
        system: 'fisica',
        role: 'sun',
        orbit: 0,
        weight: 95,
        bridges: ['matematica'],
        last_used: '2026-12-19',
        last_reviewed: '2026-12-18',
        tags: ['fisica', 'gravidade'],
      },
      'Corpo da nota com [[Outra Nota]].',
    );

    const parsed = parseNoteFile(raw);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.meta.id).toBe('20261219-test');
    expect(parsed.meta.title).toBe('Nota de Teste: Órbita 1');
    expect(parsed.meta.system).toBe('fisica');
    expect(parsed.meta.last_reviewed).toBe('2026-12-18');
    expect(parsed.meta.last_used).toBe('2026-12-19');
    expect(parsed.meta.tags).toEqual(['fisica', 'gravidade']);
    expect(parsed.body).toBe('Corpo da nota com [[Outra Nota]].');
  });

  it('never loses note body when YAML frontmatter is malformed', () => {
    const broken = `---
id: broken-1
linha sem dois pontos
tags: [a, b
---

Conteúdo importante que não pode sumir.`;

    const parsed = parseNoteFile(broken);
    expect(parsed.warnings.length).toBeGreaterThan(0);
    expect(parsed.meta.id).toBe('broken-1');
    expect(parsed.body).toBe('Conteúdo importante que não pode sumir.');
  });

  it('preserves body when closing --- delimiter is missing', () => {
    const unclosed = `---
title: Sem fechamento
Corpo preservado aqui.`;
    const parsed = parseNoteFile(unclosed);
    expect(parsed.warnings.length).toBe(1);
    expect(parsed.body).toContain('Corpo preservado aqui.');
  });

  it('parses the official Teoria Gravitus seed markdown cleanly', () => {
    const parsed = parseNoteFile(GRAVITUS_SEED_MARKDOWN);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.meta.id).toBe('20261219-gravitus-manifesto');
    expect(parsed.meta.title).toBe('Teoria Gravitus');
    expect(parsed.meta.system).toBe('gravitus-core');
    expect(parsed.meta.last_reviewed).toBe('2026-12-19');
    expect(parsed.meta.tags).toEqual(['gravitus', 'pkm', 'pareto', 'manifesto']);
    expect(parsed.body).toContain('# Teoria Gravitus');
  });
});

describe('Gravitus wiki links, tags and snippet', () => {
  it('extracts aliases, sections and ignores links inside inline/fenced code', () => {
    const body = [
      'Veja [[Teoria Gravitus|o manifesto]] e [[Órbita Solar#Axiomas]].',
      'Ignorar `[[Dentro do codigo]]`.',
      '```md',
      '[[Bloco de codigo]]',
      '```',
      'E também [[Nota Fantasma]].',
    ].join('\n');

    const refs = extractWikiLinks(body);
    expect(refs.map((r) => r.target)).toEqual([
      'Teoria Gravitus',
      'Órbita Solar',
      'Nota Fantasma',
    ]);
    expect(refs[0].alias).toBe('o manifesto');
    expect(refs[1].section).toBe('Axiomas');
  });

  it('resolves links ignoring accents/case, prefers same system on duplicates, flags ghosts', () => {
    const notes: Pick<GravitusNoteIndexItem, 'id' | 'title' | 'system'>[] = [
      { id: 'n1', title: 'Árvore de Decisão', system: 'alpha' },
      { id: 'n2', title: 'Arvore de Decisao', system: 'beta' },
      { id: 'n3', title: 'Única', system: 'gamma' },
    ];

    const body = '[[arvore de decisao]] [[n3]] [[Inexistente]]';
    const resolved = resolveWikiLinks('beta', body, notes);
    expect(resolved[0].resolvedId).toBe('n2'); // same system wins
    expect(resolved[1].resolvedId).toBe('n3'); // id match
    expect(resolved[2].ghost).toBe(true);
    expect(resolved[2].resolvedId).toBeNull();
  });

  it('extracts body tags ignoring headings/code and generates clean snippets', () => {
    const body = `---
title: Ignorar
---
# Heading
====
---
Texto com #Estudo e #gravidade, mas não \`#codigo\`.
**Negrito** e [[Alvo|Link Limpo]].`;

    expect(mergeUniqueTags(['yaml'], extractBodyTags(body))).toEqual([
      'yaml',
      'estudo',
      'gravidade',
    ]);
    const snippet = extractCleanSnippet(body);
    expect(snippet).not.toContain('====');
    expect(snippet).not.toContain('---');
    expect(snippet).not.toContain('**');
    expect(snippet).toContain('Link Limpo');
  });
});

describe('Gravitus migration, merge, consistency and access tracker', () => {
  it('seeds empty vault with gravitus-core and Teoria Gravitus', () => {
    const res = migrateQuickNotesToGravitus([], [], [], 1000);
    expect(res.seeded).toBe(true);
    expect(res.systems.map((s) => s.id)).toEqual(['gravitus-core']);
    expect(res.notes.map((n) => n.id)).toEqual(['20261219-gravitus-manifesto']);
  });

  it('migrates QuickNotes idempotently into inbox without adding seed note', () => {
    const legacy = [
      { id: 'q1', title: 'Minha nota', body: 'Conteúdo #pessoal', updatedAt: '2026-12-10T10:00:00.000Z' },
    ];
    const first = migrateQuickNotesToGravitus(legacy, [], [], 2000);
    expect(first.seeded).toBe(false);
    expect(first.migratedCount).toBe(1);
    expect(first.systems.map((s) => s.id)).toEqual(['inbox']);
    expect(first.notes[0].tags).toContain('pessoal');

    const second = migrateQuickNotesToGravitus(legacy, first.notes, first.systems, 3000);
    expect(second.migratedCount).toBe(0);
    expect(second.notes).toHaveLength(1);
  });

  it('merges index and shards honoring updatedAt and 30-day tombstones', () => {
    const now = Date.parse('2026-12-19T12:00:00.000Z');
    const local: GravitusIndexData = {
      notes: [
        {
          id: 'a',
          title: 'Local novo',
          snippet: '',
          system: 'inbox',
          tags: [],
          createdAt: 1,
          updatedAt: now - 1000,
          lastUsedAt: 1,
          accessScore: 0,
          shard: 'gravitus-shard-00.json',
        },
        {
          id: 'b',
          title: 'Removida',
          snippet: '',
          system: 'inbox',
          tags: [],
          createdAt: 1,
          updatedAt: now - 5000,
          lastUsedAt: 1,
          accessScore: 0,
          shard: 'gravitus-shard-01.json',
        },
      ],
      systems: [],
      noteTombstones: [],
      systemTombstones: [],
    };
    const remote: GravitusIndexData = {
      notes: [
        { ...local.notes[0], title: 'Remoto antigo', updatedAt: now - 9000 },
      ],
      systems: [],
      noteTombstones: [{ id: 'b', deletedAt: now - 1000 }],
      systemTombstones: [],
    };

    const merged = mergeGravitusIndex(local, remote, now);
    expect(merged.notes.map((n) => n.id)).toEqual(['a']);
    expect(merged.notes[0].title).toBe('Local novo');

    const mergedShard = mergeGravitusShard(
      { a: { body: 'novo', updatedAt: 20 } },
      { a: { body: 'antigo', updatedAt: 10 }, c: { body: 'remoto', updatedAt: 15 } },
    );
    expect(mergedShard.a.body).toBe('novo');
    expect(mergedShard.c.body).toBe('remoto');
  });

  it('reports missing bodies and orphan bodies accurately', () => {
    const seeded = migrateQuickNotesToGravitus([], [], [], 1000);
    const index: GravitusIndexData = {
      notes: [
        noteToIndexItem(seeded.notes[0]),
        {
          ...noteToIndexItem(seeded.notes[0]),
          id: 'missing-1',
        },
      ],
      systems: seeded.systems,
      noteTombstones: [],
      systemTombstones: [],
    };
    const check = verifyIndexBodyConsistency(index, {
      [seeded.notes[0].id]: seeded.notes[0].body,
      'orphan-9': 'texto perdido',
    });
    expect(check.readyNotes.map((n) => n.id)).toEqual([seeded.notes[0].id]);
    expect(check.missingBodyIds).toEqual(['missing-1']);
    expect(check.orphanBodyIds).toEqual(['orphan-9']);
  });

  it('throttles registerAccess to 1x/min and updates EMA score', () => {
    const seeded = migrateQuickNotesToGravitus([], [], [], 1000);
    const note = { ...seeded.notes[0], accessScore: 0 };
    const track = createAccessTracker(60_000, 0.3);

    const r1 = track(note, 100_000);
    expect(r1.updated).toBe(true);
    expect(r1.note.accessScore).toBeCloseTo(0.3);

    const r2 = track(r1.note, 120_000);
    expect(r2.updated).toBe(false);

    const r3 = track(r1.note, 170_000);
    expect(r3.updated).toBe(true);
    expect(r3.note.accessScore).toBeCloseTo(0.51);
  });
});
