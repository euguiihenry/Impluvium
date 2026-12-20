import { describe, expect, it } from 'vitest';
import { mergeEntityLists } from '../src/lib/cloud/merge';
import { archiveOldCompletedTasks } from '../src/lib/ratioCalendarMirror';
import type { PriorityTask } from '../src/lib/priority';

function makeTask(overrides: Partial<PriorityTask> & { id: string }): PriorityTask {
  return {
    title: `Tarefa ${overrides.id}`,
    code: null,
    category: 'tarefa_dev',
    taskCount: 1,
    labels: [],
    completed: false,
    createdAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('ratio tasks merge & archiving', () => {
  it('merges multi-device task edits by updatedAt and honors tombstones', () => {
    const now = Date.parse('2026-12-19T12:00:00.000Z');
    const local = [
      makeTask({ id: 't1', title: 'Local mais novo', updatedAt: now - 1000 }),
      makeTask({ id: 't2', title: 'Será removida', updatedAt: now - 5000 }),
    ];
    const remote = [
      makeTask({ id: 't1', title: 'Remoto antigo', updatedAt: now - 10_000 }),
      makeTask({ id: 't3', title: 'Criada no outro device', updatedAt: now - 2000 }),
    ];
    const remoteTombstones = [{ id: 't2', deletedAt: now - 1000 }];

    const res = mergeEntityLists(local, remote, [], remoteTombstones, now);
    expect(res.items.map((t) => t.id).sort()).toEqual(['t1', 't3']);
    expect(res.items.find((t) => t.id === 't1')?.title).toBe('Local mais novo');
  });

  it('archives completed tasks older than 90 days into year buckets', () => {
    const now = Date.parse('2026-12-19T12:00:00.000Z');
    const tasks = [
      makeTask({ id: 'open-old', completed: false, createdAt: '2025-01-10T10:00:00.000Z' }),
      makeTask({
        id: 'done-recent',
        completed: true,
        completedAt: '2026-11-20T10:00:00.000Z',
      }),
      makeTask({
        id: 'done-2025',
        completed: true,
        completedAt: '2025-12-15T10:00:00.000Z',
      }),
      makeTask({
        id: 'done-2026-old',
        completed: true,
        completedAt: '2026-08-01T10:00:00.000Z',
      }),
    ];

    const { activeTasks, archivedByYear } = archiveOldCompletedTasks(tasks, now, 90);
    expect(activeTasks.map((t) => t.id).sort()).toEqual(['done-recent', 'open-old']);
    expect(archivedByYear['2025']?.map((t) => t.id)).toEqual(['done-2025']);
    expect(archivedByYear['2026']?.map((t) => t.id)).toEqual(['done-2026-old']);
  });
});
