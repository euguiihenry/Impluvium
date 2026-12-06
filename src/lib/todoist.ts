import type { PriorityTask } from './priority';
import { calculatePriority } from './priority';

export interface TodoistProject {
  id: string;
  name: string;
  is_inbox_project?: boolean;
}

export interface TodoistLabel {
  id: string;
  name: string;
  color?: string;
}

export interface TodoistTask {
  id: string;
  content: string;
  description: string;
  project_id: string;
  priority: 1 | 2 | 3 | 4;
  labels?: string[];
  due?: {
    date?: string;
    datetime?: string;
    string?: string;
  } | null;
}

const TODOIST_BASE = '/api/todoist';

async function todoistFetch<T>(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<T> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new Error('Informe o API Token do Todoist nas configurações.');
  }

  const res = await fetch(`${TODOIST_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403) {
      throw new Error('Token do Todoist inválido ou sem permissão.');
    }
    throw new Error(`Erro Todoist (${res.status}): ${errText || res.statusText}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

function unwrapPaginated<T>(data: { results?: T[] } | T[]): T[] {
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.results) ? data.results : [];
}

export async function fetchTodoistProjects(token: string): Promise<TodoistProject[]> {
  const data = await todoistFetch<{ results?: TodoistProject[] } | TodoistProject[]>(
    '/projects',
    token
  );
  return unwrapPaginated(data);
}

export async function fetchTodoistLabels(token: string): Promise<TodoistLabel[]> {
  const data = await todoistFetch<{ results?: TodoistLabel[] } | TodoistLabel[]>(
    '/labels',
    token
  );
  return unwrapPaginated(data);
}

export async function fetchTodoistActiveTasks(
  token: string,
  projectId?: string
): Promise<TodoistTask[]> {
  const allTasks: TodoistTask[] = [];
  let cursor: string | null = null;

  do {
    const params = new URLSearchParams();
    if (projectId) params.set('project_id', projectId);
    if (cursor) params.set('cursor', cursor);
    const qs = params.toString();

    const data = await todoistFetch<{ results?: TodoistTask[]; next_cursor?: string | null } | TodoistTask[]>(
      `/tasks${qs ? `?${qs}` : ''}`,
      token
    );

    if (Array.isArray(data)) {
      allTasks.push(...data);
      cursor = null;
    } else {
      allTasks.push(...(data.results ?? []));
      cursor = data.next_cursor ?? null;
    }
  } while (cursor);

  return allTasks;
}

export async function createTodoistTask(
  token: string,
  task: PriorityTask,
  projectId?: string
): Promise<TodoistTask> {
  const calc = calculatePriority(task.category, task.taskCount);
  const scoreBadge = calc.score !== null ? `[P${calc.score}]` : '[FIXO]';
  const subtypeTag =
    task.category === 'incidente_solicitacao' && task.inpSubtype
      ? ` (${task.inpSubtype === 'incidente' ? 'Incidente' : 'Solicitação'})`
      : '';

  const payload: Record<string, unknown> = {
    content: `${scoreBadge} ${task.title}`,
    description: `Qtd tarefas: ${task.taskCount} | ${calc.sizeLabel}${subtypeTag}${
      task.notes ? `\n${task.notes}` : ''
    }`,
    priority: calc.todoistPriority,
    labels: task.labels ?? [],
  };

  if (projectId) {
    payload.project_id = projectId;
  }
  if (task.scheduledAt) {
    payload.due_datetime = new Date(task.scheduledAt).toISOString();
  }

  return todoistFetch<TodoistTask>('/tasks', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function closeTodoistTask(token: string, todoistId: string): Promise<void> {
  await todoistFetch<void>(`/tasks/${encodeURIComponent(todoistId)}/close`, token, {
    method: 'POST',
  });
}

export async function reopenTodoistTask(token: string, todoistId: string): Promise<void> {
  await todoistFetch<void>(`/tasks/${encodeURIComponent(todoistId)}/reopen`, token, {
    method: 'POST',
  });
}

export async function updateTodoistTaskPriority(
  token: string,
  task: PriorityTask
): Promise<void> {
  if (!task.todoistId) return;
  const calc = calculatePriority(task.category, task.taskCount);
  const scoreBadge = calc.score !== null ? `[P${calc.score}]` : '[FIXO]';
  const cleanTitle = task.title.replace(/^\[(P\d+|FIXO)\]\s*/i, '');

  await todoistFetch<TodoistTask>(`/tasks/${encodeURIComponent(task.todoistId)}`, token, {
    method: 'POST',
    body: JSON.stringify({
      content: `${scoreBadge} ${cleanTitle}`,
      priority: calc.todoistPriority,
      labels: task.labels ?? [],
    }),
  });
}
