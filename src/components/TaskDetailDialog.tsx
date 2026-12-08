import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Flag,
  Paperclip,
  Plus,
  SendHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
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
import { AvatarImg } from './AvatarImg';
import { safeExternalUrl } from '../lib/safeUrl';
import { SchedulePicker } from './SchedulePicker';
import {
  createTodoistComment,
  deleteTodoistComment,
  fetchTodoistComments,
  toLocalScheduleString,
  type TodoistComment,
} from '../lib/todoist';

interface TaskDetailDialogProps {
  task: PriorityTask | null;
  labels: TaskLabel[];
  categories: UserCategory[];
  todoistToken?: string;
  userName?: string;
  userAvatarUrl?: string | null;
  onClose: () => void;
  onSave: (updated: PriorityTask) => Promise<void> | void;
  onDelete: (id: string) => void;
}

function getTierClass(score: number | null): string {
  if (score === null) return 'tier-fixed';
  if (score >= 9) return 'tier-critical';
  if (score >= 7) return 'tier-high';
  if (score >= 4) return 'tier-medium';
  return 'tier-low';
}

export function TaskDetailDialog({
  task,
  labels,
  categories,
  todoistToken,
  userName = 'Você',
  userAvatarUrl,
  onClose,
  onSave,
  onDelete,
}: TaskDetailDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);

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
  const [comments, setComments] = useState<TodoistComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(true);
  const [newComment, setNewComment] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  useModalDialog(dialogRef, Boolean(task), onClose);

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
    setNewComment('');
    setCommentsError(null);
  }, [task, categories]);

  useEffect(() => {
    const el = notesRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(28, el.scrollHeight)}px`;
  }, [notes, task]);

  useEffect(() => {
    const cleanToken = todoistToken?.trim() ?? '';
    const todoistId = task?.todoistId;
    if (!todoistId || !cleanToken) {
      setComments([]);
      setCommentsLoading(false);
      setCommentsError(null);
      return;
    }

    let cancelled = false;
    setCommentsLoading(true);
    setCommentsError(null);

    fetchTodoistComments(cleanToken, todoistId)
      .then((list) => {
        if (cancelled) return;
        setComments(list);
      })
      .catch((err) => {
        if (cancelled) return;
        setCommentsError(
          err instanceof Error ? err.message : 'Não foi possível carregar comentários.'
        );
      })
      .finally(() => {
        if (!cancelled) setCommentsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [task?.todoistId, todoistToken]);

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
    return <dialog ref={dialogRef} closedby="any" />;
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

    dialogRef.current?.close();
    await onSave(updated);
  };

  const handleAddComment = async () => {
    const cleanToken = todoistToken?.trim() ?? '';
    const todoistId = task.todoistId;
    const content = newComment.trim();
    if (!cleanToken || !todoistId || !content || commentSubmitting) return;

    setCommentSubmitting(true);
    setCommentsError(null);
    try {
      const created = await createTodoistComment(cleanToken, todoistId, content);
      setComments((prev) => [...prev, created]);
      setNewComment('');
      setCommentsOpen(true);
    } catch (err) {
      setCommentsError(
        err instanceof Error ? err.message : 'Erro ao enviar comentário.'
      );
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    const cleanToken = todoistToken?.trim() ?? '';
    if (!cleanToken || deletingCommentId) return;

    setDeletingCommentId(commentId);
    setCommentsError(null);
    try {
      await deleteTodoistComment(cleanToken, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err) {
      setCommentsError(
        err instanceof Error ? err.message : 'Erro ao excluir comentário.'
      );
    } finally {
      setDeletingCommentId(null);
    }
  };

  const formatCommentDate = (raw?: string) => {
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
      .format(d)
      .replace(/\./g, '');
  };

  const tierClass = getTierClass(livePriority.score);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      className="task-detail-dialog"
      aria-labelledby="task-detail-title"
    >
      <form className="task-detail-form" onSubmit={handleSubmit}>
        <div className="task-detail-topbar">
          <span className="hint-text" style={{ fontWeight: 600 }}>
            {scheduledAt ? 'Agendadas' : activeSelection?.category.name ?? 'Tarefa'}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar"
          >
            <X size={17} />
          </button>
        </div>

        <div className="task-detail-grid">
          {/* Left Main Content */}
          <div className="task-detail-main">
            <div className="task-detail-title-row">
              <button
                type="button"
                className="todoist-check"
                aria-pressed={completed}
                aria-label={completed ? 'Reabrir tarefa' : 'Concluir tarefa'}
                onClick={() => setCompleted((c) => !c)}
              >
                {completed && <Check size={12} strokeWidth={3} />}
              </button>
              <input
                id="task-detail-title"
                type="text"
                className="task-detail-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nome da tarefa"
                required
              />
            </div>

            <div className="task-detail-notes-row">
              <AlignLeft size={15} className="task-detail-notes-icon" aria-hidden="true" />
              <textarea
                ref={notesRef}
                className="task-detail-notes"
                rows={1}
                placeholder="Descrição"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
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

            {/* Comments Section (Todoist) */}
            {(task.todoistId && todoistToken?.trim()) ? (
              <div className="task-detail-comments">
                <button
                  type="button"
                  className="task-detail-comments-toggle"
                  onClick={() => setCommentsOpen((o) => !o)}
                  aria-expanded={commentsOpen}
                >
                  {commentsOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  <span className="task-detail-label">Comentários</span>
                  <span className="task-detail-comments-count">{comments.length}</span>
                </button>

                {commentsOpen && (
                  <div className="task-detail-comments-body">
                    {commentsLoading ? (
                      <p className="hint-text" style={{ margin: '0.2rem 0' }}>
                        Carregando comentários do Todoist...
                      </p>
                    ) : comments.length === 0 ? (
                      <p className="hint-text" style={{ margin: '0.2rem 0' }}>
                        Nenhum comentário ainda.
                      </p>
                    ) : (
                      <ul className="task-detail-comment-list">
                        {comments.map((comment) => {
                          const dateStr = formatCommentDate(comment.posted_at);
                          return (
                            <li key={comment.id} className="task-detail-comment-item">
                              <AvatarImg src={userAvatarUrl} name={userName} size={24} />
                              <div className="task-detail-comment-content">
                                <div className="task-detail-comment-meta">
                                  <span className="task-detail-comment-author">{userName}</span>
                                  {dateStr && (
                                    <span className="task-detail-comment-date">{dateStr}</span>
                                  )}
                                  <button
                                    type="button"
                                    className="icon-btn task-detail-comment-del"
                                    aria-label="Excluir comentário"
                                    title="Excluir comentário"
                                    disabled={deletingCommentId === comment.id}
                                    onClick={() => void handleDeleteComment(comment.id)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                                {comment.content && (
                                  <p className="task-detail-comment-text">{comment.content}</p>
                                )}
                                {safeExternalUrl(comment.attachment?.file_url) && (
                                  <a
                                    href={safeExternalUrl(comment.attachment?.file_url)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="task-detail-comment-attachment"
                                  >
                                    <Paperclip size={12} />
                                    <span>
                                      {comment.attachment?.file_name || 'Anexo'}
                                    </span>
                                  </a>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {commentsError && (
                      <p className="hint-text" style={{ color: 'var(--tier-critical)', margin: 0 }}>
                        {commentsError}
                      </p>
                    )}

                    <div className="task-detail-comment-composer">
                      <AvatarImg src={userAvatarUrl} name={userName} size={24} />
                      <div className="task-detail-comment-input-wrap">
                        <input
                          type="text"
                          className="task-detail-comment-input"
                          placeholder="Comentar..."
                          value={newComment}
                          disabled={commentSubmitting}
                          onChange={(e) => setNewComment(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              e.stopPropagation();
                              void handleAddComment();
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="icon-btn task-detail-comment-send"
                          disabled={!newComment.trim() || commentSubmitting}
                          onClick={() => void handleAddComment()}
                          aria-label="Enviar comentário"
                          title="Enviar comentário"
                        >
                          <SendHorizontal size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : todoistToken?.trim() ? (
              <p className="hint-text" style={{ margin: '0.25rem 0 0', fontSize: '0.76rem' }}>
                Comentários são sincronizados quando a tarefa está vinculada ao Todoist.
              </p>
            ) : null}
          </div>

          {/* Right Sidebar */}
          <aside className="task-detail-side">
            <div className="task-detail-side-block">
              <span className="task-detail-side-title">Data e Horário</span>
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

            <div className="task-detail-side-block">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="task-detail-side-title">Prioridade</span>
                <span className={`priority-pill ${tierClass}`}>
                  {livePriority.score !== null ? `P${livePriority.score}` : 'AGEND'}
                </span>
              </div>
              <div className="task-detail-select-wrap">
                <Flag size={13} className="task-detail-select-icon" aria-hidden="true" />
                <select
                  aria-label="Categoria e Base"
                  className="task-detail-select"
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
                  className="task-detail-select-chevron"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div className="task-detail-side-block">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="task-detail-side-title">Subtarefas (ST)</span>
                <div className="stepper stepper-compact">
                  <button
                    type="button"
                    aria-label="Diminuir subtarefas"
                    onClick={() => handleCountChange(taskCount - 1)}
                  >
                    −
                  </button>
                  <span className="stepper-val">{taskCount}</span>
                  <button
                    type="button"
                    aria-label="Aumentar subtarefas"
                    onClick={() => handleCountChange(taskCount + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className="task-detail-side-block">
              <span className="task-detail-side-title">Labels</span>
              <div className="pill-group">
                {labels.map((lbl) => {
                  const active = selectedLabels.some(
                    (n) => n.toLowerCase() === lbl.name.toLowerCase()
                  );
                  return (
                    <button
                      key={lbl.id}
                      type="button"
                      className={`label-chip ${active ? 'is-selected' : ''}`}
                      onClick={() => handleToggleLabel(lbl.name)}
                    >
                      <span
                        className="color-dot"
                        style={{ backgroundColor: TAG_COLORS[lbl.color]?.dot ?? '#787774' }}
                      />
                      {lbl.name}
                      {active && <Check size={11} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>

        <div className="task-detail-footer">
          <button
            type="button"
            className="btn btn-sm"
            style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
            onClick={() => {
              dialogRef.current?.close();
              onDelete(task.id);
            }}
          >
            <Trash2 size={14} /> Excluir
          </button>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn"
              onClick={() => dialogRef.current?.close()}
            >
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Salvar alterações
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
