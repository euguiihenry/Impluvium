import {
  calculateTaskPriority,
  matchCategoryByText,
  parseTaskInput,
  type PriorityTask,
  type SubtaskItem,
  type TagColorKey,
  type TaskCategory,
  type UserCategory,
} from './priority';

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
  parent_id?: string | null;
  priority: 1 | 2 | 3 | 4;
  labels?: string[];
  added_at?: string;
  created_at?: string;
  due?: {
    date?: string;
    datetime?: string;
    string?: string;
    is_recurring?: boolean;
  } | null;
  duration?: {
    amount: number;
    unit: 'minute' | 'day';
  } | null;
}

export interface TodoistComment {
  id: string;
  task_id?: string;
  project_id?: string;
  posted_at?: string;
  posted_uid?: string;
  content: string;
  attachment?: {
    file_name?: string;
    file_url?: string;
    file_type?: string;
    resource_type?: string;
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

const TODOIST_COLOR_MAP: Record<string, TagColorKey> = {
  berry_red: 'red',
  red: 'red',
  salmon: 'red',
  orange: 'orange',
  yellow: 'amber',
  olive_green: 'green',
  lime_green: 'green',
  green: 'green',
  mint_green: 'teal',
  teal: 'teal',
  sky_blue: 'blue',
  light_blue: 'blue',
  blue: 'blue',
  grape: 'purple',
  violet: 'purple',
  lavender: 'purple',
  magenta: 'pink',
  charcoal: 'gray',
  grey: 'gray',
  taupe: 'gray',
};

export function mapTodoistColorToTagColor(color?: string): TagColorKey {
  if (!color) return 'gray';
  return TODOIST_COLOR_MAP[color.toLowerCase()] ?? 'gray';
}

const TAG_TO_TODOIST_COLOR: Record<TagColorKey, string> = {
  red: 'red',
  orange: 'orange',
  amber: 'yellow',
  green: 'green',
  teal: 'teal',
  blue: 'blue',
  purple: 'violet',
  pink: 'magenta',
  gray: 'charcoal',
};

export function mapTagColorToTodoistColor(color: TagColorKey): string {
  return TAG_TO_TODOIST_COLOR[color] ?? 'charcoal';
}

export function toLocalScheduleString(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!trimmed.includes('T')) return trimmed;
  // Floating time without timezone offset (e.g. 2026-12-08T16:00:00)
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    return trimmed.slice(0, 16);
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed.slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function todoistTaskToPriorityTask(
  t: TodoistTask,
  existing?: PriorityTask,
  categories?: UserCategory[],
  childSubtasks?: SubtaskItem[]
): PriorityTask {
  const rawContent = (t.content || '').trim();
  const isFixed = /^\[FIXO\]/i.test(rawContent);
  const cleanTitle = rawContent.replace(/^\[(P\d+|FIXO)\]\s*/i, '').trim() || rawContent;
  const parsedInput = parseTaskInput(cleanTitle);
  const code = existing?.code ?? parsedInput.code;

  const taskLabels = Array.isArray(t.labels) ? t.labels : [];
  const isWorkTask = taskLabels.some(
    (l) => /wo\s*-\s*work/i.test(l) || l.trim().toLowerCase() === 'work'
  );

  let category: TaskCategory = existing?.category ?? 'pessoal';
  if (!existing || (!isWorkTask && existing.category !== 'rdm_fixo' && !/\b(wosgb|woctie)\b/i.test(cleanTitle))) {
    if (isFixed || (code && code.startsWith('RDM'))) {
      category = 'rdm_fixo';
    } else if (/\bwosgb\b/i.test(cleanTitle)) {
      category = 'apex';
    } else if (/\bwoctie\b/i.test(cleanTitle)) {
      if (code && code.startsWith('OCR')) {
        category = 'ocr';
      } else if (code && code.startsWith('INP')) {
        category = 'incidente_solicitacao';
      } else {
        category = 'tarefa_dev';
      }
    } else if (isWorkTask) {
      if (code && code.startsWith('INP')) {
        category = 'incidente_solicitacao';
      } else if (code && code.startsWith('OCR')) {
        category = 'ocr';
      } else if (/apex/i.test(cleanTitle)) {
        category = 'apex';
      } else if (t.priority === 4) {
        category = 'incidente_solicitacao';
      } else if (t.priority === 3) {
        category = 'tarefa_dev';
      } else if (t.priority === 2) {
        category = 'ocr';
      } else {
        category = 'apex';
      }
    } else {
      category = 'pessoal';
    }
  }

  let taskCount =
    childSubtasks && childSubtasks.length > 0
      ? childSubtasks.length
      : existing?.taskCount ?? 0;
  if ((!childSubtasks || childSubtasks.length === 0) && !existing && t.description) {
    const qtyMatch = t.description.match(/(?:ST|Qtd tarefas):\s*(\d+)/i);
    if (qtyMatch) {
      const parsed = Number.parseInt(qtyMatch[1], 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        taskCount = parsed;
      }
    }
  }

  const importedDuration = t.duration?.amount
    ? t.duration.unit === 'day'
      ? t.duration.amount * 1440
      : t.duration.amount
    : undefined;

  const dueHasTime = Boolean(t.due?.datetime || (t.due?.date && t.due.date.includes('T')));
  if (dueHasTime) {
    category = 'rdm_fixo';
  }

  const matchedCat =
    categories && categories.length > 0
      ? matchCategoryByText(cleanTitle, taskLabels, categories)
      : null;

  return {
    id: existing?.id ?? `todoist-${t.id}`,
    title: cleanTitle,
    code,
    category,
    categoryId: existing?.categoryId ?? matchedCat?.category.id,
    scaleId: existing?.scaleId ?? matchedCat?.scale.id,
    inpSubtype: null,
    taskCount,
    labels: Array.isArray(t.labels) ? t.labels : [],
    completed: false,
    createdAt: existing?.createdAt ?? t.added_at ?? t.created_at ?? new Date().toISOString(),
    scheduledAt: toLocalScheduleString(t.due?.datetime || t.due?.date) || existing?.scheduledAt,
    durationMinutes: importedDuration ?? existing?.durationMinutes,
    isRecurring: Boolean(t.due?.is_recurring),
    dueString: t.due?.string || existing?.dueString,
    subtasks:
      childSubtasks && childSubtasks.length > 0
        ? childSubtasks
        : existing?.subtasks,
    todoistId: t.id,
    todoistProjectId: t.project_id,
    notes: existing?.notes ?? (t.description || undefined),
  };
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

export async function createTodoistLabel(
  token: string,
  name: string,
  color: TagColorKey
): Promise<TodoistLabel> {
  return todoistFetch<TodoistLabel>('/labels', token, {
    method: 'POST',
    body: JSON.stringify({
      name: name.trim(),
      color: mapTagColorToTodoistColor(color),
    }),
  });
}

export async function updateTodoistLabel(
  token: string,
  labelId: string,
  name: string,
  color: TagColorKey
): Promise<TodoistLabel> {
  return todoistFetch<TodoistLabel>(`/labels/${encodeURIComponent(labelId)}`, token, {
    method: 'POST',
    body: JSON.stringify({
      name: name.trim(),
      color: mapTagColorToTodoistColor(color),
    }),
  });
}

export async function deleteTodoistLabel(token: string, labelId: string): Promise<void> {
  await todoistFetch<void>(`/labels/${encodeURIComponent(labelId)}`, token, {
    method: 'DELETE',
  });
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

function buildTodoistDueString(task: PriorityTask): string | null {
  if (!task.isRecurring || !task.dueString?.trim()) return null;
  let str = task.dueString.trim();
  if (task.scheduledAt) {
    const [datePart, timePart] = task.scheduledAt.split('T');
    if (datePart && !/starting\s+\d{4}-\d{2}-\d{2}/i.test(str)) {
      str = `${str} starting ${datePart}`;
    }
    if (timePart && !/\b\d{1,2}:\d{2}\b/.test(str)) {
      str = `${str} at ${timePart.slice(0, 5)}`;
    }
  }
  return str;
}

export async function createTodoistTask(
  token: string,
  task: PriorityTask,
  projectId?: string,
  categories?: UserCategory[]
): Promise<TodoistTask> {
  const calc = calculateTaskPriority(task, categories);
  const scoreBadge = calc.score !== null ? `[P${calc.score}]` : '[FIXO]';

  const payload: Record<string, unknown> = {
    content: `${scoreBadge} ${task.title}`,
    description: `ST: ${task.taskCount} | ${calc.sizeLabel}${
      task.notes ? `\n${task.notes}` : ''
    }`,
    priority: calc.todoistPriority,
    labels: task.labels ?? [],
  };

  if (projectId) {
    payload.project_id = projectId;
  }
  const recurringStr = buildTodoistDueString(task);
  if (recurringStr) {
    payload.due_string = recurringStr;
  } else if (task.scheduledAt) {
    if (task.scheduledAt.includes('T')) {
      payload.due_datetime = new Date(task.scheduledAt).toISOString();
    } else {
      payload.due_date = task.scheduledAt;
    }
  }
  if (task.durationMinutes && task.durationMinutes > 0) {
    payload.duration = task.durationMinutes;
    payload.duration_unit = 'minute';
  }

  return todoistFetch<TodoistTask>('/tasks', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchTodoistTask(
  token: string,
  todoistId: string
): Promise<TodoistTask> {
  return todoistFetch<TodoistTask>(`/tasks/${encodeURIComponent(todoistId)}`, token);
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

export async function deleteTodoistTask(token: string, todoistId: string): Promise<void> {
  await todoistFetch<void>(`/tasks/${encodeURIComponent(todoistId)}`, token, {
    method: 'DELETE',
  });
}

export async function createTodoistSubtask(
  token: string,
  parentTodoistId: string,
  title: string,
  projectId?: string
): Promise<TodoistTask> {
  const payload: Record<string, unknown> = {
    content: title.trim(),
    parent_id: parentTodoistId,
  };
  if (projectId) payload.project_id = projectId;
  return todoistFetch<TodoistTask>('/tasks', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateTodoistTask(
  token: string,
  task: PriorityTask,
  categories?: UserCategory[]
): Promise<void> {
  if (!task.todoistId) return;
  const calc = calculateTaskPriority(task, categories);
  const scoreBadge = calc.score !== null ? `[P${calc.score}]` : '[FIXO]';
  const cleanTitle = task.title.replace(/^\[(P\d+|FIXO)\]\s*/i, '');

  const payload: Record<string, unknown> = {
    content: `${scoreBadge} ${cleanTitle}`,
    description: `ST: ${task.taskCount} | ${calc.sizeLabel}${task.notes ? `\n${task.notes}` : ''}`,
    priority: calc.todoistPriority,
    labels: task.labels ?? [],
  };

  const recurringStr = buildTodoistDueString(task);
  if (recurringStr) {
    payload.due_string = recurringStr;
  } else if (task.scheduledAt) {
    if (task.scheduledAt.includes('T')) {
      payload.due_datetime = new Date(task.scheduledAt).toISOString();
    } else {
      payload.due_date = task.scheduledAt;
    }
  } else {
    payload.due_string = 'no date';
  }
  if (task.durationMinutes && task.durationMinutes > 0) {
    payload.duration = task.durationMinutes;
    payload.duration_unit = 'minute';
  }

  await todoistFetch<TodoistTask>(`/tasks/${encodeURIComponent(task.todoistId)}`, token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateTodoistTaskPriority(
  token: string,
  task: PriorityTask,
  categories?: UserCategory[]
): Promise<void> {
  if (!task.todoistId) return;
  const calc = calculateTaskPriority(task, categories);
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

export async function fetchTodoistComments(
  token: string,
  taskId: string
): Promise<TodoistComment[]> {
  const allComments: TodoistComment[] = [];
  let cursor: string | null = null;

  do {
    const params = new URLSearchParams({ task_id: taskId });
    if (cursor) params.set('cursor', cursor);

    const data = await todoistFetch<
      { results?: TodoistComment[]; next_cursor?: string | null } | TodoistComment[]
    >(`/comments?${params.toString()}`, token);

    if (Array.isArray(data)) {
      allComments.push(...data);
      cursor = null;
    } else {
      allComments.push(...(data.results ?? []));
      cursor = data.next_cursor ?? null;
    }
  } while (cursor);

  return allComments;
}

export async function createTodoistComment(
  token: string,
  taskId: string,
  content: string
): Promise<TodoistComment> {
  return todoistFetch<TodoistComment>('/comments', token, {
    method: 'POST',
    body: JSON.stringify({
      task_id: taskId,
      content: content.trim(),
    }),
  });
}

export async function deleteTodoistComment(
  token: string,
  commentId: string
): Promise<void> {
  await todoistFetch<void>(`/comments/${encodeURIComponent(commentId)}`, token, {
    method: 'DELETE',
  });
}
