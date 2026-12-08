import { useEffect, useRef, useState } from 'react';
import { Layers, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { CategoryScale, TaskLabel, UserCategory } from '../lib/priority';

interface CategoryDialogProps {
  open: boolean;
  editingCategory: UserCategory | null;
  labels: TaskLabel[];
  onClose: () => void;
  onSave: (category: UserCategory) => void;
}

export function CategoryDialog({
  open,
  editingCategory,
  labels,
  onClose,
  onSave,
}: CategoryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [name, setName] = useState('');
  const [codesText, setCodesText] = useState('');
  const [defaultLabel, setDefaultLabel] = useState('');
  const [scales, setScales] = useState<CategoryScale[]>([
    { id: crypto.randomUUID(), name: 'Padrão', baseScore: 5 },
  ]);
  const [nameError, setNameError] = useState(false);

  useModalDialog(dialogRef, open, onClose);

  useEffect(() => {
    if (open) {
      if (editingCategory) {
        setName(editingCategory.name);
        setCodesText(editingCategory.codes.join(', '));
        setDefaultLabel(editingCategory.defaultLabel || '');
        setScales(
          editingCategory.scales.length > 0
            ? editingCategory.scales.map((s) => ({ ...s }))
            : [{ id: crypto.randomUUID(), name: editingCategory.name, baseScore: 5 }]
        );
      } else {
        setName('');
        setCodesText('');
        setDefaultLabel('');
        setScales([
          { id: crypto.randomUUID(), name: 'Alta', baseScore: 8 },
          { id: crypto.randomUUID(), name: 'Normal', baseScore: 5 },
        ]);
      }
      setNameError(false);
    }
  }, [open, editingCategory]);

  const handleScaleCountChange = (nextCount: number) => {
    const count = Math.max(1, Math.min(6, nextCount));
    setScales((prev) => {
      if (count === prev.length) return prev;
      if (count < prev.length) return prev.slice(0, count);
      const added: CategoryScale[] = [];
      for (let i = prev.length; i < count; i++) {
        added.push({
          id: crypto.randomUUID(),
          name: `Escala ${i + 1}`,
          baseScore: Math.max(1, 9 - i * 2),
        });
      }
      return [...prev, ...added];
    });
  };

  const handleScaleChange = (
    idx: number,
    patch: Partial<CategoryScale>
  ) => {
    setScales((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setNameError(true);
      return;
    }

    const parsedCodes = codesText
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    const cleanScales = scales.map((s, i) => ({
      ...s,
      name: s.name.trim() || `Escala ${i + 1}`,
    }));

    onSave({
      id: editingCategory?.id ?? `cat-${crypto.randomUUID()}`,
      name: cleanName,
      codes: parsedCodes,
      defaultLabel,
      isDefaultPersonal: editingCategory?.isDefaultPersonal,
      scales: cleanScales,
    });
    dialogRef.current?.close();
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="category-dialog-title"
    >
      <form className="dialog-inner" onSubmit={handleSubmit} noValidate>
        <div className="dialog-header">
          <h1 id="category-dialog-title">
            <Layers size={18} style={{ verticalAlign: 'text-bottom', marginInlineEnd: '0.4rem' }} />
            {editingCategory ? 'Editar Categoria' : 'Nova Categoria'}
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
          <label htmlFor="cat-name-input">Nome da categoria</label>
          <input
            id="cat-name-input"
            type="text"
            className={`text-input ${nameError ? 'user-invalid-fallback' : ''}`}
            placeholder="Ex.: Trabalho 1, Estudos, Freela"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(false);
            }}
            required
          />
          {nameError && (
            <span className="error-msg">Informe o nome da categoria.</span>
          )}
        </div>

        <div className="field">
          <label htmlFor="cat-codes-input">Códigos / palavras-chave (separados por vírgula)</label>
          <input
            id="cat-codes-input"
            type="text"
            className="text-input"
            placeholder="Ex.: WOCTIE, INP, OCR"
            value={codesText}
            onChange={(e) => setCodesText(e.target.value)}
          />
          <span className="hint-text">
            Ao digitar esses códigos no título ou importar do Todoist, a categoria é selecionada automaticamente.
          </span>
        </div>

        <div className="field">
          <label htmlFor="cat-label-select">Etiqueta vinculada por padrão</label>
          <select
            id="cat-label-select"
            className="select-input"
            value={defaultLabel}
            onChange={(e) => setDefaultLabel(e.target.value)}
          >
            <option value="">Nenhuma (sem etiqueta padrão)</option>
            {labels.map((lbl) => (
              <option key={lbl.id} value={lbl.name}>
                {lbl.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
            <label htmlFor="cat-scale-count" style={{ margin: 0 }}>
              Quantidade de escalas de prioridade
            </label>
            <div className="stepper stepper-compact">
              <button
                type="button"
                aria-label="Diminuir escalas"
                onClick={() => handleScaleCountChange(scales.length - 1)}
              >
                −
              </button>
              <span className="stepper-val">{scales.length}</span>
              <button
                type="button"
                aria-label="Aumentar escalas"
                onClick={() => handleScaleCountChange(scales.length + 1)}
              >
                +
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.4rem' }}>
            {scales.map((sc, idx) => (
              <div
                key={sc.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) 145px',
                  gap: '0.5rem',
                  alignItems: 'center',
                }}
              >
                <input
                  type="text"
                  className="text-input"
                  aria-label={`Nome da escala ${idx + 1}`}
                  placeholder={`Nome da escala ${idx + 1}`}
                  value={sc.name}
                  onChange={(e) => handleScaleChange(idx, { name: e.target.value })}
                />
                <select
                  className="select-input"
                  aria-label={`Base da escala ${idx + 1}`}
                  value={sc.baseScore === null ? 'fixed' : String(sc.baseScore)}
                  onChange={(e) => {
                    const val = e.target.value;
                    handleScaleChange(idx, {
                      baseScore: val === 'fixed' ? null : Number(val),
                    });
                  }}
                >
                  {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={String(n)}>
                      Base {n}
                    </option>
                  ))}
                  <option value="fixed">Horário Fixo</option>
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="dialog-footer">
          <button
            type="button"
            className="btn"
            onClick={() => dialogRef.current?.close()}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Salvar Categoria
          </button>
        </div>
      </form>
    </dialog>
  );
}
