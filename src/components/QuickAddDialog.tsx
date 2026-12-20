import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Alert,
  Button,
  Chip,
  Disclosure,
  FieldError,
  Input,
  Kbd,
  TextField,
} from '@heroui/react';
import { Check, Hash, Layers, Plus, Tag, X } from 'lucide-react';
import { SchedulePicker } from './SchedulePicker';
import { ResponsiveModal } from './dialogs/ResponsiveModal';
import { FormSection } from './dialogs/FormSection';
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
import { cn } from '../lib/utils';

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

function getPriorityChipClass(score: number | null): string {
  if (score === null) return 'bg-surface-tertiary text-foreground';
  if (score >= 7) return 'bg-danger/15 text-danger';
  if (score >= 4) return 'bg-warning/15 text-warning';
  return 'bg-success/15 text-success';
}

export function QuickAddDialog({
  open,
  labels,
  categories,
  onClose,
  onCreateTask,
  onOpenNewLabel,
}: QuickAddDialogProps) {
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
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [formError, setFormError] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [mentionDismissed, setMentionDismissed] = useState(false);

  useEffect(() => {
    if (open) {
      setFormError(false);
      setSubmitError(null);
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
      setDetailsOpen(false);
      setFormError(false);
      setSubmitError(null);
      setIsPending(false);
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

  const submitTask = async () => {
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

    setIsPending(true);
    setSubmitError(null);
    try {
      onClose();
      await onCreateTask(newTask, combinedLabels);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Erro ao criar tarefa.');
    } finally {
      setIsPending(false);
    }
  };

  const activeLabelCount = Array.from(
    new Set([...selectedLabels, ...parsed.extractedLabels])
  ).length;

  return (
    <ResponsiveModal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Nova tarefa"
      description="Digite naturalmente: código (OCR, INP, RDM), @departamento, st-N ou data/hora."
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <span className="truncate text-xs text-muted">
            {scheduledAt
              ? 'Agendadas'
              : activeCategoryAndScale
                ? `${activeCategoryAndScale.category.name} — ${activeCategoryAndScale.scale.name}`
                : CATEGORY_META[effectiveCategory].workgroup}{' '}
            • {livePriority.sizeLabel}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onPress={onClose}
              className="rounded-xl"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              isPending={isPending}
              isDisabled={isPending}
              onPress={() => void submitTask()}
              className="gap-1.5 rounded-xl font-semibold"
            >
              <Plus size={15} />
              <span>Adicionar</span>
              <Kbd className="hidden sm:inline-flex bg-accent-foreground/15 text-accent-foreground">
                ↵
              </Kbd>
            </Button>
          </div>
        </div>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submitTask();
        }}
        noValidate
      >
        {/* Main natural-language input + live priority chip */}
        <div className="relative space-y-2">
          <div className="flex items-start gap-2">
            <TextField
              isInvalid={formError}
              className="flex-1"
              value={titleInput}
              onChange={(val) => {
                setTitleInput(val);
                setMentionDismissed(false);
                if (formError) setFormError(false);
              }}
            >
              <Input
                ref={inputRef}
                id="quick-add-input"
                aria-label="Nome da tarefa ou código"
                placeholder="Ex: OCR012 Revisar relatório @work st-2 amanhã 14:00"
                className="w-full text-base"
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
                      setMentionIdx(
                        (i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length
                      );
                      return;
                    }
                    if (e.key === 'Enter' || e.key === 'Tab') {
                      e.preventDefault();
                      pickMentionLabel(mentionSuggestions[mentionIdx].name);
                      return;
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setMentionDismissed(true);
                      return;
                    }
                  }
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
                    e.preventDefault();
                    void submitTask();
                  }
                }}
              />
              {formError && <FieldError>Digite o nome ou código da tarefa.</FieldError>}
            </TextField>

            <Chip
              size="sm"
              variant="soft"
              aria-live="polite"
              className={cn(
                'mt-1.5 shrink-0 font-semibold tabular-nums',
                getPriorityChipClass(livePriority.score)
              )}
            >
              {livePriority.score !== null ? `P${livePriority.score}` : 'AGEND'}
            </Chip>
          </div>

          {/* @mention autocomplete dropdown */}
          {mentionSuggestions.length > 0 && (
            <div
              role="listbox"
              aria-label="Sugestões de departamentos"
              className="z-20 max-h-48 overflow-y-auto rounded-xl bg-overlay p-1.5 shadow-lg"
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
                  className={cn(
                    'flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-sm text-foreground transition-colors',
                    idx === mentionIdx ? 'bg-surface-tertiary' : 'hover:bg-surface-secondary'
                  )}
                >
                  <span
                    style={{ '--dot': TAG_COLORS[lbl.color]?.dot ?? '#787774' } as CSSProperties}
                    className="size-2.5 shrink-0 rounded-full bg-(--dot)"
                  />
                  <span>{lbl.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Parsed / detected chips */}
        {(parsed.code || scheduledAt || liveLabels.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {parsed.code && (
              <Chip size="sm" variant="soft" className="bg-accent/15 text-foreground font-semibold">
                {parsed.code}
              </Chip>
            )}
            {scheduledAt && (
              <Chip size="sm" variant="soft" className="gap-1 bg-surface-secondary text-foreground">
                <span>{scheduledAt.replace('T', ' ')}</span>
                <button
                  type="button"
                  aria-label="Remover agendamento"
                  onClick={() => {
                    setManualSchedule(true);
                    setScheduledAt('');
                  }}
                  className="ml-0.5 rounded-full hover:text-danger"
                >
                  <X size={11} />
                </button>
              </Chip>
            )}
            {Array.from(new Set([...selectedLabels, ...parsed.extractedLabels])).map((tag) => (
              <Chip key={tag} size="sm" variant="soft" className="gap-1 bg-surface-tertiary text-foreground">
                <span>@{tag}</span>
                <button
                  type="button"
                  aria-label={`Remover departamento ${tag}`}
                  onClick={() => handleToggleLabel(tag)}
                  className="ml-0.5 rounded-full hover:text-danger"
                >
                  <X size={11} />
                </button>
              </Chip>
            ))}
          </div>
        )}

        {/* Schedule quick action + collapsible Details */}
        <div className="flex flex-wrap items-center gap-2">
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

          <Disclosure isExpanded={detailsOpen} onExpandedChange={setDetailsOpen} className="w-full">
            <Disclosure.Heading>
              <Button
                slot="trigger"
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 rounded-xl text-xs text-muted hover:text-foreground"
              >
                <Layers size={14} />
                <span>Detalhes</span>
                {activeLabelCount > 0 && (
                  <span className="rounded-full bg-accent/15 px-1.5 text-[11px] font-semibold text-foreground">
                    {activeLabelCount}
                  </span>
                )}
                <Disclosure.Indicator />
              </Button>
            </Disclosure.Heading>
            <Disclosure.Content>
              <Disclosure.Body className="mt-2 space-y-4 rounded-xl bg-surface-secondary p-3.5">
                <FormSection title="Classificação e Subtarefas">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="qa-category-select"
                        className="text-xs font-medium text-muted"
                      >
                        Categoria e Escala
                      </label>
                      <select
                        id="qa-category-select"
                        className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-sm text-foreground"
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
                                {cat.name} — {sc.name} (
                                {sc.baseScore === null ? 'Fixo' : sc.baseScore})
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <span className="text-xs font-medium text-muted flex items-center gap-1">
                        <Hash size={12} /> Subtarefas (ST)
                      </span>
                      <div className="flex h-9 items-center gap-2 rounded-lg border border-field-border bg-field px-2.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          isIconOnly
                          aria-label="Diminuir subtarefas"
                          onPress={() => {
                            setManualSubtasks(true);
                            setTaskCount((c) => Math.max(0, c - 1));
                          }}
                          className="h-6 w-6 rounded-lg"
                        >
                          −
                        </Button>
                        <span className="flex-1 text-center text-sm font-semibold tabular-nums">
                          {taskCount}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          isIconOnly
                          aria-label="Aumentar subtarefas"
                          onPress={() => {
                            setManualSubtasks(true);
                            setTaskCount((c) => Math.min(99, c + 1));
                          }}
                          className="h-6 w-6 rounded-lg"
                        >
                          +
                        </Button>
                      </div>
                    </div>
                  </div>
                </FormSection>

                <FormSection title="Departamentos">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {labels.map((lbl) => {
                      const selected = selectedLabels.includes(lbl.name);
                      return (
                        <button
                          key={lbl.id}
                          type="button"
                          onClick={() => handleToggleLabel(lbl.name)}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                            selected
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
                          {selected && <Check size={11} />}
                        </button>
                      );
                    })}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onPress={onOpenNewLabel}
                      className="h-7 gap-1 rounded-full px-2.5 text-xs text-muted hover:text-foreground"
                    >
                      <Tag size={12} />
                      <span>+ Novo departamento</span>
                    </Button>
                  </div>
                </FormSection>
              </Disclosure.Body>
            </Disclosure.Content>
          </Disclosure>
        </div>

        {submitError && (
          <Alert status="danger" role="alert" className="rounded-lg">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{submitError}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}
      </form>
    </ResponsiveModal>
  );
}
