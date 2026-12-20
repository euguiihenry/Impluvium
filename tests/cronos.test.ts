import { describe, expect, it } from 'vitest';
import {
  buildCronosReport,
  exportCronosEntriesToCsv,
  formatDurationHms,
  formatDurationHuman,
  getActiveSessionElapsedSec,
  mergeCronosEntries,
  pauseCronosSession,
  resumeCronosSession,
  startCronosSession,
  stopCronosSession,
} from '../src/lib/cronos';

describe('cronos pure domain logic', () => {
  it('tracks start -> pause -> resume -> stop accurately', () => {
    const start = 1_000_000;
    let session = startCronosSession({
      id: 'e1',
      title: 'Revisar PR',
      sourceKind: 'task',
      taskId: 't1',
      project: 'Dev',
      now: start,
    });
    expect(session.title).toBe('Revisar PR');
    expect(getActiveSessionElapsedSec(session, start + 30_000)).toBe(30);

    session = pauseCronosSession(session, start + 30_000);
    expect(getActiveSessionElapsedSec(session, start + 120_000)).toBe(30);

    session = resumeCronosSession(session, start + 120_000);
    const entry = stopCronosSession(session, start + 180_000);
    expect(entry.durationSec).toBe(90);
    expect(entry.sourceKind).toBe('task');
    expect(entry.taskId).toBe('t1');
    expect(entry.project).toBe('Dev');
  });

  it('formats durations cleanly in HMS and pt-BR human form', () => {
    expect(formatDurationHms(3661)).toBe('01:01:01');
    expect(formatDurationHuman(5100)).toBe('1h 25m');
    expect(formatDurationHuman(900)).toBe('15m');
    expect(formatDurationHuman(42)).toBe('42s');
  });

  it('aggregates report buckets by project, source and day', () => {
    const t0 = new Date(2026, 11, 19, 10, 0, 0).getTime();
    const entries = [
      {
        id: '1',
        title: 'Tarefa A',
        sourceKind: 'task' as const,
        project: 'Dev',
        startedAt: t0,
        endedAt: t0 + 1800_000,
        durationSec: 1800,
        updatedAt: t0,
      },
      {
        id: '2',
        title: 'Reunião',
        sourceKind: 'event' as const,
        project: 'Prodemge',
        startedAt: t0 + 3600_000,
        endedAt: t0 + 4200_000,
        durationSec: 600,
        updatedAt: t0,
      },
      {
        id: '3',
        title: 'Apagada',
        sourceKind: 'manual' as const,
        project: 'Dev',
        startedAt: t0,
        durationSec: 9999,
        updatedAt: t0,
        deletedAt: t0 + 1000,
      },
    ];
    const report = buildCronosReport(entries, t0 - 10_000, t0 + 10_000_000);
    expect(report.entryCount).toBe(2);
    expect(report.totalSec).toBe(2400);
    expect(report.averageSec).toBe(1200);
    expect(report.byProject[0]).toMatchObject({ label: 'Dev', totalSec: 1800, percentage: 75 });
    expect(report.bySource).toHaveLength(2);
    expect(report.byDay).toHaveLength(1);
  });

  it('merges local and remote entries by updatedAt and exports CSV', () => {
    const merged = mergeCronosEntries(
      [{ id: 'a', title: 'Old', sourceKind: 'manual', startedAt: 10, durationSec: 60, updatedAt: 10 }],
      [
        { id: 'a', title: 'New', sourceKind: 'manual', startedAt: 10, durationSec: 120, updatedAt: 20 },
        { id: 'b', title: 'Task, with comma', sourceKind: 'task', startedAt: 20, durationSec: 30, updatedAt: 20 },
      ],
    );
    expect(merged).toHaveLength(2);
    expect(merged.find((x) => x.id === 'a')?.title).toBe('New');
    const csv = exportCronosEntriesToCsv(merged);
    expect(csv).toContain('"Task, with comma"');
  });
});
