import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Button, Checkbox, Dropdown, Input, Label, ScrollShadow } from '@heroui/react';
import {
  ArrowDown,
  ArrowDownAZ,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FileText,
  GripVertical,
  Orbit,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { DerivedNoteState, DerivedOrbit } from '../../lib/gravitus/engineTypes';
import { getSystemColorVar } from '../../lib/gravitus/links';
import { normalizeGravitusText } from '../../lib/gravitus/parser';
import type { GravitusNote, GravitusSystem, GravitusSystemOrbitType } from '../../lib/gravitus/types';
import { cn } from '../../lib/utils';
import {
  getDropPlacement,
  getReorderShiftClass,
  REORDER_DIVIDER_BASE,
  reorderByDrop,
  type DropPlacement,
} from '../../lib/dragReorder';

interface GravitusSidebarProps {
  notes: GravitusNote[];
  trashedNotes: GravitusNote[];
  systems: GravitusSystem[];
  derivedByNote: Record<string, DerivedNoteState>;
  activeNoteId: string | null;
  activeTagFilter: string | null;
  activeOrbitFilter: DerivedOrbit | null;
  onSelectNote: (id: string) => void;
  onCreateNote: (systemId?: string, presetTitle?: string, isSun?: boolean, hostSunId?: string) => void;
  onCreateSystem: (name: string, colorIndex: number, orbitType: GravitusSystemOrbitType) => void;
  onUpdateSystem: (id: string, name: string, colorIndex: number, orbitType: GravitusSystemOrbitType) => void;
  onDeleteSystem: (id: string) => void;
  onReorderSystems?: (nextSystems: GravitusSystem[]) => void;
  noteSortOrders?: Record<string, number | undefined>;
  onReorderNotes?: (orderedIds: string[]) => void;
  onRenameNote?: (noteId: string, nextTitle: string) => void;
  onToggleSun?: (noteId: string) => void;
  onAssignHostSun?: (noteId: string, sunId: string) => void;
  onDeleteNote?: (noteId: string) => void;
  onMoveNote?: (noteId: string, targetSystemId: string) => void;
  onRestoreNote: (id: string) => void;
  onPermanentDeleteNotes?: (ids: string[]) => void;
  onSetTagFilter: (tag: string | null) => void;
  onSetOrbitFilter: (orbit: DerivedOrbit | null) => void;
  onAddSeedGuide?: () => void;
  hasSeedGuide: boolean;
}


export function GravitusSidebar({
  notes,
  trashedNotes,
  systems,
  derivedByNote,
  activeNoteId,
  activeTagFilter,
  activeOrbitFilter,
  onSelectNote,
  onCreateNote,
  onCreateSystem,
  onUpdateSystem,
  onDeleteSystem,
  onReorderSystems,
  noteSortOrders,
  onReorderNotes,
  onRenameNote,
  onToggleSun,
  onAssignHostSun,
  onDeleteNote,
  onMoveNote,
  onRestoreNote,
  onPermanentDeleteNotes,
  onSetTagFilter,
  onSetOrbitFilter,
  onAddSeedGuide,
  hasSeedGuide,
}: GravitusSidebarProps) {
  const [query, setQuery] = useState('');
  const [showTrash, setShowTrash] = useState(false);
  const [selectedTrashIds, setSelectedTrashIds] = useState<Set<string>>(() => new Set());

  const validSelectedTrashIds = useMemo(
    () => trashedNotes.filter((n) => selectedTrashIds.has(n.id)).map((n) => n.id),
    [trashedNotes, selectedTrashIds],
  );
  const allTrashSelected =
    trashedNotes.length > 0 && validSelectedTrashIds.length === trashedNotes.length;
  const someTrashSelected = validSelectedTrashIds.length > 0 && !allTrashSelected;

  const toggleTrashItem = (id: string) => {
    setSelectedTrashIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllTrash = () => {
    if (allTrashSelected) {
      setSelectedTrashIds(new Set());
    } else {
      setSelectedTrashIds(new Set(trashedNotes.map((n) => n.id)));
    }
  };
  const [collapsedSystems, setCollapsedSystems] = useState<Record<string, boolean>>({});
  const [collapsedSuns, setCollapsedSuns] = useState<Record<string, boolean>>({});
  const toggleSunCollapse = (sunId: string) =>
    setCollapsedSuns((prev) => ({ ...prev, [sunId]: !prev[sunId] }));
  const [systemForm, setSystemForm] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    name: string;
    colorIndex: number;
    orbitType: GravitusSystemOrbitType;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<
    | { kind: 'note'; id: string; x: number; y: number }
    | { kind: 'system'; id: string; x: number; y: number }
    | null
  >(null);
  const [renamingNoteId, setRenamingNoteId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [sortAlpha, setSortAlpha] = useState(false);
  const [draggingSysId, setDraggingSysId] = useState<string | null>(null);
  const [dragOverSys, setDragOverSys] = useState<{ id: string; placement: DropPlacement } | null>(null);
  const [draggingNote, setDraggingNote] = useState<{ id: string; scopeKey: string } | null>(null);
  const [dragOverNote, setDragOverNote] = useState<{ id: string; scopeKey: string; placement: DropPlacement } | null>(null);

  const sortNoteGroup = (list: GravitusNote[]) => {
    if (sortAlpha) {
      return [...list].sort((a, b) =>
        (a.title || '').localeCompare(b.title || '', 'pt-BR', { sensitivity: 'base' }),
      );
    }
    return [...list].sort((a, b) => {
      const oa = noteSortOrders?.[a.id] ?? Number.MAX_SAFE_INTEGER;
      const ob = noteSortOrders?.[b.id] ?? Number.MAX_SAFE_INTEGER;
      return oa - ob;
    });
  };

  const handleDropNote = (
    targetId: string,
    scopeKey: string,
    groupList: GravitusNote[],
    placement: DropPlacement,
  ) => {
    if (
      !draggingNote ||
      draggingNote.scopeKey !== scopeKey ||
      draggingNote.id === targetId ||
      !onReorderNotes
    ) {
      setDraggingNote(null);
      setDragOverNote(null);
      return;
    }
    setSortAlpha(false);
    const fromIdx = groupList.findIndex((n) => n.id === draggingNote.id);
    const toIdx = groupList.findIndex((n) => n.id === targetId);
    const next = reorderByDrop(groupList, fromIdx, toIdx, placement);
    if (next !== groupList) {
      onReorderNotes(next.map((n) => n.id));
    }
    setDraggingNote(null);
    setDragOverNote(null);
  };

  const orderedSystems = useMemo(() => {
    if (!sortAlpha) return systems;
    return [...systems].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
    );
  }, [systems, sortAlpha]);

  const moveSystemByDelta = (sysId: string, delta: -1 | 1) => {
    if (!onReorderSystems) return;
    setSortAlpha(false);
    const list = [...orderedSystems];
    const idx = list.findIndex((s) => s.id === sysId);
    const targetIdx = idx + delta;
    if (idx === -1 || targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(targetIdx, 0, moved);
    onReorderSystems(list);
  };

  const handleDropSystem = (targetSysId: string, placement: DropPlacement) => {
    if (!draggingSysId || draggingSysId === targetSysId || !onReorderSystems) {
      setDraggingSysId(null);
      setDragOverSys(null);
      return;
    }
    setSortAlpha(false);
    const fromIdx = orderedSystems.findIndex((s) => s.id === draggingSysId);
    const toIdx = orderedSystems.findIndex((s) => s.id === targetSysId);
    const next = reorderByDrop(orderedSystems, fromIdx, toIdx, placement);
    if (next !== orderedSystems) {
      onReorderSystems(next);
    }
    setDraggingSysId(null);
    setDragOverSys(null);
  };

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const filteredNotes = useMemo(() => {
    const q = normalizeGravitusText(query);
    return notes.filter((n) => {
      if (activeTagFilter && !n.tags.includes(activeTagFilter)) return false;
      if (activeOrbitFilter !== null && derivedByNote[n.id]?.orbit !== activeOrbitFilter) {
        return false;
      }
      if (!q) return true;
      return (
        normalizeGravitusText(n.title).includes(q) ||
        normalizeGravitusText(n.body).includes(q) ||
        n.tags.some((t) => normalizeGravitusText(t).includes(q))
      );
    });
  }, [notes, query, activeTagFilter, activeOrbitFilter, derivedByNote]);

  const toggleSystem = (sysId: string) =>
    setCollapsedSystems((prev) => ({ ...prev, [sysId]: !prev[sysId] }));

  return (
    <aside
      aria-label="Navegação de sistemas e notas"
      className="flex h-full flex-col gap-3 rounded-xl bg-surface p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-semibold text-foreground">Sistemas</span>
          <button
            type="button"
            onClick={() => setSortAlpha((v) => !v)}
            aria-pressed={sortAlpha}
            aria-label={sortAlpha ? 'Usar ordem personalizada' : 'Ordenar alfabeticamente (A–Z)'}
            title={sortAlpha ? 'Ordem alfabética ativa (clique para ordem manual)' : 'Ordenar sistemas (A–Z)'}
            className={cn(
              'rounded p-1 transition-colors',
              sortAlpha
                ? 'bg-accent/20 text-accent'
                : 'text-muted hover:bg-surface-secondary hover:text-foreground',
            )}
          >
            <ArrowDownAZ size={14} />
          </button>
        </div>
        <Dropdown>
          <Button
            isIconOnly
            size="sm"
            variant="primary"
            className="h-8 w-8 rounded-lg"
            aria-label="Criar"
          >
            <Plus size={15} />
          </Button>
          <Dropdown.Popover placement="bottom end">
            <Dropdown.Menu
              aria-label="Criar no Gravitus"
              onAction={(key) => {
                const currentSystem = activeNoteId
                  ? notes.find((n) => n.id === activeNoteId)?.system
                  : undefined;
                if (key === 'note') {
                  onCreateNote(currentSystem);
                } else if (key === 'sun') {
                  onCreateNote(currentSystem, 'Novo Sol', true);
                } else if (key === 'system') {
                  setSystemForm({
                    mode: 'create',
                    name: '',
                    colorIndex: systems.length % 8,
                    orbitType: 'S',
                  });
                }
              }}
            >
              <Dropdown.Item id="note" textValue="Nova nota">
                <FileText size={15} className="shrink-0 text-muted" />
                <Label>Nova nota</Label>
              </Dropdown.Item>
              <Dropdown.Item id="sun" textValue="Novo Sol">
                <Sun size={15} className="shrink-0 text-accent" />
                <Label>Novo Sol</Label>
              </Dropdown.Item>
              <Dropdown.Item id="system" textValue="Novo sistema">
                <Orbit size={15} className="shrink-0 text-muted" />
                <Label>Novo sistema</Label>
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </div>

      {systemForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = systemForm.name.trim();
            if (!clean) return;
            if (systemForm.mode === 'create') {
              onCreateSystem(clean, systemForm.colorIndex, systemForm.orbitType);
            } else if (systemForm.id) {
              onUpdateSystem(systemForm.id, clean, systemForm.colorIndex, systemForm.orbitType);
            }
            setSystemForm(null);
          }}
          className="space-y-2 rounded-xl bg-surface-secondary p-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              {systemForm.mode === 'create' ? 'Novo sistema' : 'Editar sistema'}
            </span>
            <button
              type="button"
              onClick={() => setSystemForm(null)}
              aria-label="Fechar formulário de sistema"
              className="text-muted hover:text-foreground"
            >
              <X size={13} />
            </button>
          </div>
          <Input
            autoFocus
            placeholder="Ex.: Trabalho, Estudos, Saúde…"
            value={systemForm.name}
            onChange={(e) => setSystemForm((f) => (f ? { ...f, name: e.target.value } : null))}
            className="h-8 w-full rounded-lg border border-field-border bg-field px-2 text-xs"
          />
          <div className="grid grid-cols-2 gap-1.5">
            {([
              ['S', 'Separados', 'Cada Sol tem suas notas'],
              ['P', 'Unidos', 'Notas orbitam juntos'],
            ] as Array<[GravitusSystemOrbitType, string, string]>).map(([t, label, hint]) => (
              <button
                key={t}
                type="button"
                onClick={() => setSystemForm((f) => (f ? { ...f, orbitType: t } : null))}
                className={cn(
                  'flex flex-col items-start rounded-lg px-2.5 py-1.5 text-left transition-colors',
                  systemForm.orbitType === t
                    ? 'bg-accent text-accent-foreground'
                    : 'bg-surface text-muted hover:text-foreground',
                )}
              >
                <span className="text-xs font-semibold">{label}</span>
                <span
                  className={cn(
                    'text-[10px] leading-tight',
                    systemForm.orbitType === t ? 'text-accent-foreground/80' : 'text-muted',
                  )}
                >
                  {hint}
                </span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {Array.from({ length: 8 }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Cor ${idx + 1}`}
                  style={{ '--c': getSystemColorVar(idx) } as CSSProperties}
                  onClick={() => setSystemForm((f) => (f ? { ...f, colorIndex: idx } : null))}
                  className={cn(
                    'size-4 rounded-full bg-(--c)',
                    systemForm.colorIndex === idx && 'ring-2 ring-foreground ring-offset-1 ring-offset-surface-secondary',
                  )}
                />
              ))}
            </div>
            <Button type="submit" size="sm" variant="primary" className="h-7 rounded-lg px-2.5 text-xs">
              Salvar
            </Button>
          </div>
        </form>
      )}

      <div className="relative flex items-center">
        <Search size={14} className="pointer-events-none absolute left-2.5 text-muted" />
        <input
          type="search"
          aria-label="Buscar notas"
          id="gravitus-notes-search"
          name="gravitus-notes-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar notas…"
          className="h-9 w-full rounded-lg border border-field-border bg-field pl-8 pr-7 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent"
        />
        {query && (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={() => setQuery('')}
            className="absolute right-2 text-muted hover:text-foreground"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {/* Orbit quick filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        {([0, 1, 2, 3] as DerivedOrbit[]).map((orb) => {
          const selected = activeOrbitFilter === orb;
          return (
            <button
              key={orb}
              type="button"
              onClick={() => onSetOrbitFilter(selected ? null : orb)}
              className={cn(
                'h-6 rounded-full px-2 text-xs font-medium transition-colors',
                selected
                  ? 'bg-accent text-accent-foreground'
                  : 'bg-surface-secondary text-muted hover:text-foreground',
              )}
            >
              {orb === 0 ? 'Sol' : `Órb. ${orb}`}
            </button>
          );
        })}
        {activeTagFilter && (
          <button
            type="button"
            onClick={() => onSetTagFilter(null)}
            className="inline-flex h-6 items-center gap-1 rounded-full bg-surface-tertiary px-2 text-xs font-medium text-foreground ring-1 ring-accent"
          >
            <span>#{activeTagFilter}</span>
            <X size={11} />
          </button>
        )}
      </div>

      <ScrollShadow className="min-h-0 flex-1 overflow-y-auto pr-1">
        {showTrash ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted">Lixeira (30 dias)</p>
              {trashedNotes.length > 0 && onPermanentDeleteNotes && (
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => onPermanentDeleteNotes(trashedNotes.map((n) => n.id))}
                  className="h-7 shrink-0 rounded-lg px-2 text-xs text-danger hover:bg-danger/10"
                >
                  Limpar tudo
                </Button>
              )}
            </div>

            {trashedNotes.length > 0 && onPermanentDeleteNotes && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-surface-secondary px-2 py-1.5">
                <Checkbox
                  aria-label="Selecionar todas as notas da lixeira"
                  isSelected={allTrashSelected}
                  isIndeterminate={someTrashSelected}
                  onChange={toggleAllTrash}
                >
                  <span className="text-xs text-foreground">
                    {validSelectedTrashIds.length > 0
                      ? `${validSelectedTrashIds.length} selecionada(s)`
                      : 'Selecionar tudo'}
                  </span>
                </Checkbox>
                {validSelectedTrashIds.length > 0 && (
                  <Button
                    size="sm"
                    variant="danger"
                    onPress={() => onPermanentDeleteNotes(validSelectedTrashIds)}
                    className="h-6 shrink-0 rounded-md px-2 text-xs"
                  >
                    Limpar ({validSelectedTrashIds.length})
                  </Button>
                )}
              </div>
            )}

            {trashedNotes.length === 0 ? (
              <p className="py-3 text-xs text-muted">Nenhuma nota na lixeira.</p>
            ) : (
              <ul className="divide-y divide-separator">
                {trashedNotes.map((n) => {
                  const isSelected = selectedTrashIds.has(n.id);
                  return (
                    <li key={n.id} className="flex items-center justify-between gap-1.5 py-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        {onPermanentDeleteNotes && (
                          <Checkbox
                            aria-label={`Selecionar ${n.title || 'Sem título'}`}
                            isSelected={isSelected}
                            onChange={() => toggleTrashItem(n.id)}
                          />
                        )}
                        <span className="truncate text-xs text-muted">
                          {n.title || 'Sem título'}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <Button
                          isIconOnly
                          size="sm"
                          variant="ghost"
                          aria-label={`Restaurar ${n.title || 'Sem título'}`}
                          onPress={() => onRestoreNote(n.id)}
                          className="h-7 w-7 rounded-lg text-muted hover:text-foreground"
                        >
                          <RotateCcw size={13} />
                        </Button>
                        {onPermanentDeleteNotes && (
                          <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            aria-label={`Excluir ${n.title || 'Sem título'} permanentemente`}
                            onPress={() => onPermanentDeleteNotes([n.id])}
                            className="h-7 w-7 rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                          >
                            <Trash2 size={13} />
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {orderedSystems.map((sys) => {
              const sysNotes = filteredNotes.filter((n) => n.system === sys.id);
              if (sysNotes.length === 0 && (query || activeTagFilter || activeOrbitFilter !== null)) {
                return null;
              }
              const isCollapsed = Boolean(collapsedSystems[sys.id]);
              const sysColor = getSystemColorVar(sys.colorIndex);

              const sysIdx = orderedSystems.findIndex((s) => s.id === sys.id);
              const dragSysFromIdx = draggingSysId
                ? orderedSystems.findIndex((s) => s.id === draggingSysId)
                : -1;
              const dragSysTargetIdx = dragOverSys
                ? orderedSystems.findIndex((s) => s.id === dragOverSys.id)
                : -1;
              const sysShiftClass =
                draggingSysId && dragOverSys
                  ? getReorderShiftClass(sysIdx, dragSysFromIdx, dragSysTargetIdx, dragOverSys.placement)
                  : '';
              const showSysDividerBefore = dragOverSys?.id === sys.id && dragOverSys.placement === 'before';
              const showSysDividerAfter = dragOverSys?.id === sys.id && dragOverSys.placement === 'after';

              return (
                <div
                  key={sys.id}
                  style={{ '--sys': sysColor } as CSSProperties}
                  className={cn(
                    'relative space-y-1 transition-transform duration-150 ease-out',
                    sysShiftClass,
                  )}
                >
                  {showSysDividerBefore && (
                    <div className={cn(REORDER_DIVIDER_BASE, '-top-1')} aria-hidden="true">
                      <span className="absolute -left-0.5 -top-0.5 size-1.5 rounded-full bg-accent" />
                    </div>
                  )}
                  <div
                    draggable={Boolean(onReorderSystems)}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      setDraggingSysId(sys.id);
                    }}
                    onDragOver={(e) => {
                      if (!draggingSysId || draggingSysId === sys.id) return;
                      e.preventDefault();
                      const placement = getDropPlacement(e.clientY, e.currentTarget.getBoundingClientRect());
                      if (dragOverSys?.id !== sys.id || dragOverSys.placement !== placement) {
                        setDragOverSys({ id: sys.id, placement });
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const placement =
                        dragOverSys?.id === sys.id
                          ? dragOverSys.placement
                          : getDropPlacement(e.clientY, e.currentTarget.getBoundingClientRect());
                      handleDropSystem(sys.id, placement);
                    }}
                    onDragEnd={() => {
                      setDraggingSysId(null);
                      setDragOverSys(null);
                    }}
                    className={cn(
                      'group flex min-h-[34px] w-full items-center justify-between gap-1 rounded-lg px-1.5 py-1 transition-all duration-150 hover:bg-surface-secondary',
                      draggingSysId === sys.id && 'scale-[0.98] opacity-45',
                    )}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        kind: 'system',
                        id: sys.id,
                        x: Math.min(e.clientX, window.innerWidth - 200),
                        y: Math.min(e.clientY, window.innerHeight - 240),
                      });
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSystem(sys.id)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      {onReorderSystems && (
                        <GripVertical
                          size={12}
                          className="shrink-0 cursor-grab text-muted/60 opacity-0 group-hover:opacity-100"
                        />
                      )}
                      {isCollapsed ? (
                        <ChevronRight size={14} className="shrink-0 text-muted" />
                      ) : (
                        <ChevronDown size={14} className="shrink-0 text-muted" />
                      )}
                      <span className="size-2.5 shrink-0 rounded-full bg-(--sys)" />
                      <span className="truncate text-xs font-semibold text-foreground">
                        {sys.name}
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <div className="hidden items-center gap-0.5 group-hover:flex">
                        <button
                          type="button"
                          aria-label={`Adicionar novo Sol em ${sys.name}`}
                          title="Adicionar novo Sol"
                          onClick={() => onCreateNote(sys.id, 'Novo Sol', true)}
                          className="relative flex size-5 items-center justify-center rounded text-muted hover:text-accent"
                        >
                          <Sun size={13} />
                          <Plus
                            size={8}
                            strokeWidth={3}
                            className="absolute -right-0.5 -bottom-0.5 rounded-full bg-surface text-accent"
                          />
                        </button>
                        <button
                          type="button"
                          aria-label={`Editar ${sys.name}`}
                          title="Editar sistema"
                          onClick={() =>
                            setSystemForm({
                              mode: 'edit',
                              id: sys.id,
                              name: sys.name,
                              colorIndex: sys.colorIndex,
                              orbitType: sys.orbitType ?? 'S',
                            })
                          }
                          className="rounded p-1 text-muted hover:text-foreground"
                        >
                          <Pencil size={12} />
                        </button>
                        {systems.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Excluir ${sys.name}`}
                            title={
                              sysNotes.length > 0
                                ? 'Excluir sistema (notas serão movidas para outro sistema)'
                                : 'Excluir sistema vazio'
                            }
                            onClick={() => onDeleteSystem(sys.id)}
                            className="rounded p-1 text-muted hover:text-danger"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                      <span className="pl-1 text-xs text-muted tabular-nums group-hover:hidden">
                        {sysNotes.length}
                      </span>
                    </div>
                  </div>

                  {!isCollapsed && (() => {
                    const sysSuns = sysNotes.filter(
                      (n) => Boolean(n.isSun) || (derivedByNote[n.id]?.orbit ?? 3) === 0,
                    );
                    const sysPlanets = sysNotes.filter(
                      (n) => !n.isSun && (derivedByNote[n.id]?.orbit ?? 3) !== 0,
                    );

                    const renderNoteRow = (
                      n: GravitusNote,
                      isSunRow = false,
                      sunChildCount = 0,
                      isSunCollapsed = false,
                      dragScopeKey?: string,
                      dragGroupList?: GravitusNote[],
                    ) => {
                      const isActive = n.id === activeNoteId;
                      const orb = derivedByNote[n.id]?.orbit ?? 3;
                      const canDrag = Boolean(
                        onReorderNotes && dragScopeKey && dragGroupList && dragGroupList.length > 1,
                      );
                      const isDraggingThis =
                        Boolean(draggingNote && draggingNote.id === n.id && draggingNote.scopeKey === dragScopeKey);
                      if (renamingNoteId === n.id) {
                        return (
                          <li key={n.id}>
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const next = renameDraft.trim();
                                if (next && onRenameNote) onRenameNote(n.id, next);
                                setRenamingNoteId(null);
                              }}
                              className="px-1 py-0.5"
                            >
                              <input
                                autoFocus
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onBlur={() => setRenamingNoteId(null)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') setRenamingNoteId(null);
                                }}
                                className="h-8 w-full rounded-lg border border-field-border bg-field px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
                              />
                            </form>
                          </li>
                        );
                      }
                      const itemIdx = dragGroupList ? dragGroupList.findIndex((item) => item.id === n.id) : -1;
                      const fromIdx =
                        draggingNote && dragGroupList && draggingNote.scopeKey === dragScopeKey
                          ? dragGroupList.findIndex((item) => item.id === draggingNote.id)
                          : -1;
                      const targetIdx =
                        dragOverNote && dragGroupList && dragOverNote.scopeKey === dragScopeKey
                          ? dragGroupList.findIndex((item) => item.id === dragOverNote.id)
                          : -1;
                      const shiftClass =
                        dragOverNote && dragOverNote.scopeKey === dragScopeKey
                          ? getReorderShiftClass(itemIdx, fromIdx, targetIdx, dragOverNote.placement)
                          : '';
                      const showDividerBefore =
                        Boolean(dragScopeKey) &&
                        dragOverNote?.scopeKey === dragScopeKey &&
                        dragOverNote?.id === n.id &&
                        dragOverNote?.placement === 'before';
                      const showDividerAfter =
                        Boolean(dragScopeKey) &&
                        dragOverNote?.scopeKey === dragScopeKey &&
                        dragOverNote?.id === n.id &&
                        dragOverNote?.placement === 'after';

                      return (
                        <li
                          key={n.id}
                          className={cn('relative transition-transform duration-150 ease-out', shiftClass)}
                        >
                          {showDividerBefore && (
                            <div className={cn(REORDER_DIVIDER_BASE, '-top-0.5')} aria-hidden="true">
                              <span className="absolute -left-0.5 -top-0.5 size-1.5 rounded-full bg-accent" />
                            </div>
                          )}
                          <div
                            draggable={canDrag}
                            onDragStart={(e) => {
                              if (!canDrag || !dragScopeKey) return;
                              e.stopPropagation();
                              e.dataTransfer.effectAllowed = 'move';
                              setDraggingNote({ id: n.id, scopeKey: dragScopeKey });
                            }}
                            onDragOver={(e) => {
                              if (
                                !canDrag ||
                                !dragScopeKey ||
                                !draggingNote ||
                                draggingNote.scopeKey !== dragScopeKey ||
                                draggingNote.id === n.id
                              ) {
                                return;
                              }
                              e.preventDefault();
                              e.stopPropagation();
                              const placement = getDropPlacement(e.clientY, e.currentTarget.getBoundingClientRect());
                              if (
                                dragOverNote?.id !== n.id ||
                                dragOverNote.scopeKey !== dragScopeKey ||
                                dragOverNote.placement !== placement
                              ) {
                                setDragOverNote({ id: n.id, scopeKey: dragScopeKey, placement });
                              }
                            }}
                            onDrop={(e) => {
                              if (!canDrag || !dragScopeKey || !dragGroupList) return;
                              e.preventDefault();
                              e.stopPropagation();
                              const placement =
                                dragOverNote?.scopeKey === dragScopeKey && dragOverNote.id === n.id
                                  ? dragOverNote.placement
                                  : getDropPlacement(e.clientY, e.currentTarget.getBoundingClientRect());
                              handleDropNote(n.id, dragScopeKey, dragGroupList, placement);
                            }}
                            onDragEnd={() => {
                              setDraggingNote(null);
                              setDragOverNote(null);
                            }}
                            className={cn(
                              'group flex min-h-[32px] w-full items-center justify-between gap-1 rounded-lg px-2 py-1 text-xs transition-all duration-150',
                              isActive
                                ? 'bg-surface-secondary font-semibold text-foreground'
                                : isSunRow
                                  ? 'font-medium text-foreground hover:bg-surface-secondary/70'
                                  : 'font-normal text-foreground/75 hover:bg-surface-secondary/60 hover:text-foreground',
                              isDraggingThis && 'scale-[0.98] opacity-45',
                            )}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setContextMenu({
                                kind: 'note',
                                id: n.id,
                                x: Math.min(e.clientX, window.innerWidth - 210),
                                y: Math.min(e.clientY, window.innerHeight - 260),
                              });
                            }}
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-1">
                              {canDrag && (
                                <GripVertical
                                  size={11}
                                  className="shrink-0 cursor-grab text-muted/60 opacity-0 group-hover:opacity-100"
                                />
                              )}
                              {isSunRow && sunChildCount > 0 && (
                                <button
                                  type="button"
                                  aria-label={isSunCollapsed ? `Expandir notas de ${n.title}` : `Recolher notas de ${n.title}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleSunCollapse(n.id);
                                  }}
                                  className="shrink-0 rounded p-0.5 text-muted hover:text-foreground"
                                >
                                  {isSunCollapsed ? (
                                    <ChevronRight size={13} />
                                  ) : (
                                    <ChevronDown size={13} />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectNote(n.id)}
                                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                              >
                                {isSunRow && <Sun size={13} className="shrink-0 text-accent" />}
                                <span className="truncate">{n.title || 'Sem título'}</span>
                              </button>
                            </div>
                            {isSunRow ? (
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={`Nova nota em ${n.title}`}
                                  title="Nova nota neste Sol"
                                  onClick={() => onCreateNote(sys.id, 'Nova nota', false, n.id)}
                                  className="shrink-0 rounded p-0.5 text-muted opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                                >
                                  <Plus size={12} />
                                </button>
                                {isSunCollapsed && sunChildCount > 0 && (
                                  <span className="text-[11px] text-muted tabular-nums">
                                    {sunChildCount}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="shrink-0 text-[10px] text-muted tabular-nums">
                                Órb. {orb}
                              </span>
                            )}
                          </div>
                          {showDividerAfter && (
                            <div className={cn(REORDER_DIVIDER_BASE, '-bottom-0.5')} aria-hidden="true">
                              <span className="absolute -left-0.5 -top-0.5 size-1.5 rounded-full bg-accent" />
                            </div>
                          )}
                        </li>
                      );
                    };

                    const orderedSuns = sortNoteGroup(sysSuns);
                    const unassigned = sortNoteGroup(
                      sysPlanets.filter(
                        (p) => !p.hostSunId || !sysSuns.some((s) => s.id === p.hostSunId),
                      ),
                    );
                    const nestUnassignedUnderSingleSun = orderedSuns.length === 1;
                    const sunScopeKey = `sun:${sys.id}`;
                    const unassignedScopeKey = `unassigned:${sys.id}`;

                    return (
                      <div className="ml-2.5 space-y-1 border-l border-separator/70 pl-2.5">
                        {orderedSuns.map((sunNote) => {
                          const explicitChildren = sysPlanets.filter((p) => p.hostSunId === sunNote.id);
                          const children = sortNoteGroup(
                            nestUnassignedUnderSingleSun
                              ? [...explicitChildren, ...unassigned]
                              : explicitChildren,
                          );
                          const orbitScopeKey = `orbit:${sys.id}:${sunNote.id}`;
                          const isSunCollapsed = Boolean(collapsedSuns[sunNote.id]);
                          return (
                            <div key={sunNote.id} className="space-y-0.5">
                              <ul className="space-y-0.5">
                                {renderNoteRow(
                                  sunNote,
                                  true,
                                  children.length,
                                  isSunCollapsed,
                                  sunScopeKey,
                                  orderedSuns,
                                )}
                              </ul>
                              {!isSunCollapsed && children.length > 0 && (
                                <ul className="ml-3 space-y-0.5 border-l border-separator pl-2.5">
                                  {children.map((child) =>
                                    renderNoteRow(child, false, 0, false, orbitScopeKey, children),
                                  )}
                                </ul>
                              )}
                            </div>
                          );
                        })}

                        {!nestUnassignedUnderSingleSun && unassigned.length > 0 && (
                          <div className="space-y-0.5 pt-0.5">
                            {orderedSuns.length > 1 && (
                              <p className="px-2 pt-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                                Sem Sol definido
                              </p>
                            )}
                            <ul className="ml-1 space-y-0.5 border-l border-separator/70 pl-2.5">
                              {unassigned.map((p) =>
                                renderNoteRow(p, false, 0, false, unassignedScopeKey, unassigned),
                              )}
                            </ul>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {showSysDividerAfter && (
                    <div className={cn(REORDER_DIVIDER_BASE, '-bottom-1')} aria-hidden="true">
                      <span className="absolute -left-0.5 -top-0.5 size-1.5 rounded-full bg-accent" />
                    </div>
                  )}
                </div>
              );
            })}

            {(() => {
              const systemIds = new Set(systems.map((s) => s.id));
              const orphanNotes = sortNoteGroup(
                filteredNotes.filter((n) => !systemIds.has(n.system)),
              );
              if (orphanNotes.length === 0) return null;
              return (
                <div className="space-y-1 border-t border-separator pt-2">
                  <div className="flex items-center justify-between px-1.5 py-1">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                      <span className="size-2.5 shrink-0 rounded-full bg-muted/50" />
                      <span>Sem sistema</span>
                    </span>
                    <span className="text-[11px] tabular-nums text-muted">
                      {orphanNotes.length}
                    </span>
                  </div>
                  <ul className="ml-2.5 space-y-0.5 border-l border-separator/70 pl-2.5">
                    {orphanNotes.map((n) => {
                      const isActive = n.id === activeNoteId;
                      const isSun = Boolean(n.isSun) || (derivedByNote[n.id]?.orbit ?? 3) === 0;
                      const orb = derivedByNote[n.id]?.orbit ?? 3;
                      return (
                        <li key={n.id}>
                          <div
                            className={cn(
                              'group flex min-h-[32px] w-full items-center justify-between gap-1 rounded-lg px-2 py-1 text-xs transition-colors',
                              isActive
                                ? 'bg-surface-secondary font-semibold text-foreground'
                                : 'font-normal text-foreground/80 hover:bg-surface-secondary/60 hover:text-foreground',
                            )}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setContextMenu({
                                kind: 'note',
                                id: n.id,
                                x: Math.min(e.clientX, window.innerWidth - 210),
                                y: Math.min(e.clientY, window.innerHeight - 260),
                              });
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectNote(n.id)}
                              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                            >
                              {isSun && <Sun size={13} className="shrink-0 text-accent" />}
                              <span className="truncate">{n.title || 'Sem título'}</span>
                            </button>
                            {!isSun && (
                              <span className="shrink-0 text-[10px] text-muted tabular-nums">
                                Órb. {orb}
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })()}

            {filteredNotes.length === 0 && (
              <p className="py-4 text-center text-xs text-muted">
                Nenhuma nota encontrada com estes filtros.
              </p>
            )}
          </div>
        )}
      </ScrollShadow>

      <div className="flex flex-col gap-1 border-t border-separator pt-2">
        {!hasSeedGuide && onAddSeedGuide && (
          <Button
            size="sm"
            variant="ghost"
            onPress={onAddSeedGuide}
            className="h-8 justify-start rounded-lg px-2 text-xs text-accent"
          >
            Adicionar guia Teoria Gravitus
          </Button>
        )}
        <button
          type="button"
          onClick={() =>
            setShowTrash((v) => {
              if (v) setSelectedTrashIds(new Set());
              return !v;
            })
          }
          className={cn(
            'flex h-8 items-center justify-between rounded-lg px-2 text-xs transition-colors',
            showTrash
              ? 'bg-surface-secondary font-medium text-foreground'
              : 'text-muted hover:bg-surface-secondary hover:text-foreground',
          )}
        >
          <span className="flex items-center gap-1.5">
            <Trash2 size={13} />
            <span>Lixeira</span>
          </span>
          <span className="tabular-nums">{trashedNotes.length}</span>
        </button>
      </div>

      {/* Right-click context menu */}
      {contextMenu && (
        <div
          role="menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-48 rounded-xl bg-overlay p-1.5 text-xs shadow-xl"
        >
          {contextMenu.kind === 'system' ? (
            (() => {
              const sys = systems.find((s) => s.id === contextMenu.id);
              if (!sys) return null;
              return (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onCreateNote(sys.id, 'Novo Sol', true);
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-secondary"
                  >
                    <Sun size={13} className="text-accent" /> Novo Sol
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onCreateNote(sys.id);
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-secondary"
                  >
                    <Plus size={13} /> Nova nota
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSystemForm({
                        mode: 'edit',
                        id: sys.id,
                        name: sys.name,
                        colorIndex: sys.colorIndex,
                        orbitType: sys.orbitType ?? 'S',
                      });
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-secondary"
                  >
                    <Pencil size={13} /> Editar sistema
                  </button>
                  {onReorderSystems && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          moveSystemByDelta(sys.id, -1);
                          setContextMenu(null);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-secondary"
                      >
                        <ArrowUp size={13} /> Mover para cima
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          moveSystemByDelta(sys.id, 1);
                          setContextMenu(null);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-secondary"
                      >
                        <ArrowDown size={13} /> Mover para baixo
                      </button>
                    </>
                  )}
                  {systems.length > 1 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onDeleteSystem(sys.id);
                        setContextMenu(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-danger hover:bg-surface-secondary"
                    >
                      <Trash2 size={13} /> Excluir sistema
                    </button>
                  )}
                </>
              );
            })()
          ) : (
            (() => {
              const target = notes.find((n) => n.id === contextMenu.id);
              if (!target) return null;
              const isTargetSun = Boolean(
                target.isSun || derivedByNote[target.id]?.orbit === 0,
              );
              const otherSystems = systems.filter((s) => s.id !== target.system);
              return (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRenamingNoteId(target.id);
                      setRenameDraft(target.title);
                      setContextMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-secondary"
                  >
                    <Pencil size={13} /> Editar nome
                  </button>
                  {onToggleSun && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleSun(target.id);
                        setContextMenu(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-secondary"
                    >
                      <Sun size={13} className="text-accent" />
                      {isTargetSun ? 'Transformar em nota' : 'Transformar em Sol'}
                    </button>
                  )}
                  {onAssignHostSun && !isTargetSun && (() => {
                    const sysSuns = notes.filter(
                      (sn) => sn.system === target.system && sn.id !== target.id && Boolean(sn.isSun),
                    );
                    if (sysSuns.length === 0) return null;
                    return (
                      <div className="my-1 border-t border-separator pt-1">
                        <p className="px-2.5 py-1 text-[11px] text-muted">Orbita o Sol…</p>
                        {sysSuns.map((sn) => (
                          <button
                            key={sn.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onAssignHostSun(target.id, sn.id);
                              setContextMenu(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-surface-secondary"
                          >
                            <Sun size={12} className="text-accent" />
                            <span className="truncate">{sn.title}</span>
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                  {onMoveNote && otherSystems.length > 0 && (
                    <div className="my-1 border-t border-separator pt-1">
                      <p className="px-2.5 py-1 text-[11px] text-muted">Mover para…</p>
                      {otherSystems.slice(0, 4).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onMoveNote(target.id, s.id);
                            setContextMenu(null);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-surface-secondary"
                        >
                          <span
                            style={{ '--c': getSystemColorVar(s.colorIndex) } as CSSProperties}
                            className="size-2 rounded-full bg-(--c)"
                          />
                          <span className="truncate">{s.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {onDeleteNote && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onDeleteNote(target.id);
                        setContextMenu(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-danger hover:bg-surface-secondary"
                    >
                      <Trash2 size={13} /> Excluir
                    </button>
                  )}
                </>
              );
            })()
          )}
        </div>
      )}
    </aside>
  );
}
