/**
 * Read-only legacy Google Tasks importer used once to migrate tasks from
 * "RT - Ratio Tasks" into Drive appDataFolder (tasks.json).
 * No write operations exist here — Google Tasks is retired.
 */
import type { InpSubtype, PriorityTask, TaskCategory } from './priority';

const TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1';

export interface LegacyGoogleTaskListItem {
  id: string;
  title: string;
}

export interface LegacyGoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string | null;
  completed?: string | null;
  parent?: string;
  updated?: string;
  deleted?: boolean;
}

export interface RatioTaskMeta {
  rid?: string;
  code?: string | null;
  category?: string;
  categoryId?: string;
  scaleId?: string;
  inpSubtype?: string | null;
  labels?: string[];
  count?: number;
  scheduledAt?: string;
  durationMinutes?: number;
  isRecurring?: boolean;
  dueString?: string;
}

const RATIO_META_REGEX = /\[ratio:(\{[\s\S]*?\})\]\s*$/;

export function toLocalScheduleString(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 16);
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseRatioMetaFromNotes(notes?: string): {
  plainNotes: string;
  meta: RatioTaskMeta | null;
} {
  if (!notes) return { plainNotes: '', meta: null };
  const match = notes.match(RATIO_META_REGEX);
  if (!match) return { plainNotes: notes.trim(), meta: null };
  try {
    const meta = JSON.parse(match[1]) as RatioTaskMeta;
    const plainNotes = notes.replace(RATIO_META_REGEX, '').trim();
    return { plainNotes, meta };
  } catch {
    return { plainNotes: notes.trim(), meta: null };
  }
}

async function legacyTasksGet<T>(accessToken: string, path: string): Promise<T> {
  const res = await fetch(`${TASKS_API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(errText || `Google Tasks API error (${res.status})`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

export async function listLegacyGoogleTaskLists(
  accessToken: string,
): Promise<LegacyGoogleTaskListItem[]> {
  const data = await legacyTasksGet<{ items?: LegacyGoogleTaskListItem[] }>(
    accessToken,
    '/users/@me/lists',
  );
  return data.items || [];
}

export async function fetchLegacyGoogleTasks(
  accessToken: string,
  taskListId: string,
): Promise<LegacyGoogleTaskItem[]> {
  const allItems: LegacyGoogleTaskItem[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      showCompleted: 'true',
      showHidden: 'true',
      maxResults: '100',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await legacyTasksGet<{
      items?: LegacyGoogleTaskItem[];
      nextPageToken?: string;
    }>(
      accessToken,
      `/lists/${encodeURIComponent(taskListId)}/tasks?${params.toString()}`,
    );

    if (Array.isArray(data.items)) {
      allItems.push(...data.items.filter((i) => !i.deleted));
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return allItems;
}

export function legacyGoogleTaskToPriorityTask(
  gTask: LegacyGoogleTaskItem,
  existingLocal?: PriorityTask,
): PriorityTask {
  const { plainNotes, meta } = parseRatioMetaFromNotes(gTask.notes);
  const dueFromGoogle = gTask.due ? gTask.due.slice(0, 10) : undefined;
  const scheduledAt = meta?.scheduledAt ?? existingLocal?.scheduledAt ?? dueFromGoogle;

  return {
    id: existingLocal?.id ?? meta?.rid ?? `legacy-gt-${gTask.id}`,
    title: gTask.title || existingLocal?.title || '(Sem título)',
    notes: plainNotes || existingLocal?.notes || undefined,
    code: meta?.code ?? existingLocal?.code ?? null,
    category: ((meta?.category as TaskCategory) ?? existingLocal?.category ?? 'tarefa_dev'),
    categoryId: meta?.categoryId ?? existingLocal?.categoryId,
    scaleId: meta?.scaleId ?? existingLocal?.scaleId,
    inpSubtype: ((meta?.inpSubtype as InpSubtype | null) ?? existingLocal?.inpSubtype ?? null),
    taskCount: meta?.count ?? existingLocal?.taskCount ?? 0,
    subtasks: existingLocal?.subtasks ?? [],
    labels: meta?.labels ?? existingLocal?.labels ?? [],
    completed: gTask.status === 'completed',
    completedAt:
      gTask.status === 'completed'
        ? gTask.completed ?? existingLocal?.completedAt ?? new Date().toISOString()
        : undefined,
    createdAt: existingLocal?.createdAt ?? gTask.updated ?? new Date().toISOString(),
    updatedAt: existingLocal?.updatedAt ?? gTask.updated ?? Date.now(),
    scheduledAt,
    durationMinutes: meta?.durationMinutes ?? existingLocal?.durationMinutes,
    isRecurring: meta?.isRecurring ?? existingLocal?.isRecurring,
    dueString: meta?.dueString ?? existingLocal?.dueString,
  };
}
