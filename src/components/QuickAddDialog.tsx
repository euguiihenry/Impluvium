import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, Hash, Layers, Plus, Tag, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  CATEGORY_META,
  TAG_COLORS,
  calculatePriority,
  parseTaskInput,
  type InpSubtype,
  type PriorityTask,
  type TaskCategory,
  type TaskLabel,
} from '../lib/priority';

interface QuickAddDialogProps {
  open: boolean;
  labels: TaskLabel[];
  todoistAutoPushActive: boolean;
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
  todoistAutoPushActive,
  onClose,
  onCreateTask,
  onOpenNewLabel,
}: QuickAddDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [titleInput, setTitleInput] = useState('');
  const [taskCount, setTaskCount] = useState(1);
  const [manualCategory, setManualCategory] = useState<TaskCategory | null>(null);
  const [inpSubtype, setInpSubtype] = useState<InpSubtype>('solicitacao');
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [scheduledAt, setScheduledAt] = useState('');
  const [showLabelsTray, setShowLabelsTray] = useState(false);
  const [showScheduleTray, setShowScheduleTray] = useState(false);
  const [formError, setFormError] = useState(false);

  useModalDialog(dialogRef, open, onClose);

  useEffect(() => {
    if (open) {
      setFormError(false);
      // Focus title input once modal is open in top layer
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setTitleInput('');
      setTaskCount(1);
      setManualCategory(null);
      setSelectedLabels([]);
      setScheduledAt('');
      setShowLabelsTray(false);
      setShowScheduleTray(false);
      setFormError(false);
    }
  }, [open]);

  const parsed = useMemo(() => parseTaskInput(titleInput), [titleInput]);
  const effectiveCategory: TaskCategory =
    manualCategory ?? parsed.detectedCategory ?? 'tarefa_dev';
  const effectiveInpSubtype: InpSubtype | null =
    effectiveCategory === 'incidente_solicitacao'
      ? parsed.detectedInpSubtype ?? inpSubtype
      : null;

  const livePriority = useMemo(
    () => calculatePriority(effectiveCategory, taskCount),
    [effectiveCategory, taskCount]
  );

  const isOcrChecked = effectiveCategory === 'ocr';

  const handleToggleOcr = (checked: boolean) => {
    if (checked) {
      setManualCategory('ocr');
    } else if (parsed.detectedCategory && parsed.detectedCategory !== 'ocr') {
      setManualCategory(parsed.detectedCategory);
    } else {
      setManualCategory('tarefa_dev');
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

    const combinedLabels = Array.from(
      new Set([...selectedLabels, ...parsed.extractedLabels])
    );

    const newTask: PriorityTask = {
      id: crypto.randomUUID(),
      title: clean,
      code: parsed.code,
      category: effectiveCategory,
      inpSubtype: effectiveInpSubtype,
      taskCount,
      labels: combinedLabels,
      completed: false,
      createdAt: new Date().toISOString(),
      scheduledAt: scheduledAt || undefined,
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
                placeholder="Nome da tarefa ou código (OCR012, INP23, RDM34 @etiqueta)"
                value={titleInput}
                onChange={(e) => {
                  setTitleInput(e.target.value);
                  if (formError) setFormError(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.nativeEvent.isComposing) {
                    e.preventDefault();
                  }
                }}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="done"
                required
                aria-invalid={formError ? 'true' : 'false'}
              />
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
                    : 'Horário Fixo'
                }
              >
                {livePriority.score !== null ? `P${livePriority.score}` : 'FIXO'}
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

          {/* Detected pills (subtle, only when present) */}
          {(parsed.code || parsed.extractedLabels.length > 0) && (
            <div className="quick-add-detected">
              {parsed.code && <span className="code-pill">{parsed.code}</span>}
              {parsed.extractedLabels.map((tag) => (
                <span key={tag} className="label-chip is-selected">
                  @{tag}
                </span>
              ))}
            </div>
          )}

          {/* Compact Todoist-style Action Chips Row */}
          <div className="quick-add-chips">
            {/* Quantity Stepper + Quick Numbers */}
            <div className="qa-chip-group" title="Quantidade de tarefas (nb + st)">
              <Hash size={13} className="qa-chip-icon" />
              <span className="qa-chip-label">Qtd</span>
              <div className="stepper stepper-compact">
                <button
                  type="button"
                  aria-label="Diminuir quantidade"
                  onClick={() => setTaskCount((c) => Math.max(1, c - 1))}
                >
                  −
                </button>
                <span className="stepper-val">{taskCount}</span>
                <button
                  type="button"
                  aria-label="Aumentar quantidade"
                  onClick={() => setTaskCount((c) => Math.min(99, c + 1))}
                >
                  +
                </button>
              </div>
              <div className="qa-quick-nums">
                {[1, 2, 3, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`qa-num-btn ${
                      (n < 6 ? taskCount === n : taskCount >= 6) ? 'is-active' : ''
                    }`}
                    onClick={() => setTaskCount(n)}
                  >
                    {n === 6 ? '6+' : n}
                  </button>
                ))}
              </div>
            </div>

            {/* OCR Toggle */}
            <label className="ocr-chip-toggle">
              <input
                type="checkbox"
                checked={isOcrChecked}
                onChange={(e) => handleToggleOcr(e.target.checked)}
              />
              É OCR?
            </label>

            {/* Compact Context Selector */}
            <div className="qa-select-wrap">
              <Layers size={13} className="qa-chip-icon" />
              <select
                aria-label="Tipo / Contexto"
                className="qa-select"
                value={effectiveCategory}
                onChange={(e) => setManualCategory(e.target.value as TaskCategory)}
              >
                <option value="tarefa_dev">T1: Tarefa / Dev (7)</option>
                <option value="incidente_solicitacao">T1: INP Incid./Solic. (9)</option>
                <option value="ocr">T1: OCR (5)</option>
                <option value="apex">T2: Oracle APEX (2)</option>
                <option value="rdm_fixo">RDM / Horário Fixo</option>
              </select>
            </div>

            {/* INP Subtype compact toggle */}
            {effectiveCategory === 'incidente_solicitacao' && (
              <button
                type="button"
                className="qa-chip-btn is-active"
                onClick={() =>
                  setInpSubtype((s) => (s === 'solicitacao' ? 'incidente' : 'solicitacao'))
                }
                title="Alternar entre Solicitação e Incidente"
              >
                {effectiveInpSubtype === 'incidente' ? 'INP: Incidente' : 'INP: Solicitação'}
              </button>
            )}

            {/* Labels Toggle Button */}
            <button
              type="button"
              className={`qa-chip-btn ${showLabelsTray || activeLabelCount > 0 ? 'is-active' : ''}`}
              onClick={() => setShowLabelsTray((v) => !v)}
            >
              <Tag size={13} />
              Etiquetas{activeLabelCount > 0 ? ` (${activeLabelCount})` : ''}
            </button>

            {/* Schedule Toggle Button */}
            <button
              type="button"
              className={`qa-chip-btn ${
                showScheduleTray || effectiveCategory === 'rdm_fixo' || scheduledAt
                  ? 'is-active'
                  : ''
              }`}
              onClick={() => setShowScheduleTray((v) => !v)}
            >
              <Calendar size={13} />
              {scheduledAt ? 'Agendado' : 'Horário'}
            </button>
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
                    @{lbl.name}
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

          {/* Expandable Schedule Tray */}
          {(showScheduleTray || effectiveCategory === 'rdm_fixo') && (
            <div className="qa-tray">
              <label htmlFor="qa-schedule-input" className="hint-text">
                Data / Hora:
              </label>
              <input
                id="qa-schedule-input"
                type="datetime-local"
                className="text-input"
                style={{ width: 'auto', minHeight: '32px', padding: '0.25rem 0.5rem' }}
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* Todoist-style Footer */}
        <div className="quick-add-footer">
          <span className="hint-text">
            {CATEGORY_META[effectiveCategory].workgroup} •{' '}
            {livePriority.sizeLabel}
            {todoistAutoPushActive ? ' • Sincroniza c/ Todoist' : ''}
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
