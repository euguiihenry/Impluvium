import { useEffect, useRef, useState } from 'react';
import { Check, Filter, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  CATEGORY_META,
  TAG_COLORS,
  type PriorityFilter,
  type TagColorKey,
  type TaskCategory,
  type TaskLabel,
} from '../lib/priority';

interface FilterDialogProps {
  open: boolean;
  editingFilter: PriorityFilter | null;
  labels: TaskLabel[];
  onClose: () => void;
  onSave: (filter: PriorityFilter) => void;
}

const ALL_SCORES = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

export function FilterDialog({
  open,
  editingFilter,
  labels,
  onClose,
  onSave,
}: FilterDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState<TagColorKey>('red');
  const [scores, setScores] = useState<number[]>([10, 9]);
  const [includeFixed, setIncludeFixed] = useState(false);
  const [categories, setCategories] = useState<TaskCategory[]>([]);
  const [labelNames, setLabelNames] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    if (editingFilter) {
      setName(editingFilter.name);
      setColor(editingFilter.color);
      setScores(editingFilter.scores);
      setIncludeFixed(editingFilter.includeFixed);
      setCategories(editingFilter.categories);
      setLabelNames(editingFilter.labelNames);
    } else {
      setName('');
      setColor('red');
      setScores([10, 9, 8]);
      setIncludeFixed(false);
      setCategories([]);
      setLabelNames([]);
    }
  }, [open, editingFilter]);

  useModalDialog(dialogRef, open, onClose);

  const toggleScore = (s: number) => {
    setScores((prev) =>
      prev.includes(s) ? prev.filter((item) => item !== s) : [...prev, s].sort((a, b) => b - a)
    );
  };

  const toggleCategory = (cat: TaskCategory) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleLabel = (labelName: string) => {
    setLabelNames((prev) =>
      prev.includes(labelName) ? prev.filter((l) => l !== labelName) : [...prev, labelName]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    onSave({
      id: editingFilter?.id ?? crypto.randomUUID(),
      name: cleanName,
      color,
      scores,
      includeFixed,
      categories,
      labelNames,
      isPreset: editingFilter?.isPreset,
    });
    dialogRef.current?.close();
  };

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="filter-dialog-title">
      <form className="dialog-inner" onSubmit={handleSubmit}>
        <div className="dialog-header">
          <h1 id="filter-dialog-title">
            <Filter size={17} style={{ verticalAlign: 'text-bottom', marginInlineEnd: '0.35rem' }} />
            {editingFilter ? 'Editar Filtro' : 'Novo Filtro de Prioridade'}
          </h1>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="field">
          <label htmlFor="filter-name">Nome do Filtro</label>
          <input
            id="filter-name"
            type="text"
            className="text-input"
            placeholder="Ex: Urgentes P8–P10, OCRs Rápidas..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <span className="fieldset-legend">Cor na barra lateral</span>
          <div className="swatch-grid">
            {(Object.keys(TAG_COLORS) as TagColorKey[]).map((key) => (
              <button
                key={key}
                type="button"
                className="swatch-btn"
                style={{ backgroundColor: TAG_COLORS[key].dot }}
                aria-label={TAG_COLORS[key].label}
                aria-pressed={color === key}
                onClick={() => setColor(key)}
              >
                {color === key && <Check size={13} color="#fff" strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>

        <div className="dialog-section">
          <h2>Níveis de Prioridade (1 a 10 + Fixo)</h2>
          <div className="pill-group">
            {ALL_SCORES.map((s) => (
              <button
                key={s}
                type="button"
                className={`btn btn-sm ${scores.includes(s) ? 'btn-primary' : ''}`}
                onClick={() => toggleScore(s)}
              >
                P{s}
              </button>
            ))}
            <button
              type="button"
              className={`btn btn-sm ${includeFixed ? 'btn-primary' : ''}`}
              onClick={() => setIncludeFixed((v) => !v)}
            >
              Horário Fixo (RDM)
            </button>
          </div>
          <span className="hint-text">
            Deixe tudo desmarcado para incluir qualquer nota (filtrando apenas por tipo ou etiqueta).
          </span>
        </div>

        <div className="dialog-section">
          <h2>Contexto / Tipo (opcional)</h2>
          <div className="pill-group">
            {(Object.keys(CATEGORY_META) as TaskCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`btn btn-sm ${categories.includes(cat) ? 'btn-primary' : ''}`}
                onClick={() => toggleCategory(cat)}
              >
                {CATEGORY_META[cat].shortLabel}
              </button>
            ))}
          </div>
        </div>

        {labels.length > 0 && (
          <div className="dialog-section">
            <h2>Etiquetas / Labels (opcional)</h2>
            <div className="pill-group">
              {labels.map((lbl) => (
                <button
                  key={lbl.id}
                  type="button"
                  className={`label-chip ${labelNames.includes(lbl.name) ? 'is-selected' : ''}`}
                  onClick={() => toggleLabel(lbl.name)}
                >
                  <span className="color-dot" style={{ backgroundColor: TAG_COLORS[lbl.color].dot }} />
                  @{lbl.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="dialog-footer">
          <button
            type="button"
            className="btn"
            onClick={() => dialogRef.current?.close()}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Salvar Filtro
          </button>
        </div>
      </form>
    </dialog>
  );
}
