import type { PriorityTask } from './priority';

export type ProjectStatus =
  | 'Planejando'
  | 'Consolidado'
  | 'Em Andamento'
  | 'Finalizado'
  | 'Arquivado';

export const PROJECT_STATUSES: ProjectStatus[] = [
  'Planejando',
  'Consolidado',
  'Em Andamento',
  'Finalizado',
  'Arquivado',
];

export type GoalStatus =
  | 'Não Iniciado'
  | 'Em execução'
  | 'Adiado'
  | 'Finalizado'
  | 'Cancelado';

export const GOAL_STATUSES: GoalStatus[] = [
  'Não Iniciado',
  'Em execução',
  'Adiado',
  'Finalizado',
  'Cancelado',
];

export interface SubDepartment {
  id: string;
  /** Grande Departamento = name of a Ratio TaskLabel */
  parentLabelName: string;
  /** Short uppercase code, e.g. "FIPB" */
  code: string;
  /** Human-readable activity name, e.g. "Pagamento de Contas" */
  name: string;
  updatedAt: number;
}

export interface ProjectItem {
  id: string;
  name: string;
  status: ProjectStatus;
  subDepartmentId?: string;
  /** Pure Markdown project notes */
  markdown?: string;
  createdAt: number;
  updatedAt: number;
}

export interface GoalItem {
  id: string;
  name: string;
  status: GoalStatus;
  planningYear: number;
  cycleId: string;
  /** 1:N relation — a Goal belongs to at most one Project */
  projectId?: string;
  /** Independent execution period (not bound to Cycle interval) */
  executionStart?: string;
  executionEnd?: string;
  /** Pure Markdown goal notes */
  markdown?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectsGoalsState {
  subDepartments: SubDepartment[];
  projects: ProjectItem[];
  goals: GoalItem[];
}

export const EMPTY_PROJECTS_GOALS_STATE: ProjectsGoalsState = {
  subDepartments: [],
  projects: [],
  goals: [],
};

export interface GoalTaskRollup {
  totalTasks: number;
  completedTasks: number;
  percentComplete: number;
}

export function computeGoalTaskRollup(
  goalId: string,
  tasks: PriorityTask[],
): GoalTaskRollup {
  let totalTasks = 0;
  let completedTasks = 0;
  for (const t of tasks) {
    if (t.goalId === goalId) {
      totalTasks += 1;
      if (t.completed) completedTasks += 1;
    }
  }
  const percentComplete =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  return { totalTasks, completedTasks, percentComplete };
}

export function computeProjectRollup(
  projectId: string,
  goals: GoalItem[],
  tasks: PriorityTask[],
): {
  totalGoals: number;
  completedGoals: number;
  totalTasks: number;
  completedTasks: number;
  percentComplete: number;
} {
  const projectGoals = goals.filter((g) => g.projectId === projectId);
  const totalGoals = projectGoals.length;
  const completedGoals = projectGoals.filter((g) => g.status === 'Finalizado').length;
  let totalTasks = 0;
  let completedTasks = 0;
  for (const g of projectGoals) {
    const r = computeGoalTaskRollup(g.id, tasks);
    totalTasks += r.totalTasks;
    completedTasks += r.completedTasks;
  }
  const percentComplete =
    totalTasks > 0
      ? Math.round((completedTasks / totalTasks) * 100)
      : totalGoals > 0
        ? Math.round((completedGoals / totalGoals) * 100)
        : 0;
  return { totalGoals, completedGoals, totalTasks, completedTasks, percentComplete };
}

export function formatTaskTitleWithCode(code: string, title: string): string {
  const cleanCode = code.trim().toUpperCase();
  const cleanTitle = title.trim();
  if (!cleanCode) return cleanTitle;
  const prefixRe = new RegExp(`^${cleanCode}\\s*[-—:]?\\s*`, 'i');
  if (prefixRe.test(cleanTitle)) return cleanTitle;
  return `${cleanCode} - ${cleanTitle}`;
}

function mergeByUpdatedAt<T extends { id: string; updatedAt: number }>(
  local: T[],
  remote: T[],
): T[] {
  const map = new Map<string, T>();
  for (const item of remote) map.set(item.id, item);
  for (const item of local) {
    const existing = map.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

export function mergeProjectsGoalsState(
  local: ProjectsGoalsState,
  remote: ProjectsGoalsState,
): ProjectsGoalsState {
  return {
    subDepartments: mergeByUpdatedAt(
      local?.subDepartments ?? [],
      remote?.subDepartments ?? [],
    ),
    projects: mergeByUpdatedAt(local?.projects ?? [], remote?.projects ?? []),
    goals: mergeByUpdatedAt(local?.goals ?? [], remote?.goals ?? []),
  };
}
