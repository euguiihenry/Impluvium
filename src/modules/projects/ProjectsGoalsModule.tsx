import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { Button, Card, Chip, ProgressBar } from '@heroui/react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  FolderKanban,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import {
  formatCycleDatePtBr,
  getCycleForDate,
  getCyclesForPlanningYear,
  getPlanningYearForDate,
} from '../../lib/cycles';
import type { PriorityTask, TaskLabel } from '../../lib/priority';
import {
  computeGoalTaskRollup,
  computeProjectRollup,
  GOAL_STATUSES,
  PROJECT_STATUSES,
  type GoalItem,
  type GoalStatus,
  type ProjectItem,
  type ProjectStatus,
  type ProjectsGoalsState,
  type SubDepartment,
} from '../../lib/projectsGoals';
import { ResponsiveModal } from '../../components/dialogs/ResponsiveModal';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { cn } from '../../lib/utils';

interface ProjectsGoalsModuleProps {
  state: ProjectsGoalsState;
  setState: Dispatch<SetStateAction<ProjectsGoalsState>>;
  tasks: PriorityTask[];
  setTasks: Dispatch<SetStateAction<PriorityTask[]>>;
  labels: TaskLabel[];
  initialTab?: 'goals' | 'projects' | 'departments';
  onOpenLabelDialog?: (editing: TaskLabel | null) => void;
  onDeleteLabel?: (lbl: TaskLabel) => void;
  onShowToast?: (text: string, isError?: boolean) => void;
}

type MainTab = 'goals' | 'projects' | 'departments';
type GoalsViewMode = 'current' | 'completed' | 'by-year';

export function ProjectsGoalsModule({
  state,
  setState,
  tasks,
  setTasks,
  labels,
  initialTab = 'goals',
  onOpenLabelDialog,
  onDeleteLabel,
  onShowToast,
}: ProjectsGoalsModuleProps) {
  const now = useMemo(() => new Date(), []);
  const currentPlanningYear = useMemo(() => getPlanningYearForDate(now), [now]);
  const currentCycle = useMemo(() => getCycleForDate(now), [now]);

  const [mainTab, setMainTab] = useState<MainTab>(initialTab);
  const [goalsView, setGoalsView] = useState<GoalsViewMode>('current');

  useEffect(() => {
    setMainTab(initialTab);
  }, [initialTab]);

  // Goal modal state
  const [editingGoal, setEditingGoal] = useState<GoalItem | null>(null);
  const [newTaskTitleForGoal, setNewTaskTitleForGoal] = useState('');
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const [showCompletedInPicker, setShowCompletedInPicker] = useState(false);

  // Project modal state
  const [editingProject, setEditingProject] = useState<ProjectItem | null>(null);

  // New SubDepartment form
  const [newDeptParent, setNewDeptParent] = useState<string>(() => labels[0]?.name ?? '');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [newDeptName, setNewDeptName] = useState('');

  // Edit SubDepartment inline state
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editDeptCode, setEditDeptCode] = useState('');
  const [editDeptName, setEditDeptName] = useState('');
  const [editDeptParent, setEditDeptParent] = useState('');

  const matchParentLabelByCode = (code: string): string | null => {
    const upper = code.trim().toUpperCase();
    if (upper.length < 2) return null;
    // Procura label cujo prefixo antes de " - " (ou primeiras letras) bata com o início da sigla
    let best: { name: string; len: number } | null = null;
    for (const lbl of labels) {
      const prefix = lbl.name.split(/\s*[-–]\s*/)[0].trim().toUpperCase();
      if (prefix.length >= 2 && upper.startsWith(prefix)) {
        if (!best || prefix.length > best.len) {
          best = { name: lbl.name, len: prefix.length };
        }
      }
    }
    return best?.name ?? null;
  };

  const projectById = useMemo(
    () => new Map(state.projects.map((p) => [p.id, p])),
    [state.projects],
  );
  const subDeptById = useMemo(
    () => new Map(state.subDepartments.map((d) => [d.id, d])),
    [state.subDepartments],
  );

  const availableCyclesForYear = (year: number) => getCyclesForPlanningYear(year);

  const cycleLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const y of [currentPlanningYear - 1, currentPlanningYear, currentPlanningYear + 1]) {
      for (const c of getCyclesForPlanningYear(y)) {
        map.set(c.id, `${c.title} (${c.zodiac} / ${c.season})`);
      }
    }
    return map;
  }, [currentPlanningYear]);

  // --- Goal CRUD ---
  const openNewGoal = () => {
    const ts = Date.now();
    setEditingGoal({
      id: `goal-${ts}`,
      name: '',
      status: 'Não Iniciado',
      planningYear: currentPlanningYear,
      cycleId: currentCycle.id,
      projectId: undefined,
      executionStart: '',
      executionEnd: '',
      markdown: '',
      createdAt: ts,
      updatedAt: ts,
    });
    setNewTaskTitleForGoal('');
  };

  const handleSaveGoal = () => {
    if (!editingGoal || !editingGoal.name.trim()) return;
    const saved: GoalItem = {
      ...editingGoal,
      name: editingGoal.name.trim(),
      updatedAt: Date.now(),
    };
    setState((prev) => {
      const exists = prev.goals.some((g) => g.id === saved.id);
      return {
        ...prev,
        goals: exists
          ? prev.goals.map((g) => (g.id === saved.id ? saved : g))
          : [saved, ...prev.goals],
      };
    });
    setEditingGoal(null);
    onShowToast?.('Meta salva!');
  };

  const handleDeleteGoal = (goalId: string) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== goalId),
    }));
    // Unlink tasks referencing this goal without deleting the tasks
    setTasks((prev) =>
      prev.map((t) => (t.goalId === goalId ? { ...t, goalId: undefined } : t)),
    );
    setEditingGoal(null);
  };

  const handleAddTaskToGoal = (goal: GoalItem) => {
    const title = newTaskTitleForGoal.trim();
    if (!title) return;
    const nowIso = new Date().toISOString();
    const newTask: PriorityTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      code: null,
      category: 'pessoal',
      taskCount: 1,
      labels: [],
      completed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      goalId: goal.id,
    };
    setTasks((prev) => [newTask, ...prev]);
    setNewTaskTitleForGoal('');
    onShowToast?.('Tarefa criada no Ratio e vinculada à Meta!');
  };

  // --- Project CRUD ---
  const openNewProject = () => {
    const ts = Date.now();
    setEditingProject({
      id: `proj-${ts}`,
      name: '',
      status: 'Planejando',
      subDepartmentId: undefined,
      markdown: '',
      createdAt: ts,
      updatedAt: ts,
    });
  };

  const handleSaveProject = () => {
    if (!editingProject || !editingProject.name.trim()) return;
    const saved: ProjectItem = {
      ...editingProject,
      name: editingProject.name.trim(),
      updatedAt: Date.now(),
    };
    setState((prev) => {
      const exists = prev.projects.some((p) => p.id === saved.id);
      return {
        ...prev,
        projects: exists
          ? prev.projects.map((p) => (p.id === saved.id ? saved : p))
          : [saved, ...prev.projects],
      };
    });
    setEditingProject(null);
    onShowToast?.('Projeto salvo!');
  };

  const handleDeleteProject = (projectId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.filter((p) => p.id !== projectId),
      goals: prev.goals.map((g) =>
        g.projectId === projectId ? { ...g, projectId: undefined, updatedAt: Date.now() } : g,
      ),
    }));
    setEditingProject(null);
  };

  // --- SubDepartment CRUD ---
  const handleAddSubDepartment = () => {
    const code = newDeptCode.trim().toUpperCase();
    const name = newDeptName.trim();
    const parent = newDeptParent.trim() || labels[0]?.name || 'Geral';
    if (!code || !name) return;
    const item: SubDepartment = {
      id: `subdept-${Date.now()}`,
      parentLabelName: parent,
      code,
      name,
      updatedAt: Date.now(),
    };
    setState((prev) => ({
      ...prev,
      subDepartments: [...prev.subDepartments, item],
    }));
    setNewDeptCode('');
    setNewDeptName('');
    onShowToast?.(`Departamento ${code} adicionado!`);
  };

  // Filtered/grouped Goals
  const groupedGoals = useMemo(() => {
    if (goalsView === 'current') {
      const filtered = state.goals.filter(
        (g) => g.status !== 'Finalizado' && g.status !== 'Cancelado',
      );
      const map = new Map<string, GoalItem[]>();
      for (const g of filtered) {
        const key = cycleLabelById.get(g.cycleId) ?? g.cycleId;
        map.set(key, [...(map.get(key) ?? []), g]);
      }
      return Array.from(map.entries());
    }
    if (goalsView === 'completed') {
      const filtered = state.goals.filter((g) => g.status === 'Finalizado');
      const map = new Map<string, GoalItem[]>();
      for (const g of filtered) {
        const key = `Ano ${g.planningYear}`;
        map.set(key, [...(map.get(key) ?? []), g]);
      }
      return Array.from(map.entries());
    }
    // by-year
    const map = new Map<string, GoalItem[]>();
    for (const g of state.goals) {
      const key = `Ano ${g.planningYear}`;
      map.set(key, [...(map.get(key) ?? []), g]);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [state.goals, goalsView, cycleLabelById]);

  return (
    <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-4 px-4 py-4 sm:px-5 lg:px-6 xl:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-surface text-accent">
            <Target size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-foreground sm:text-lg">
              Projetos & Metas
            </h2>
            <p className="text-xs text-muted">
              {state.goals.length} meta(s) · {state.projects.length} projeto(s) ·{' '}
              {state.subDepartments.length} departamento(s) menor(es)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-surface p-1">
            {(
              [
                ['goals', 'Metas', Target],
                ['projects', 'Projetos', FolderKanban],
                ['departments', 'Departamentos', Building2],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMainTab(id)}
                className={cn(
                  'flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                  mainTab === id
                    ? 'bg-surface-secondary text-foreground shadow-xs'
                    : 'text-muted hover:text-foreground',
                )}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {mainTab === 'goals' && (
            <Button
              size="sm"
              variant="primary"
              onPress={openNewGoal}
              className="min-h-[36px] gap-1.5 rounded-lg font-semibold"
            >
              <Plus size={14} />
              <span>Nova Meta</span>
            </Button>
          )}
          {mainTab === 'projects' && (
            <Button
              size="sm"
              variant="primary"
              onPress={openNewProject}
              className="min-h-[36px] gap-1.5 rounded-lg font-semibold"
            >
              <Plus size={14} />
              <span>Novo Projeto</span>
            </Button>
          )}
        </div>
      </div>

      {/* TAB 1: GOALS */}
      {mainTab === 'goals' && (
        <div className="space-y-4">
          <div className="inline-flex rounded-lg bg-surface p-1">
            {(
              [
                ['current', 'Atuais (por Ciclo)'],
                ['completed', 'Concluídos (por Ano)'],
                ['by-year', 'Todos (por Ano)'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setGoalsView(id)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  goalsView === id
                    ? 'bg-surface-secondary text-foreground'
                    : 'text-muted hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {groupedGoals.length === 0 ? (
            <Card className="rounded-xl bg-surface p-8 text-center">
              <Target size={28} className="mx-auto text-accent" />
              <p className="mt-2 text-sm font-semibold text-foreground">
                Nenhuma Meta nesta visualização
              </p>
              <p className="mt-1 text-xs text-muted">
                Crie uma meta vinculada a um Ciclo e a um Projeto para acompanhar o progresso pelas tarefas do Ratio.
              </p>
              <Button
                size="sm"
                variant="primary"
                onPress={openNewGoal}
                className="mx-auto mt-4 gap-1.5 rounded-lg font-semibold"
              >
                <Plus size={14} />
                <span>Criar primeira Meta</span>
              </Button>
            </Card>
          ) : (
            <div className="space-y-5">
              {groupedGoals.map(([groupLabel, items]) => (
                <div key={groupLabel} className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                    {groupLabel} ({items.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {items.map((goal) => {
                      const rollup = computeGoalTaskRollup(goal.id, tasks);
                      const proj = goal.projectId ? projectById.get(goal.projectId) : undefined;
                      return (
                        <button
                          key={goal.id}
                          type="button"
                          onClick={() => {
                            setEditingGoal(goal);
                            setNewTaskTitleForGoal('');
                          }}
                          className="flex flex-col justify-between rounded-xl bg-surface p-4 text-left transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus"
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-sm font-semibold text-foreground">
                                {goal.name}
                              </span>
                              <Chip
                                size="sm"
                                variant="soft"
                                className={cn(
                                  'h-5 shrink-0 rounded-full px-2 text-[10px] font-semibold',
                                  goal.status === 'Finalizado'
                                    ? 'bg-success/15 text-success'
                                    : goal.status === 'Em execução'
                                      ? 'bg-accent/20 text-foreground'
                                      : 'bg-surface-secondary text-muted',
                                )}
                              >
                                {goal.status}
                              </Chip>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                              {proj && (
                                <span className="rounded bg-surface-secondary px-1.5 py-0.5 font-medium text-foreground">
                                  {proj.name}
                                </span>
                              )}
                              {goal.executionStart && goal.executionEnd && (
                                <span>
                                  Execução: {formatCycleDatePtBr(goal.executionStart)} →{' '}
                                  {formatCycleDatePtBr(goal.executionEnd)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-4 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-muted tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <CheckCircle2 size={12} />
                                {rollup.completedTasks}/{rollup.totalTasks} tarefa(s)
                              </span>
                              <span className="font-semibold text-foreground">
                                {rollup.percentComplete}%
                              </span>
                            </div>
                            <ProgressBar aria-label={goal.name} value={rollup.percentComplete} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PROJECTS */}
      {mainTab === 'projects' && (
        <div>
          {state.projects.length === 0 ? (
            <Card className="rounded-xl bg-surface p-8 text-center">
              <FolderKanban size={28} className="mx-auto text-accent" />
              <p className="mt-2 text-sm font-semibold text-foreground">
                Nenhum Projeto cadastrado
              </p>
              <p className="mt-1 text-xs text-muted">
                Projetos agrupam múltiplas Metas sob um Departamento Menor (ex.: Homelab, Carreira, Finanças).
              </p>
              <Button
                size="sm"
                variant="primary"
                onPress={openNewProject}
                className="mx-auto mt-4 gap-1.5 rounded-lg font-semibold"
              >
                <Plus size={14} />
                <span>Criar primeiro Projeto</span>
              </Button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {state.projects.map((proj) => {
                const rollup = computeProjectRollup(proj.id, state.goals, tasks);
                const subDept = proj.subDepartmentId
                  ? subDeptById.get(proj.subDepartmentId)
                  : undefined;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => setEditingProject(proj)}
                    className="flex flex-col justify-between rounded-xl bg-surface p-4 text-left transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">{proj.name}</span>
                        <Chip size="sm" variant="soft" className="h-5 shrink-0 rounded-full bg-surface-secondary px-2 text-[10px]">
                          {proj.status}
                        </Chip>
                      </div>
                      {subDept && (
                        <p className="text-xs text-muted">
                          <span className="font-mono font-semibold text-accent">{subDept.code}</span>{' '}
                          · {subDept.name} ({subDept.parentLabelName})
                        </p>
                      )}
                    </div>

                    <div className="mt-4 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-muted tabular-nums">
                        <span>
                          {rollup.completedGoals}/{rollup.totalGoals} Meta(s) · {rollup.completedTasks}/
                          {rollup.totalTasks} tarefa(s)
                        </span>
                        <span className="font-semibold text-foreground">
                          {rollup.percentComplete}%
                        </span>
                      </div>
                      <ProgressBar aria-label={proj.name} value={rollup.percentComplete} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DEPARTMENTS (Grandes = Ratio Labels, Menores = Siglas 4 letras) */}
      {mainTab === 'departments' && (
        <div className="space-y-4">
          {/* Grandes Departamentos (antigas labels do Ratio) */}
          <Card className="rounded-xl bg-surface p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Grandes Departamentos ({labels.length})
                </h3>
                <p className="text-xs text-muted">
                  Sincronizados automaticamente com a barra lateral de Departamentos do Ratio.
                </p>
              </div>
              {onOpenLabelDialog && (
                <Button
                  size="sm"
                  variant="primary"
                  onPress={() => onOpenLabelDialog(null)}
                  className="gap-1.5 rounded-lg font-semibold"
                >
                  <Plus size={14} />
                  <span>Novo Grande Departamento</span>
                </Button>
              )}
            </div>
            {labels.length === 0 ? (
              <p className="mt-3 text-xs text-muted">Nenhum grande departamento cadastrado ainda.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {labels.map((lbl) => (
                  <div
                    key={lbl.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-surface-secondary px-2.5 py-1.5 text-xs font-medium text-foreground"
                  >
                    <span>{lbl.name}</span>
                    {onOpenLabelDialog && (
                      <button
                        type="button"
                        aria-label={`Editar ${lbl.name}`}
                        onClick={() => onOpenLabelDialog(lbl)}
                        className="rounded p-0.5 text-muted hover:text-foreground"
                      >
                        <Edit3 size={12} />
                      </button>
                    )}
                    {onDeleteLabel && (
                      <button
                        type="button"
                        aria-label={`Excluir ${lbl.name}`}
                        onClick={() => onDeleteLabel(lbl)}
                        className="rounded p-0.5 text-muted hover:text-danger"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card className="rounded-xl bg-surface p-4 md:p-5 lg:col-span-5">
            <h3 className="text-sm font-semibold text-foreground">
              Novo Departamento Menor
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Grandes Departamentos são as labels do Ratio. Combine a sigla do departamento + atividade (ex.: <code>FIPB</code> = Finanças · Pay Bills).
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Grande Departamento (Label Ratio)
                </label>
                <select
                  value={newDeptParent}
                  onChange={(e) => setNewDeptParent(e.target.value)}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  {labels.length === 0 ? (
                    <option value="Geral">Geral</option>
                  ) : (
                    labels.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                    Sigla
                  </label>
                  <input
                    type="text"
                    maxLength={8}
                    value={newDeptCode}
                    onChange={(e) => {
                      const next = e.target.value.toUpperCase();
                      setNewDeptCode(next);
                      const matchedParent = matchParentLabelByCode(next);
                      if (matchedParent) {
                        setNewDeptParent(matchedParent);
                      }
                    }}
                    placeholder="FIPB"
                    className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 font-mono text-xs uppercase text-foreground placeholder:text-muted"
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                    Atividade / Nome
                  </label>
                  <input
                    type="text"
                    value={newDeptName}
                    onChange={(e) => setNewDeptName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSubDepartment();
                      }
                    }}
                    placeholder="Pagamento de Contas"
                    className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground placeholder:text-muted"
                  />
                </div>
              </div>
              <Button
                size="sm"
                variant="primary"
                isDisabled={!newDeptCode.trim() || !newDeptName.trim()}
                onPress={handleAddSubDepartment}
                className="w-full rounded-lg font-semibold"
              >
                Adicionar Departamento Menor
              </Button>
            </div>
          </Card>

          <Card className="rounded-xl bg-surface p-4 md:p-5 lg:col-span-7">
            <h3 className="text-sm font-semibold text-foreground">
              Departamentos Menores ({state.subDepartments.length})
            </h3>
            {state.subDepartments.length === 0 ? (
              <p className="mt-3 text-xs text-muted">
                Nenhum departamento menor cadastrado ainda.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-separator">
                {state.subDepartments.map((sd) => {
                  const isEditing = editingDeptId === sd.id;
                  if (isEditing) {
                    return (
                      <li key={sd.id} className="space-y-2 py-2.5 text-xs">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <input
                            type="text"
                            maxLength={8}
                            value={editDeptCode}
                            onChange={(e) => {
                              const next = e.target.value.toUpperCase();
                              setEditDeptCode(next);
                              const matched = matchParentLabelByCode(next);
                              if (matched) setEditDeptParent(matched);
                            }}
                            placeholder="Sigla"
                            className="h-8 rounded-lg border border-field-border bg-field px-2 font-mono text-xs uppercase text-foreground sm:col-span-3"
                          />
                          <input
                            type="text"
                            value={editDeptName}
                            onChange={(e) => setEditDeptName(e.target.value)}
                            placeholder="Atividade / Nome"
                            className="h-8 rounded-lg border border-field-border bg-field px-2 text-xs text-foreground sm:col-span-5"
                          />
                          <select
                            value={editDeptParent}
                            onChange={(e) => setEditDeptParent(e.target.value)}
                            className="h-8 rounded-lg border border-field-border bg-field px-2 text-xs text-foreground sm:col-span-4"
                          >
                            {labels.length === 0 ? (
                              <option value="Geral">Geral</option>
                            ) : (
                              labels.map((l) => (
                                <option key={l.id} value={l.name}>
                                  {l.name}
                                </option>
                              ))
                            )}
                          </select>
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onPress={() => setEditingDeptId(null)}
                            className="h-7 rounded-lg text-xs"
                          >
                            Cancelar
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            isDisabled={!editDeptCode.trim() || !editDeptName.trim()}
                            onPress={() => {
                              const cleanCode = editDeptCode.trim().toUpperCase();
                              const cleanName = editDeptName.trim();
                              if (!cleanCode || !cleanName) return;
                              setState((prev) => ({
                                ...prev,
                                subDepartments: prev.subDepartments.map((d) =>
                                  d.id === sd.id
                                    ? {
                                        ...d,
                                        code: cleanCode,
                                        name: cleanName,
                                        parentLabelName: editDeptParent || d.parentLabelName,
                                      }
                                    : d,
                                ),
                              }));
                              setEditingDeptId(null);
                              onShowToast?.(`Departamento ${cleanCode} atualizado!`);
                            }}
                            className="h-7 rounded-lg text-xs font-semibold"
                          >
                            Salvar
                          </Button>
                        </div>
                      </li>
                    );
                  }
                  return (
                    <li
                      key={sd.id}
                      className="flex min-h-[44px] items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono font-semibold text-foreground">
                          {sd.code}
                        </span>
                        <span className="ml-2 font-medium text-foreground">{sd.name}</span>
                        <span className="ml-2 text-muted">· {sd.parentLabelName}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          isIconOnly
                          size="sm"
                          variant="ghost"
                          aria-label={`Editar ${sd.code}`}
                          onPress={() => {
                            setEditingDeptId(sd.id);
                            setEditDeptCode(sd.code);
                            setEditDeptName(sd.name);
                            setEditDeptParent(sd.parentLabelName);
                          }}
                          className="h-7 w-7 rounded-lg text-muted hover:text-foreground"
                        >
                          <Edit3 size={13} />
                        </Button>
                        <Button
                          isIconOnly
                          size="sm"
                          variant="ghost"
                          aria-label={`Copiar prefixo ${sd.code}`}
                          onPress={() => {
                            void navigator.clipboard?.writeText(`${sd.code} - `);
                            onShowToast?.(`Prefixo "${sd.code} - " copiado!`);
                          }}
                          className="h-7 w-7 rounded-lg text-muted hover:text-foreground"
                        >
                          <Copy size={13} />
                        </Button>
                        <Button
                          isIconOnly
                          size="sm"
                          variant="ghost"
                          aria-label={`Remover ${sd.code}`}
                          onPress={() =>
                            setState((prev) => ({
                              ...prev,
                              subDepartments: prev.subDepartments.filter((d) => d.id !== sd.id),
                            }))
                          }
                          className="h-7 w-7 rounded-lg text-muted hover:text-danger"
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          </div>
        </div>
      )}

      {/* MODAL: Edit / Create Goal */}
      <ResponsiveModal
        isOpen={Boolean(editingGoal)}
        onOpenChange={(open) => {
          if (!open) setEditingGoal(null);
        }}
        title={editingGoal?.name ? `Meta: ${editingGoal.name}` : 'Nova Meta'}
        size="lg"
        mobileVariant="full"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            {editingGoal && state.goals.some((g) => g.id === editingGoal.id) ? (
              <Button
                size="sm"
                variant="ghost"
                onPress={() => handleDeleteGoal(editingGoal.id)}
                className="rounded-lg text-danger"
              >
                Excluir
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onPress={() => setEditingGoal(null)}
                className="rounded-lg"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                variant="primary"
                isDisabled={!editingGoal?.name.trim()}
                onPress={handleSaveGoal}
                className="rounded-lg font-semibold"
              >
                Salvar Meta
              </Button>
            </div>
          </div>
        }
      >
        {editingGoal && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Nome da Meta
                </label>
                <input
                  type="text"
                  autoFocus
                  value={editingGoal.name}
                  onChange={(e) => setEditingGoal({ ...editingGoal, name: e.target.value })}
                  placeholder="Ex.: Subir servidor Proxmox do Homelab"
                  className="h-10 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Status
                </label>
                <select
                  value={editingGoal.status}
                  onChange={(e) =>
                    setEditingGoal({ ...editingGoal, status: e.target.value as GoalStatus })
                  }
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  {GOAL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Projeto Associado
                </label>
                <select
                  value={editingGoal.projectId ?? ''}
                  onChange={(e) =>
                    setEditingGoal({
                      ...editingGoal,
                      projectId: e.target.value || undefined,
                    })
                  }
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  <option value="">Sem projeto</option>
                  {state.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Ano de Planejamento
                </label>
                <select
                  value={editingGoal.planningYear}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    const cycles = availableCyclesForYear(y);
                    setEditingGoal({
                      ...editingGoal,
                      planningYear: y,
                      cycleId: cycles[0].id,
                    });
                  }}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  {[currentPlanningYear, currentPlanningYear + 1].map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Ciclo
                </label>
                <select
                  value={editingGoal.cycleId}
                  onChange={(e) => setEditingGoal({ ...editingGoal, cycleId: e.target.value })}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  {availableCyclesForYear(editingGoal.planningYear).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Execução — Início (opcional)
                </label>
                <input
                  type="date"
                  value={editingGoal.executionStart ?? ''}
                  onChange={(e) =>
                    setEditingGoal({ ...editingGoal, executionStart: e.target.value })
                  }
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Execução — Fim (opcional)
                </label>
                <input
                  type="date"
                  value={editingGoal.executionEnd ?? ''}
                  onChange={(e) =>
                    setEditingGoal({ ...editingGoal, executionEnd: e.target.value })
                  }
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
            </div>

            {/* Linked Ratio Tasks — Single smart search/create combobox */}
            <div className="space-y-2.5 rounded-xl bg-surface-secondary p-3.5">
              <p className="text-xs font-semibold text-foreground">
                Tarefas vinculadas (Ratio)
              </p>
              <div className="relative">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTaskTitleForGoal}
                    onFocus={() => setTaskPickerOpen(true)}
                    onBlur={() => {
                      setTimeout(() => setTaskPickerOpen(false), 150);
                    }}
                    onChange={(e) => {
                      setNewTaskTitleForGoal(e.target.value);
                      setTaskPickerOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTaskToGoal(editingGoal);
                        setTaskPickerOpen(false);
                      } else if (e.key === 'Escape') {
                        setTaskPickerOpen(false);
                      }
                    }}
                    placeholder="Buscar tarefa do Ratio ou digitar para criar nova…"
                    className="h-9 flex-1 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={!newTaskTitleForGoal.trim()}
                    onPress={() => {
                      handleAddTaskToGoal(editingGoal);
                      setTaskPickerOpen(false);
                    }}
                    className="h-9 rounded-lg"
                    aria-label="Criar nova tarefa vinculada"
                  >
                    <Plus size={14} />
                  </Button>
                </div>

                {taskPickerOpen && (() => {
                  const q = newTaskTitleForGoal.trim().toLowerCase();
                  const candidates = tasks.filter((t) => {
                    if (t.goalId === editingGoal.id) return false;
                    if (!showCompletedInPicker && t.completed) return false;
                    if (!q) return true;
                    return t.title.toLowerCase().includes(q);
                  });
                  return (
                    <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-56 overflow-y-auto rounded-xl bg-overlay p-1.5 shadow-xl">
                      <div className="mb-1 flex items-center justify-between gap-2 border-b border-separator px-2 pb-1.5">
                        <span className="text-[11px] text-muted">
                          {candidates.length} tarefa(s) encontrada(s)
                        </span>
                        <button
                          type="button"
                          onMouseDown={(ev) => {
                            ev.preventDefault();
                            setShowCompletedInPicker((v) => !v);
                          }}
                          className={cn(
                            'rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors',
                            showCompletedInPicker
                              ? 'bg-accent/20 text-foreground'
                              : 'text-muted hover:bg-surface-secondary hover:text-foreground',
                          )}
                        >
                          {showCompletedInPicker ? 'Ocultar concluídas' : 'Mostrar concluídas'}
                        </button>
                      </div>

                      {candidates.length === 0 ? (
                        <p className="px-2 py-2 text-xs text-muted">
                          Nenhuma tarefa existente encontrada.
                        </p>
                      ) : (
                        <ul className="space-y-0.5">
                          {candidates.slice(0, 12).map((t) => (
                            <li key={t.id}>
                              <button
                                type="button"
                                onMouseDown={(ev) => {
                                  ev.preventDefault();
                                  setTasks((prev) =>
                                    prev.map((x) =>
                                      x.id === t.id
                                        ? {
                                            ...x,
                                            goalId: editingGoal.id,
                                            updatedAt: new Date().toISOString(),
                                          }
                                        : x,
                                    ),
                                  );
                                  setNewTaskTitleForGoal('');
                                  setTaskPickerOpen(false);
                                  onShowToast?.('Tarefa do Ratio associada à Meta!');
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-surface-secondary"
                              >
                                <span className={cn('truncate', t.completed && 'line-through text-muted')}>
                                  {t.title}
                                </span>
                                {t.completed && (
                                  <span className="shrink-0 text-[10px] text-success">Concluída</span>
                                )}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      {newTaskTitleForGoal.trim() && (
                        <button
                          type="button"
                          onMouseDown={(ev) => {
                            ev.preventDefault();
                            handleAddTaskToGoal(editingGoal);
                            setTaskPickerOpen(false);
                          }}
                          className="mt-1 flex w-full items-center gap-1.5 border-t border-separator px-2 pt-2 pb-1 text-left text-xs font-semibold text-accent hover:underline"
                        >
                          <Plus size={13} />
                          <span className="truncate">
                            Criar nova tarefa: &quot;{newTaskTitleForGoal.trim()}&quot;
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
              {(() => {
                const linked = tasks.filter((t) => t.goalId === editingGoal.id);
                if (linked.length === 0) return null;
                const openLinked = linked.filter((t) => !t.completed);
                const doneLinked = linked.filter((t) => t.completed);

                const renderLinkedRow = (t: PriorityTask) => (
                  <li
                    key={t.id}
                    className="flex min-h-[36px] items-center justify-between gap-2 py-1.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={t.completed}
                        aria-label={
                          t.completed
                            ? `Desmarcar "${t.title}" como concluída`
                            : `Marcar "${t.title}" como concluída`
                        }
                        onClick={() => {
                          const nowIso = new Date().toISOString();
                          setTasks((prev) =>
                            prev.map((x) =>
                              x.id === t.id
                                ? {
                                    ...x,
                                    completed: !x.completed,
                                    completedAt: !x.completed ? nowIso : undefined,
                                    updatedAt: nowIso,
                                  }
                                : x,
                            ),
                          );
                        }}
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-focus',
                          t.completed
                            ? 'border-success bg-success text-white'
                            : 'border-muted/60 bg-transparent hover:border-accent',
                        )}
                      >
                        {t.completed && <Check size={12} strokeWidth={3} />}
                      </button>
                      <span className={cn('truncate', t.completed && 'line-through text-muted')}>
                        {t.title}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setTasks((prev) =>
                          prev.map((x) =>
                            x.id === t.id ? { ...x, goalId: undefined } : x,
                          ),
                        )
                      }
                      className="shrink-0 text-[11px] text-muted hover:text-danger"
                    >
                      Desvincular
                    </button>
                  </li>
                );

                return (
                  <div className="space-y-2">
                    {openLinked.length > 0 && (
                      <ul className="divide-y divide-separator">
                        {openLinked.map(renderLinkedRow)}
                      </ul>
                    )}
                    {doneLinked.length > 0 && (
                      <div className={cn(openLinked.length > 0 && 'border-t border-separator pt-2')}>
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                          Concluídas ({doneLinked.length})
                        </p>
                        <ul className="divide-y divide-separator">
                          {doneLinked.map(renderLinkedRow)}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Markdown notes */}
            <div>
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted">
                Notas da Meta (Markdown)
              </p>
              <MarkdownEditor
                docId={editingGoal.id}
                value={editingGoal.markdown ?? ''}
                onChange={(md) => setEditingGoal({ ...editingGoal, markdown: md })}
                placeholder="Detalhe critérios de sucesso e anotações em Markdown…"
                minHeightClass="min-h-[160px]"
              />
            </div>
          </div>
        )}
      </ResponsiveModal>

      {/* MODAL: Edit / Create Project */}
      <ResponsiveModal
        isOpen={Boolean(editingProject)}
        onOpenChange={(open) => {
          if (!open) setEditingProject(null);
        }}
        title={editingProject?.name ? `Projeto: ${editingProject.name}` : 'Novo Projeto'}
        size="lg"
        mobileVariant="full"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            {editingProject && state.projects.some((p) => p.id === editingProject.id) ? (
              <Button
                size="sm"
                variant="ghost"
                onPress={() => handleDeleteProject(editingProject.id)}
                className="rounded-lg text-danger"
              >
                Excluir
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onPress={() => setEditingProject(null)}
                className="rounded-lg"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                variant="primary"
                isDisabled={!editingProject?.name.trim()}
                onPress={handleSaveProject}
                className="rounded-lg font-semibold"
              >
                Salvar Projeto
              </Button>
            </div>
          </div>
        }
      >
        {editingProject && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Nome do Projeto
                </label>
                <input
                  type="text"
                  autoFocus
                  value={editingProject.name}
                  onChange={(e) => setEditingProject({ ...editingProject, name: e.target.value })}
                  placeholder="Ex.: Homelab"
                  className="h-10 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Status
                </label>
                <select
                  value={editingProject.status}
                  onChange={(e) =>
                    setEditingProject({
                      ...editingProject,
                      status: e.target.value as ProjectStatus,
                    })
                  }
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  {PROJECT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                  Departamento Menor
                </label>
                <select
                  value={editingProject.subDepartmentId ?? ''}
                  onChange={(e) =>
                    setEditingProject({
                      ...editingProject,
                      subDepartmentId: e.target.value || undefined,
                    })
                  }
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  <option value="">Sem departamento</option>
                  {state.subDepartments.map((sd) => (
                    <option key={sd.id} value={sd.id}>
                      {sd.code} — {sd.name} ({sd.parentLabelName})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted">
                Documentação do Projeto (Markdown)
              </p>
              <MarkdownEditor
                docId={editingProject.id}
                value={editingProject.markdown ?? ''}
                onChange={(md) => setEditingProject({ ...editingProject, markdown: md })}
                placeholder="Descreva o escopo, arquitetura e decisões do projeto em Markdown…"
                minHeightClass="min-h-[200px]"
              />
            </div>
          </div>
        )}
      </ResponsiveModal>
    </div>
  );
}
