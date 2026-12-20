import { escapeCsvCell } from './securityHelpers';

export type CronosSourceKind = 'manual' | 'task' | 'event';

export interface CronosTimeEntry {
  id: string;
  /** Display title (inherits task/event title when started from one). */
  title: string;
  sourceKind: CronosSourceKind;
  /** Linked Ratio task id (when sourceKind === 'task'). */
  taskId?: string;
  /** Linked Google Calendar event id (when sourceKind === 'event'). */
  eventId?: string;
  /** Optional category / project label (inherited from task category/label or calendar name). */
  project?: string;
  /** Optional linked Goal name (!!). */
  goalName?: string;
  /** Optional linked Grande/Menor Department (#). */
  department?: string;
  /** Optional tags for reporting/filtering. */
  tags?: string[];
  /** Epoch ms when the timer actually started. */
  startedAt: number;
  /** Epoch ms when the timer stopped (undefined while running). */
  endedAt?: number;
  /** Total active duration in seconds (excludes paused intervals). */
  durationSec: number;
  /** Mirrored Google Calendar event ID inside the "Impluvium" calendar. */
  calendarEventId?: string;
  notes?: string;
  updatedAt: number;
  deletedAt?: number;
}

export interface ActiveCronosSession {
  entryId: string;
  title: string;
  sourceKind: CronosSourceKind;
  taskId?: string;
  eventId?: string;
  project?: string;
  goalName?: string;
  department?: string;
  tags?: string[];
  startedAt: number;
  /** Total accumulated seconds from previous running segments before current pause/segment. */
  accumulatedSec: number;
  /** Start of the currently running segment (null when paused). */
  segmentStartedAt: number | null;
}

export interface CronosReportBucket {
  key: string;
  label: string;
  totalSec: number;
  count: number;
  percentage: number;
}

export interface CronosReportSummary {
  totalSec: number;
  entryCount: number;
  averageSec: number;
  byProject: CronosReportBucket[];
  bySource: CronosReportBucket[];
  byDay: Array<{ ymd: string; label: string; totalSec: number; count: number }>;
}

/**
 * Starts a new active timer session. When started from a task or event,
 * it inherits the title (and project/category) automatically.
 */
export function startCronosSession(params: {
  id: string;
  title: string;
  sourceKind: CronosSourceKind;
  taskId?: string;
  eventId?: string;
  project?: string;
  goalName?: string;
  department?: string;
  tags?: string[];
  now?: number;
}): ActiveCronosSession {
  const now = params.now ?? Date.now();
  return {
    entryId: params.id,
    title: params.title.trim() || 'Sessão sem título',
    sourceKind: params.sourceKind,
    taskId: params.taskId,
    eventId: params.eventId,
    project: params.project?.trim() || undefined,
    goalName: params.goalName?.trim() || undefined,
    department: params.department?.trim() || undefined,
    tags: params.tags?.length ? [...new Set(params.tags)] : undefined,
    startedAt: now,
    accumulatedSec: 0,
    segmentStartedAt: now,
  };
}

/** Computes total elapsed seconds of an active session at `now`. */
export function getActiveSessionElapsedSec(
  session: ActiveCronosSession,
  now = Date.now(),
): number {
  const segmentSec =
    session.segmentStartedAt !== null
      ? Math.max(0, Math.floor((now - session.segmentStartedAt) / 1000))
      : 0;
  return session.accumulatedSec + segmentSec;
}

/** Pauses a running session, preserving elapsed time. */
export function pauseCronosSession(
  session: ActiveCronosSession,
  now = Date.now(),
): ActiveCronosSession {
  if (session.segmentStartedAt === null) return session;
  return {
    ...session,
    accumulatedSec: getActiveSessionElapsedSec(session, now),
    segmentStartedAt: null,
  };
}

/** Resumes a paused session. */
export function resumeCronosSession(
  session: ActiveCronosSession,
  now = Date.now(),
): ActiveCronosSession {
  if (session.segmentStartedAt !== null) return session;
  return {
    ...session,
    segmentStartedAt: now,
  };
}

/** Finalizes an active session into a persistable `CronosTimeEntry`. */
export function stopCronosSession(
  session: ActiveCronosSession,
  now = Date.now(),
  notes?: string,
): CronosTimeEntry {
  const durationSec = Math.max(1, getActiveSessionElapsedSec(session, now));
  return {
    id: session.entryId,
    title: session.title,
    sourceKind: session.sourceKind,
    taskId: session.taskId,
    eventId: session.eventId,
    project: session.project,
    tags: session.tags,
    startedAt: session.startedAt,
    endedAt: Math.max(session.startedAt + 1000, now),
    durationSec,
    notes: notes?.trim() || undefined,
    updatedAt: now,
  };
}

/** Formats seconds as HH:MM:SS (tabular display). */
export function formatDurationHms(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** Formats seconds compactly in Portuguese (ex.: "1h 25m", "18m", "45s"). */
export function formatDurationHuman(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

function toLocalYmd(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDayShortPt(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(dt);
}

const SOURCE_LABELS: Record<CronosSourceKind, string> = {
  task: 'Tarefas (Ratio)',
  event: 'Eventos (Calendário)',
  manual: 'Sessões livres',
};

/**
 * Pure report builder over Cronos entries within `[rangeStartMs, rangeEndMs]`.
 */
export function buildCronosReport(
  entries: CronosTimeEntry[],
  rangeStartMs: number,
  rangeEndMs: number,
): CronosReportSummary {
  const filtered = entries.filter(
    (e) => !e.deletedAt && e.startedAt >= rangeStartMs && e.startedAt <= rangeEndMs,
  );
  const totalSec = filtered.reduce((acc, e) => acc + Math.max(0, e.durationSec), 0);
  const entryCount = filtered.length;
  const averageSec = entryCount > 0 ? Math.round(totalSec / entryCount) : 0;

  const projectMap = new Map<string, { label: string; totalSec: number; count: number }>();
  const sourceMap = new Map<CronosSourceKind, { totalSec: number; count: number }>();
  const dayMap = new Map<string, { totalSec: number; count: number }>();

  for (const e of filtered) {
    const pLabel = e.project?.trim() || 'Sem projeto';
    const pKey = pLabel.toLowerCase();
    const pCur = projectMap.get(pKey) ?? { label: pLabel, totalSec: 0, count: 0 };
    pCur.totalSec += e.durationSec;
    pCur.count += 1;
    projectMap.set(pKey, pCur);

    const sCur = sourceMap.get(e.sourceKind) ?? { totalSec: 0, count: 0 };
    sCur.totalSec += e.durationSec;
    sCur.count += 1;
    sourceMap.set(e.sourceKind, sCur);

    const ymd = toLocalYmd(e.startedAt);
    const dCur = dayMap.get(ymd) ?? { totalSec: 0, count: 0 };
    dCur.totalSec += e.durationSec;
    dCur.count += 1;
    dayMap.set(ymd, dCur);
  }

  const byProject: CronosReportBucket[] = Array.from(projectMap.entries())
    .map(([key, v]) => ({
      key,
      label: v.label,
      totalSec: v.totalSec,
      count: v.count,
      percentage: totalSec > 0 ? Math.round((v.totalSec / totalSec) * 100) : 0,
    }))
    .sort((a, b) => b.totalSec - a.totalSec);

  const bySource: CronosReportBucket[] = Array.from(sourceMap.entries())
    .map(([key, v]) => ({
      key,
      label: SOURCE_LABELS[key],
      totalSec: v.totalSec,
      count: v.count,
      percentage: totalSec > 0 ? Math.round((v.totalSec / totalSec) * 100) : 0,
    }))
    .sort((a, b) => b.totalSec - a.totalSec);

  const byDay = Array.from(dayMap.entries())
    .map(([ymd, v]) => ({
      ymd,
      label: formatDayShortPt(ymd),
      totalSec: v.totalSec,
      count: v.count,
    }))
    .sort((a, b) => a.ymd.localeCompare(b.ymd));

  return { totalSec, entryCount, averageSec, byProject, bySource, byDay };
}

/** Exports entries to CSV (safe RFC 4180 quoting). */
export function exportCronosEntriesToCsv(entries: CronosTimeEntry[]): string {
  const esc = escapeCsvCell;
  const header = ['Título', 'Origem', 'Projeto', 'Início', 'Fim', 'Duração (s)', 'Duração'];
  const rows = entries
    .filter((e) => !e.deletedAt)
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((e) => [
      esc(e.title),
      esc(SOURCE_LABELS[e.sourceKind]),
      esc(e.project ?? ''),
      esc(new Date(e.startedAt).toLocaleString('pt-BR')),
      esc(e.endedAt ? new Date(e.endedAt).toLocaleString('pt-BR') : ''),
      esc(e.durationSec),
      esc(formatDurationHuman(e.durationSec)),
    ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

/** Merges local & remote Cronos time entry lists by id + updatedAt, keeping tombstones. */
export function mergeCronosEntries(
  local: CronosTimeEntry[],
  remote: CronosTimeEntry[],
): CronosTimeEntry[] {
  const map = new Map<string, CronosTimeEntry>();
  for (const e of local) {
    if (e?.id) map.set(e.id, e);
  }
  for (const r of remote) {
    if (!r?.id) continue;
    const prev = map.get(r.id);
    if (!prev || (r.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) {
      map.set(r.id, r);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.startedAt - a.startedAt);
}
