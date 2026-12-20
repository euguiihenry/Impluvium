import { useMemo, useState } from 'react';
import { Kbd, Label, ListBox, Modal, SearchField } from '@heroui/react';
import { Calendar, FileText, ListChecks, Moon, Plus, Settings } from 'lucide-react';
import { HUB_MODULES, type ModuleId } from '../../modules/registry';
import type { PriorityTask } from '../../lib/priority';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectModule: (id: ModuleId) => void;
  onNewTask: () => void;
  onNewEvent: () => void;
  onNewNote?: () => void;
  notes?: Array<{ id: string; title: string; body?: string }>;
  onOpenNote?: (id: string) => void;
  tasks?: PriorityTask[];
  onOpenTask?: (task: PriorityTask) => void;
  onOpenSettings: () => void;
  onCycleTheme: () => void;
}

interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  icon: typeof Settings;
  run: () => void;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function CommandPalette({
  open,
  onOpenChange,
  onSelectModule,
  onNewTask,
  onNewEvent,
  onNewNote,
  notes = [],
  onOpenNote,
  tasks = [],
  onOpenTask,
  onOpenSettings,
  onCycleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  const baseItems = useMemo<PaletteItem[]>(() => {
    const moduleItems: PaletteItem[] = HUB_MODULES.map((m) => ({
      id: `mod:${m.id}`,
      label: `Ir para ${m.name}`,
      hint: m.tagline,
      icon: m.icon,
      run: () => onSelectModule(m.id),
    }));

    return [
      ...moduleItems,
      ...(onNewNote
        ? [
            {
              id: 'action:new-note',
              label: 'Nova nota',
              hint: 'Criar nota no Gravitus',
              icon: Plus,
              run: onNewNote,
            },
          ]
        : []),
      {
        id: 'action:new-task',
        label: 'Nova tarefa',
        hint: 'Criar tarefa no Ratio',
        icon: Plus,
        run: onNewTask,
      },
      {
        id: 'action:new-event',
        label: 'Novo evento',
        hint: 'Criar evento no Google Calendar',
        icon: Calendar,
        run: onNewEvent,
      },
      {
        id: 'action:settings',
        label: 'Configurações',
        hint: 'Preferências e integrações',
        icon: Settings,
        run: onOpenSettings,
      },
      {
        id: 'action:theme',
        label: 'Alternar tema',
        hint: 'Claro / Escuro / Sistema',
        icon: Moon,
        run: onCycleTheme,
      },
    ];
  }, [onSelectModule, onNewNote, onNewTask, onNewEvent, onOpenSettings, onCycleTheme]);

  const filtered = useMemo<PaletteItem[]>(() => {
    const q = normalizeText(query.trim());

    const matchedBase = !q
      ? baseItems
      : baseItems.filter(
          (item) =>
            normalizeText(item.label).includes(q) ||
            (item.hint ? normalizeText(item.hint).includes(q) : false),
        );

    const matchedNotes: PaletteItem[] = onOpenNote
      ? (q
          ? notes.filter(
              (n) =>
                normalizeText(n.title || '').includes(q) ||
                normalizeText(n.body || '').includes(q),
            )
          : notes
        )
          .slice(0, q ? 10 : 5)
          .map((n) => ({
            id: `note:${n.id}`,
            label: n.title || 'Sem título',
            hint: 'Nota · Gravitus',
            icon: FileText,
            run: () => onOpenNote(n.id),
          }))
      : [];

    const openTasks = tasks.filter((t) => !t.completed);
    const matchedTasks: PaletteItem[] = onOpenTask
      ? (q
          ? openTasks.filter(
              (t) =>
                normalizeText(t.title || '').includes(q) ||
                normalizeText(t.category || '').includes(q) ||
                (t.labels ?? []).some((lbl) => normalizeText(lbl).includes(q)),
            )
          : openTasks
        )
          .slice(0, q ? 10 : 5)
          .map((t) => ({
            id: `task:${t.id}`,
            label: t.title,
            hint: `Tarefa · Ratio${t.category ? ` · ${t.category}` : ''}`,
            icon: ListChecks,
            run: () => onOpenTask(t),
          }))
      : [];

    return q
      ? [...matchedNotes, ...matchedTasks, ...matchedBase]
      : [...matchedBase, ...matchedNotes, ...matchedTasks];
  }, [baseItems, notes, onOpenNote, tasks, onOpenTask, query]);

  const executeItem = (key: React.Key) => {
    const target = filtered.find((i) => i.id === String(key));
    if (!target) return;
    onOpenChange(false);
    setQuery('');
    target.run();
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) setQuery('');
        onOpenChange(next);
      }}
    >
      <Modal.Backdrop>
        <Modal.Container placement="top">
          <Modal.Dialog className="mt-12 sm:max-w-[540px]">
            <Modal.Header className="pb-2">
              <SearchField
                autoFocus
                aria-label="Buscar módulos ou ações"
                value={query}
                onChange={setQuery}
                className="w-full"
              >
                <SearchField.Group className="w-full">
                  <SearchField.SearchIcon />
                  <SearchField.Input placeholder="Buscar módulos, notas, tarefas ou comandos…" />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
            </Modal.Header>
            <Modal.Body className="max-h-[340px] overflow-y-auto pt-0">
              {filtered.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">
                  Nenhum comando encontrado.
                </p>
              ) : (
                <ListBox
                  aria-label="Comandos disponíveis"
                  selectionMode="single"
                  onAction={executeItem}
                >
                  {filtered.map((item) => {
                    const Icon = item.icon;
                    return (
                      <ListBox.Item
                        key={item.id}
                        id={item.id}
                        textValue={item.label}
                        className="flex items-center justify-between gap-3 rounded-lg px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon size={16} className="shrink-0 text-muted" />
                          <div className="min-w-0">
                            <Label className="block truncate text-sm font-medium text-foreground">
                              {item.label}
                            </Label>
                            {item.hint && (
                              <span className="block truncate text-xs text-muted">
                                {item.hint}
                              </span>
                            )}
                          </div>
                        </div>
                      </ListBox.Item>
                    );
                  })}
                </ListBox>
              )}
            </Modal.Body>
            <Modal.Footer className="flex items-center justify-between border-t border-separator pt-2 text-xs text-muted">
              <span>Use as setas para navegar</span>
              <div className="flex items-center gap-2">
                <Kbd>Enter</Kbd>
                <span>executar</span>
                <Kbd>Esc</Kbd>
                <span>fechar</span>
              </div>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
