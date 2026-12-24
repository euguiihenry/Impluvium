import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit3,
  Filter,
  Inbox,
  Layers,
  PanelLeft,
  Plus,
  Repeat,
  Search,
  Table2,
  Tag,
  Trash2,
  User,
} from 'lucide-react';
import {
  CATEGORY_META,
  TAG_COLORS,
  TASK_SORT_OPTIONS,
  calculateTaskPriority,
  matchesPriorityFilter,
  resolveTaskCategoryDisplay,
  sortTasksByMode,
  type PriorityFilter,
  type PriorityTask,
  type TagColorKey,
  type TaskLabel,
  type TaskSortMode,
  type UserCategory,
} from '../../lib/priority';
import { toLocalScheduleString } from '../../lib/legacyGoogleTasksImport';
import { Button } from '@/components/ui/button';

function formatFilterPriorityFlag(flt: PriorityFilter): string | null {
  const sorted = [...new Set(flt.scores)].sort((a, b) => b - a);
  const parts: string[] = [];
  if (sorted.length > 0) {
    const isContiguous = sorted.every(
      (val, idx) => idx === 0 || sorted[idx - 1] - val === 1
    );
    if (sorted.length === 1) {
      parts.push(`P${String(sorted[0]).padStart(2, '0')}`);
    } else if (isContiguous) {
      parts.push(
        `P${String(sorted[0]).padStart(2, '0')} a P${String(sorted[sorted.length - 1]).padStart(2, '0')}`
      );
    } else {
      parts.push(sorted.map((s) => `P${s}`).join(', '));
    }
  }
  if (flt.includeFixed) {
    parts.push('Horário Fixo');
  }
  return parts.length > 0 ? parts.join(' • ') : null;
}

type TaskGroupMode = 'none' | 'priority' | 'category' | 'department';

const TASK_GROUP_OPTIONS: { value: TaskGroupMode; label: string }[] = [
  { value: 'none', label: 'Sem grupo' },
  { value: 'priority', label: 'Prioridade' },
  { value: 'category', label: 'Categoria' },
  { value: 'department', label: 'Departamento' },
];

export type ActiveNav =
  | { kind: 'view'; id: 'pending' | 'scheduled' | 'done' | 'all' }
  | { kind: 'category'; categoryId: string }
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
  categories: UserCategory[];
  onOpenQuickAdd: () => void;
  onSelectTask: (task: PriorityTask) => void;
  onToggleComplete: (task: PriorityTask) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: () => void;
  onOpenCategoryDialog: (editing: UserCategory | null) => void;
  onDeleteCategory: (categoryId: string) => void;
  onOpenFilterDialog: (editing: PriorityFilter | null) => void;
  onDeleteFilter: (filterId: string) => void;
  onOpenLabelDialog: (editing: TaskLabel | null) => void;
  onDeleteLabel: (lbl: TaskLabel) => void;
  onSyncRatioCalendar?: () => Promise<void>;
  prefs?: { activeNav?: ActiveNav; showMatrix?: boolean; sortPrefs?: Record<string, TaskSortMode> };
  onPrefsChange?: (next: {
    activeNav: ActiveNav;
    showMatrix: boolean;
    sortPrefs: Record<string, TaskSortMode>;
  }) => void;
}

export function PriorityModule({
  tasks,
  filters,
  labels,
  categories,
  onOpenQuickAdd,
  onSelectTask,
  onToggleComplete,
  onDeleteTask,
  onClearCompleted,
  onOpenCategoryDialog,
  onDeleteCategory,
  onOpenFilterDialog,
  onDeleteFilter,
  onOpenLabelDialog,
  onDeleteLabel: _onDeleteLabel,
  onSyncRatioCalendar: _onSyncRatioCalendar,
  prefs,
  onPrefsChange,
}: PriorityModuleProps) {
  const [activeNav, setActiveNav] = useState<ActiveNav>(() => {
    if (prefs?.activeNav) return prefs.activeNav;
    try {
      const raw = localStorage.getItem('impluvium-ratio-prefs-v1');
      const parsed = raw ? (JSON.parse(raw) as { activeNav?: ActiveNav }) : null;
      return parsed?.activeNav ?? { kind: 'view', id: 'pending' };
    } catch {
      return { kind: 'view', id: 'pending' };
    }
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showMatrix, setShowMatrix] = useState<boolean>(() => {
    if (typeof prefs?.showMatrix === 'boolean') return prefs.showMatrix;
    try {
      const raw = localStorage.getItem('impluvium-ratio-prefs-v1');
      const parsed = raw ? (JSON.parse(raw) as { showMatrix?: boolean }) : null;
      return Boolean(parsed?.showMatrix);
    } catch {
      return false;
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [showFutureScheduled, setShowFutureScheduled] = useState(true);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [groupPrefs, setGroupPrefs] = useState<Record<string, TaskGroupMode>>(() => {
    try {
      const raw = localStorage.getItem('impluvium-ratio-prefs-v1');
      const parsed = raw ? (JSON.parse(raw) as { groupPrefs?: Record<string, TaskGroupMode> }) : null;
      return parsed?.groupPrefs ?? {};
    } catch {
      return {};
    }
  });
  const [sortPrefs, setSortPrefs] = useState<Record<string, TaskSortMode>>(() => {
    if (prefs?.sortPrefs) return prefs.sortPrefs;
    try {
      const raw = localStorage.getItem('impluvium-ratio-prefs-v1');
      const parsed = raw ? (JSON.parse(raw) as { sortPrefs?: Record<string, TaskSortMode> }) : null;
      return parsed?.sortPrefs ?? {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        'impluvium-ratio-prefs-v1',
        JSON.stringify({ activeNav, showMatrix, sortPrefs, groupPrefs })
      );
    } catch {
      // Ignore storage errors
    }
    onPrefsChange?.({ activeNav, showMatrix, sortPrefs });
  }, [activeNav, showMatrix, sortPrefs, groupPrefs]);

  const activeSortKey =
    activeNav.kind === 'view'
      ? activeNav.id
      : activeNav.kind === 'category'
        ? `cat:${activeNav.categoryId}`
        : activeNav.kind === 'filter'
          ? `flt:${activeNav.filterId}`
          : `lbl:${activeNav.labelName.toLowerCase()}`;

  const activeSortMode: TaskSortMode =
    sortPrefs[activeSortKey] ??
    (activeNav.kind === 'view' && activeNav.id === 'scheduled'
      ? 'date_asc'
      : 'priority_desc');

  const activeGroupMode: TaskGroupMode = groupPrefs[activeSortKey] ?? 'none';

  const labelColorMap = useMemo(() => {
    const map = new Map<string, TagColorKey>();
    for (const lbl of labels) {
      map.set(lbl.name.toLowerCase(), lbl.color);
    }
    return map;
  }, [labels]);

  const sortedTasks = useMemo(
    () => sortTasksByMode(tasks, activeSortMode, categories),
    [tasks, activeSortMode, categories]
  );
  const pendingTasks = useMemo(() => sortedTasks.filter((t) => !t.completed), [sortedTasks]);

  const activeFilterObj =
    activeNav.kind === 'filter'
      ? filters.find((f) => f.id === activeNav.filterId) ?? null
      : null;

  const activeCategoryObj =
    activeNav.kind === 'category'
      ? categories.find((c) => c.id === activeNav.categoryId) ?? null
      : null;

  const todayYmd = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);

  const isFutureTask = (task: PriorityTask) => {
    const norm = toLocalScheduleString(task.scheduledAt);
    const dPart = norm ? norm.split('T')[0] : '';
    return Boolean(dPart && dPart > todayYmd);
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedTasks.filter((t) => {
      if (activeNav.kind === 'view') {
        if (activeNav.id === 'pending' && (t.completed || isFutureTask(t))) return false;
        if (
          activeNav.id === 'scheduled' &&
          (t.completed || (!t.scheduledAt && t.category !== 'rdm_fixo'))
        ) {
          return false;
        }
        if (activeNav.id === 'done' && !t.completed) return false;
      } else if (activeNav.kind === 'category') {
        const resolved = resolveTaskCategoryDisplay(t, categories);
        if (t.completed || resolved.categoryId !== activeNav.categoryId) {
          return false;
        }
      } else if (activeNav.kind === 'filter') {
        if (!activeFilterObj || t.completed || !matchesPriorityFilter(t, activeFilterObj, categories)) {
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
  }, [sortedTasks, activeNav, activeFilterObj, searchQuery, categories]);

  const counts = useMemo(() => {
    const scheduled = pendingTasks.filter(
      (t) => Boolean(t.scheduledAt) || t.category === 'rdm_fixo'
    ).length;
    const done = tasks.filter((t) => t.completed).length;
    return {
      pending: pendingTasks.filter((t) => !isFutureTask(t)).length,
      scheduled,
      done,
    };
  }, [pendingTasks, tasks, todayYmd]);

  const pageHeading = useMemo(() => {
    if (activeNav.kind === 'category') {
      return {
        title: activeCategoryObj?.name ?? 'Categoria',
        subtitle: activeCategoryObj?.codes.length
          ? `Códigos: ${activeCategoryObj.codes.join(', ')}${activeCategoryObj.defaultLabel ? ` • Departamento padrão: ${activeCategoryObj.defaultLabel}` : ''}`
          : activeCategoryObj?.defaultLabel
            ? `Departamento padrão: ${activeCategoryObj.defaultLabel}`
            : 'Categoria configurável do Ratio',
      };
    }
    if (activeNav.kind === 'filter') {
      return {
        title: activeFilterObj?.name ?? 'Filtro',
        subtitle: 'Filtro de prioridade personalizado',
      };
    }
    if (activeNav.kind === 'label') {
      return { title: activeNav.labelName, subtitle: 'Tarefas deste departamento' };
    }
    switch (activeNav.id) {
      case 'scheduled':
        return { title: 'Agendadas', subtitle: 'Tarefas com horário definido' };
      case 'done':
        return { title: 'Concluídas', subtitle: 'Histórico de tarefas finalizadas' };
      case 'all':
        return { title: 'Todas as Tarefas', subtitle: 'Visão completa de pendentes e concluídas' };
      default:
        return { title: 'Caixa de Entrada', subtitle: 'Fila ordenada instantaneamente pela escala 1–10' };
    }
  }, [activeNav, activeFilterObj, activeCategoryObj]);

  const selectNav = (nav: ActiveNav) => {
    setActiveNav(nav);
    setSidebarOpen(false);
  };

  return (
    <div className={`workspace-layout ${sidebarCollapsed ? 'is-sidebar-collapsed' : ''}`}>
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'is-open' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`sidebar ${sidebarOpen ? 'is-open' : ''}`}
        aria-label="Navegação do módulo Ratio"
      >
        <nav aria-label="Visões">
          <ul className="sidebar-nav-list">
            {(
              [
                { id: 'pending', label: 'Caixa de Entrada', count: counts.pending, icon: Inbox },
                { id: 'scheduled', label: 'Agendadas', count: counts.scheduled, icon: Calendar },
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
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <section aria-label="Categorias">
          <div className="sidebar-section-header">
            <span className="sidebar-section-title">Categorias</span>
            <button
              type="button"
              className="icon-btn"
              title="Nova categoria"
              aria-label="Nova categoria"
              onClick={() => onOpenCategoryDialog(null)}
            >
              <Plus size={15} />
            </button>
          </div>
          <ul className="sidebar-nav-list">
            {categories.map((cat) => {
              const isActive = activeNav.kind === 'category' && activeNav.categoryId === cat.id;
              const Icon = cat.isDefaultPersonal ? User : Layers;
              return (
                <li key={cat.id} className={`sidebar-item-row has-actions ${isActive ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    className="sidebar-nav-btn"
                    onClick={() => selectNav({ kind: 'category', categoryId: cat.id })}
                  >
                    <span className="sidebar-nav-left">
                      <Icon size={15} />
                      <span className="sidebar-nav-text">{cat.name}</span>
                    </span>
                  </button>
                  <div className="sidebar-row-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Editar categoria ${cat.name}`}
                      onClick={() => onOpenCategoryDialog(cat)}
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Excluir categoria ${cat.name}`}
                      onClick={() => {
                        onDeleteCategory(cat.id);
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
              const priorityFlag = formatFilterPriorityFlag(flt);
              return (
                <li key={flt.id} className={`sidebar-item-row has-actions ${isActive ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    className="sidebar-nav-btn"
                    onClick={() => selectNav({ kind: 'filter', filterId: flt.id })}
                  >
                    <span className="sidebar-nav-left" style={{ alignItems: priorityFlag ? 'flex-start' : 'center' }}>
                      <span
                        className="color-dot"
                        style={{
                          backgroundColor: TAG_COLORS[flt.color]?.dot ?? '#787774',
                          marginTop: priorityFlag ? '0.32rem' : 0,
                        }}
                      />
                      <span className="sidebar-filter-stack">
                        <span className="sidebar-nav-text">{flt.name}</span>
                        {priorityFlag && (
                          <span className="sidebar-filter-flag">{priorityFlag}</span>
                        )}
                      </span>
                    </span>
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

        <section aria-label="Departamentos">
          <div className="sidebar-section-header">
            <span className="sidebar-section-title">Departamentos</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 rounded-full"
              title="Gerenciar departamentos em Projetos & Metas"
              aria-label="Gerenciar departamentos em Projetos & Metas"
              onClick={() => onOpenLabelDialog(null)}
            >
              <Plus size={15} />
            </Button>
          </div>
          <ul className="sidebar-nav-list">
            {labels.map((lbl) => {
              const isActive =
                activeNav.kind === 'label' &&
                activeNav.labelName.toLowerCase() === lbl.name.toLowerCase();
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
                      <span className="sidebar-nav-text">{lbl.name}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </aside>

      <div className="main-pane min-h-0 overflow-y-auto pb-24 lg:pb-6">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-sm sidebar-toggle-btn"
              style={{ height: '34px', minHeight: '34px', width: '34px', padding: 0, justifyContent: 'center' }}
              onClick={() => {
                if (window.innerWidth <= 900) {
                  setSidebarOpen((v) => !v);
                } else {
                  setSidebarCollapsed((v) => !v);
                }
              }}
              title="Mostrar/ocultar barra lateral"
              aria-label="Mostrar/ocultar barra lateral"
            >
              <PanelLeft size={16} />
            </button>
          </div>

          <div className="topbar-right">
            <search>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search
                  size={13}
                  style={{ position: 'absolute', left: '0.6rem', color: 'var(--text-muted)', pointerEvents: 'none' }}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Buscar tarefas, códigos ou etiquetas"
                  className="text-input topbar-search-input"
                  placeholder="Buscar..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </search>

            <button
              type="button"
              className={`btn btn-sm ${showMatrix ? 'btn-primary' : ''}`}
              style={{ height: '34px', minHeight: '34px' }}
              onClick={() => setShowMatrix((v) => !v)}
            >
              <Table2 size={15} />
              Tabela 1–10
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
            </div>
          </div>

          <section aria-label="Lista de tarefas">
            <div className="list-toolbar">
              <span className="hint-text">
                {filteredTasks.length} {filteredTasks.length === 1 ? 'tarefa' : 'tarefas'}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <label
                  htmlFor="ratio-group-select"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--text-muted)', fontSize: '0.78rem' }}
                >
                  <Layers size={13} />
                  <select
                    id="ratio-group-select"
                    aria-label="Agrupar tarefas"
                    className="select-input"
                    style={{ height: '28px', minHeight: '28px', padding: '0 0.5rem', fontSize: '0.78rem', width: 'auto' }}
                    value={activeGroupMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as TaskGroupMode;
                      setGroupPrefs((prev) => ({ ...prev, [activeSortKey]: nextMode }));
                    }}
                  >
                    {TASK_GROUP_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label
                  htmlFor="ratio-sort-select"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--text-muted)', fontSize: '0.78rem' }}
                >
                  <ArrowUpDown size={13} />
                  <select
                    id="ratio-sort-select"
                    aria-label="Ordenar tarefas"
                    className="select-input"
                    style={{ height: '28px', minHeight: '28px', padding: '0 0.5rem', fontSize: '0.78rem', width: 'auto' }}
                    value={activeSortMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as TaskSortMode;
                      setSortPrefs((prev) => ({ ...prev, [activeSortKey]: nextMode }));
                    }}
                  >
                    {TASK_SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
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
            ) : activeGroupMode !== 'none' ? (
              (() => {
                const nowDate = new Date();
                const currentTodayYmd = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;

                const groupMap = new Map<string, { key: string; label: string; sortOrder: number; tierClass?: string; tasks: PriorityTask[] }>();

                for (const t of filteredTasks) {
                  if (activeGroupMode === 'priority') {
                    const calc = calculateTaskPriority(t, categories);
                    const key = calc.score !== null ? `p-${calc.score}` : 'p-fixed';
                    const label = calc.score !== null ? `Prioridade P${calc.score}` : 'Horário Fixo / Agendada';
                    const sortOrder = calc.score !== null ? -calc.score : 1;
                    const tierClass = getTierClass(calc.score);
                    if (!groupMap.has(key)) {
                      groupMap.set(key, { key, label, sortOrder, tierClass, tasks: [] });
                    }
                    groupMap.get(key)!.tasks.push(t);
                  } else if (activeGroupMode === 'department') {
                    const taskLabels = t.labels && t.labels.length > 0 ? t.labels : [];
                    if (taskLabels.length === 0) {
                      const key = 'dept-none';
                      if (!groupMap.has(key)) {
                        groupMap.set(key, { key, label: 'Sem departamento', sortOrder: 1, tasks: [] });
                      }
                      groupMap.get(key)!.tasks.push(t);
                    } else {
                      for (const lblName of taskLabels) {
                        const key = `dept-${lblName.toLowerCase()}`;
                        if (!groupMap.has(key)) {
                          groupMap.set(key, { key, label: lblName, sortOrder: 0, tasks: [] });
                        }
                        groupMap.get(key)!.tasks.push(t);
                      }
                    }
                  } else {
                    const resolved = resolveTaskCategoryDisplay(t, categories);
                    const key = `cat-${resolved.categoryId || resolved.categoryName}`;
                    const label = resolved.categoryName || 'Sem categoria';
                    if (!groupMap.has(key)) {
                      groupMap.set(key, { key, label, sortOrder: 0, tasks: [] });
                    }
                    groupMap.get(key)!.tasks.push(t);
                  }
                }

                const groups = Array.from(groupMap.values()).sort((a, b) =>
                  activeGroupMode === 'priority'
                    ? a.sortOrder - b.sortOrder
                    : a.sortOrder !== b.sortOrder
                      ? a.sortOrder - b.sortOrder
                      : a.label.localeCompare(b.label, 'pt-BR')
                );

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                    {groups.map((grp) => {
                      const isCollapsed = Boolean(collapsedGroups[grp.key]);
                      return (
                        <div key={grp.key}>
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({
                                ...prev,
                                [grp.key]: !prev[grp.key],
                              }))
                            }
                            aria-expanded={!isCollapsed}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              width: '100%',
                              padding: '0 0 0.4rem',
                              border: 0,
                              borderBottom: '1px solid var(--border-subtle)',
                              marginBlockEnd: '0.35rem',
                              background: 'transparent',
                              color: 'var(--text-primary)',
                              fontSize: '0.84rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                            {grp.tierClass && (
                              <span
                                className={`priority-pill ${grp.tierClass}`}
                                style={{ fontSize: '0.68rem', padding: '0.02rem 0.36rem' }}
                              >
                                {grp.key === 'p-fixed' ? 'AGEND' : grp.key.replace('p-', 'P')}
                              </span>
                            )}
                            <span>{grp.label}</span>
                            <span style={{ fontWeight: 400, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                              ({grp.tasks.length})
                            </span>
                          </button>
                          {!isCollapsed && (
                            <ul className="task-list">
                              {grp.tasks.map((task) => {
                                const calc = calculateTaskPriority(task, categories);
                                const resolved = resolveTaskCategoryDisplay(task, categories);
                                const tierClass = getTierClass(calc.score);

                                let schedDateLabel = '';
                                let schedTimeLabel = '';
                                let schedDatePart = '';
                                const normalizedSched = toLocalScheduleString(task.scheduledAt);
                                if (normalizedSched) {
                                  if (normalizedSched.includes('T')) {
                                    const [datePart, timePart] = normalizedSched.split('T');
                                    schedDatePart = datePart;
                                    const [y, m, day] = datePart.split('-').map(Number);
                                    const d = new Date(y, (m || 1) - 1, day || 1);
                                    schedDateLabel = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                                    schedTimeLabel = timePart.slice(0, 5);
                                  } else {
                                    schedDatePart = normalizedSched;
                                    const [y, m, day] = normalizedSched.split('-').map(Number);
                                    const d = new Date(y, (m || 1) - 1, day || 1);
                                    schedDateLabel = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                                  }
                                }
                                const schedColor = !schedDatePart
                                  ? '#4ade80'
                                  : schedDatePart < currentTodayYmd
                                    ? '#f87171'
                                    : schedDatePart === currentTodayYmd
                                      ? '#4ade80'
                                      : '#a78bfa';
                                const durationLabel =
                                  task.durationMinutes && task.durationMinutes > 0
                                    ? task.durationMinutes < 60
                                      ? `${task.durationMinutes}min`
                                      : `${Math.floor(task.durationMinutes / 60)}h${task.durationMinutes % 60 > 0 ? String(task.durationMinutes % 60).padStart(2, '0') : ''}`
                                    : '';

                                return (
                                  <li
                                    key={task.id}
                                    className={`task-row ${task.completed ? 'is-completed' : ''}`}
                                  >
                                    <button
                                      type="button"
                                      className="todoist-check"
                                      aria-pressed={task.completed}
                                      aria-label={task.completed ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
                                      onClick={() => onToggleComplete(task)}
                                    >
                                      {task.completed && <Check size={12} strokeWidth={3} />}
                                    </button>

                                    <div
                                      className="task-body"
                                      style={{ cursor: 'pointer' }}
                                      onClick={() => onSelectTask(task)}
                                    >
                                      <div className="task-headline">
                                        <span className="task-title-text">{task.title}</span>
                                        {task.code && <span className="code-pill">{task.code}</span>}
                                      </div>

                                      <div className="task-meta-line">
                                        <span
                                          className={`priority-pill ${tierClass}`}
                                          style={{ fontSize: '0.68rem', padding: '0.02rem 0.36rem' }}
                                        >
                                          {calc.score !== null ? `P${calc.score}` : 'AGEND'}
                                        </span>
                                        <span>{resolved.categoryName}</span>

                                        {schedDateLabel && (
                                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: schedColor }}>
                                            <Calendar size={11} />
                                            {schedDateLabel}
                                          </span>
                                        )}
                                        {schedTimeLabel && (
                                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: schedColor }}>
                                            <Clock size={11} />
                                            {schedTimeLabel}
                                          </span>
                                        )}
                                        {durationLabel && (
                                          <span style={{ color: 'var(--text-muted)' }}>
                                            {durationLabel}
                                          </span>
                                        )}
                                        {task.isRecurring && (
                                          <span
                                            title={task.dueString || 'Tarefa recorrente'}
                                            style={{ display: 'inline-flex', alignItems: 'center', color: schedColor }}
                                          >
                                            <Repeat size={11} />
                                          </span>
                                        )}

                                        {(task.labels ?? []).map((lblName) => {
                                          const cKey = labelColorMap.get(lblName.toLowerCase()) ?? 'gray';
                                          return (
                                            <button
                                              key={lblName}
                                              type="button"
                                              className="label-chip"
                                              title={`Filtrar por ${lblName}`}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                selectNav({ kind: 'label', labelName: lblName });
                                              }}
                                            >
                                              <span
                                                className="color-dot"
                                                style={{ backgroundColor: TAG_COLORS[cKey].dot }}
                                              />
                                              {lblName}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>

                                    <div className="task-row-actions">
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
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            ) : activeNav.kind === 'view' && activeNav.id === 'scheduled' ? (
              (() => {
                const nowDate = new Date();
                const todayYmd = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
                const todayOrPast: PriorityTask[] = [];
                const futureList: PriorityTask[] = [];

                for (const t of filteredTasks) {
                  const norm = toLocalScheduleString(t.scheduledAt);
                  const dPart = norm ? norm.split('T')[0] : '';
                  if (dPart && dPart > todayYmd) {
                    futureList.push(t);
                  } else {
                    todayOrPast.push(t);
                  }
                }

                // futureList preserves activeSortMode order from filteredTasks

                const renderRow = (task: PriorityTask) => {
                  const calc = calculateTaskPriority(task, categories);
                  const resolved = resolveTaskCategoryDisplay(task, categories);
                  const tierClass = getTierClass(calc.score);

                  let schedDateLabel = '';
                  let schedTimeLabel = '';
                  let schedDatePart = '';
                  const normalizedSched = toLocalScheduleString(task.scheduledAt);
                  if (normalizedSched) {
                    if (normalizedSched.includes('T')) {
                      const [datePart, timePart] = normalizedSched.split('T');
                      schedDatePart = datePart;
                      const [y, m, day] = datePart.split('-').map(Number);
                      const d = new Date(y, (m || 1) - 1, day || 1);
                      schedDateLabel = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                      schedTimeLabel = timePart.slice(0, 5);
                    } else {
                      schedDatePart = normalizedSched;
                      const [y, m, day] = normalizedSched.split('-').map(Number);
                      const d = new Date(y, (m || 1) - 1, day || 1);
                      schedDateLabel = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                    }
                  }
                  const schedColor = !schedDatePart
                    ? '#4ade80'
                    : schedDatePart < todayYmd
                      ? '#f87171'
                      : schedDatePart === todayYmd
                        ? '#4ade80'
                        : '#a78bfa';
                  const durationLabel =
                    task.durationMinutes && task.durationMinutes > 0
                      ? task.durationMinutes < 60
                        ? `${task.durationMinutes}min`
                        : `${Math.floor(task.durationMinutes / 60)}h${task.durationMinutes % 60 > 0 ? String(task.durationMinutes % 60).padStart(2, '0') : ''}`
                      : '';

                  return (
                    <li
                      key={task.id}
                      className={`task-row ${task.completed ? 'is-completed' : ''}`}
                    >
                      <button
                        type="button"
                        className="todoist-check"
                        aria-pressed={task.completed}
                        aria-label={task.completed ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
                        onClick={() => onToggleComplete(task)}
                      >
                        {task.completed && <Check size={12} strokeWidth={3} />}
                      </button>

                      <div
                        className="task-body"
                        style={{ cursor: 'pointer' }}
                        onClick={() => onSelectTask(task)}
                      >
                        <div className="task-headline">
                          <span className="task-title-text">{task.title}</span>
                          {task.code && <span className="code-pill">{task.code}</span>}
                        </div>

                        <div className="task-meta-line">
                          <span
                            className={`priority-pill ${tierClass}`}
                            style={{ fontSize: '0.68rem', padding: '0.02rem 0.36rem' }}
                          >
                            {calc.score !== null ? `P${calc.score}` : 'AGEND'}
                          </span>
                          <span>{resolved.categoryName}</span>

                          {schedDateLabel && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: schedColor }}>
                              <Calendar size={11} />
                              {schedDateLabel}
                            </span>
                          )}
                          {schedTimeLabel && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: schedColor }}>
                              <Clock size={11} />
                              {schedTimeLabel}
                            </span>
                          )}
                          {durationLabel && (
                            <span style={{ color: 'var(--text-muted)' }}>
                              {durationLabel}
                            </span>
                          )}
                          {task.isRecurring && (
                            <span
                              title={task.dueString || 'Tarefa recorrente'}
                              style={{ display: 'inline-flex', alignItems: 'center', color: schedColor }}
                            >
                              <Repeat size={11} />
                            </span>
                          )}

                          {(task.labels ?? []).map((lblName) => {
                            const cKey = labelColorMap.get(lblName.toLowerCase()) ?? 'gray';
                            return (
                              <button
                                key={lblName}
                                type="button"
                                className="label-chip"
                                title={`Filtrar por ${lblName}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  selectNav({ kind: 'label', labelName: lblName });
                                }}
                              >
                                <span
                                  className="color-dot"
                                  style={{ backgroundColor: TAG_COLORS[cKey].dot }}
                                />
                                {lblName}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="task-row-actions">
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
                };

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingBlockEnd: '0.4rem',
                          borderBottom: '1px solid var(--border-subtle)',
                          marginBlockEnd: '0.35rem',
                        }}
                      >
                        <strong style={{ fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                          Hoje ({todayOrPast.length})
                        </strong>
                      </div>
                      {todayOrPast.length === 0 ? (
                        <p className="hint-text" style={{ margin: '0.4rem 0' }}>
                          Nenhuma tarefa agendada para hoje.
                        </p>
                      ) : (
                        <ul className="task-list">{todayOrPast.map(renderRow)}</ul>
                      )}
                    </div>

                    {futureList.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowFutureScheduled((v) => !v)}
                          aria-expanded={showFutureScheduled}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            width: '100%',
                            padding: '0 0 0.4rem',
                            border: 0,
                            borderBottom: '1px solid var(--border-subtle)',
                            marginBlockEnd: '0.35rem',
                            background: 'transparent',
                            color: 'var(--text-muted)',
                            fontSize: '0.84rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          {showFutureScheduled ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          <span>Futuras ({futureList.length})</span>
                          <span style={{ fontWeight: 400, fontSize: '0.76rem', marginInlineStart: 'auto' }}>
                            {showFutureScheduled ? 'Ocultar' : 'Mostrar'}
                          </span>
                        </button>
                        {showFutureScheduled && (
                          <ul className="task-list">{futureList.map(renderRow)}</ul>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <ul className="task-list">
                {filteredTasks.map((task) => {
                  const calc = calculateTaskPriority(task, categories);
                  const resolved = resolveTaskCategoryDisplay(task, categories);
                  const tierClass = getTierClass(calc.score);

                  let schedDateLabel = '';
                  let schedTimeLabel = '';
                  let schedDatePart = '';
                  const normalizedSched = toLocalScheduleString(task.scheduledAt);
                  if (normalizedSched) {
                    if (normalizedSched.includes('T')) {
                      const [datePart, timePart] = normalizedSched.split('T');
                      schedDatePart = datePart;
                      const [y, m, day] = datePart.split('-').map(Number);
                      const d = new Date(y, (m || 1) - 1, day || 1);
                      schedDateLabel = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                      schedTimeLabel = timePart.slice(0, 5);
                    } else {
                      schedDatePart = normalizedSched;
                      const [y, m, day] = normalizedSched.split('-').map(Number);
                      const d = new Date(y, (m || 1) - 1, day || 1);
                      schedDateLabel = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                    }
                  }
                  const nowDate = new Date();
                  const todayYmd = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
                  const schedColor = !schedDatePart
                    ? '#4ade80'
                    : schedDatePart < todayYmd
                      ? '#f87171'
                      : schedDatePart === todayYmd
                        ? '#4ade80'
                        : '#a78bfa';
                  const durationLabel =
                    task.durationMinutes && task.durationMinutes > 0
                      ? task.durationMinutes < 60
                        ? `${task.durationMinutes}min`
                        : `${Math.floor(task.durationMinutes / 60)}h${task.durationMinutes % 60 > 0 ? String(task.durationMinutes % 60).padStart(2, '0') : ''}`
                      : '';

                  return (
                    <li
                      key={task.id}
                      className={`task-row ${task.completed ? 'is-completed' : ''}`}
                    >
                      <button
                        type="button"
                        className="todoist-check"
                        aria-pressed={task.completed}
                        aria-label={task.completed ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
                        onClick={() => onToggleComplete(task)}
                      >
                        {task.completed && <Check size={12} strokeWidth={3} />}
                      </button>

                      <div
                        className="task-body"
                        style={{ cursor: 'pointer' }}
                        onClick={() => onSelectTask(task)}
                      >
                        <div className="task-headline">
                          <span className="task-title-text">{task.title}</span>
                          {task.code && <span className="code-pill">{task.code}</span>}
                        </div>

                        <div className="task-meta-line">
                          <span
                            className={`priority-pill ${tierClass}`}
                            style={{ fontSize: '0.68rem', padding: '0.02rem 0.36rem' }}
                          >
                            {calc.score !== null ? `P${calc.score}` : 'AGEND'}
                          </span>
                          <span>{resolved.categoryName}</span>

                          {schedDateLabel && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: schedColor }}>
                              <Calendar size={11} />
                              {schedDateLabel}
                            </span>
                          )}
                          {schedTimeLabel && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: schedColor }}>
                              <Clock size={11} />
                              {schedTimeLabel}
                            </span>
                          )}
                          {durationLabel && (
                            <span style={{ color: 'var(--text-muted)' }}>
                              {durationLabel}
                            </span>
                          )}
                          {task.isRecurring && (
                            <span
                              title={task.dueString || 'Tarefa recorrente'}
                              style={{ display: 'inline-flex', alignItems: 'center', color: schedColor }}
                            >
                              <Repeat size={11} />
                            </span>
                          )}

                          {(task.labels ?? []).map((lblName) => {
                            const cKey = labelColorMap.get(lblName.toLowerCase()) ?? 'gray';
                            return (
                              <button
                                key={lblName}
                                type="button"
                                className="label-chip"
                                title={`Filtrar por ${lblName}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  selectNav({ kind: 'label', labelName: lblName });
                                }}
                              >
                                <span
                                  className="color-dot"
                                  style={{ backgroundColor: TAG_COLORS[cKey].dot }}
                                />
                                {lblName}
                              </button>
                            );
                          })}
                        </div>

                      </div>

                      <div className="task-row-actions">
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

          {showMatrix && (
            <aside className="notion-callout" aria-label="Tabela da escala de prioridade">
              <strong>Escalas das Categorias (1 a 10)</strong>
              <p className="hint-text" style={{ margin: '0.2rem 0 0' }}>
                <code>Prioridade = min(10, max(1, Base + AjusteTamanho))</code> — Ajuste de tamanho: +1 (&le;2), 0 (3–5), −1 (&ge;6).
              </p>
              <table className="matrix-table">
                <thead>
                  <tr>
                    <th>Categoria / Escala</th>
                    <th>Base</th>
                    <th>Rápida (&le;2)</th>
                    <th>Média (3–5)</th>
                    <th>Grande (&ge;6)</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.flatMap((cat) =>
                    cat.scales.map((sc) => (
                      <tr key={`${cat.id}-${sc.id}`}>
                        <td>{cat.name} — {sc.name}</td>
                        <td>{sc.baseScore === null ? 'Fixo' : sc.baseScore}</td>
                        <td>{sc.baseScore === null ? 'Fixo' : `P${Math.min(10, Math.max(1, sc.baseScore + 1))}`}</td>
                        <td>{sc.baseScore === null ? 'Fixo' : `P${sc.baseScore}`}</td>
                        <td>{sc.baseScore === null ? 'Fixo' : `P${Math.min(10, Math.max(1, sc.baseScore - 1))}`}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </aside>
          )}
        </main>
      </div>
    </div>
  );
}
