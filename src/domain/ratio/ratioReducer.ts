/**
 * Pure Unidirectional Data Flow (UDF) domain reducer for the Ratio module.
 * Clean Architecture inner layer: zero React, browser, or Google Drive dependencies.
 */

import type {
  PriorityFilter,
  PriorityTask,
  TaskLabel,
  UserCategory,
} from '../../lib/priority';
import type { Tombstone } from '../../lib/cloud/merge';

export interface RatioDomainState {
  tasks: PriorityTask[];
  taskTombstones: Tombstone[];
  filters: PriorityFilter[];
  categories: UserCategory[];
  labels: TaskLabel[];
  deletedIds: Record<string, number>;
}

export type RatioAction =
  | { type: 'TASK_CREATE'; task: PriorityTask }
  | { type: 'TASK_UPDATE'; task: PriorityTask }
  | { type: 'TASK_TOGGLE_COMPLETE'; taskId: string }
  | { type: 'TASK_DELETE'; taskId: string }
  | { type: 'TASKS_CLEAR_COMPLETED' }
  | { type: 'FILTER_SAVE'; filter: PriorityFilter }
  | { type: 'FILTER_DELETE'; filterId: string }
  | { type: 'CATEGORY_SAVE'; category: UserCategory }
  | { type: 'CATEGORY_DELETE'; categoryId: string }
  | { type: 'LABEL_SAVE'; label: TaskLabel; previousName?: string }
  | { type: 'LABEL_DELETE'; label: TaskLabel };

export function ratioReducer(
  state: RatioDomainState,
  action: RatioAction,
  now = Date.now()
): RatioDomainState {
  switch (action.type) {
    case 'TASK_CREATE': {
      const stamped: PriorityTask = { ...action.task, updatedAt: now };
      return {
        ...state,
        tasks: [stamped, ...state.tasks],
      };
    }

    case 'TASK_UPDATE': {
      const stamped: PriorityTask = { ...action.task, updatedAt: now };
      return {
        ...state,
        tasks: state.tasks.map((t) => (t.id === stamped.id ? stamped : t)),
      };
    }

    case 'TASK_TOGGLE_COMPLETE': {
      const nowIso = new Date(now).toISOString();
      return {
        ...state,
        tasks: state.tasks.map((t) => {
          if (t.id !== action.taskId) return t;
          const nextCompleted = !t.completed;
          return {
            ...t,
            completed: nextCompleted,
            completedAt: nextCompleted ? nowIso : undefined,
            updatedAt: now,
          };
        }),
      };
    }

    case 'TASK_DELETE': {
      return {
        ...state,
        tasks: state.tasks.filter((t) => t.id !== action.taskId),
        taskTombstones: [
          ...state.taskTombstones,
          { id: action.taskId, deletedAt: now },
        ],
      };
    }

    case 'TASKS_CLEAR_COMPLETED': {
      const removed = state.tasks.filter((t) => t.completed);
      if (removed.length === 0) return state;
      return {
        ...state,
        tasks: state.tasks.filter((t) => !t.completed),
        taskTombstones: [
          ...state.taskTombstones,
          ...removed.map((t) => ({ id: t.id, deletedAt: now })),
        ],
      };
    }

    case 'FILTER_SAVE': {
      const stamped: PriorityFilter = { ...action.filter, updatedAt: now };
      const exists = state.filters.some((f) => f.id === stamped.id);
      return {
        ...state,
        filters: exists
          ? state.filters.map((f) => (f.id === stamped.id ? stamped : f))
          : [...state.filters, stamped],
      };
    }

    case 'FILTER_DELETE': {
      return {
        ...state,
        filters: state.filters.filter((f) => f.id !== action.filterId),
        deletedIds: { ...state.deletedIds, [action.filterId]: now },
      };
    }

    case 'CATEGORY_SAVE': {
      const stamped: UserCategory = { ...action.category, updatedAt: now };
      const exists = state.categories.some((c) => c.id === stamped.id);
      return {
        ...state,
        categories: exists
          ? state.categories.map((c) => (c.id === stamped.id ? stamped : c))
          : [...state.categories, stamped],
      };
    }

    case 'CATEGORY_DELETE': {
      return {
        ...state,
        categories: state.categories.filter((c) => c.id !== action.categoryId),
        deletedIds: { ...state.deletedIds, [action.categoryId]: now },
      };
    }

    case 'LABEL_SAVE': {
      const stamped: TaskLabel = { ...action.label, updatedAt: now };
      const exists = state.labels.some((l) => l.id === stamped.id);
      const nextLabels = exists
        ? state.labels.map((l) => (l.id === stamped.id ? stamped : l))
        : [...state.labels, stamped];

      const shouldRenameOnTasks =
        Boolean(action.previousName) && action.previousName !== stamped.name;

      return {
        ...state,
        labels: nextLabels,
        tasks: shouldRenameOnTasks
          ? state.tasks.map((t) => ({
              ...t,
              labels: (t.labels ?? []).map((n) =>
                n === action.previousName ? stamped.name : n
              ),
              updatedAt: now,
            }))
          : state.tasks,
      };
    }

    case 'LABEL_DELETE': {
      const targetLower = action.label.name.toLowerCase();
      return {
        ...state,
        deletedIds: { ...state.deletedIds, [action.label.id]: now },
        labels: state.labels.filter((l) => l.id !== action.label.id),
        tasks: state.tasks.map((t) => ({
          ...t,
          labels: (t.labels ?? []).filter(
            (n) => n.toLowerCase() !== targetLower
          ),
          updatedAt: now,
        })),
      };
    }
  }
}
