import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Hash, Layers, Plus, Tag, X } from 'lucide-react';
import { SchedulePicker } from './SchedulePicker';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  CATEGORY_META,
  TAG_COLORS,
  buildSubtasksForCount,
  calculatePriority,
  matchCategoryByText,
  parseTaskInput,
  type PriorityTask,
  type TaskCategory,
  type TaskLabel,
  type UserCategory,
} from '../lib/priority';

interface QuickAddDialogProps {
  open: boolean;
  labels: TaskLabel[];
  categories: UserCategory[];
  onClose: () => void;
  onCreateTask: (
    task: PriorityTask,
    newLabelNames: string[]
  ) => Promise<void> | void;
  onOpenNewLabel: () => void;
}

function getTierClass(score: number | null): string {
  if (score === null) return 'tier-fixed';
  if (score >= 9) return 'tier-critical';
  if (score >= 7) return 'tier-high';
  if (score >= 4) return 'tier-medium';
  return 'tier-low';
}

export function QuickAddDialog({
  open,
  labels,
  categories,
  onClose,
  onCreateTask,
  onOpenNewLabel,
}: QuickAddDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [titleInput, setTitleInput] = useState('');
  const [taskCount, setTaskCount] = useState(0);
  const [manualSubtasks, setManualSubtasks] = useState(false);
  const [manualCategory, setManualCategory] = useState<TaskCategory | null>(null);
  const [manualSelection, setManualSelection] = useState<{ categoryId: string; scaleId: string } | null>(null);
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [scheduledAt, setScheduledAt] = useState('');
  const [manualSchedule, setManualSchedule] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState<number | undefined>(undefined);
  const [isRecurring, setIsRecurring] = useState(false);
  const [dueString, setDueString] = useState<string | undefined>(undefined);
  const [showLabelsTray, setShowLabelsTray] = useState(false);
  const [formError, setFormError] = useState(false);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [mentionDismissed, setMentionDismissed] = useState(false);

  useModalDialog(dialogRef, open, onClose);

  useEffect(() => {
    if (open) {
      setFormError(false);
      // Focus title input once modal is open in top layer
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setTitleInput('');
      setTaskCount(0);
      setManualSubtasks(false);
      setManualCategory(null);
      setManualSelection(null);
      setSelectedLabels([]);
      setScheduledAt('');
      setManualSchedule(false);
      setDurationMinutes(undefined);
      setIsRecurring(false);
      setDueString(undefined);
      setShowLabelsTray(false);
      setFormError(false);
      setMentionIdx(0);
      setMentionDismissed(false);
    }
  }, [open]);

  const activeMention = useMemo(() => {
    const m = titleInput.match(/(^|\s)@([^@]*)$/);
    if (!m) return null;
    const prefixStart = titleInput.length - m[0].length + m[1].length;
    return { query: m[2], start: prefixStart };
  }, [titleInput]);

  const mentionSuggestions = useMemo(() => {
    if (!activeMention || mentionDismissed) return [];
    const q = activeMention.query.trim().toLowerCase();
    return labels
      .filter((lbl) => {
        if (selectedLabels.some((s) => s.toLowerCase() === lbl.name.toLowerCase())) {
          return false;
        }
        return !q || lbl.name.toLowerCase().includes(q);
      })
      .slice(0, 8);
  }, [activeMention, mentionDismissed, labels, selectedLabels]);

  useEffect(() => {
    setMentionIdx(0);
  }, [activeMention?.query]);

  const pickMentionLabel = (lblName: string) => {
    if (!activeMention) return;
    setSelectedLabels((prev) => (prev.includes(lblName) ? prev : [...prev, lblName]));
    const before = titleInput.slice(0, activeMention.start).replace(/\s+$/, '');
    setTitleInput(before ? `${before} ` : '');
    setMentionDismissed(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const parsed = useMemo(() => parseTaskInput(titleInput), [titleInput]);

  useEffect(() => {
    if (!manualSubtasks) {
      setTaskCount(parsed.detectedSubtasks ?? 0);
    }
  }, [parsed.detectedSubtasks, manualSubtasks]);

  useEffect(() => {
    if (!manualSchedule) {
      setScheduledAt(parsed.detectedScheduledAt ?? '');
    }
  }, [parsed.detectedScheduledAt, manualSchedule]);
  const textMatched = useMemo(
    () => matchCategoryByText(titleInput, selectedLabels, categories),
    [titleInput, selectedLabels, categories]
  );

  const activeCategoryAndScale = useMemo(() => {
    if (manualSelection) {
      const cat = categories.find((c) => c.id === manualSelection.categoryId);
      const scale = cat?.scales.find((s) => s.id === manualSelection.scaleId) ?? cat?.scales[0];
      if (cat && scale) return { category: cat, scale };
    }
    if (textMatched) return textMatched;
    if (parsed.detectedCategory) {
      for (const cat of categories) {
        const sc = cat.scales.find((s) => s.legacyCategory === parsed.detectedCategory);
        if (sc) return { category: cat, scale: sc };
      }
    }
    const fallbackCat = categories[0];
    const fallbackScale = fallbackCat?.scales[0];
    return fallbackCat && fallbackScale ? { category: fallbackCat, scale: fallbackScale } : null;
  }, [manualSelection, textMatched, parsed.detectedCategory, categories]);

  const hasWorkLabel = selectedLabels.some(
    (l) => /wo\s*-\s*work/i.test(l) || l.trim().toLowerCase() === 'work'
  );
  const inferredFromLabels: TaskCategory | null =
    selectedLabels.length > 0 && !hasWorkLabel ? 'pessoal' : null;
  const effectiveCategory: TaskCategory = scheduledAt
    ? 'rdm_fixo'
    : manualCategory ??
      activeCategoryAndScale?.scale.legacyCategory ??
      parsed.detectedCategory ??
      inferredFromLabels ??
      (activeCategoryAndScale?.scale.baseScore === null
        ? 'rdm_fixo'
        : activeCategoryAndScale?.category.isDefaultPersonal
          ? 'pessoal'
          : 'tarefa_dev');

  const liveLabels = useMemo(() => {
    const autoDefault =
      activeCategoryAndScale?.category.defaultLabel &&
      selectedLabels.length === 0 &&
      manualSelection
        ? [activeCategoryAndScale.category.defaultLabel]
        : [];
    return Array.from(new Set([...selectedLabels, ...parsed.extractedLabels, ...autoDefault]));
  }, [selectedLabels, parsed.extractedLabels, activeCategoryAndScale, manualSelection]);

  const livePriority = useMemo(
    () =>
      calculatePriority(
        effectiveCategory,
        taskCount,
        liveLabels,
        scheduledAt ? null : activeCategoryAndScale?.scale.baseScore
      ),
    [effectiveCategory, taskCount, liveLabels, activeCategoryAndScale, scheduledAt]
  );

  const handleSelectCategoryScale = (value: string) => {
    const [catId, scaleId] = value.split('::');
    const cat = categories.find((c) => c.id === catId);
    const scale = cat?.scales.find((s) => s.id === scaleId) ?? cat?.scales[0];
    if (!cat || !scale) return;

    setManualSelection({ categoryId: cat.id, scaleId: scale.id });
    setManualCategory(
      scale.legacyCategory ??
        (scale.baseScore === null
          ? 'rdm_fixo'
          : cat.isDefaultPersonal
            ? 'pessoal'
            : 'tarefa_dev')
    );

    if (cat.defaultLabel) {
      setSelectedLabels((prev) =>
        prev.some((l) => l.toLowerCase() === cat.defaultLabel.toLowerCase())
          ? prev
          : [...prev, cat.defaultLabel]
      );
    }
  };

  const handleToggleLabel = (name: string) => {
    setSelectedLabels((prev) =>
      prev.includes(name) ? prev.filter((l) => l !== name) : [...prev, name]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = parsed.cleanTitle || titleInput.trim();
    if (!clean) {
      setFormError(true);
      inputRef.current?.focus();
      return;
    }

    const combinedLabels = liveLabels;

    const newTask: PriorityTask = {
      id: crypto.randomUUID(),
      title: clean,
      code: parsed.code,
      category: effectiveCategory,
      categoryId: activeCategoryAndScale?.category.id,
      scaleId: activeCategoryAndScale?.scale.id,
      inpSubtype: null,
      taskCount,
      subtasks: buildSubtasksForCount(taskCount),
      labels: combinedLabels,
      completed: false,
      createdAt: new Date().toISOString(),
      scheduledAt: scheduledAt || undefined,
      durationMinutes,
      isRecurring: isRecurring || undefined,
      dueString,
    };

    dialogRef.current?.close();
    await onCreateTask(newTask, combinedLabels);
  };

  const activeLabelCount = Array.from(
    new Set([...selectedLabels, ...parsed.extractedLabels])
  ).length;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      className="quick-add-dialog"
      aria-labelledby="quick-add-title"
    >
      <form className="quick-add-form" onSubmit={handleSubmit} noValidate>
        <div className="quick-add-body">
          <div className="quick-add-top">
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1 id="quick-add-title" className="visually-hidden">
                Adicionar nova tarefa
              </h1>
              <input
                ref={inputRef}
                id="quick-add-input"
                name="taskTitle"
                type="text"
                autoFocus
                className={`quick-add-input ${formError ? 'user-invalid-fallback' : ''}`}
                placeholder="Nome da tarefa ou código (@ etiqueta)"
                value={titleInput}
                onChange={(e) => {
                  setTitleInput(e.target.value);
                  setMentionDismissed(false);
                  if (formError) setFormError(false);
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) {
                    if (e.key === 'Enter') e.preventDefault();
                    return;
                  }
                  if (mentionSuggestions.length > 0) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setMentionIdx((i) => (i + 1) % mentionSuggestions.length);
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setMentionIdx((i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length);
                      return;
                    }
                    if (e.key === 'Enter' || e.key === 'Tab') {
                      e.preventDefault();
                      const picked = mentionSuggestions[mentionIdx] ?? mentionSuggestions[0];
                      if (picked) pickMentionLabel(picked.name);
                      return;
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setMentionDismissed(true);
                      return;
                    }
                  }
                }}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="done"
                required
                aria-invalid={formError ? 'true' : 'false'}
              />
              {mentionSuggestions.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Sugestões de etiqueta"
                  style={{
                    marginTop: '0.35rem',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    background: 'var(--bg-surface)',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
                    padding: '0.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                    maxHeight: '190px',
                    overflowY: 'auto',
                  }}
                >
                  {mentionSuggestions.map((lbl, idx) => (
                    <button
                      key={lbl.id}
                      type="button"
                      role="option"
                      aria-selected={idx === mentionIdx}
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        pickMentionLabel(lbl.name);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        width: '100%',
                        textAlign: 'left',
                        padding: '0.4rem 0.6rem',
                        border: 0,
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontSize: '0.84rem',
                        color: 'var(--text-primary)',
                        background:
                          idx === mentionIdx ? 'var(--bg-hover)' : 'transparent',
                      }}
                    >
                      <span
                        className="color-dot"
                        style={{ backgroundColor: TAG_COLORS[lbl.color]?.dot ?? '#787774' }}
                      />
                      <span>{lbl.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {formError && (
                <span className="error-msg" role="alert">
                  Digite o nome ou código da tarefa.
                </span>
              )}
            </div>

            <div className="quick-add-score-wrap">
              <span
                className={`priority-pill quick-add-score ${getTierClass(livePriority.score)}`}
                aria-live="polite"
                title={
                  livePriority.base !== null
                    ? `Base ${livePriority.base} ${livePriority.sizeAdjustment >= 0 ? `+${livePriority.sizeAdjustment}` : livePriority.sizeAdjustment}`
                    : 'Agendada'
                }
              >
                {livePriority.score !== null ? `P${livePriority.score}` : 'AGEND'}
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => dialogRef.current?.close()}
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Detected / selected pills */}
          {(parsed.code || selectedLabels.length > 0 || parsed.extractedLabels.length > 0) && (
            <div className="quick-add-detected">
              {parsed.code && <span className="code-pill">{parsed.code}</span>}
              {Array.from(new Set([...selectedLabels, ...parsed.extractedLabels])).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="label-chip is-selected"
                  onClick={() => handleToggleLabel(tag)}
                  title="Remover etiqueta"
                >
                  {tag}
                  <X size={11} />
                </button>
              ))}
            </div>
          )}

          {/* Compact Todoist-style Action Chips Row */}
          <div className="quick-add-chips">
            {/* Subtasks Stepper (0+) */}
            <div className="qa-chip-group" title="Subtarefas (ST) — ou digite st-N no título">
              <Hash size={13} className="qa-chip-icon" />
              <span className="qa-chip-label">ST</span>
              <div className="stepper stepper-compact">
                <button
                  type="button"
                  aria-label="Diminuir subtarefas"
                  onClick={() => {
                    setManualSubtasks(true);
                    setTaskCount((c) => Math.max(0, c - 1));
                  }}
                >
                  −
                </button>
                <span className="stepper-val">{taskCount}</span>
                <button
                  type="button"
                  aria-label="Aumentar subtarefas"
                  onClick={() => {
                    setManualSubtasks(true);
                    setTaskCount((c) => Math.min(99, c + 1));
                  }}
                >
                  +
                </button>
              </div>
            </div>

            {/* Compact Context Selector */}
            <div className="qa-select-wrap">
              <Layers size={13} className="qa-chip-icon" />
              <select
                aria-label="Categoria e Escala"
                className="qa-select"
                value={
                  activeCategoryAndScale
                    ? `${activeCategoryAndScale.category.id}::${activeCategoryAndScale.scale.id}`
                    : ''
                }
                onChange={(e) => handleSelectCategoryScale(e.target.value)}
              >
                {categories.map((cat) => (
                  <optgroup key={cat.id} label={cat.name}>
                    {cat.scales.map((sc) => (
                      <option key={sc.id} value={`${cat.id}::${sc.id}`}>
                        {cat.name} — {sc.name} ({sc.baseScore === null ? 'Fixo' : sc.baseScore})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Labels Toggle Button */}
            <button
              type="button"
              className={`qa-chip-btn ${showLabelsTray || activeLabelCount > 0 ? 'is-active' : ''}`}
              onClick={() => setShowLabelsTray((v) => !v)}
            >
              <Tag size={13} />
              Etiquetas{activeLabelCount > 0 ? ` (${activeLabelCount})` : ''}
            </button>

            {/* Schedule Popover Picker */}
            <SchedulePicker
              value={scheduledAt}
              durationMinutes={durationMinutes}
              isRecurring={isRecurring}
              dueString={dueString}
              onChange={(nextVal, nextDur, nextRec) => {
                setManualSchedule(true);
                setScheduledAt(nextVal);
                setDurationMinutes(nextDur);
                if (nextRec) {
                  setIsRecurring(nextRec.isRecurring);
                  setDueString(nextRec.dueString);
                }
              }}
            />
          </div>

          {/* Expandable Labels Tray (only when clicked) */}
          {showLabelsTray && (
            <div className="qa-tray">
              {labels.map((lbl) => {
                const selected = selectedLabels.includes(lbl.name);
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    className={`label-chip ${selected ? 'is-selected' : ''}`}
                    onClick={() => handleToggleLabel(lbl.name)}
                  >
                    <span
                      className="color-dot"
                      style={{ backgroundColor: TAG_COLORS[lbl.color]?.dot ?? '#787774' }}
                    />
                    {lbl.name}
                    {selected && <Check size={11} />}
                  </button>
                );
              })}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onOpenNewLabel}
              >
                + Nova etiqueta
              </button>
            </div>
          )}
        </div>

        {/* Todoist-style Footer */}
        <div className="quick-add-footer">
          <span className="hint-text">
            {scheduledAt
              ? 'Agendadas'
              : activeCategoryAndScale
                ? `${activeCategoryAndScale.category.name} — ${activeCategoryAndScale.scale.name}`
                : CATEGORY_META[effectiveCategory].workgroup}{' '}
            • {livePriority.sizeLabel}
          </span>
          <div className="quick-add-footer-actions">
            <button
              type="button"
              className="btn"
              onClick={() => dialogRef.current?.close()}
            >
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              <Plus size={15} /> Adicionar tarefa
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
