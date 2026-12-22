import {
  fetchGoogleWithAuth,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
  type GoogleCalendarItem,
} from './googleCalendar';
import {
  CATEGORY_META,
  calculateTaskPriority,
  type PriorityTask,
  type UserCategory,
} from './priority';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

export const RATIO_CALENDAR_SUMMARY = 'Impluvium';
export const LEGACY_RATIO_CALENDAR_SUMMARY = 'RA - Ratio';
export const RATIO_CALENDAR_DESCRIPTION =
  'Tarefas (Ratio) e blocos de tempo (Cronos) do Impluvium. Gerenciado automaticamente.';
export const RATIO_CALENDAR_BG = '#e4ad1c';
export const RATIO_CALENDAR_FG = '#000000';
const colorAppliedCalendarIds = new Set<string>();
export const RATIO_TASK_KIND = 'ratio-task';
export const CRONOS_ENTRY_KIND = 'cronos-entry';
export const DEFAULT_TASK_DURATION_MINUTES = 60;
export const COMPLETED_EVENT_COLOR_ID = '8'; // Graphite

export interface RatioCalendarEventPayload {
  summary: string;
  description: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  colorId?: string;
  recurrence?: string[];
  reminders: {
    useDefault: false;
    overrides: Array<{ method: 'popup' | 'email'; minutes: number }>;
  };
  extendedProperties: {
    private: {
      impluviumRid: string;
      impluviumKind: typeof RATIO_TASK_KIND;
    };
  };
}

export function isRatioMirrorEvent(
  ev: Pick<GoogleCalendarEventItem, 'extendedProperties' | 'calendarId'>,
  ratioCalendarId?: string | null,
): boolean {
  const kind = ev.extendedProperties?.private?.impluviumKind;
  if (kind === CRONOS_ENTRY_KIND) return false;
  if (kind === RATIO_TASK_KIND) return true;
  if (ratioCalendarId && ev.calendarId === ratioCalendarId) return true;
  return false;
}

export function isRatioCalendar(
  cal: Pick<GoogleCalendarItem, 'id' | 'summary'>,
  ratioCalendarId?: string | null,
): boolean {
  if (ratioCalendarId && cal.id === ratioCalendarId) return true;
  const s = (cal.summary || '').trim().toLowerCase();
  return (
    s === RATIO_CALENDAR_SUMMARY.toLowerCase() ||
    s === LEGACY_RATIO_CALENDAR_SUMMARY.toLowerCase()
  );
}

export function mapSimpleRecurrenceToRRule(
  dueString?: string,
  isRecurring?: boolean,
): string[] | undefined {
  if (!isRecurring) return undefined;
  const s = (dueString || '').trim().toLowerCase();
  if (!s) return undefined;
  if (/\b(todo\s+dia|todos\s+os\s+dias|di[aá]ri[ao]|daily)\b/.test(s)) {
    return ['RRULE:FREQ=DAILY'];
  }
  if (/\b(toda\s+semana|semanal|weekly)\b/.test(s)) {
    return ['RRULE:FREQ=WEEKLY'];
  }
  if (/\b(todo\s+m[eê]s|mensal|monthly)\b/.test(s)) {
    return ['RRULE:FREQ=MONTHLY'];
  }
  return undefined;
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function addMinutesToLocalDateTime(localDt: string, minutes: number): string {
  const m = localDt.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return localDt;
  const [, yy, mm, dd, hh, min] = m;
  const dt = new Date(
    Date.UTC(Number(yy), Number(mm) - 1, Number(dd), Number(hh), Number(min) + minutes),
  );
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:00`;
}

function normalizeLocalDateTime(raw: string): string {
  const m = raw.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  if (!m) return raw;
  return `${m[1]}:00`;
}

export function taskToCalendarEvent(
  task: PriorityTask,
  options: {
    timeZone?: string;
    categories?: UserCategory[];
    appUrl?: string;
  } = {},
): RatioCalendarEventPayload | null {
  const scheduled = task.scheduledAt?.trim();
  if (!scheduled) return null;

  const tz =
    options.timeZone ||
    (typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : 'UTC') ||
    'UTC';

  const cleanTitle = (task.title || 'Tarefa sem título').trim();
  const summary = task.completed
    ? cleanTitle.startsWith('✅ ')
      ? cleanTitle
      : `✅ ${cleanTitle}`
    : cleanTitle;

  const calc = calculateTaskPriority(task, options.categories);
  const priorityLabel =
    calc.score !== null ? `Prioridade P${calc.score}` : 'Prioridade fixa';
  const categoryLabel =
    CATEGORY_META[task.category]?.shortLabel || task.category || 'Ratio';
  const descParts: string[] = [];
  if (task.notes?.trim()) descParts.push(task.notes.trim());
  descParts.push(`${priorityLabel} • ${categoryLabel}`);
  if (options.appUrl) descParts.push(`Abrir no Impluvium: ${options.appUrl}`);

  const recurrence = mapSimpleRecurrenceToRRule(task.dueString, task.isRecurring);
  const base: Omit<RatioCalendarEventPayload, 'start' | 'end'> = {
    summary,
    description: descParts.join('\n\n'),
    ...(task.completed ? { colorId: COMPLETED_EVENT_COLOR_ID } : {}),
    ...(recurrence ? { recurrence } : {}),
    reminders: {
      useDefault: false,
      overrides: [],
    },
    extendedProperties: {
      private: {
        impluviumRid: task.id,
        impluviumKind: RATIO_TASK_KIND,
      },
    },
  };

  if (scheduled.includes('T')) {
    const startDt = normalizeLocalDateTime(scheduled);
    const durationMin = Math.max(
      15,
      Math.round(task.durationMinutes || DEFAULT_TASK_DURATION_MINUTES),
    );
    const endDt = addMinutesToLocalDateTime(startDt, durationMin);
    return {
      ...base,
      start: { dateTime: startDt, timeZone: tz },
      end: { dateTime: endDt, timeZone: tz },
    };
  }

  const datePart = scheduled.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return null;
  return {
    ...base,
    start: { date: datePart },
    end: { date: addDaysYmd(datePart, 1) },
  };
}

export function computeTaskMirrorHash(
  payload: RatioCalendarEventPayload | null,
): string {
  if (!payload) return 'none';
  const str = JSON.stringify(payload);
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `h${(hash >>> 0).toString(36)}`;
}

export function archiveOldCompletedTasks(
  tasks: PriorityTask[],
  nowMs = Date.now(),
  retentionDays = 90,
): {
  activeTasks: PriorityTask[];
  archivedByYear: Record<string, PriorityTask[]>;
} {
  const cutoffMs = nowMs - retentionDays * 24 * 60 * 60 * 1000;
  const activeTasks: PriorityTask[] = [];
  const archivedByYear: Record<string, PriorityTask[]> = {};

  for (const t of tasks) {
    if (!t.completed) {
      activeTasks.push(t);
      continue;
    }
    const tsRaw = t.completedAt || (typeof t.updatedAt === 'string' ? t.updatedAt : undefined) || t.createdAt;
    const ts =
      typeof t.updatedAt === 'number' && !t.completedAt
        ? t.updatedAt
        : Date.parse(tsRaw || '');
    if (Number.isFinite(ts) && ts < cutoffMs) {
      const year = String(new Date(ts).getUTCFullYear());
      if (!archivedByYear[year]) archivedByYear[year] = [];
      archivedByYear[year].push(t);
    } else {
      activeTasks.push(t);
    }
  }

  return { activeTasks, archivedByYear };
}

export interface EnsureRatioCalendarResult {
  calendarId: string;
  duplicateWarning?: string;
}

export async function ensureRatioCalendar(
  account: GoogleAccountConnection,
  savedRatioCalendarId?: string | null,
): Promise<EnsureRatioCalendarResult> {
  const listRes = await fetchGoogleWithAuth(
    account,
    `${CALENDAR_API_BASE}/users/me/calendarList?minAccessRole=owner`,
  );
  if (!listRes.ok) {
    throw new Error(`Falha ao listar calendários (${listRes.status}).`);
  }
  const listData = (await listRes.json()) as {
    items?: Array<{ id: string; summary?: string; description?: string; backgroundColor?: string }>;
  };
  const items = listData.items || [];

  const bySavedId = savedRatioCalendarId
    ? items.find((c) => c.id === savedRatioCalendarId)
    : undefined;
  const bySummary = items
    .filter((c) => {
      const s = (c.summary || '').trim().toLowerCase();
      return (
        s === RATIO_CALENDAR_SUMMARY.toLowerCase() ||
        s === LEGACY_RATIO_CALENDAR_SUMMARY.toLowerCase()
      );
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  let chosen = bySavedId ?? bySummary[0];
  let duplicateWarning: string | undefined;
  if (bySummary.length > 1) {
    chosen = bySummary[0];
    duplicateWarning = `Foram encontrados ${bySummary.length} calendários "${RATIO_CALENDAR_SUMMARY}". Usando o principal (${chosen.id}).`;
  }

  // Migrate legacy "RA - Ratio" calendar name to "Impluvium" keeping all history
  if (chosen && (chosen.summary || '').trim() !== RATIO_CALENDAR_SUMMARY) {
    await fetchGoogleWithAuth(
      account,
      `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(chosen.id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: RATIO_CALENDAR_SUMMARY,
          description: RATIO_CALENDAR_DESCRIPTION,
        }),
      },
    ).catch(() => undefined);
    chosen = { ...chosen, summary: RATIO_CALENDAR_SUMMARY };
  }

  if (!chosen) {
    const timeZone =
      (typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : 'UTC') || 'UTC';
    const createRes = await fetchGoogleWithAuth(
      account,
      `${CALENDAR_API_BASE}/calendars`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: RATIO_CALENDAR_SUMMARY,
          description: RATIO_CALENDAR_DESCRIPTION,
          timeZone,
        }),
      },
    );
    if (!createRes.ok) {
      throw new Error(`Falha ao criar calendário "${RATIO_CALENDAR_SUMMARY}" (${createRes.status}).`);
    }
    chosen = (await createRes.json()) as { id: string; summary?: string };
  }

  // Apply brand color on calendarList entry only once per session when needed
  if (!colorAppliedCalendarIds.has(chosen.id)) {
    colorAppliedCalendarIds.add(chosen.id);
    await fetchGoogleWithAuth(
      account,
      `${CALENDAR_API_BASE}/users/me/calendarList/${encodeURIComponent(chosen.id)}?colorRgbFormat=true`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          backgroundColor: RATIO_CALENDAR_BG,
          foregroundColor: RATIO_CALENDAR_FG,
        }),
      },
    ).catch(() => undefined);
  }

  return { calendarId: chosen.id, duplicateWarning };
}

/**
 * Creates or updates a real-duration Cronos time block in the "Impluvium" Google Calendar.
 */
export async function mirrorCronosEntryToCalendar(
  account: GoogleAccountConnection,
  calendarId: string,
  entry: {
    id: string;
    title: string;
    startedAt: number;
    endedAt?: number;
    durationSec: number;
    project?: string;
    sourceKind: 'manual' | 'task' | 'event';
    notes?: string;
    calendarEventId?: string;
  },
): Promise<{ eventId: string }> {
  const timeZone =
    (typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : 'UTC') || 'UTC';
  const startIso = new Date(entry.startedAt).toISOString();
  const endMs = entry.endedAt ?? entry.startedAt + Math.max(60, entry.durationSec) * 1000;
  // Google Calendar requires end > start; ensure at least 1 minute visually if tiny.
  const endIso = new Date(Math.max(entry.startedAt + 60_000, endMs)).toISOString();
  const minutes = Math.max(1, Math.round(entry.durationSec / 60));
  const descLines = [
    `Registrado via Cronos (${minutes} min)`,
    entry.project ? `Projeto: ${entry.project}` : '',
    entry.notes ? `\n${entry.notes}` : '',
  ].filter(Boolean);

  const payload = {
    summary: `⏱ ${entry.title}`,
    description: descLines.join('\n'),
    start: { dateTime: startIso, timeZone },
    end: { dateTime: endIso, timeZone },
    colorId: '5', // Banana / warm yellow matching Impluvium brand
    reminders: { useDefault: false, overrides: [] },
    extendedProperties: {
      private: {
        impluviumCronosId: entry.id,
        impluviumKind: CRONOS_ENTRY_KIND,
      },
    },
  };

  const baseUrl = `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`;
  if (entry.calendarEventId) {
    const patchRes = await fetchGoogleWithAuth(
      account,
      `${baseUrl}/${encodeURIComponent(entry.calendarEventId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    if (patchRes.ok) {
      const updated = (await patchRes.json()) as { id: string };
      return { eventId: updated.id };
    }
    if (patchRes.status !== 404 && patchRes.status !== 410) {
      throw new Error(`Falha ao atualizar bloco Cronos no calendário (${patchRes.status}).`);
    }
  }

  const createRes = await fetchGoogleWithAuth(account, baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!createRes.ok) {
    throw new Error(`Falha ao criar bloco Cronos no calendário (${createRes.status}).`);
  }
  const created = (await createRes.json()) as { id: string };
  return { eventId: created.id };
}

/**
 * Deletes a mirrored Cronos time block event from the "Impluvium" Google Calendar.
 */
export async function deleteCronosCalendarEvent(
  account: GoogleAccountConnection,
  calendarId: string,
  eventId: string,
): Promise<void> {
  const res = await fetchGoogleWithAuth(
    account,
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Falha ao excluir bloco Cronos no calendário (${res.status}).`);
  }
}

export async function upsertRatioMirrorEvent(
  account: GoogleAccountConnection,
  calendarId: string,
  task: PriorityTask,
  payload: RatioCalendarEventPayload,
): Promise<{ eventId: string; htmlLink?: string; updated?: string }> {
  const baseUrl = `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`;
  if (task.calendarEventId) {
    const patchRes = await fetchGoogleWithAuth(
      account,
      `${baseUrl}/${encodeURIComponent(task.calendarEventId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    if (patchRes.ok) {
      const data = (await patchRes.json()) as {
        id: string;
        htmlLink?: string;
        updated?: string;
      };
      return { eventId: data.id, htmlLink: data.htmlLink, updated: data.updated };
    }
    if (patchRes.status !== 404 && patchRes.status !== 410) {
      throw new Error(`Falha ao atualizar evento RA - Ratio (${patchRes.status}).`);
    }
  }

  const createRes = await fetchGoogleWithAuth(account, baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!createRes.ok) {
    throw new Error(`Falha ao criar evento RA - Ratio (${createRes.status}).`);
  }
  const created = (await createRes.json()) as {
    id: string;
    htmlLink?: string;
    updated?: string;
  };
  return { eventId: created.id, htmlLink: created.htmlLink, updated: created.updated };
}

export async function deleteRatioMirrorEvent(
  account: GoogleAccountConnection,
  calendarId: string,
  eventId: string,
): Promise<void> {
  const res = await fetchGoogleWithAuth(
    account,
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Falha ao excluir evento RA - Ratio (${res.status}).`);
  }
}

export interface PullRatioChangesResult {
  events: Array<{
    id: string;
    status?: string;
    summary?: string;
    updated?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
    extendedProperties?: { private?: Record<string, string> };
    htmlLink?: string;
  }>;
  nextSyncToken?: string;
  didFullResync: boolean;
}

export async function pullRatioCalendarChanges(
  account: GoogleAccountConnection,
  calendarId: string,
  syncToken?: string | null,
): Promise<PullRatioChangesResult> {
  const baseUrl = `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`;
  const collect = async (token?: string | null): Promise<PullRatioChangesResult> => {
    const all: PullRatioChangesResult['events'] = [];
    let pageToken: string | undefined;
    let nextSyncToken: string | undefined;

    do {
      const params = new URLSearchParams({
        maxResults: '250',
        singleEvents: 'false',
      });
      if (token) {
        params.set('syncToken', token);
      } else {
        params.set('showDeleted', 'false');
      }
      if (pageToken) params.set('pageToken', pageToken);

      const res = await fetchGoogleWithAuth(account, `${baseUrl}?${params.toString()}`);
      if (res.status === 410 && token) {
        return collect(null);
      }
      if (res.status === 404 || res.status === 410) {
        const err = new Error('RATIO_CALENDAR_DELETED');
        (err as Error & { status?: number }).status = res.status;
        throw err;
      }
      if (!res.ok) {
        throw new Error(`Falha ao buscar mudanças do RA - Ratio (${res.status}).`);
      }
      const data = (await res.json()) as {
        items?: PullRatioChangesResult['events'];
        nextPageToken?: string;
        nextSyncToken?: string;
      };
      if (Array.isArray(data.items)) all.push(...data.items);
      pageToken = data.nextPageToken;
      if (data.nextSyncToken) nextSyncToken = data.nextSyncToken;
    } while (pageToken);

    return {
      events: all,
      nextSyncToken,
      didFullResync: !token,
    };
  };

  return collect(syncToken);
}

export async function removeRatioCalendar(
  account: GoogleAccountConnection,
  calendarId: string,
): Promise<void> {
  const res = await fetchGoogleWithAuth(
    account,
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Falha ao remover calendário RA - Ratio (${res.status}).`);
  }
}
