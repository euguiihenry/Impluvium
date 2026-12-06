import { CATEGORY_META, calculatePriority, type PriorityTask } from './priority';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

export interface GoogleCalendarItem {
  id: string;
  summary: string;
  description?: string;
  backgroundColor?: string;
  accessRole?: 'owner' | 'writer' | 'reader' | 'freeBusyReader';
  primary?: boolean;
}

export interface GoogleAccountConnection {
  id: string; // Google sub or email
  email: string;
  name: string;
  picture?: string;
  accessToken: string;
  expiresAt: number;
  calendars: GoogleCalendarItem[];
  visibleCalendarIds: string[];
}

export interface GoogleCalendarEventItem {
  id: string;
  calendarId: string;
  accountId: string;
  accountEmail: string;
  calendarColor?: string;
  summary: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  htmlLink?: string;
}

interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; login_hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: GoogleTokenResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => GoogleTokenClient;
          revoke?: (token: string, done: () => void) => void;
        };
      };
    };
  }
}

export function isGoogleIdentityReady(): boolean {
  return Boolean(window.google?.accounts?.oauth2?.initTokenClient);
}

export function requestGoogleAccessToken(
  clientId: string,
  prompt: '' | 'consent' | 'select_account' = 'select_account',
  loginHint?: string
): Promise<{ accessToken: string; expiresAt: number }> {
  return new Promise((resolve, reject) => {
    const trimmed = clientId.trim();
    if (!trimmed) {
      reject(new Error('Informe o Google OAuth Client ID nas configurações.'));
      return;
    }

    if (!window.google?.accounts?.oauth2?.initTokenClient) {
      reject(
        new Error(
          'Script do Google Identity Services não carregou. Verifique a conexão com a internet ou bloqueadores de script.'
        )
      );
      return;
    }

    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: trimmed,
      scope: CALENDAR_SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(resp.error_description || resp.error || 'Falha na autenticação Google.')
          );
          return;
        }
        const expiresAt = Date.now() + (resp.expires_in || 3500) * 1000;
        resolve({ accessToken: resp.access_token, expiresAt });
      },
      error_callback: (err) => {
        reject(new Error(err?.message || 'Janela de login do Google foi fechada ou bloqueada.'));
      },
    });

    client.requestAccessToken({
      prompt,
      ...(loginHint ? { login_hint: loginHint } : {}),
    });
  });
}

async function gcalFetch<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${CALENDAR_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (res.status === 401) {
      throw new Error('Sessão da conta Google expirada. Clique em Reconectar.');
    }
    throw new Error(`Erro Google Calendar (${res.status}): ${body || res.statusText}`);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : (undefined as T);
}

export async function fetchGoogleUserProfile(
  accessToken: string
): Promise<{ id: string; email: string; name: string; picture?: string }> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('Não foi possível obter o perfil da conta Google.');
  }
  const data = (await res.json()) as {
    sub: string;
    email: string;
    name?: string;
    picture?: string;
  };
  return {
    id: data.sub || data.email,
    email: data.email,
    name: data.name || data.email,
    picture: data.picture,
  };
}

export async function listUserCalendars(accessToken: string): Promise<GoogleCalendarItem[]> {
  const data = await gcalFetch<{ items?: GoogleCalendarItem[] }>(
    '/users/me/calendarList',
    accessToken
  );
  return data.items ?? [];
}

/**
 * Connects (or refreshes) a Google account, retrieves profile & calendars,
 * and returns a full GoogleAccountConnection object.
 */
export async function connectGoogleAccount(
  clientId: string,
  options: { prompt?: '' | 'consent' | 'select_account'; loginHint?: string } = {}
): Promise<GoogleAccountConnection> {
  const auth = await requestGoogleAccessToken(
    clientId,
    options.prompt ?? 'select_account',
    options.loginHint
  );
  const [profile, calendars] = await Promise.all([
    fetchGoogleUserProfile(auth.accessToken),
    listUserCalendars(auth.accessToken),
  ]);

  const defaultVisible = calendars
    .filter((c) => c.primary || c.accessRole === 'owner')
    .map((c) => c.id);

  return {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    picture: profile.picture,
    accessToken: auth.accessToken,
    expiresAt: auth.expiresAt,
    calendars,
    visibleCalendarIds:
      defaultVisible.length > 0 ? defaultVisible : calendars.slice(0, 3).map((c) => c.id),
  };
}

/**
 * Finds an existing calendar by name or creates a brand new dedicated calendar
 * for the app ("Ratio — Tarefas" by default).
 */
export async function ensureDedicatedCalendar(
  accessToken: string,
  calendarName = 'Ratio — Tarefas'
): Promise<GoogleCalendarItem> {
  const existing = await listUserCalendars(accessToken);
  const matched = existing.find(
    (c) => c.summary.trim().toLowerCase() === calendarName.trim().toLowerCase()
  );
  if (matched) return matched;

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  return gcalFetch<GoogleCalendarItem>('/calendars', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      summary: calendarName.trim() || 'Ratio — Tarefas',
      description:
        'Calendário dedicado gerado pelo módulo Ratio no Impluvium (OCR, INP, Tarefas/Dev, Oracle APEX e RDMs).',
      timeZone,
    }),
  });
}

export async function listCalendarEventsForRange(
  account: GoogleAccountConnection,
  rangeStart: Date,
  rangeEnd: Date
): Promise<GoogleCalendarEventItem[]> {
  if (!account.accessToken || Date.now() > account.expiresAt) {
    return [];
  }

  const visibleSet = new Set(account.visibleCalendarIds);
  const targetCalendars = account.calendars.filter((c) => visibleSet.has(c.id));
  if (targetCalendars.length === 0) return [];

  const params = new URLSearchParams({
    timeMin: rangeStart.toISOString(),
    timeMax: rangeEnd.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });

  const results = await Promise.all(
    targetCalendars.map(async (cal) => {
      try {
        const data = await gcalFetch<{ items?: Omit<GoogleCalendarEventItem, 'calendarId' | 'accountId' | 'accountEmail' | 'calendarColor'>[] }>(
          `/calendars/${encodeURIComponent(cal.id)}/events?${params.toString()}`,
          account.accessToken
        );
        return (data.items ?? []).map((item) => ({
          ...item,
          calendarId: cal.id,
          accountId: account.id,
          accountEmail: account.email,
          calendarColor: cal.backgroundColor,
        }));
      } catch {
        return [];
      }
    })
  );

  return results.flat();
}

export interface CalendarEventPayload {
  summary: string;
  description?: string;
  location?: string;
  allDay: boolean;
  startLocal: string; // YYYY-MM-DD (if allDay) or YYYY-MM-DDTHH:mm
  endLocal: string;   // YYYY-MM-DD (if allDay) or YYYY-MM-DDTHH:mm
}

function buildGoogleEventBody(payload: CalendarEventPayload) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

  if (payload.allDay) {
    const startDate = payload.startLocal.slice(0, 10);
    // Google Calendar all-day end date is exclusive
    const endD = new Date(`${payload.endLocal.slice(0, 10)}T00:00:00`);
    endD.setDate(endD.getDate() + 1);
    const endDate = endD.toISOString().slice(0, 10);

    return {
      summary: payload.summary,
      description: payload.description || undefined,
      location: payload.location || undefined,
      start: { date: startDate },
      end: { date: endDate },
    };
  }

  return {
    summary: payload.summary,
    description: payload.description || undefined,
    location: payload.location || undefined,
    start: { dateTime: new Date(payload.startLocal).toISOString(), timeZone },
    end: { dateTime: new Date(payload.endLocal).toISOString(), timeZone },
  };
}

export async function createGoogleEvent(
  accessToken: string,
  calendarId: string,
  payload: CalendarEventPayload
): Promise<{ id: string; htmlLink?: string }> {
  return gcalFetch<{ id: string; htmlLink?: string }>(
    `/calendars/${encodeURIComponent(calendarId)}/events`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(buildGoogleEventBody(payload)),
    }
  );
}

export async function updateGoogleEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  payload: CalendarEventPayload
): Promise<{ id: string; htmlLink?: string }> {
  return gcalFetch<{ id: string; htmlLink?: string }>(
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(buildGoogleEventBody(payload)),
    }
  );
}

export async function deleteGoogleEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  await gcalFetch<void>(
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

/**
 * Creates a Google Calendar event inside the dedicated secondary calendar for a Ratio task.
 */
export async function createCalendarEventForTask(
  accessToken: string,
  calendarId: string,
  task: PriorityTask,
  startIsoLocal?: string,
  durationMinutes = 45
): Promise<{ id: string; htmlLink?: string }> {
  const calc = calculatePriority(task.category, task.taskCount);
  const meta = CATEGORY_META[task.category];
  const scoreBadge = calc.score !== null ? `[P${calc.score}]` : '[FIXO]';
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

  const startDate = startIsoLocal ? new Date(startIsoLocal) : suggestStartTime(calc.score);
  const endDate = new Date(startDate.getTime() + durationMinutes * 60_000);

  const subtypeText =
    task.category === 'incidente_solicitacao' && task.inpSubtype
      ? ` (${task.inpSubtype === 'incidente' ? 'Incidente' : 'Solicitação'})`
      : '';

  const colorId =
    calc.score === null
      ? '9'
      : calc.score >= 9
        ? '11'
        : calc.score >= 7
          ? '6'
          : calc.score >= 4
            ? '5'
            : '7';

  return gcalFetch<{ id: string; htmlLink?: string }>(
    `/calendars/${encodeURIComponent(calendarId)}/events`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: `${scoreBadge} ${task.title}`,
        description: [
          `Contexto: ${meta.workgroup} — ${meta.label}${subtypeText}`,
          `Prioridade: ${calc.score !== null ? `${calc.score}/10` : 'Horário Fixo'}`,
          `Quantidade de tarefas: ${task.taskCount} (${calc.sizeLabel})`,
          task.code ? `Código: ${task.code}` : null,
          task.notes ? `Notas: ${task.notes}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        start: {
          dateTime: startDate.toISOString(),
          timeZone,
        },
        end: {
          dateTime: endDate.toISOString(),
          timeZone,
        },
        colorId,
      }),
    }
  );
}

function suggestStartTime(score: number | null): Date {
  const now = new Date();
  const mins = now.getMinutes();
  const nextQuarter = Math.ceil((mins + 5) / 15) * 15;
  const start = new Date(now);
  start.setMinutes(nextQuarter, 0, 0);

  if (score !== null && score <= 3 && start.getHours() < 16) {
    start.setHours(16, 0, 0, 0);
  }
  return start;
}

/**
 * Zero-config fallback: generates a downloadable .ics file for Google Calendar import.
 */
export function buildIcsForTasks(tasks: PriorityTask[], calendarName = 'Ratio'): string {
  const formatUtc = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  let cursor = suggestStartTime(10);
  const events: string[] = [];

  for (const task of tasks) {
    if (task.completed) continue;
    const calc = calculatePriority(task.category, task.taskCount);
    const duration = task.durationMinutes ?? (task.taskCount >= 6 ? 90 : task.taskCount <= 2 ? 30 : 60);

    const start = task.scheduledAt ? new Date(task.scheduledAt) : new Date(cursor);
    const end = new Date(start.getTime() + duration * 60_000);
    if (!task.scheduledAt) {
      cursor = new Date(end.getTime() + 10 * 60_000);
    }

    const badge = calc.score !== null ? `[P${calc.score}]` : '[FIXO]';
    const desc = `${CATEGORY_META[task.category].label} | Qtd: ${task.taskCount} (${calc.sizeLabel})`;

    events.push(
      [
        'BEGIN:VEVENT',
        `UID:${task.id}@calcprioridade.local`,
        `DTSTAMP:${formatUtc(new Date())}`,
        `DTSTART:${formatUtc(start)}`,
        `DTEND:${formatUtc(end)}`,
        `SUMMARY:${escapeIcs(`${badge} ${task.title}`)}`,
        `DESCRIPTION:${escapeIcs(desc)}`,
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CalcPrioridade//PT-BR',
    `X-WR-CALNAME:${escapeIcs(calendarName)}`,
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');
}

function escapeIcs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}
