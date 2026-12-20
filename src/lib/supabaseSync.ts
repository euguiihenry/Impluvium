import { supabase } from './supabase';
import type {
  PriorityFilter,
  TagColorKey,
  TaskSortMode,
  UserCategory,
} from './priority';
import type { QuickNote } from '../hooks/usePriorityStore';
import type { ThemePreference } from '../components/SettingsDialog';
import type { GoogleAccountConnection, GoogleCalendarItem } from './googleCalendar';
import type { OpenFinanceConnection } from './pluggy';
import type { ActiveNav } from '../modules/priority/PriorityModule';
import type { ModuleId } from '../modules/registry';

export interface ModulePreferences {
  activeModule?: ModuleId;
  categories?: UserCategory[];
  calendar?: {
    viewMode?: 'week' | 'day' | 'month';
    panelOpen?: boolean;
  };
  focus?: {
    selectedTaskId?: string;
    presetMinutes?: number;
  };
  priority?: {
    activeNav?: ActiveNav;
    showMatrix?: boolean;
    sortPrefs?: Record<string, TaskSortMode>;
  };
}

export interface CloudWorkspaceSnapshot {
  filters: PriorityFilter[];
  notes: QuickNote[];
  googleAccounts: GoogleAccountConnection[];
  openFinanceConnections: OpenFinanceConnection[];
  preferences: {
    todoistToken: string;
    todoistProjectId: string;
    pluggyClientId: string;
    pluggyClientSecret: string;
    hasPluggySecret?: boolean;
    theme: ThemePreference;
    modulePrefs: ModulePreferences;
  } | null;
}

export async function loadWorkspaceFromCloud(
  userId: string
): Promise<CloudWorkspaceSnapshot> {
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }

  const [filtersRes, notesRes, prefsRes, accountsRes, openFinanceRes] = await Promise.all([
    supabase.from('ratio_filters').select('*').eq('user_id', userId),
    supabase.from('quick_notes').select('*').eq('user_id', userId),
    supabase.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
    supabase
      .from('google_calendar_accounts')
      .select('id, email, name, picture, access_token, expires_at, calendars, visible_calendar_ids, updated_at')
      .eq('user_id', userId),
    supabase.from('open_finance_connections').select('*').eq('user_id', userId),
  ]);

  if (filtersRes.error) throw filtersRes.error;
  if (notesRes.error) throw notesRes.error;
  if (prefsRes.error) throw prefsRes.error;
  if (accountsRes.error) throw accountsRes.error;
  if (openFinanceRes.error) throw openFinanceRes.error;
  const googleAccounts: GoogleAccountConnection[] = (accountsRes.data ?? []).map((r) => {
    const accessToken = typeof r.access_token === 'string' ? r.access_token : '';
    const expiresAt = typeof r.expires_at === 'number' ? r.expires_at : Number(r.expires_at || 0);
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      picture: r.picture ?? undefined,
      accessToken,
      expiresAt,
      hasRefreshToken: true,
      calendars: Array.isArray(r.calendars) ? (r.calendars as GoogleCalendarItem[]) : [],
      visibleCalendarIds: Array.isArray(r.visible_calendar_ids) ? r.visible_calendar_ids : [],
    };
  });

  const filters: PriorityFilter[] = (filtersRes.data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    color: r.color as TagColorKey,
    scores: Array.isArray(r.scores) ? r.scores : [],
    includeFixed: Boolean(r.include_fixed),
    categories: Array.isArray(r.categories) ? r.categories : [],
    labelNames: Array.isArray(r.label_names) ? r.label_names : [],
    isPreset: Boolean(r.is_preset),
  }));

  const notes: QuickNote[] = (notesRes.data ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body ?? '',
    updatedAt: r.updated_at,
  }));

  const openFinanceConnections: OpenFinanceConnection[] = (
    openFinanceRes.data ?? []
  ).map((r) => ({
    id: r.id,
    itemId: r.item_id,
    connectorName: r.connector_name || 'Instituição',
    connectorImageUrl: r.connector_image_url ?? undefined,
    status: r.status ?? undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const preferences = prefsRes.data
    ? {
        todoistToken: prefsRes.data.todoist_token || '',
        todoistProjectId: prefsRes.data.todoist_project_id || '',
        pluggyClientId: prefsRes.data.pluggy_client_id || '',
        // Write-only secret: never return pluggy_client_secret to the client
        pluggyClientSecret: '',
        hasPluggySecret: Boolean(prefsRes.data.pluggy_client_secret),
        theme: (prefsRes.data.theme as ThemePreference) || 'system',
        modulePrefs: (prefsRes.data.module_prefs as ModulePreferences) || {},
      }
    : null;

  return { filters, notes, googleAccounts, openFinanceConnections, preferences };
}

async function syncTableByIds<T extends { id: string }>(
  table: string,
  userId: string,
  items: T[],
  mapRow: (item: T) => Record<string, unknown>
): Promise<void> {
  if (!supabase) return;

  if (items.length > 0) {
    const rows = items.map((item) => ({ user_id: userId, ...mapRow(item) }));
    const { error } = await supabase
      .from(table)
      .upsert(rows, { onConflict: 'user_id,id' });
    if (error) throw error;
  }

  const { data: existingRows, error: listErr } = await supabase
    .from(table)
    .select('id')
    .eq('user_id', userId);
  if (listErr) throw listErr;

  const keepSet = new Set(items.map((i) => i.id));
  const toDelete = (existingRows ?? [])
    .map((r: { id: string }) => r.id)
    .filter((id: string) => !keepSet.has(id));

  if (toDelete.length > 0) {
    const { error: delErr } = await supabase
      .from(table)
      .delete()
      .eq('user_id', userId)
      .in('id', toDelete);
    if (delErr) throw delErr;
  }
}

export async function syncFiltersToCloud(userId: string, filters: PriorityFilter[]): Promise<void> {
  await syncTableByIds('ratio_filters', userId, filters, (f) => ({
    id: f.id,
    name: f.name,
    color: f.color,
    scores: f.scores,
    include_fixed: f.includeFixed,
    categories: f.categories,
    label_names: f.labelNames,
    is_preset: Boolean(f.isPreset),
  }));
}

export async function syncNotesToCloud(userId: string, notes: QuickNote[]): Promise<void> {
  await syncTableByIds('quick_notes', userId, notes, (n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    updated_at: n.updatedAt,
  }));
}

export async function syncGoogleAccountsToCloud(
  userId: string,
  accounts: GoogleAccountConnection[]
): Promise<void> {
  await syncTableByIds('google_calendar_accounts', userId, accounts, (a) => ({
    id: a.id,
    email: a.email.trim().toLowerCase(),
    name: a.name,
    picture: a.picture ?? null,
    access_token: a.accessToken || null,
    expires_at: a.expiresAt || 0,
    calendars: a.calendars,
    visible_calendar_ids: a.visibleCalendarIds,
    updated_at: new Date().toISOString(),
  }));

  if (!supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  const jwt = sessionData?.session?.access_token;
  if (!jwt) return;

  for (const acc of accounts) {
    if (acc.refreshToken) {
      const res = await fetch('/api/google-auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwt}`,
        },
        body: JSON.stringify({
          action: 'store-refresh',
          accountId: acc.id,
          email: acc.email.trim().toLowerCase(),
          refreshToken: acc.refreshToken,
        }),
      });
      if (!res.ok) {
        // In local Vite dev (without `vercel dev`), /api/google-auth is not served (404).
        if (res.status === 404 || res.status === 501) {
          console.warn('Endpoint /api/google-auth indisponível neste ambiente; refresh_token não foi salvo no servidor.');
          continue;
        }
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Falha ao salvar refresh token no servidor.');
      }
    }
  }
}

export async function syncOpenFinanceConnectionsToCloud(
  userId: string,
  connections: OpenFinanceConnection[]
): Promise<void> {
  await syncTableByIds('open_finance_connections', userId, connections, (c) => ({
    id: c.id,
    item_id: c.itemId,
    connector_name: c.connectorName,
    connector_image_url: c.connectorImageUrl ?? null,
    status: c.status ?? null,
    created_at: c.createdAt || new Date().toISOString(),
    updated_at: c.updatedAt || new Date().toISOString(),
  }));
}

export async function syncPreferencesToCloud(
  userId: string,
  prefs: {
    todoistToken: string;
    todoistProjectId: string;
    pluggyClientId: string;
    pluggyClientSecret: string;
    hasPluggySecret?: boolean;
    theme: ThemePreference;
    modulePrefs: ModulePreferences;
  }
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('user_preferences').upsert(
    {
      user_id: userId,
      todoist_token: prefs.todoistToken,
      todoist_project_id: prefs.todoistProjectId,
      pluggy_client_id: prefs.pluggyClientId,
      // Never write plaintext pluggy_client_secret from the client; use /api/finance save-credentials instead.
      theme: prefs.theme,
      module_prefs: prefs.modulePrefs,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  if (error) throw error;
}

export async function deleteUserContentFromSupabase(userId: string): Promise<void> {
  if (!supabase || !userId) return;
  const tables = [
    'ratio_filters',
    'quick_notes',
    'user_preferences',
    'open_finance_connections',
  ] as const;
  for (const table of tables) {
    const { error } = await supabase.from(table).delete().eq('user_id', userId);
    if (error) throw error;
  }
}
