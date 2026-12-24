import { describe, expect, it } from 'vitest';
import {
  ratioReducer,
  type RatioDomainState,
} from '../src/domain/ratio/ratioReducer';
import type {
  PriorityFilter,
  PriorityTask,
  TaskLabel,
  UserCategory,
} from '../src/lib/priority';

const NOW = 1_798_000_000_000;

function makeEmptyState(): RatioDomainState {
  return {
    tasks: [],
    taskTombstones: [],
    filters: [],
    categories: [],
    labels: [],
    deletedIds: {},
  };
}

function makeTask(id: string, overrides: Partial<PriorityTask> = {}): PriorityTask {
  return {
    id,
    title: `Task ${id}`,
    code: null,
    category: 'pessoal',
    taskCount: 1,
    labels: [],
    completed: false,
    createdAt: '2026-12-24T10:00:00.000Z',
    ...overrides,
  };
}

describe('ratioReducer (Clean Architecture UDF domain logic)', () => {
  it('creates, updates, toggles completion, and deletes tasks with tombstones', () => {
    const s1 = ratioReducer(makeEmptyState(), { type: 'TASK_CREATE', task: makeTask('t1') }, NOW);
    expect(s1.tasks).toHaveLength(1);
    expect(s1.tasks[0].updatedAt).toBe(NOW);

    const s2 = ratioReducer(
      s1,
      {
        type: 'TASK_UPDATE',
        task: { ...s1.tasks[0], title: 'Updated', subtasks: [{ id: 's1', title: 'Sub', completed: true }] },
      },
      NOW + 100
    );
    expect(s2.tasks[0].title).toBe('Updated');
    expect(s2.tasks[0].subtasks?.[0].completed).toBe(true);
    expect(s2.tasks[0].updatedAt).toBe(NOW + 100);

    const s3 = ratioReducer(s2, { type: 'TASK_TOGGLE_COMPLETE', taskId: 't1' }, NOW + 200);
    expect(s3.tasks[0].completed).toBe(true);
    expect(s3.tasks[0].completedAt).toBe(new Date(NOW + 200).toISOString());

    const s4 = ratioReducer(s3, { type: 'TASK_TOGGLE_COMPLETE', taskId: 't1' }, NOW + 300);
    expect(s4.tasks[0].completed).toBe(false);
    expect(s4.tasks[0].completedAt).toBeUndefined();

    const s5 = ratioReducer(s4, { type: 'TASK_DELETE', taskId: 't1' }, NOW + 400);
    expect(s5.tasks).toHaveLength(0);
    expect(s5.taskTombstones).toEqual([{ id: 't1', deletedAt: NOW + 400 }]);
  });

  it('clears completed tasks and records tombstones for each removed task', () => {
    const initial: RatioDomainState = {
      ...makeEmptyState(),
      tasks: [
        makeTask('open-1', { completed: false }),
        makeTask('done-1', { completed: true }),
        makeTask('done-2', { completed: true }),
      ],
    };
    const next = ratioReducer(initial, { type: 'TASKS_CLEAR_COMPLETED' }, NOW);
    expect(next.tasks.map((t) => t.id)).toEqual(['open-1']);
    expect(next.taskTombstones).toEqual([
      { id: 'done-1', deletedAt: NOW },
      { id: 'done-2', deletedAt: NOW },
    ]);
  });

  it('saves and deletes filters and categories with deletedIds tombstones', () => {
    const flt: PriorityFilter = {
      id: 'f1',
      name: 'Urgentes',
      color: 'red',
      scores: [10, 9],
      includeFixed: false,
      categories: [],
      labelNames: [],
    };
    const cat: UserCategory = {
      id: 'c1',
      name: 'Estudos',
      codes: ['EST'],
      defaultLabel: '',
      scales: [{ id: 'sc1', name: 'Padrão', baseScore: 6 }],
    };

    const s1 = ratioReducer(makeEmptyState(), { type: 'FILTER_SAVE', filter: flt }, NOW);
    expect(s1.filters).toHaveLength(1);
    const s2 = ratioReducer(s1, { type: 'FILTER_DELETE', filterId: 'f1' }, NOW + 10);
    expect(s2.filters).toHaveLength(0);
    expect(s2.deletedIds.f1).toBe(NOW + 10);

    const s3 = ratioReducer(s2, { type: 'CATEGORY_SAVE', category: cat }, NOW + 20);
    expect(s3.categories).toHaveLength(1);
    const s4 = ratioReducer(s3, { type: 'CATEGORY_DELETE', categoryId: 'c1' }, NOW + 30);
    expect(s4.categories).toHaveLength(0);
    expect(s4.deletedIds.c1).toBe(NOW + 30);
  });

  it('cascades label rename and deletion onto tasks cleanly', () => {
    const lbl: TaskLabel = { id: 'l1', name: 'Work', color: 'blue' };
    const initial: RatioDomainState = {
      ...makeEmptyState(),
      labels: [lbl],
      tasks: [makeTask('t1', { labels: ['Work', 'Urgente'] })],
    };

    const renamed = ratioReducer(
      initial,
      { type: 'LABEL_SAVE', label: { ...lbl, name: 'Trabalho' }, previousName: 'Work' },
      NOW
    );
    expect(renamed.labels[0].name).toBe('Trabalho');
    expect(renamed.tasks[0].labels).toEqual(['Trabalho', 'Urgente']);

    const deleted = ratioReducer(
      renamed,
      { type: 'LABEL_DELETE', label: renamed.labels[0] },
      NOW + 50
    );
    expect(deleted.labels).toHaveLength(0);
    expect(deleted.tasks[0].labels).toEqual(['Urgente']);
    expect(deleted.deletedIds.l1).toBe(NOW + 50);
  });
});
