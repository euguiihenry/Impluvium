import { useEffect, useRef, useState } from 'react';
import { Check, Tag, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import { TAG_COLORS, type TagColorKey, type TaskLabel } from '../lib/priority';

interface LabelDialogProps {
  open: boolean;
  editingLabel: TaskLabel | null;
  onClose: () => void;
  onSave: (label: TaskLabel) => void;
}

export function LabelDialog({
  open,
  editingLabel,
  onClose,
  onSave,
}: LabelDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState<TagColorKey>('blue');

  useEffect(() => {
    if (!open) return;
    if (editingLabel) {
      setName(editingLabel.name);
      setColor(editingLabel.color);
    } else {
      setName('');
      setColor('blue');
    }
  }, [open, editingLabel]);

  useModalDialog(dialogRef, open, onClose);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().replace(/^@+/, '').replace(/\s{2,}/g, ' ');
    if (!cleanName) return;

    onSave({
      id: editingLabel?.id ?? crypto.randomUUID(),
      name: cleanName,
      color,
    });
    dialogRef.current?.close();
  };

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="label-dialog-title">
      <form className="dialog-inner" onSubmit={handleSubmit}>
        <div className="dialog-header">
          <h1 id="label-dialog-title">
            <Tag size={17} style={{ verticalAlign: 'text-bottom', marginInlineEnd: '0.35rem' }} />
            {editingLabel ? 'Editar Etiqueta' : 'Nova Etiqueta (Label)'}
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
          <label htmlFor="label-name-input">Nome da etiqueta (estilo Todoist @etiqueta)</label>
          <input
            id="label-name-input"
            type="text"
            className="text-input"
            placeholder="Ex: fiscal, urgente, cliente_x"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
          <span className="hint-text">
            Dica: você também pode digitar <code>@etiqueta</code> direto no campo da tarefa.
          </span>
        </div>

        <div className="field">
          <span className="fieldset-legend">Cor da etiqueta</span>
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

        <div className="dialog-footer">
          <button
            type="button"
            className="btn"
            onClick={() => dialogRef.current?.close()}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Salvar Etiqueta
          </button>
        </div>
      </form>
    </dialog>
  );
}
