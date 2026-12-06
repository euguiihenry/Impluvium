import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Filter,
  Inbox,
  Layers,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Table2,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_META,
  TAG_COLORS,
  calculatePriority,
  matchesPriorityFilter,
  sortTasksByPriority,
  type PriorityFilter,
  type PriorityTask,
  type TagColorKey,
  type TaskCategory,
  type TaskLabel,
} from '../../lib/priority';
import { DaySchedule } from '../../components/DaySchedule';

const REFERENCE_ROWS: Array<{
  category: TaskCategory;
  sizeBucket: 'rapida' | 'media' | 'grande';
  label: string;
  base: number;
  adj: string;
  score: number;
}> = [
  { category: 'incidente_solicitacao', sizeBucket: 'rapida', label: 'T1: Incidente / Solicitação (<= 2)', base: 9, adj: '+1', score: 10 },
  { category: 'incidente_solicitacao', sizeBucket: 'media', label: 'T1: Incidente / Solicitação (3 a 5)', base: 9, adj: '0', score: 9 },
  { category: 'incidente_solicitacao', sizeBucket: 'grande', label: 'T1: Incidente / Solicitação (>= 6)', base: 9, adj: '-1', score: 8 },
  { category: 'tarefa_dev', sizeBucket: 'rapida', label: 'T1: Tarefa / Dev (<= 2)', base: 7, adj: '+1', score: 8 },
  { category: 'tarefa_dev', sizeBucket: 'media', label: 'T1: Tarefa / Dev (3 a 5)', base: 7, adj: '0', score: 7 },
  { category: 'tarefa_dev', sizeBucket: 'grande', label: 'T1: Tarefa / Dev (>= 6)', base: 7, adj: '-1', score: 6 },
  { category: 'ocr', sizeBucket: 'rapida', label: 'T1: OCR (<= 2)', base: 5, adj: '+1', score: 6 },
  { category: 'ocr', sizeBucket: 'media', label: 'T1: OCR (3 a 5)', base: 5, adj: '0', score: 5 },
  { category: 'ocr', sizeBucket: 'grande', label: 'T1: OCR (>= 6)', base: 5, adj: '-1', score: 4 },
  { category: 'apex', sizeBucket: 'rapida', label: 'T2: Oracle APEX (<= 2)', base: 2, adj: '+1', score: 3 },
  { category: 'apex', sizeBucket: 'media', label: 'T2: Oracle APEX (3 a 5)', base: 2, adj: '0', score: 2 },
  { category: 'apex', sizeBucket: 'grande', label: 'T2: Oracle APEX (>= 6)', base: 2, adj: '-1', score: 1 },
];

type ActiveNav =
  | { kind: 'view'; id: 'pending' | 't1' | 't2' | 'fixed' | 'schedule' | 'done' | 'all' }
  | { kind: 'filter'; filterId: string }
  | { kind: 'label'; labelName: string };

function getTierClass(score: number | null): string {
  if (score === null) return 'tier-fixed';
  if (score >= 9) return 'tier-critical';
  if (score >= 7) return 'tier-high';
  if (score >= 4) return 'tier-medium';
  return 'tier-low';
}

export interface PriorityModuleProps {
  tasks: PriorityTask[];
  filters: PriorityFilter[];
  labels: TaskLabel[];
  syncingTodoist: boolean;
  integrationsConnected: boolean;
  onBackToHub: () => void;
  onOpenQuickAdd: () => void;
  onOpenSettings: () => void;
  onImportTodoist: () => void;
  onExportIcs: (activeTasks: PriorityTask[]) => void;
  onToggleComplete: (task: PriorityTask) => void;
  onInlineCountChange: (id: string, delta: number) => void;
  onInlineToggleOcr: (id: string) => void;
  onToggleTaskLabel: (taskId: string, labelName: string) => void;
  onPushTaskToTodoist: (task: PriorityTask) => void;
  onScheduleTask: (task: PriorityTask) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: () => void;
  onOpenFilterDialog: (editing: PriorityFilter | null) => void;
  onDeleteFilter: (filterId: string) => void;
  onOpenLabelDialog: (editing: TaskLabel | null) => void;
  onDeleteLabel: (lbl: TaskLabel) => void;
}

export function PriorityModule({
  tasks,
  filters,
  labels,
  syncingTodoist,
  integrationsConnected,
  onBackToHub,
  onOpenQuickAdd,
  onOpenSettings,
  onImportTodoist,
  onExportIcs,
  onToggleComplete,
  onInlineCountChange,
  onInlineToggleOcr,
  onToggleTaskLabel,
  onPushTaskToTodoist,
  onScheduleTask,
  onDeleteTask,
  onClearCompleted,
  onOpenFilterDialog,
  onDeleteFilter,
  onOpenLabelDialog,
  onDeleteLabel,
}: PriorityModuleProps) {
  const [activeNav, setActiveNav] = useState<ActiveNav>({ kind: 'view', id: 'pending' });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showMatrix, setShowMatrix] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [labelPickerTaskId, setLabelPickerTaskId] = useState<string | null>(null);

  const labelColorMap = useMemo(() => {
    const map = new Map<string, TagColorKey>();
    for (const lbl of labels) {
      map.set(lbl.name.toLowerCase(), lbl.color);
    }
    return map;
  }, [labels]);

  const sortedTasks = useMemo(() => sortTasksByPriority(tasks), [tasks]);
  const pendingTasks = useMemo(() => sortedTasks.filter((t) => !t.completed), [sortedTasks]);

  const activeFilterObj =
    activeNav.kind === 'filter'
      ? filters.find((f) => f.id === activeNav.filterId) ?? null
      : null;

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedTasks.filter((t) => {
      if (activeNav.kind === 'view') {
        if (activeNav.id === 'pending' && t.completed) return false;
        if (activeNav.id === 'done' && !t.completed) return false;
        if (
          activeNav.id === 't1' &&
          (t.completed || CATEGORY_META[t.category].workgroup !== 'Trabalho 1')
        ) {
          return false;
        }
        if (
          activeNav.id === 't2' &&
          (t.completed || CATEGORY_META[t.category].workgroup !== 'Trabalho 2')
        ) {
          return false;
        }
        if (activeNav.id === 'fixed' && (t.completed || t.category !== 'rdm_fixo')) {
          return false;
        }
      } else if (activeNav.kind === 'filter') {
        if (!activeFilterObj || t.completed || !matchesPriorityFilter(t, activeFilterObj)) {
          return false;
        }
      } else if (activeNav.kind === 'label') {
        if (
          t.completed ||
          !(t.labels ?? []).some(
            (l) => l.toLowerCase() === activeNav.labelName.toLowerCase()
          )
        ) {
          return false;
        }
      }

      if (q) {
        const hay = `${t.title} ${t.code ?? ''} ${CATEGORY_META[t.category].label} ${(t.labels ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedTasks, activeNav, activeFilterObj, searchQuery]);

  const counts = useMemo(() => {
    const t1 = pendingTasks.filter((t) => CATEGORY_META[t.category].workgroup === 'Trabalho 1').length;
    const t2 = pendingTasks.filter((t) => CATEGORY_META[t.category].workgroup === 'Trabalho 2').length;
    const fixed = pendingTasks.filter((t) => t.category === 'rdm_fixo').length;
    const scheduled = pendingTasks.filter((t) => Boolean(t.scheduledAt)).length;
    const done = tasks.filter((t) => t.completed).length;
    return {
      pending: pendingTasks.length,
      t1,
      t2,
      fixed,
      scheduled,
      done,
    };
  }, [pendingTasks, tasks]);

  const pageHeading = useMemo(() => {
    if (activeNav.kind === 'filter') {
      return {
        title: activeFilterObj?.name ?? 'Filtro',
        subtitle: 'Filtro de prioridade personalizado',
      };
    }
    if (activeNav.kind === 'label') {
      return { title: `@${activeNav.labelName}`, subtitle: 'Tarefas com esta etiqueta' };
    }
    switch (activeNav.id) {
      case 't1':
        return { title: 'Trabalho 1 (P4–P10)', subtitle: 'Incidentes, Solicitações, Dev e OCRs' };
      case 't2':
        return { title: 'Trabalho 2 — Oracle APEX (P1–P3)', subtitle: 'Páginas e apps do Trabalho 2' };
      case 'fixed':
        return { title: 'Horário Fixo (RDM / Reunião)', subtitle: 'Demandas fora da régua 1–10 por horário definido' };
      case 'schedule':
        return { title: 'Agenda Ratio (Tarefas)', subtitle: 'Calendário dedicado apenas às tarefas agendadas do Ratio' };
      case 'done':
        return { title: 'Concluídas', subtitle: 'Histórico de tarefas finalizadas' };
      case 'all':
        return { title: 'Todas as Tarefas', subtitle: 'Visão completa de pendentes e concluídas' };
      default:
        return { title: 'Caixa de Entrada', subtitle: 'Fila ordenada instantaneamente pela escala 1–10' };
    }
  }, [activeNav, activeFilterObj]);

  const selectNav = (nav: ActiveNav) => {
    setActiveNav(nav);
    setSidebarOpen(false);
  };

  return (
    <div className="workspace-layout">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'is-open' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`sidebar ${sidebarOpen ? 'is-open' : ''}`}
        aria-label="Navegação do módulo Ratio"
      >
        <div className="sidebar-brand">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onBackToHub}
            style={{ paddingInline: '0.35rem' }}
          >
            <ArrowLeft size={14} /> Impluvium
          </button>
          <button
            type="button"
            className="icon-btn mobile-menu-btn"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fechar menu"
          >
            <X size={17} />
          </button>
        </div>

        <button
          type="button"
          className="sidebar-add-btn"
          onClick={() => {
            setSidebarOpen(false);
            onOpenQuickAdd();
          }}
        >
          <span className="sidebar-add-left">
            <Plus size={16} />
            Adicionar tarefa
          </span>
          <kbd className="kbd-hint">Q</kbd>
        </button>

        <nav aria-label="Visões">
          <ul className="sidebar-nav-list">
            {(
              [
                { id: 'pending', label: 'Caixa de Entrada', count: counts.pending, icon: Inbox },
                { id: 't1', label: 'Trabalho 1 (4–10)', count: counts.t1, icon: Layers },
                { id: 't2', label: 'Trabalho 2 (1–3)', count: counts.t2, icon: Layers },
                { id: 'fixed', label: 'Horário Fixo (RDM)', count: counts.fixed, icon: Clock },
                { id: 'schedule', label: 'Agenda Ratio', count: counts.scheduled, icon: Calendar },
                { id: 'done', label: 'Concluídas', count: counts.done, icon: CheckCircle2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeNav.kind === 'view' && activeNav.id === item.id;
              return (
                <li key={item.id} className={`sidebar-item-row ${isActive ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    className="sidebar-nav-btn"
                    onClick={() => selectNav({ kind: 'view', id: item.id })}
                  >
                    <span className="sidebar-nav-left">
                      <Icon size={15} />
                      <span className="sidebar-nav-text">{item.label}</span>
                    </span>
                    <span className="sidebar-count">{item.count}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <section aria-label="Filtros de Prioridade">
          <div className="sidebar-section-header">
            <span className="sidebar-section-title">Filtros de Prioridade</span>
            <button
              type="button"
              className="icon-btn"
              title="Criar novo filtro"
              aria-label="Criar novo filtro"
              onClick={() => onOpenFilterDialog(null)}
            >
              <Plus size={15} />
            </button>
          </div>
          <ul className="sidebar-nav-list">
            {filters.map((flt) => {
              const isActive = activeNav.kind === 'filter' && activeNav.filterId === flt.id;
              const matchCount = pendingTasks.filter((t) => matchesPriorityFilter(t, flt)).length;
              return (
                <li key={flt.id} className={`sidebar-item-row ${isActive ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    className="sidebar-nav-btn"
                    onClick={() => selectNav({ kind: 'filter', filterId: flt.id })}
                  >
                    <span className="sidebar-nav-left">
                      <span
                        className="color-dot"
                        style={{ backgroundColor: TAG_COLORS[flt.color]?.dot ?? '#787774' }}
                      />
                      <span className="sidebar-nav-text">{flt.name}</span>
                    </span>
                    <span className="sidebar-count">{matchCount}</span>
                  </button>
                  <div className="sidebar-row-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Editar filtro ${flt.name}`}
                      onClick={() => onOpenFilterDialog(flt)}
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Excluir filtro ${flt.name}`}
                      onClick={() => {
                        onDeleteFilter(flt.id);
                        if (isActive) selectNav({ kind: 'view', id: 'pending' });
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-label="Etiquetas">
          <div className="sidebar-section-header">
            <span className="sidebar-section-title">Etiquetas (Labels)</span>
            <button
              type="button"
              className="icon-btn"
              title="Nova etiqueta"
              aria-label="Nova etiqueta"
              onClick={() => onOpenLabelDialog(null)}
            >
              <Plus size={15} />
            </button>
          </div>
          <ul className="sidebar-nav-list">
            {labels.map((lbl) => {
              const isActive =
                activeNav.kind === 'label' &&
                activeNav.labelName.toLowerCase() === lbl.name.toLowerCase();
              const matchCount = pendingTasks.filter((t) =>
                (t.labels ?? []).some((n) => n.toLowerCase() === lbl.name.toLowerCase())
              ).length;
              return (
                <li key={lbl.id} className={`sidebar-item-row ${isActive ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    className="sidebar-nav-btn"
                    onClick={() => selectNav({ kind: 'label', labelName: lbl.name })}
                  >
                    <span className="sidebar-nav-left">
                      <Tag
                        size={14}
                        style={{ color: TAG_COLORS[lbl.color]?.dot ?? '#787774', flexShrink: 0 }}
                      />
                      <span className="sidebar-nav-text">@{lbl.name}</span>
                    </span>
                    <span className="sidebar-count">{matchCount}</span>
                  </button>
                  <div className="sidebar-row-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Editar etiqueta ${lbl.name}`}
                      onClick={() => onOpenLabelDialog(lbl)}
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Excluir etiqueta ${lbl.name}`}
                      onClick={() => {
                        onDeleteLabel(lbl);
                        if (isActive) selectNav({ kind: 'view', id: 'pending' });
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </aside>

      <div className="main-pane">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-sm mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir barra lateral"
            >
              <Menu size={16} />
            </button>
            <search>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search
                  size={14}
                  style={{ position: 'absolute', left: '0.65rem', color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Buscar tarefas, códigos ou etiquetas"
                  className="text-input"
                  style={{ minHeight: '32px', paddingInlineStart: '1.95rem', width: '230px', fontSize: '0.84rem' }}
                  placeholder="Buscar código, nome ou @..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </search>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className={`btn btn-sm ${showMatrix ? 'btn-primary' : ''}`}
              onClick={() => setShowMatrix((v) => !v)}
            >
              <Table2 size={15} />
              Tabela 1–10
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={onImportTodoist}
              disabled={syncingTodoist}
            >
              <RefreshCw size={14} />
              {syncingTodoist ? 'Sincronizando...' : 'Importar Todoist'}
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onExportIcs(pendingTasks)}
            >
              <Download size={14} />
              .ics
            </button>

            <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
              <span className={`status-dot ${integrationsConnected ? 'connected' : ''}`} />
              <Settings size={14} />
              Integrações
            </button>
          </div>
        </header>

        <main className="page-container">
          <div className="page-header">
            <div>
              <h1 className="page-title">{pageHeading.title}</h1>
              <p className="page-subtitle">{pageHeading.subtitle}</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {counts.done > 0 && activeNav.kind === 'view' && activeNav.id === 'done' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onClearCompleted}
                >
                  Limpar concluídas ({counts.done})
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onOpenQuickAdd}
              >
                <Plus size={15} /> Adicionar tarefa <kbd className="kbd-hint" style={{ marginInlineStart: '0.2rem' }}>Q</kbd>
              </button>
            </div>
          </div>

          {activeNav.kind === 'view' && activeNav.id === 'schedule' ? (
            <DaySchedule
              tasks={tasks}
              onScheduleNewTask={onOpenQuickAdd}
              onSelectTask={onScheduleTask}
            />
          ) : (
          <section aria-label="Lista de tarefas">
            <div className="list-toolbar">
              <span className="hint-text">
                {filteredTasks.length} {filteredTasks.length === 1 ? 'tarefa' : 'tarefas'}
              </span>
              {activeNav.kind === 'filter' && activeFilterObj && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onOpenFilterDialog(activeFilterObj)}
                >
                  <Filter size={13} /> Configurar este filtro
                </button>
              )}
            </div>

            {filteredTasks.length === 0 ? (
              <div className="empty-state">
                <p style={{ margin: '0 0 0.75rem' }}>
                  Nenhuma tarefa nesta visão. Pressione <kbd className="kbd-hint">Q</kbd> ou clique abaixo para adicionar.
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={onOpenQuickAdd}
                >
                  <Plus size={14} /> Adicionar tarefa
                </button>
              </div>
            ) : (
              <ul className="task-list">
                {filteredTasks.map((task) => {
                  const calc = calculatePriority(task.category, task.taskCount);
                  const meta = CATEGORY_META[task.category];
                  const tierClass = getTierClass(calc.score);
                  const isPickerOpen = labelPickerTaskId === task.id;

                  return (
                    <li
                      key={task.id}
                      className={`task-row ${task.completed ? 'is-completed' : ''}`}
                    >
                      <button
                        type="button"
                        className={`todoist-check ${tierClass}`}
                        aria-pressed={task.completed}
                        aria-label={task.completed ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
                        onClick={() => onToggleComplete(task)}
                      >
                        {task.completed && <Check size={12} strokeWidth={3} />}
                      </button>

                      <div className="task-body">
                        <div className="task-headline">
                          <span className={`priority-pill ${tierClass}`}>
                            {calc.score !== null ? `P${calc.score}` : 'FIXO'}
                          </span>
                          {task.code && <span className="code-pill">{task.code}</span>}
                          <span className="task-title-text">{task.title}</span>
                        </div>

                        <div className="task-meta-line">
                          <span>
                            {meta.workgroup} • {meta.shortLabel}
                            {task.category === 'incidente_solicitacao' && task.inpSubtype
                              ? ` (${task.inpSubtype === 'incidente' ? 'Incidente' : 'Solicitação'})`
                              : ''}
                          </span>
                          <span>•</span>
                          <span>{calc.sizeLabel}</span>

                          {task.scheduledAt && (
                            <span className="sync-badge" style={{ background: 'var(--bg-sidebar)' }}>
                              <Calendar size={11} />
                              {new Date(task.scheduledAt).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}

                          {(task.labels ?? []).map((lblName) => {
                            const cKey = labelColorMap.get(lblName.toLowerCase()) ?? 'gray';
                            return (
                              <button
                                key={lblName}
                                type="button"
                                className="label-chip"
                                title={`Filtrar por @${lblName}`}
                                onClick={() => selectNav({ kind: 'label', labelName: lblName })}
                              >
                                <span
                                  className="color-dot"
                                  style={{ backgroundColor: TAG_COLORS[cKey].dot }}
                                />
                                @{lblName}
                              </button>
                            );
                          })}

                          {task.todoistId && <span className="sync-badge todoist">Todoist</span>}
                          {task.googleEventId && <span className="sync-badge gcal">GCal</span>}
                        </div>

                        {isPickerOpen && (
                          <div className="qa-tray" style={{ marginBlockStart: '0.45rem' }}>
                            {labels.map((lbl) => {
                              const attached = (task.labels ?? []).some(
                                (n) => n.toLowerCase() === lbl.name.toLowerCase()
                              );
                              return (
                                <button
                                  key={lbl.id}
                                  type="button"
                                  className={`label-chip ${attached ? 'is-selected' : ''}`}
                                  onClick={() => onToggleTaskLabel(task.id, lbl.name)}
                                >
                                  <span
                                    className="color-dot"
                                    style={{ backgroundColor: TAG_COLORS[lbl.color].dot }}
                                  />
                                  @{lbl.name}
                                  {attached && <Check size={11} />}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => onOpenLabelDialog(null)}
                            >
                              + Criar
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="task-row-actions">
                        <div className="inline-qty-chip" title="Ajustar quantidade">
                          <button
                            type="button"
                            aria-label="Diminuir quantidade"
                            onClick={() => onInlineCountChange(task.id, -1)}
                          >
                            −
                          </button>
                          <span>{task.taskCount}</span>
                          <button
                            type="button"
                            aria-label="Aumentar quantidade"
                            onClick={() => onInlineCountChange(task.id, 1)}
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          className={`btn btn-sm ${task.category === 'ocr' ? 'btn-primary' : ''}`}
                          onClick={() => onInlineToggleOcr(task.id)}
                          title="Alternar OCR (Base 5) / Tarefa Dev (Base 7)"
                        >
                          OCR
                        </button>

                        <button
                          type="button"
                          className={`btn btn-sm ${isPickerOpen ? 'btn-primary' : ''}`}
                          onClick={() => setLabelPickerTaskId(isPickerOpen ? null : task.id)}
                          title="Atribuir etiquetas"
                          aria-label="Atribuir etiquetas"
                        >
                          <Tag size={13} />
                        </button>

                        {!task.todoistId && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onPushTaskToTodoist(task)}
                            title="Enviar ao Todoist"
                            aria-label="Enviar ao Todoist"
                          >
                            <Send size={13} />
                          </button>
                        )}

                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onScheduleTask(task)}
                          title="Agendar no Google Calendar"
                          aria-label="Agendar no Google Calendar"
                        >
                          <CalendarPlus size={13} />
                        </button>

                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`Remover ${task.title}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {filteredTasks.length > 0 && (
              <button
                type="button"
                className="inline-add-row-btn"
                onClick={onOpenQuickAdd}
              >
                <span className="inline-add-plus">
                  <Plus size={15} />
                </span>
                Adicionar tarefa
              </button>
            )}
          </section>
          )}

          {showMatrix && (
            <aside className="notion-callout" aria-label="Tabela da escala de prioridade">
              <strong>Tabela da Escala (1 a 10)</strong>
              <p className="hint-text" style={{ margin: '0.2rem 0 0' }}>
                <code>Prioridade = min(10, max(1, Base + AjusteTamanho))</code> — Trabalho 1: 4–10; Trabalho 2: 1–3.
              </p>
              <table className="matrix-table">
                <thead>
                  <tr>
                    <th>Contexto / Tamanho</th>
                    <th>Base</th>
                    <th>Ajuste</th>
                    <th>Nota</th>
                  </tr>
                </thead>
                <tbody>
                  {REFERENCE_ROWS.map((row) => (
                    <tr key={`${row.category}-${row.sizeBucket}`}>
                      <td>{row.label}</td>
                      <td>{row.base}</td>
                      <td>{row.adj}</td>
                      <td><strong>P{row.score}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </aside>
          )}
        </main>
      </div>
    </div>
  );
}
