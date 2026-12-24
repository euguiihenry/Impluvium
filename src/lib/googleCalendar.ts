import { CATEGORY_META, calculatePriority, type PriorityTask } from './priority';
import { supabase } from './supabase';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/contacts.other.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/tasks',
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
  hasRefreshToken?: boolean;
  refreshToken?: string;
  calendars: GoogleCalendarItem[];
  visibleCalendarIds: string[];
}

export interface GoogleEventAttendee {
  email: string;
  self?: boolean;
  displayName?: string;
  responseStatus?: 'needsAction' | 'declined' | 'tentative' | 'accepted';
  organizer?: boolean;
}

export interface GoogleCalendarEventItem {
  id: string;
  recurringEventId?: string;
  calendarId: string;
  accountId: string;
  accountEmail: string;
  creator?: { email?: string; displayName?: string; self?: boolean };
  organizer?: { email?: string; displayName?: string; self?: boolean };
  calendarColor?: string;
  colorId?: string;
  eventType?: 'default' | 'outOfOffice' | 'focusTime' | 'workingLocation' | string;
  summary: string;
  description?: string;
  location?: string;
  hangoutLink?: string;
  recurrence?: string[];
  attendees?: GoogleEventAttendee[];
  transparency?: 'opaque' | 'transparent';
  visibility?: 'default' | 'public' | 'private';
  reminders?: {
    useDefault: boolean;
    overrides?: Array<{ method: 'popup' | 'email'; minutes: number }>;
  };
  extendedProperties?: {
    private?: Record<string, string>;
  };
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  htmlLink?: string;
}

export const GOOGLE_EVENT_COLOR_MAP: Record<string, string> = {
  '1': '#7986cb',  // Lavender
  '2': '#33b679',  // Sage
  '3': '#8e24aa',  // Grape
  '4': '#e67c73',  // Flamingo
  '5': '#f6bf26',  // Banana
  '6': '#f4511e',  // Tangerine
  '7': '#039be5',  // Peacock
  '8': '#616161',  // Graphite
  '9': '#3f51b5',  // Blueberry
  '10': '#0b8043', // Basil
  '11': '#d50000', // Tomato
};

export function resolveEventColor(ev: { colorId?: string; calendarColor?: string }): string {
  if (ev.colorId && GOOGLE_EVENT_COLOR_MAP[ev.colorId]) {
    return GOOGLE_EVENT_COLOR_MAP[ev.colorId];
  }
  return ev.calendarColor || '#2383e2';
}

interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
  error?: string;
  error_description?: string;
}

interface GoogleCodeResponse {
  code?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; login_hint?: string }) => void;
}

interface GoogleCodeClient {
  requestCode: () => void;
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
          initCodeClient?: (config: {
            client_id: string;
            scope: string;
            ux_mode?: 'popup' | 'redirect';
            redirect_uri?: string;
            login_hint?: string;
            select_account?: boolean;
            access_type?: string;
            prompt?: string;
            callback: (resp: GoogleCodeResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => GoogleCodeClient;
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
  return [...(data.items ?? [])].sort((a, b) =>
    (a.summary || '').localeCompare(b.summary || '', 'pt-BR', { sensitivity: 'base' })
  );
}

/** Builds a full account connection from an existing Google access token (e.g. Supabase provider_token). */
export async function buildGoogleAccountFromToken(
  accessToken: string,
  expiresAt: number,
  refreshToken?: string
): Promise<GoogleAccountConnection> {
  const [profile, calendars] = await Promise.all([
    fetchGoogleUserProfile(accessToken),
    listUserCalendars(accessToken),
  ]);
  const defaultVisible = calendars
    .filter((c) => c.primary || c.accessRole === 'owner')
    .map((c) => c.id);
  return {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    picture: profile.picture,
    accessToken,
    expiresAt,
    ...(refreshToken ? { refreshToken, hasRefreshToken: true } : {}),
    ...(refreshToken ? { refreshToken, hasRefreshToken: true } : {}),
    calendars,
    visibleCalendarIds: defaultVisible.length > 0 ? defaultVisible : calendars.slice(0, 3).map((c) => c.id),
  };
}

export class GoogleReconnectRequiredError extends Error {
  constructor(message = 'Sessão Google expirada. Clique em "Reconectar Google".') {
    super(message);
    this.name = 'GoogleReconnectRequiredError';
  }
}

export class GoogleApiDisabledError extends Error {
  apiName: string;
  constructor(apiName: string, message?: string) {
    super(
      message ||
        `A API "${apiName}" está desativada no projeto Google Cloud. Ative-a no Console do Google Cloud e tente novamente.`
    );
    this.name = 'GoogleApiDisabledError';
    this.apiName = apiName;
  }
}

function detectDisabledApiName(bodyText: string, input: RequestInfo | URL): string {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (urlStr.includes('drive')) return 'Google Drive API';
  if (urlStr.includes('tasks')) return 'Google Tasks API';
  if (urlStr.includes('gmail')) return 'Gmail API';
  if (urlStr.includes('calendar')) return 'Google Calendar API';
  if (bodyText.toLowerCase().includes('drive')) return 'Google Drive API';
  if (bodyText.toLowerCase().includes('tasks')) return 'Google Tasks API';
  return 'Google API';
}

export class GoogleInsufficientScopeError extends Error {
  constructor(
    message = 'Precisamos de uma nova permissão para salvar seus dados na sua conta Google.'
  ) {
    super(message);
    this.name = 'GoogleInsufficientScopeError';
  }
}

function notifyGoogleReconnectRequired(reason: 'expired' | 'scope' = 'expired'): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('impluvium:google-reconnect-required', { detail: { reason } })
    );
  }
}

async function callGoogleAuthApi<T>(payload: Record<string, unknown>): Promise<T | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const jwt = data.session?.access_token;
  if (!jwt) return null;

  const res = await fetch('/api/google-auth', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${jwt}`,
    },
    body: JSON.stringify(payload),
  });

  if (res.status === 501) {
    return null;
  }

  const text = await res.text();
  let parsed: (T & { error?: string }) | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as T & { error?: string };
    } catch {
      parsed = null;
    }
  }

  // Local Vite dev server returns HTML 404 (not JSON) for /api/*
  if (res.status === 404 && !parsed?.error) {
    return null;
  }

  if (!res.ok) {
    const msg = parsed?.error || `Erro Google Auth (${res.status})`;
    const lower = msg.toLowerCase();
    if (
      res.status === 404 ||
      lower.includes('invalid_grant') ||
      lower.includes('refresh token') ||
      lower.includes('revoked')
    ) {
      notifyGoogleReconnectRequired();
      throw new GoogleReconnectRequiredError(msg);
    }
    throw new Error(msg);
  }
  return parsed;
}

const inFlightRefreshes = new Map<
  string,
  Promise<{ accessToken: string; expiresAt: number; refreshToken?: string } | null>
>();
const failedRefreshCooldownUntil = new Map<string, number>();
const latestTokenByAccount = new Map<string, { accessToken: string; expiresAt: number }>();
const REFRESH_FAILURE_COOLDOWN_MS = 60_000;

export async function refreshGoogleTokenSilentServer(
  accountId: string,
  _refreshToken?: string,
  email?: string
): Promise<{ accessToken: string; expiresAt: number; refreshToken?: string } | null> {
  const key = accountId || email || 'default';
  const cooldownUntil = failedRefreshCooldownUntil.get(key) ?? 0;
  if (Date.now() < cooldownUntil) {
    return null;
  }

  const existing = inFlightRefreshes.get(key);
  if (existing) return existing;

  const promise = callGoogleAuthApi<{
    accessToken: string;
    expiresAt: number;
    refreshToken?: string;
  }>({
    action: 'refresh',
    accountId,
    ...(email ? { email: email.trim().toLowerCase() } : {}),
  })
    .then((res) => {
      if (res?.accessToken) {
        failedRefreshCooldownUntil.delete(key);
        if (accountId) {
          latestTokenByAccount.set(accountId, {
            accessToken: res.accessToken,
            expiresAt: res.expiresAt,
          });
        }
        if (typeof window !== 'undefined' && accountId) {
          window.dispatchEvent(
            new CustomEvent('impluvium:google-token-refreshed', {
              detail: {
                accountId,
                accessToken: res.accessToken,
                expiresAt: res.expiresAt,
                refreshToken: res.refreshToken,
              },
            })
          );
        }
      } else {
        failedRefreshCooldownUntil.set(key, Date.now() + REFRESH_FAILURE_COOLDOWN_MS);
      }
      return res;
    })
    .catch((err) => {
      failedRefreshCooldownUntil.set(key, Date.now() + REFRESH_FAILURE_COOLDOWN_MS);
      throw err;
    })
    .finally(() => {
      inFlightRefreshes.delete(key);
    });

  inFlightRefreshes.set(key, promise);
  return promise;
}

export async function getValidGoogleAccessToken(
  account: GoogleAccountConnection
): Promise<string> {
  const cached = account.id ? latestTokenByAccount.get(account.id) : undefined;
  if (
    cached?.accessToken &&
    typeof cached.expiresAt === 'number' &&
    cached.expiresAt - Date.now() > 60_000
  ) {
    return cached.accessToken;
  }
  if (
    account.accessToken &&
    typeof account.expiresAt === 'number' &&
    account.expiresAt > 0 &&
    account.expiresAt - Date.now() > 60_000
  ) {
    return account.accessToken;
  }
  const refreshed = await refreshGoogleTokenSilentServer(
    account.id,
    account.refreshToken,
    account.email
  );
  if (!refreshed?.accessToken) {
    throw new Error('Token Google indisponível no momento.');
  }
  return refreshed.accessToken;
}

export async function fetchGoogleWithAuth(
  account: GoogleAccountConnection,
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const token = await getValidGoogleAccessToken(account);
  const res = await fetch(input, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 403) {
    const bodyText = await res.clone().text().catch(() => '');
    if (
      bodyText.includes('accessNotConfigured') ||
      bodyText.includes('SERVICE_DISABLED')
    ) {
      throw new GoogleApiDisabledError(detectDisabledApiName(bodyText, input));
    }
    if (
      bodyText.includes('insufficientPermissions') ||
      bodyText.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT')
    ) {
      notifyGoogleReconnectRequired('scope');
      throw new GoogleInsufficientScopeError();
    }
  }
  if (res.status !== 401) return res;

  // If another concurrent request already refreshed this account's token, retry with it directly.
  const cached = account.id ? latestTokenByAccount.get(account.id) : undefined;
  let retryToken: string | undefined =
    cached?.accessToken && cached.accessToken !== token && cached.expiresAt - Date.now() > 30_000
      ? cached.accessToken
      : undefined;

  if (!retryToken) {
    // Retry once after silent server refresh; never open a popup on failure.
    const refreshed = await refreshGoogleTokenSilentServer(
      account.id,
      account.refreshToken,
      account.email
    );
    retryToken = refreshed?.accessToken;
  }

  if (!retryToken) {
    // Do NOT emit reconnect banner for transient/cooldown/offline/null refresh results.
    // callGoogleAuthApi already emits it on real invalid_grant / revoked / missing refresh token.
    throw new Error('Não foi possível renovar o token do Google agora.');
  }
  const retryRes = await fetch(input, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${retryToken}`,
    },
  });
  if (retryRes.status === 401) {
    notifyGoogleReconnectRequired('expired');
    throw new GoogleReconnectRequiredError();
  }
  return retryRes;
}

async function requestGoogleAuthCode(
  clientId: string,
  loginHint?: string
): Promise<string> {
  if (!clientId.trim()) {
    throw new Error('Configure o VITE_GOOGLE_CLIENT_ID no .env para conectar contas.');
  }
  const initCodeClient = window.google?.accounts?.oauth2?.initCodeClient;
  if (!initCodeClient) {
    throw new Error('Google Identity Code Client indisponível.');
  }

  return new Promise((resolve, reject) => {
    const codeClient = initCodeClient({
      client_id: clientId.trim(),
      scope: CALENDAR_SCOPES,
      ux_mode: 'popup',
      redirect_uri: 'postmessage',
      access_type: 'offline',
      prompt: loginHint ? '' : 'consent',
      select_account: !loginHint,
      ...(loginHint ? { login_hint: loginHint } : {}),
      callback: (resp: GoogleCodeResponse) => {
        if (resp.error || !resp.code) {
          reject(new Error(resp.error_description || resp.error || 'Falha ao autorizar conta Google.'));
          return;
        }
        resolve(resp.code);
      },
      error_callback: (err) => {
        const rawMsg = err?.message || '';
        const isBlocked =
          err?.type === 'popup_failed_to_open' ||
          /failed to open popup/i.test(rawMsg);
        reject(
          new Error(
            isBlocked
              ? 'O navegador bloqueou o popup do Google. Permita popups para este site na barra superior e tente novamente.'
              : rawMsg || 'Popup de autorização Google fechado ou bloqueado.'
          )
        );
      },
    });
    codeClient.requestCode();
  });
}

export async function silentRefreshGoogleToken(
  clientId: string,
  loginHint: string
): Promise<{ accessToken: string; expiresAt: number }> {
  return requestGoogleAccessToken(clientId, '', loginHint);
}

/**
 * Connects (or refreshes) a Google account, retrieves profile & calendars,
 * and returns a full GoogleAccountConnection object.
 */
export async function connectGoogleAccount(
  clientId: string,
  options: {
    prompt?: '' | 'consent' | 'select_account';
    loginHint?: string;
    fallbackToInteractive?: boolean;
  } = {}
): Promise<GoogleAccountConnection> {
  let auth: { accessToken: string; expiresAt: number; refreshToken?: string };

  // Prefer Authorization Code flow via /api/google-auth to obtain a long-lived refresh_token (zero future popups)
  // Never invoke requestGoogleAuthCode when prompt === '' (silent mode) because initCodeClient uses a popup.
  // Never fall back silently to implicit flow on code exchange failure (IMP-14).
  if (options.prompt !== '' && window.google?.accounts?.oauth2?.initCodeClient && supabase) {
    const code = await requestGoogleAuthCode(clientId, options.loginHint);
    const exchanged = await callGoogleAuthApi<{
      accessToken: string;
      expiresAt: number;
      refreshToken?: string;
    }>({ action: 'exchange', code });
    if (!exchanged?.accessToken) {
      throw new Error(
        'Não foi possível concluir a autenticação segura com o Google. Tente fazer login novamente.'
      );
    }
    auth = exchanged;
  } else {
    auth = await requestGoogleAccessToken(
      clientId,
      options.prompt ?? 'select_account',
      options.loginHint
    );
  }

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
    ...(auth.refreshToken ? { refreshToken: auth.refreshToken, hasRefreshToken: true } : {}),
    calendars,
    visibleCalendarIds:
      defaultVisible.length > 0 ? defaultVisible : calendars.slice(0, 3).map((c) => c.id),
  };
}

const rangeEventsCache = new Map<string, GoogleCalendarEventItem[]>();

function buildRangeCacheKey(
  accounts: GoogleAccountConnection[],
  rangeStart: Date,
  rangeEnd: Date
): string {
  const accPart = accounts
    .map((a) => `${a.id}:${[...a.visibleCalendarIds].sort().join(',')}`)
    .sort()
    .join('|');
  return `${accPart}::${rangeStart.toISOString()}::${rangeEnd.toISOString()}`;
}

export function getCachedCalendarEventsForRange(
  accounts: GoogleAccountConnection[],
  rangeStart: Date,
  rangeEnd: Date
): GoogleCalendarEventItem[] | null {
  if (accounts.length === 0) return [];
  const key = buildRangeCacheKey(accounts, rangeStart, rangeEnd);
  return rangeEventsCache.get(key) ?? null;
}

export function setCachedCalendarEventsForRange(
  accounts: GoogleAccountConnection[],
  rangeStart: Date,
  rangeEnd: Date,
  events: GoogleCalendarEventItem[]
): void {
  const key = buildRangeCacheKey(accounts, rangeStart, rangeEnd);
  rangeEventsCache.set(key, events);
}

export function invalidateCalendarEventsCache(): void {
  rangeEventsCache.clear();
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
        return (data.items ?? [])
          .filter((item) => item.eventType !== 'workingLocation')
          .map((item) => ({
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
  recurrenceRule?: string; // e.g. 'RRULE:FREQ=WEEKLY'
  attendeeEmails?: string[];
  addGoogleMeet?: boolean;
  transparency?: 'opaque' | 'transparent';
  visibility?: 'default' | 'public' | 'private';
  reminderMinutes?: number | 'default';
  colorId?: string;
  blockedFromEventId?: string;
  attendeesOverride?: GoogleEventAttendee[];
}

function buildGoogleEventBody(payload: CalendarEventPayload) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

  const base: Record<string, unknown> = {
    summary: payload.summary,
    description: payload.description ?? '',
    location: payload.location ?? '',
  };

  if (payload.allDay) {
    const startDate = payload.startLocal.slice(0, 10);
    const endD = new Date(`${payload.endLocal.slice(0, 10)}T00:00:00`);
    endD.setDate(endD.getDate() + 1);
    const endDate = endD.toISOString().slice(0, 10);

    base.start = { date: startDate };
    base.end = { date: endDate };
  } else {
    base.start = { dateTime: new Date(payload.startLocal).toISOString(), timeZone };
    base.end = { dateTime: new Date(payload.endLocal).toISOString(), timeZone };
  }

  if (payload.recurrenceRule !== undefined) {
    base.recurrence = payload.recurrenceRule ? [payload.recurrenceRule] : [];
  }
  if (payload.attendeesOverride !== undefined) {
    base.attendees = payload.attendeesOverride.map(({ email, responseStatus, displayName }) => ({
      email,
      ...(responseStatus ? { responseStatus } : {}),
      ...(displayName ? { displayName } : {}),
    }));
  } else if (payload.attendeeEmails !== undefined) {
    base.attendees = payload.attendeeEmails.map((email) => ({ email }));
  }
  if (payload.transparency) {
    base.transparency = payload.transparency;
  }
  if (payload.visibility) {
    base.visibility = payload.visibility;
  }
  if (payload.colorId !== undefined) {
    base.colorId = payload.colorId || null;
  }
  if (payload.blockedFromEventId) {
    base.extendedProperties = {
      private: { impluviumBlockedFromId: payload.blockedFromEventId },
    };
  }
  if (payload.reminderMinutes !== undefined) {
    base.reminders =
      payload.reminderMinutes === 'default'
        ? { useDefault: true }
        : {
            useDefault: false,
            overrides: [{ method: 'popup', minutes: payload.reminderMinutes }],
          };
  }
  if (payload.addGoogleMeet) {
    base.conferenceData = {
      createRequest: {
        requestId: crypto.randomUUID(),
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }

  return base;
}

export interface GoogleContactSuggestion {
  email: string;
  name?: string;
  photoUrl?: string;
}

const contactsCache = new Map<string, { fetchedAt: number; items: GoogleContactSuggestion[] }>();
const CONTACTS_CACHE_TTL_MS = 10 * 60_000;

export async function fetchAccountContacts(
  accessToken: string,
  ownEmail?: string
): Promise<GoogleContactSuggestion[]> {
  if (!accessToken) return [];
  const cacheKey = (ownEmail || accessToken.slice(0, 20)).toLowerCase();
  const cached = contactsCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CONTACTS_CACHE_TTL_MS) {
    return cached.items;
  }

  const byEmail = new Map<string, GoogleContactSuggestion>();
  const ownLower = (ownEmail || '').toLowerCase();

  const upsert = (emailRaw?: string, nameRaw?: string, photoUrl?: string) => {
    const email = (emailRaw || '').trim().toLowerCase();
    if (
      !email ||
      !email.includes('@') ||
      email === ownLower ||
      email.endsWith('calendar.google.com') ||
      email.endsWith('group.v.calendar.google.com')
    ) {
      return;
    }
    const name = (nameRaw || '').trim() || undefined;
    const existing = byEmail.get(email);
    if (!existing) {
      byEmail.set(email, { email, name, photoUrl });
    } else {
      byEmail.set(email, {
        email,
        name: existing.name || name,
        photoUrl: existing.photoUrl || photoUrl,
      });
    }
  };

  type PeopleResponse = {
    connections?: Array<{
      names?: Array<{ displayName?: string }>;
      emailAddresses?: Array<{ value?: string }>;
      photos?: Array<{ url?: string }>;
    }>;
    otherContacts?: Array<{
      names?: Array<{ displayName?: string }>;
      emailAddresses?: Array<{ value?: string }>;
      photos?: Array<{ url?: string }>;
    }>;
  };

  type CalendarContactsResponse = {
    items?: Array<{
      attendees?: Array<{ email?: string; displayName?: string }>;
      organizer?: { email?: string; displayName?: string };
      creator?: { email?: string; displayName?: string };
    }>;
  };

  const headers = { Authorization: `Bearer ${accessToken}` };

  const [peopleRes, otherRes, calRes] = await Promise.allSettled([
    fetch(
      'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,photos&pageSize=200',
      { headers }
    ),
    fetch(
      'https://people.googleapis.com/v1/otherContacts?readMask=names,emailAddresses,photos&pageSize=200',
      { headers }
    ),
    fetch(
      `${CALENDAR_API_BASE}/calendars/primary/events?maxResults=250&fields=items(attendees(email,displayName),organizer(email,displayName),creator(email,displayName))`,
      { headers }
    ),
  ]);

  if (peopleRes.status === 'fulfilled' && peopleRes.value.ok) {
    try {
      const data = (await peopleRes.value.json()) as PeopleResponse;
      for (const person of data.connections ?? []) {
        const name = person.names?.[0]?.displayName;
        const photoUrl = person.photos?.[0]?.url;
        for (const em of person.emailAddresses ?? []) {
          upsert(em.value, name, photoUrl);
        }
      }
    } catch {
      // ignore parse error
    }
  }

  if (otherRes.status === 'fulfilled' && otherRes.value.ok) {
    try {
      const data = (await otherRes.value.json()) as PeopleResponse;
      for (const person of data.otherContacts ?? []) {
        const name = person.names?.[0]?.displayName;
        const photoUrl = person.photos?.[0]?.url;
        for (const em of person.emailAddresses ?? []) {
          upsert(em.value, name, photoUrl);
        }
      }
    } catch {
      // ignore parse error
    }
  }

  if (calRes.status === 'fulfilled' && calRes.value.ok) {
    try {
      const data = (await calRes.value.json()) as CalendarContactsResponse;
      for (const item of data.items ?? []) {
        upsert(item.organizer?.email, item.organizer?.displayName);
        upsert(item.creator?.email, item.creator?.displayName);
        for (const att of item.attendees ?? []) {
          upsert(att.email, att.displayName);
        }
      }
    } catch {
      // ignore parse error
    }
  }

  const items = Array.from(byEmail.values()).sort((a, b) =>
    (a.name || a.email).localeCompare(b.name || b.email, 'pt-BR')
  );
  contactsCache.set(cacheKey, { fetchedAt: Date.now(), items });
  return items;
}

export async function createGoogleEvent(
  accessToken: string,
  calendarId: string,
  payload: CalendarEventPayload
): Promise<{ id: string; htmlLink?: string; hangoutLink?: string }> {
  const qs = payload.addGoogleMeet ? '?conferenceDataVersion=1' : '';
  return gcalFetch<{ id: string; htmlLink?: string; hangoutLink?: string }>(
    `/calendars/${encodeURIComponent(calendarId)}/events${qs}`,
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
): Promise<{ id: string; htmlLink?: string; hangoutLink?: string }> {
  const qs = payload.addGoogleMeet ? '?conferenceDataVersion=1' : '';
  return gcalFetch<{ id: string; htmlLink?: string; hangoutLink?: string }>(
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}${qs}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(buildGoogleEventBody(payload)),
    }
  );
}

const recurrenceMasterCache = new Map<string, string[]>();

export async function fetchMasterRecurrence(
  accessToken: string,
  calendarId: string,
  recurringEventId: string
): Promise<string[]> {
  const cacheKey = `${calendarId}:::${recurringEventId}`;
  const cached = recurrenceMasterCache.get(cacheKey);
  if (cached) return cached;

  try {
    const master = await gcalFetch<{ recurrence?: string[] }>(
      `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(recurringEventId)}`,
      accessToken
    );
    const rules = master?.recurrence ?? [];
    recurrenceMasterCache.set(cacheKey, rules);
    return rules;
  } catch {
    return [];
  }
}

export function formatRruleLabel(rrule: string): string {
  const upper = rrule.toUpperCase();
  if (!upper.startsWith('RRULE:')) return 'Personalizado';
  if (upper === 'RRULE:FREQ=DAILY') return 'Todos os dias';
  if (upper === 'RRULE:FREQ=WEEKLY') return 'Toda semana';
  if (upper === 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR') return 'Dias úteis (Seg–Sex)';
  if (upper === 'RRULE:FREQ=MONTHLY') return 'Todo mês';
  if (upper === 'RRULE:FREQ=YEARLY') return 'Todo ano';

  const dayMap: Record<string, string> = {
    SU: 'Dom',
    MO: 'Seg',
    TU: 'Ter',
    WE: 'Qua',
    TH: 'Qui',
    FR: 'Sex',
    SA: 'Sáb',
  };

  const freqMatch = upper.match(/FREQ=([A-Z]+)/);
  const intervalMatch = upper.match(/INTERVAL=(\d+)/);
  const byDayMatch = upper.match(/BYDAY=([A-Z,0-9+-]+)/);

  const interval = intervalMatch ? Number(intervalMatch[1]) : 1;
  const freq = freqMatch?.[1] ?? '';
  const days = byDayMatch
    ? byDayMatch[1]
        .split(',')
        .map((d) => dayMap[d.replace(/[^A-Z]/g, '')] || d)
        .join(', ')
    : '';

  if (freq === 'WEEKLY') {
    const prefix = interval > 1 ? `A cada ${interval} semanas` : 'Toda semana';
    return days ? `${prefix} (${days})` : prefix;
  }
  if (freq === 'DAILY') {
    return interval > 1 ? `A cada ${interval} dias` : 'Todos os dias';
  }
  if (freq === 'MONTHLY') {
    return interval > 1 ? `A cada ${interval} meses` : 'Todo mês';
  }
  if (freq === 'YEARLY') {
    return interval > 1 ? `A cada ${interval} anos` : 'Todo ano';
  }
  return 'Personalizado (repetição)';
}

export async function moveGoogleEventSameAccount(
  accessToken: string,
  sourceCalendarId: string,
  destinationCalendarId: string,
  eventId: string
): Promise<{ id: string }> {
  return gcalFetch<{ id: string }>(
    `/calendars/${encodeURIComponent(sourceCalendarId)}/events/${encodeURIComponent(eventId)}/move?destination=${encodeURIComponent(destinationCalendarId)}`,
    accessToken,
    { method: 'POST' }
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
    const calc = calculatePriority(task.category, task.taskCount, task.labels);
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
