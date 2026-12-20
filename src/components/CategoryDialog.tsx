import { useEffect, useState } from 'react';
import { Button, Description, FieldError, Input, Label, TextField } from '@heroui/react';
import type { CategoryScale, TaskLabel, UserCategory } from '../lib/priority';
import { ResponsiveModal } from './dialogs/ResponsiveModal';
import { FormSection } from './dialogs/FormSection';
import { FieldRow } from './dialogs/FieldRow';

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
  const [name, setName] = useState('');
  const [codesText, setCodesText] = useState('');
  const [defaultLabel, setDefaultLabel] = useState('');
  const [scales, setScales] = useState<CategoryScale[]>([
    { id: crypto.randomUUID(), name: 'Padrão', baseScore: 5 },
  ]);
  const [nameError, setNameError] = useState(false);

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

  const handleScaleChange = (idx: number, patch: Partial<CategoryScale>) => {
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
    onClose();
  };

  return (
    <ResponsiveModal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={editingCategory ? 'Editar Categoria' : 'Nova Categoria'}
      size="md"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button type="button" variant="secondary" onPress={onClose} className="rounded-xl">
            Cancelar
          </Button>
          <Button
            type="submit"
            form="category-dialog-form"
            variant="primary"
            className="rounded-xl font-semibold"
          >
            Salvar Categoria
          </Button>
        </div>
      }
    >
      <form id="category-dialog-form" onSubmit={handleSubmit} noValidate className="space-y-5">
        <TextField
          isRequired
          isInvalid={nameError}
          value={name}
          onChange={(val) => {
            setName(val);
            if (nameError) setNameError(false);
          }}
        >
          <Label htmlFor="cat-name">Nome da Categoria</Label>
          <Input
            id="cat-name"
            placeholder="Ex: Projetos, Saúde, Estudos…"
            className="w-full"
          />
          {nameError && <FieldError>Informe o nome da categoria.</FieldError>}
        </TextField>

        <FieldRow cols={2}>
          <TextField value={codesText} onChange={setCodesText}>
            <Label htmlFor="cat-codes">Códigos de detecção</Label>
            <Input
              id="cat-codes"
              placeholder="Ex: PRJ, EST"
              className="w-full"
            />
            <Description>Separados por vírgula.</Description>
          </TextField>

          <div className="space-y-1">
            <label htmlFor="cat-default-label" className="text-xs font-medium text-muted">
              Departamento padrão (opcional)
            </label>
            <select
              id="cat-default-label"
              value={defaultLabel}
              onChange={(e) => setDefaultLabel(e.target.value)}
              className="h-9 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground"
            >
              <option value="">Nenhuma</option>
              {labels.map((lbl) => (
                <option key={lbl.id} value={lbl.name}>
                  @{lbl.name}
                </option>
              ))}
            </select>
          </div>
        </FieldRow>

        <FormSection title="Escalas de Prioridade">
          <div className="flex items-center justify-between rounded-xl bg-surface-secondary px-3.5 py-2.5">
            <span className="text-xs font-medium text-muted">Quantidade de escalas (1–6)</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                isIconOnly
                aria-label="Diminuir escalas"
                onPress={() => handleScaleCountChange(scales.length - 1)}
                className="h-7 w-7 rounded-lg"
              >
                −
              </Button>
              <span className="min-w-5 text-center text-sm font-semibold tabular-nums">
                {scales.length}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                isIconOnly
                aria-label="Aumentar escalas"
                onPress={() => handleScaleCountChange(scales.length + 1)}
                className="h-7 w-7 rounded-lg"
              >
                +
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            {scales.map((sc, idx) => (
              <div
                key={sc.id}
                className="grid grid-cols-1 gap-2 rounded-xl bg-surface-secondary p-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-7">
                  <Input
                    aria-label={`Nome da escala ${idx + 1}`}
                    value={sc.name}
                    onChange={(e) => handleScaleChange(idx, { name: e.target.value })}
                    placeholder={`Escala ${idx + 1}`}
                    className="w-full"
                  />
                </div>
                <div className="sm:col-span-5">
                  <select
                    aria-label={`Base da escala ${idx + 1}`}
                    value={sc.baseScore === null ? 'fixed' : String(sc.baseScore)}
                    onChange={(e) => {
                      const v = e.target.value;
                      handleScaleChange(idx, {
                        baseScore: v === 'fixed' ? null : Number(v),
                      });
                    }}
                    className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-sm text-foreground"
                  >
                    <option value="fixed">Horário Fixo</option>
                    {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={String(n)}>
                        Base {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </FormSection>
      </form>
    </ResponsiveModal>
  );
}
