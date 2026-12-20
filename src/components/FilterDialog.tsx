import { useEffect, useState, type CSSProperties } from 'react';
import { Button, Chip, Input, Label, TextField } from '@heroui/react';
import { Check } from 'lucide-react';
import {
  TAG_COLORS,
  type PriorityFilter,
  type TagColorKey,
  type TaskLabel,
  type UserCategory,
} from '../lib/priority';
import { ResponsiveModal } from './dialogs/ResponsiveModal';
import { FormSection } from './dialogs/FormSection';
import { cn } from '../lib/utils';

interface FilterDialogProps {
  open: boolean;
  editingFilter: PriorityFilter | null;
  labels: TaskLabel[];
  userCategories: UserCategory[];
  onClose: () => void;
  onSave: (filter: PriorityFilter) => void;
}

const ALL_SCORES = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

export function FilterDialog({
  open,
  editingFilter,
  labels,
  userCategories,
  onClose,
  onSave,
}: FilterDialogProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<TagColorKey>('red');
  const [scores, setScores] = useState<number[]>([10, 9]);
  const [includeFixed, setIncludeFixed] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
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

  const toggleScore = (s: number) => {
    setScores((prev) =>
      prev.includes(s) ? prev.filter((item) => item !== s) : [...prev, s].sort((a, b) => b - a)
    );
  };

  const toggleCategory = (catOrScaleId: string) => {
    setCategories((prev) =>
      prev.includes(catOrScaleId)
        ? prev.filter((c) => c !== catOrScaleId)
        : [...prev, catOrScaleId]
    );
  };

  const toggleLabel = (labelName: string) => {
    setLabelNames((prev) =>
      prev.includes(labelName) ? prev.filter((l) => l !== labelName) : [...prev, labelName]
    );
  };

  const activeCount =
    scores.length + (includeFixed ? 1 : 0) + categories.length + labelNames.length;

  const handleClearAll = () => {
    setScores([]);
    setIncludeFixed(false);
    setCategories([]);
    setLabelNames([]);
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
    onClose();
  };

  return (
    <ResponsiveModal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={editingFilter ? 'Editar Filtro' : 'Novo Filtro de Prioridade'}
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Chip size="sm" variant="soft" className="bg-surface-secondary text-muted tabular-nums">
              {activeCount === 1 ? '1 critério ativo' : `${activeCount} critérios ativos`}
            </Chip>
            {activeCount > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onPress={handleClearAll}
                className="text-xs text-muted hover:text-foreground"
              >
                Limpar tudo
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onPress={onClose} className="rounded-xl">
              Cancelar
            </Button>
            <Button
              type="submit"
              form="filter-dialog-form"
              variant="primary"
              className="rounded-xl font-semibold"
            >
              Salvar Filtro
            </Button>
          </div>
        </div>
      }
    >
      <form id="filter-dialog-form" onSubmit={handleSubmit} className="space-y-5">
        <TextField isRequired value={name} onChange={setName}>
          <Label htmlFor="filter-name">Nome do Filtro</Label>
          <Input
            id="filter-name"
            placeholder="Ex: Críticas de Hoje, Trabalho P8+"
            className="w-full"
          />
        </TextField>

        <FormSection title="Cor do Filtro">
          <div role="radiogroup" aria-label="Cor do filtro" className="flex flex-wrap gap-2">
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
        </FormSection>

        <FormSection title="Faixas de Prioridade">
          <div className="flex flex-wrap gap-1.5">
            {ALL_SCORES.map((s) => {
              const active = scores.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleScore(s)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition-colors',
                    active
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'bg-surface-secondary text-foreground hover:bg-surface-tertiary'
                  )}
                >
                  P{String(s).padStart(2, '0')}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={includeFixed}
              onClick={() => setIncludeFixed((v) => !v)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                includeFixed
                  ? 'border-accent bg-accent text-accent-foreground'
                  : 'bg-surface-secondary text-foreground hover:bg-surface-tertiary'
              )}
            >
              Horário Fixo
            </button>
          </div>
        </FormSection>

        {userCategories.length > 0 && (
          <FormSection title="Categorias">
            <div className="flex flex-wrap gap-1.5">
              {userCategories.map((cat) => {
                const active = categories.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleCategory(cat.id)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-accent bg-accent/15 text-foreground'
                        : 'bg-surface-secondary text-muted hover:text-foreground'
                    )}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </FormSection>
        )}

        {labels.length > 0 && (
          <FormSection title="Departamentos">
            <div className="flex flex-wrap gap-1.5">
              {labels.map((lbl) => {
                const active = labelNames.includes(lbl.name);
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleLabel(lbl.name)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-accent bg-accent/15 text-foreground'
                        : 'bg-surface-secondary text-muted hover:text-foreground'
                    )}
                  >
                    <span
                      style={{ '--dot': TAG_COLORS[lbl.color]?.dot ?? '#787774' } as CSSProperties}
                      className="size-2 rounded-full bg-(--dot)"
                    />
                    <span>@{lbl.name}</span>
                  </button>
                );
              })}
            </div>
          </FormSection>
        )}
      </form>
    </ResponsiveModal>
  );
}
