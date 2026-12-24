/**
 * Application controller hook for the Ratio domain (SoC + UDF + DIP).
 * Bridges UI commands -> pure `ratioReducer` -> React state + Drive flush + user feedback.
 */

import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { ratioReducer, type RatioAction, type RatioDomainState } from '../domain/ratio/ratioReducer';
import type {
  PriorityFilter,
  PriorityTask,
  TaskLabel,
  UserCategory,
} from '../lib/priority';
import type { Tombstone } from '../lib/cloud/merge';

interface UseRatioHandlersDeps {
  tasksRef: MutableRefObject<PriorityTask[]>;
  taskTombstones: Tombstone[];
  filters: PriorityFilter[];
  categories: UserCategory[];
  labels: TaskLabel[];
  ratioDeletedIds: Record<string, number>;
  editingLabel: TaskLabel | null;
  setTasks: Dispatch<SetStateAction<PriorityTask[]>>;
  setTaskTombstones: Dispatch<SetStateAction<Tombstone[]>>;
  setFilters: Dispatch<SetStateAction<PriorityFilter[]>>;
  setCategories: Dispatch<SetStateAction<UserCategory[]>>;
  setLabels: Dispatch<SetStateAction<TaskLabel[]>>;
  setRatioDeletedIds: Dispatch<SetStateAction<Record<string, number>>>;
  ensureLabelsExist: (names: string[]) => void;
  flushTasksToDrive?: (payload: { items: PriorityTask[]; tombstones: Tombstone[] }) => Promise<boolean>;
  showToast: (text: string, isError?: boolean) => void;
}

export function useRatioHandlers(deps: UseRatioHandlersDeps) {
  const {
    tasksRef,
    taskTombstones,
    filters,
    categories,
    labels,
    ratioDeletedIds,
    editingLabel,
    setTasks,
    setTaskTombstones,
    setFilters,
    setCategories,
    setLabels,
    setRatioDeletedIds,
    ensureLabelsExist,
    flushTasksToDrive,
    showToast,
  } = deps;

  const dispatchRatio = useCallback(
    (action: RatioAction): RatioDomainState => {
      const current: RatioDomainState = {
        tasks: tasksRef.current,
        taskTombstones,
        filters,
        categories,
        labels,
        deletedIds: ratioDeletedIds,
      };
      const next = ratioReducer(current, action);
      if (next.tasks !== current.tasks) setTasks(next.tasks);
      if (next.taskTombstones !== current.taskTombstones) setTaskTombstones(next.taskTombstones);
      if (next.filters !== current.filters) setFilters(next.filters);
      if (next.categories !== current.categories) setCategories(next.categories);
      if (next.labels !== current.labels) setLabels(next.labels);
      if (next.deletedIds !== current.deletedIds) setRatioDeletedIds(next.deletedIds);
      return next;
    },
    [
      tasksRef,
      taskTombstones,
      filters,
      categories,
      labels,
      ratioDeletedIds,
      setTasks,
      setTaskTombstones,
      setFilters,
      setCategories,
      setLabels,
      setRatioDeletedIds,
    ]
  );

  const handleCreateTask = useCallback(
    (newTask: PriorityTask, newLabelNames: string[]) => {
      ensureLabelsExist(newLabelNames);
      dispatchRatio({ type: 'TASK_CREATE', task: newTask });
      showToast('Tarefa salva no Drive!');
    },
    [dispatchRatio, ensureLabelsExist, showToast]
  );

  const handleToggleComplete = useCallback(
    (task: PriorityTask) => {
      const nextCompleted = !task.completed;
      dispatchRatio({ type: 'TASK_TOGGLE_COMPLETE', taskId: task.id });
      showToast(nextCompleted ? 'Tarefa concluída!' : 'Tarefa reaberta!');
    },
    [dispatchRatio, showToast]
  );

  const handleDeleteTask = useCallback(
    (id: string) => {
      dispatchRatio({ type: 'TASK_DELETE', taskId: id });
      showToast('Tarefa removida.');
    },
    [dispatchRatio, showToast]
  );

  const handleClearCompleted = useCallback(() => {
    dispatchRatio({ type: 'TASKS_CLEAR_COMPLETED' });
  }, [dispatchRatio]);

  const handleSaveTaskDetails = useCallback(
    async (updated: PriorityTask) => {
      const next = dispatchRatio({ type: 'TASK_UPDATE', task: updated });
      if (flushTasksToDrive) {
        const ok = await flushTasksToDrive({
          items: next.tasks,
          tombstones: next.taskTombstones,
        });
        if (ok) {
          showToast('Alterações salvas no Drive!');
        } else {
          showToast('Salvo offline — sincronizará quando reconectar.', true);
        }
        return;
      }
      showToast('Alterações salvas!');
    },
    [dispatchRatio, flushTasksToDrive, showToast]
  );

  const handleSaveFilter = useCallback(
    (saved: PriorityFilter) => {
      dispatchRatio({ type: 'FILTER_SAVE', filter: saved });
      showToast(`Filtro "${saved.name}" salvo!`);
    },
    [dispatchRatio, showToast]
  );

  const handleDeleteFilter = useCallback(
    (filterId: string) => {
      dispatchRatio({ type: 'FILTER_DELETE', filterId });
    },
    [dispatchRatio]
  );

  const handleSaveCategory = useCallback(
    (saved: UserCategory) => {
      dispatchRatio({ type: 'CATEGORY_SAVE', category: saved });
      showToast(`Categoria "${saved.name}" salva!`);
    },
    [dispatchRatio, showToast]
  );

  const handleDeleteCategory = useCallback(
    (categoryId: string) => {
      dispatchRatio({ type: 'CATEGORY_DELETE', categoryId });
    },
    [dispatchRatio]
  );

  const handleSaveLabel = useCallback(
    (saved: TaskLabel) => {
      dispatchRatio({
        type: 'LABEL_SAVE',
        label: saved,
        previousName: editingLabel?.name,
      });
      showToast(`Etiqueta "@${saved.name}" salva!`);
    },
    [dispatchRatio, editingLabel?.name, showToast]
  );

  const handleDeleteLabel = useCallback(
    (lbl: TaskLabel) => {
      dispatchRatio({ type: 'LABEL_DELETE', label: lbl });
      showToast(`Etiqueta "@${lbl.name}" removida.`);
    },
    [dispatchRatio, showToast]
  );

  return {
    handleCreateTask,
    handleToggleComplete,
    handleDeleteTask,
    handleClearCompleted,
    handleSaveTaskDetails,
    handleSaveFilter,
    handleDeleteFilter,
    handleSaveCategory,
    handleDeleteCategory,
    handleSaveLabel,
    handleDeleteLabel,
  };
}
