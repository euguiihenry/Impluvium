import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  AlignLeft,
  Check,
  ChevronDown,
  Flag,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Checkbox, Chip, Input, TextArea } from '@heroui/react';
import { ResponsiveModal } from './dialogs/ResponsiveModal';
import { ConfirmDialog } from './dialogs/ConfirmDialog';
import { FormSection } from './dialogs/FormSection';
import { cn } from '../lib/utils';
import {
  TAG_COLORS,
  buildSubtasksForCount,
  calculatePriority,
  resolveTaskCategoryDisplay,
  type PriorityTask,
  type SubtaskItem,
  type TaskCategory,
  type TaskLabel,
  type UserCategory,
} from '../lib/priority';
import { SchedulePicker } from './SchedulePicker';
import { toLocalScheduleString } from '../lib/legacyGoogleTasksImport';

interface TaskDetailDialogProps {
  task: PriorityTask | null;
  labels: TaskLabel[];
  categories: UserCategory[];
  onClose: () => void;
  onSave: (updated: PriorityTask) => Promise<void> | void;
  onDelete: (id: string) => void;
}

export function TaskDetailDialog({
  task,
  labels,
  categories,
  onClose,
  onSave,
  onDelete,
}: TaskDetailDialogProps) {
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [completed, setCompleted] = useState(false);
  const [taskCount, setTaskCount] = useState(0);
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [scheduledAt, setScheduledAt] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<number | undefined>(undefined);
  const [isRecurring, setIsRecurring] = useState(false);
  const [dueString, setDueString] = useState<string | undefined>(undefined);
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [scaleId, setScaleId] = useState<string | undefined>(undefined);
  const [legacyCategory, setLegacyCategory] = useState<TaskCategory>('pessoal');

  // Modal lifecycle managed by ResponsiveModal

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setNotes(task.notes || '');
    setCompleted(task.completed);
    setTaskCount(task.taskCount);
    setSubtasks(
      task.subtasks && task.subtasks.length > 0
        ? task.subtasks.map((s) => ({ ...s }))
        : buildSubtasksForCount(task.taskCount)
    );
    setSelectedLabels(task.labels ?? []);
    setScheduledAt(toLocalScheduleString(task.scheduledAt) ?? '');
    setDurationMinutes(task.durationMinutes);
    setIsRecurring(Boolean(task.isRecurring));
    setDueString(task.dueString);
    const resolved = resolveTaskCategoryDisplay(task, categories);
    setCategoryId(resolved.categoryId);
    setScaleId(resolved.scaleId);
    setLegacyCategory(task.category);
  }, [task, categories]);

  useEffect(() => {
    const el = notesRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(28, el.scrollHeight)}px`;
  }, [notes, task]);

  const activeSelection = useMemo(() => {
    if (categoryId) {
      const cat = categories.find((c) => c.id === categoryId);
      const scale = cat?.scales.find((s) => s.id === scaleId) ?? cat?.scales[0];
      if (cat && scale) return { category: cat, scale };
    }
    const fallbackCat = categories[0];
    const fallbackScale = fallbackCat?.scales[0];
    return fallbackCat && fallbackScale ? { category: fallbackCat, scale: fallbackScale } : null;
  }, [categoryId, scaleId, categories]);

  const effectiveCategory: TaskCategory = scheduledAt
    ? 'rdm_fixo'
    : activeSelection?.scale.legacyCategory ?? legacyCategory;

  const livePriority = useMemo(
    () =>
      calculatePriority(
        effectiveCategory,
        taskCount,
        selectedLabels,
        scheduledAt ? null : activeSelection?.scale.baseScore
      ),
    [effectiveCategory, taskCount, selectedLabels, activeSelection, scheduledAt]
  );

  if (!task) {
    return null;
  }

  const handleCountChange = (nextCount: number) => {
    const safe = Math.max(0, Math.min(99, nextCount));
    setTaskCount(safe);
    setSubtasks((prev) => buildSubtasksForCount(safe, prev));
  };

  const handleAddSubtask = () => {
    const nextCount = subtasks.length + 1;
    setTaskCount(nextCount);
    setSubtasks((prev) => [
      ...prev,
      { id: crypto.randomUUID(), title: `Subtarefa ${prev.length + 1}`, completed: false },
    ]);
  };

  const handleRemoveSubtask = (subId: string) => {
    const next = subtasks.filter((s) => s.id !== subId);
    setSubtasks(next);
    setTaskCount(next.length);
  };

  const handleToggleLabel = (name: string) => {
    setSelectedLabels((prev) =>
      prev.includes(name) ? prev.filter((l) => l !== name) : [...prev, name]
    );
  };

  const handleSelectScale = (val: string) => {
    const [cId, sId] = val.split('::');
    const cat = categories.find((c) => c.id === cId);
    const sc = cat?.scales.find((s) => s.id === sId) ?? cat?.scales[0];
    if (!cat || !sc) return;
    setCategoryId(cat.id);
    setScaleId(sc.id);
    setLegacyCategory(
      sc.legacyCategory ??
        (sc.baseScore === null ? 'rdm_fixo' : cat.isDefaultPersonal ? 'pessoal' : 'tarefa_dev')
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const updated: PriorityTask = {
      ...task,
      title: cleanTitle,
      notes: notes.trim() || undefined,
      completed,
      completedAt: completed ? task.completedAt || new Date().toISOString() : undefined,
      category: effectiveCategory,
      categoryId: activeSelection?.category.id,
      scaleId: activeSelection?.scale.id,
      taskCount,
      subtasks,
      labels: selectedLabels,
      scheduledAt: scheduledAt || undefined,
      durationMinutes,
      isRecurring: isRecurring || undefined,
      dueString,
    };

    onClose();
    await onSave(updated);
  };

  const priorityChipTone =
    livePriority.score === null
      ? 'bg-surface-tertiary text-foreground'
      : livePriority.score >= 7
        ? 'bg-danger/15 text-danger'
        : livePriority.score >= 4
          ? 'bg-warning/15 text-warning'
          : 'bg-success/15 text-success';

  return (
    <>
      <ResponsiveModal
        isOpen={Boolean(task)}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        title={scheduledAt ? 'Agendadas' : activeSelection?.category.name ?? 'Detalhes da tarefa'}
        size="lg"
        mobileVariant="full"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onPress={() => setConfirmDeleteOpen(true)}
              className="gap-1.5 rounded-xl text-danger hover:bg-danger/10"
            >
              <Trash2 size={14} />
              <span>Excluir</span>
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                onPress={onClose}
                className="rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                form="task-detail-form"
                variant="primary"
                className="rounded-xl font-semibold"
              >
                Salvar alterações
              </Button>
            </div>
          </div>
        }
      >
        <form id="task-detail-form" onSubmit={handleSubmit} className="space-y-5">
          {/* Header: Complete Checkbox + Inline Editable Title */}
          <div className="flex items-start gap-3">
            <Checkbox
              isSelected={completed}
              onChange={setCompleted}
              aria-label={completed ? 'Reabrir tarefa' : 'Concluir tarefa'}
              className="mt-1.5"
            />
            <Input
              id="task-detail-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nome da tarefa"
              required
              className={cn(
                'w-full text-lg font-semibold',
                completed && 'line-through text-muted'
              )}
            />
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label
              htmlFor="task-detail-notes"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted"
            >
              <AlignLeft size={13} />
              <span>Notas e descrição</span>
            </label>
            <TextArea
              id="task-detail-notes"
              ref={notesRef}
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Adicionar descrição ou anotações…"
              className="w-full"
            />
          </div>

            {/* Subtasks Section */}
            <div className="task-detail-subtasks">
              <div className="task-detail-subtasks-head">
                <span className="task-detail-label">Subtarefas (ST: {taskCount})</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleAddSubtask}
                >
                  <Plus size={13} /> Adicionar subtarefa
                </button>
              </div>

              {subtasks.length > 0 && (
                <ul className="task-detail-subtask-list">
                  {subtasks.map((sub, idx) => (
                    <li key={sub.id} className="task-detail-subtask-row">
                      <button
                        type="button"
                        className="todoist-check"
                        style={{ width: '16px', height: '16px' }}
                        aria-pressed={sub.completed}
                        onClick={() =>
                          setSubtasks((prev) =>
                            prev.map((s) =>
                              s.id === sub.id ? { ...s, completed: !s.completed } : s
                            )
                          )
                        }
                      >
                        {sub.completed && <Check size={10} strokeWidth={3} />}
                      </button>
                      <input
                        type="text"
                        className={`task-detail-subtask-input ${sub.completed ? 'is-done' : ''}`}
                        value={sub.title}
                        placeholder={`Subtarefa ${idx + 1}`}
                        onChange={(e) =>
                          setSubtasks((prev) =>
                            prev.map((s) =>
                              s.id === sub.id ? { ...s, title: e.target.value } : s
                            )
                          )
                        }
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Remover subtarefa"
                        onClick={() => handleRemoveSubtask(sub.id)}
                      >
                        <X size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

          {/* Properties (Notion-style) */}
          <FormSection title="Propriedades" className="rounded-xl bg-surface-secondary p-3.5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-muted">Data e Horário</span>
                <SchedulePicker
                  value={scheduledAt}
                  durationMinutes={durationMinutes}
                  isRecurring={isRecurring}
                  dueString={dueString}
                  onChange={(nextVal, nextDur, nextRec) => {
                    setScheduledAt(nextVal);
                    setDurationMinutes(nextDur);
                    if (nextRec) {
                      setIsRecurring(nextRec.isRecurring);
                      setDueString(nextRec.dueString);
                    }
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">
                    <Flag size={12} /> Prioridade
                  </span>
                  <Chip size="sm" variant="soft" className={cn('font-semibold tabular-nums', priorityChipTone)}>
                    {livePriority.score !== null ? `P${livePriority.score}` : 'AGEND'}
                  </Chip>
                </div>
                <div className="relative">
                  <select
                    aria-label="Categoria e Base"
                    className="h-9 w-full appearance-none rounded-lg border border-field-border bg-field px-3 pr-8 text-sm text-foreground"
                    value={
                      activeSelection
                        ? `${activeSelection.category.id}::${activeSelection.scale.id}`
                        : ''
                    }
                    onChange={(e) => handleSelectScale(e.target.value)}
                  >
                    {categories.map((cat) => (
                      <optgroup key={cat.id} label={cat.name}>
                        {cat.scales.map((sc) => (
                          <option key={sc.id} value={`${cat.id}::${sc.id}`}>
                            {cat.name} — {sc.name} (Base {sc.baseScore ?? 'Fixo'})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <ChevronDown
                    size={14}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-muted">Subtarefas (ST)</span>
                <div className="flex items-center gap-2 rounded-lg border border-field-border bg-field px-2 py-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    aria-label="Diminuir subtarefas"
                    onPress={() => handleCountChange(taskCount - 1)}
                    className="h-6 w-6 rounded-lg"
                  >
                    −
                  </Button>
                  <span className="min-w-5 text-center text-xs font-semibold tabular-nums">
                    {taskCount}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    aria-label="Aumentar subtarefas"
                    onPress={() => handleCountChange(taskCount + 1)}
                    className="h-6 w-6 rounded-lg"
                  >
                    +
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted">Labels</span>
                <div className="flex flex-wrap gap-1.5">
                  {labels.map((lbl) => {
                    const active = selectedLabels.some(
                      (n) => n.toLowerCase() === lbl.name.toLowerCase()
                    );
                    return (
                      <button
                        key={lbl.id}
                        type="button"
                        onClick={() => handleToggleLabel(lbl.name)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                          active
                            ? 'border-accent bg-accent/15 text-foreground'
                            : 'bg-surface text-muted hover:text-foreground'
                        )}
                      >
                        <span
                          style={
                            {
                              '--dot': TAG_COLORS[lbl.color]?.dot ?? '#787774',
                            } as CSSProperties
                          }
                          className="size-2 rounded-full bg-(--dot)"
                        />
                        <span>{lbl.name}</span>
                        {active && <Check size={11} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </FormSection>
        </form>
      </ResponsiveModal>

      <ConfirmDialog
        isOpen={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Excluir tarefa?"
        message="Esta tarefa será removida permanentemente."
        confirmLabel="Excluir"
        variant="danger"
        onConfirm={() => {
          onClose();
          onDelete(task.id);
        }}
      />
    </>
  );
}
