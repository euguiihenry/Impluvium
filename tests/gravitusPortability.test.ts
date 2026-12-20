import { describe, expect, it } from 'vitest';
import {
  buildStoredZip,
  exportVaultAsMarkdownFiles,
  importMarkdownEntries,
} from '../src/lib/gravitus/portability';
import { runVaultDoctor } from '../src/lib/gravitus/vaultDoctor';
import type { GravitusNote, GravitusSystem } from '../src/lib/gravitus/types';

function makeSys(id: string, origin: GravitusSystem['origin'] = 'user'): GravitusSystem {
  return { id, name: id, colorIndex: 0, origin, createdAt: 100, updatedAt: 100 };
}

function makeNote(id: string, title: string, system: string, body = 'Corpo'): GravitusNote {
  return {
    id,
    title,
    body,
    system,
    tags: ['t1'],
    createdAt: 100,
    updatedAt: 100,
    lastUsedAt: 100,
    accessScore: 0.5,
  };
}

describe('Gravitus G5 portability & vault doctor', () => {
  it('round-trips export -> import with zero loss and zero duplicates', () => {
    const systems = [makeSys('dev')];
    const notes = [
      makeNote('n1', 'Arquitetura', 'dev', 'Texto com [[Outro]] #eng'),
      makeNote('n2', 'Arquitetura', 'dev', 'Nota homônima em colisão'),
    ];
    const exported = exportVaultAsMarkdownFiles(notes, systems, {});
    expect(exported).toHaveLength(2);
    // Collision-safe filenames
    expect(exported[0].path).not.toBe(exported[1].path);

    const zipBytes = buildStoredZip(exported);
    // Standard ZIP magic number PK\x03\x04
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);

    // Re-import into same vault -> 0 created, 0 updated, 2 ignored
    const report = importMarkdownEntries(exported, notes, systems, 200);
    expect(report.created).toBe(0);
    expect(report.updated).toBe(0);
    expect(report.ignored).toBe(2);
  });

  it('imports Obsidian and Logseq style notes ignoring orbit/weight/bridges', () => {
    const entries = [
      {
        path: 'Projetos/Plano 2027.md',
        content: `---\norbit: 0\nweight: 999\nbridges: [fake]\ntags: [planejamento]\n---\n\n# Plano 2027\nConectar com [[Finanças]].`,
      },
      {
        path: 'LogseqPage.md',
        content: '- Ponto importante #estudo\n  - Subitem',
      },
    ];

    const report = importMarkdownEntries(entries, [], [makeSys('inbox', 'seed')], 500);
    expect(report.created).toBe(2);
    expect(report.notesToAdd[0].system).toBe('projetos');
    expect(report.notesToAdd[0].tags).toContain('planejamento');
    // Derived fields are NOT present on imported note model
    expect('orbit' in report.notesToAdd[0]).toBe(false);
    expect('weight' in report.notesToAdd[0]).toBe(false);
    expect(report.notesToAdd[1].system).toBe('inbox');
    expect(report.notesToAdd[1].tags).toContain('estudo');
  });

  it('runs vault doctor idempotently (fixes broken systems, empty auto systems, orphans, duplicates)', () => {
    const systems = [makeSys('ok'), makeSys('empty-auto', 'auto')];
    const notes = [
      makeNote('a', 'Duplicata', 'ok'),
      makeNote('b', 'Duplicata', 'missing-sys'),
    ];
    const first = runVaultDoctor({
      notes,
      systems,
      loadedBodyIds: ['a', 'b', 'orphan-x'],
      now: 1000,
    });
    expect(first.fixedBrokenSystemNoteIds).toEqual(['b']);
    expect(first.removedEmptyAutoSystemIds).toEqual(['empty-auto']);
    expect(first.collectedOrphanBodyIds).toEqual(['orphan-x']);
    expect(first.duplicateTitleWarnings).toHaveLength(1);
    expect(first.systems.some((s) => s.id === 'inbox')).toBe(true);

    // Second run is idempotent: zero new fixes
    const second = runVaultDoctor({
      notes: first.notes,
      systems: first.systems,
      loadedBodyIds: ['a', 'b'],
      now: 2000,
    });
    expect(second.fixedBrokenSystemNoteIds).toEqual([]);
    expect(second.removedEmptyAutoSystemIds).toEqual([]);
    expect(second.collectedOrphanBodyIds).toEqual([]);
    expect(second.logEntries).toEqual([]);
  });
});
