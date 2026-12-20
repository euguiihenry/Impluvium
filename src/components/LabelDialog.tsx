import { useEffect, useState, type CSSProperties } from 'react';
import { Button, Description, Input, Label, TextField } from '@heroui/react';
import { Check } from 'lucide-react';
import { TAG_COLORS, type TagColorKey, type TaskLabel } from '../lib/priority';
import { ResponsiveModal } from './dialogs/ResponsiveModal';
import { cn } from '../lib/utils';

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().replace(/^@+/, '').replace(/\s{2,}/g, ' ');
    if (!cleanName) return;

    onSave({
      id: editingLabel?.id ?? crypto.randomUUID(),
      name: cleanName,
      color,
    });
    onClose();
  };

  return (
    <ResponsiveModal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={editingLabel ? 'Editar Departamento' : 'Novo Departamento'}
      size="md"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button type="button" variant="secondary" onPress={onClose} className="rounded-xl">
            Cancelar
          </Button>
          <Button
            type="submit"
            form="label-dialog-form"
            variant="primary"
            className="rounded-xl font-semibold"
          >
            Salvar Departamento
          </Button>
        </div>
      }
    >
      <form id="label-dialog-form" onSubmit={handleSubmit} className="space-y-5">
        <TextField isRequired value={name} onChange={setName}>
          <Label htmlFor="label-name-input">Nome do departamento (@departamento)</Label>
          <Input
            id="label-name-input"
            placeholder="Ex: fiscal, urgente, cliente_x"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className="w-full"
          />
          <Description>
            Dica: você também pode digitar <code>@departamento</code> direto no campo da tarefa.
          </Description>
        </TextField>

        <div className="space-y-2">
          <span className="text-xs font-medium text-muted">Cor do departamento</span>
          <div role="radiogroup" aria-label="Cor do departamento" className="flex flex-wrap gap-2">
            {(Object.keys(TAG_COLORS) as TagColorKey[]).map((key) => {
              const selected = color === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={TAG_COLORS[key].label}
                  style={{ '--c': TAG_COLORS[key].dot } as CSSProperties}
                  onClick={() => setColor(key)}
                  className={cn(
                    'flex size-8 items-center justify-center rounded-full bg-(--c) transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                    selected ? 'scale-110 ring-2 ring-foreground ring-offset-2 ring-offset-overlay' : 'hover:scale-105'
                  )}
                >
                  {selected && <Check size={14} className="text-white" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </div>
      </form>
    </ResponsiveModal>
  );
}
