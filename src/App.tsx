import { useCallback, useEffect, useRef, useState } from 'react';
import { AlarmClock } from 'lucide-react';
import {
  deleteAllAppDataFiles,
  getDataAccount,
  readDomainFile,
  writeDomainFile,
  type DriveManifest,
} from './lib/cloud/driveStore';
import { mergeEntityLists, type Tombstone } from './lib/cloud/merge';
import { clearUserLocalCaches, migrateLegacyStorage } from './lib/localCache';
import { useDriveDomain } from './lib/cloud/useDriveDomain';
import { useCloudStatus } from './lib/cloud/useCloudStatus';
import {
  buildStoredZip,
  exportVaultAsMarkdownFiles,
  importMarkdownEntries,
} from './lib/gravitus/portability';
import {
  GRAVITUS_BACKUP_FILE,
  mergeGravitusIndex,
  migrateQuickNotesToGravitus,
  noteToIndexItem,
} from './lib/gravitus/store';
import type { GravitusIndexData } from './lib/gravitus/types';
import {
  loadMoodEntries,
  loadMoodReportConfig,
  saveMoodEntries,
  saveMoodReportConfig,
} from './lib/moodData';
import {
  type PriorityFilter,
  type PriorityTask,
  type TaskLabel,
  type UserCategory,
} from './lib/priority';
import {
  buildGoogleAccountFromToken,
  connectGoogleAccount,
  createGoogleEvent,
  deleteGoogleEvent,
  getValidGoogleAccessToken,
  listUserCalendars,
  moveGoogleEventSameAccount,
  refreshGoogleTokenSilentServer,
  updateGoogleEvent,
  type CalendarEventPayload,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from './lib/googleCalendar';
import {
  fetchLegacyGoogleTasks,
  legacyGoogleTaskToPriorityTask,
  listLegacyGoogleTaskLists,
  parseRatioMetaFromNotes,
} from './lib/legacyGoogleTasksImport';
import {
  archiveOldCompletedTasks,
  computeTaskMirrorHash,
  deleteRatioMirrorEvent,
  ensureRatioCalendar,
  pullRatioCalendarChanges,
  removeRatioCalendar,
  taskToCalendarEvent,
  upsertRatioMirrorEvent,
} from './lib/ratioCalendarMirror';
import {
  loadFromDriveAppData,
} from './lib/googleDriveAppData';
import { usePriorityStore } from './hooks/usePriorityStore';
import { type ModuleId } from './modules/registry';
import { HubDashboard } from './modules/hub/HubDashboard';
import { PriorityModule } from './modules/priority/PriorityModule';
import { CalendarModule } from './modules/calendar/CalendarModule';
import { MailModule } from './modules/mail/MailModule';
import { FinanceModule } from './modules/finance/FinanceModule';
import { CronosModule } from './modules/cronos/CronosModule';
import { CyclesModule } from './modules/cycles/CyclesModule';
import { ProjectsGoalsModule } from './modules/projects/ProjectsGoalsModule';
import {
  mergeCycleRetrospectives,
  type CycleRetrospectivesMap,
} from './lib/cycles';
import {
  EMPTY_PROJECTS_GOALS_STATE,
  mergeProjectsGoalsState,
  type ProjectsGoalsState,
} from './lib/projectsGoals';
import {
  EMPTY_FINANCE_LEDGER_STATE,
  mergeFinanceLedgerState,
  type FinanceLedgerState,
} from './lib/financeLedger';
import { GravitusModule } from './modules/notes/GravitusModule';
import { MoodModule } from './modules/mood/MoodModule';
import {
  mergeCronosEntries,
  type ActiveCronosSession,
  type CronosTimeEntry,
} from './lib/cronos';
import {
  loadAlarmsFromStorage,
  playAlarmTone,
  removeCalendarEventAlarm,
  saveAlarmsToStorage,
  stopAlarmTone,
  syncRatioTaskAlarms,
  toLocalDateYmd,
  toLocalTimeHm,
  upsertCalendarEventAlarm,
  type AlarmItem,
} from './lib/alarms';
import { SettingsDialog } from './components/SettingsDialog';
import { FilterDialog } from './components/FilterDialog';
import { CategoryDialog } from './components/CategoryDialog';
import { TaskDetailDialog } from './components/TaskDetailDialog';
import { AppShell } from './components/shell/AppShell';
import { CommandPalette } from './components/shell/CommandPalette';
import { CreateChoiceModal } from './components/shell/CreateChoiceModal';
import { EventDialog } from './components/EventDialog';
import type { DisplayCalendarEvent } from './lib/calendarBlocking';
import { LabelDialog } from './components/LabelDialog';
import { QuickAddDialog } from './components/QuickAddDialog';
import { QuickNoteModal, type QuickNoteSubmitPayload } from './components/dialogs/QuickNoteModal';
import { LoginScreen } from './components/LoginScreen';
import { LegalPage } from './components/LegalPages';
import type { Session } from '@supabase/supabase-js';
import {
  isCurrentUserBetaAllowed,
  isSupabaseConfigured,
  signInWithGoogleViaSupabase,
  signOutSupabase,
  supabase,
} from './lib/supabase';
import {
  deleteUserContentFromSupabase,
  loadWorkspaceFromCloud,
  type ModulePreferences,
  syncGoogleAccountsToCloud,
} from './lib/supabaseSync';

export default function App() {
  const {
    tasks,
    setTasks,
    filters,
    setFilters,
    labels,
    setLabels,
    categories,
    setCategories,
    notes,
    setNotes,
    settings,
    setSettings,
    googleAccounts,
    setGoogleAccounts,
    openFinanceConnections,
    setOpenFinanceConnections,
    theme,
    setTheme,
    ensureLabelsExist,
  } = usePriorityStore();

  const [activeModule, setActiveModule] = useState<ModuleId>(() => {
    try {
      const saved = localStorage.getItem('impluvium-active-module-v1') as ModuleId | null;
      return saved && ['hub', 'priority', 'calendar', 'finance', 'focus', 'notes', 'clock', 'mood'].includes(saved)
        ? saved
        : 'hub';
    } catch {
      return 'hub';
    }
  });

  const [alarms, setAlarms] = useState<AlarmItem[]>(() => loadAlarmsFromStorage());
  const [ringingAlarm, setRingingAlarm] = useState<AlarmItem | null>(null);
  const alarmsRef = useRef(alarms);
  alarmsRef.current = alarms;
  const ringingAlarmRef = useRef(ringingAlarm);
  ringingAlarmRef.current = ringingAlarm;

  useEffect(() => {
    saveAlarmsToStorage(alarms);
  }, [alarms]);

  // Automatically sync Ratio scheduled tasks into Alarms
  useEffect(() => {
    setAlarms((prev) => syncRatioTaskAlarms(prev, tasks));
  }, [tasks]);

  // Global background alarm checker (runs across all modules; side-effects outside state updater!)
  useEffect(() => {
    const checkAlarms = () => {
      const now = new Date();
      const nowMs = now.getTime();
      const todayYmd = toLocalDateYmd(now);
      const currentHm = toLocalTimeHm(now);
      const triggerKey = `${todayYmd} ${currentHm}`;
      const weekday = now.getDay();

      const currentAlarms = alarmsRef.current;
      let triggered: AlarmItem | null = null;
      let changed = false;

      const next = currentAlarms
        .filter((alarm) => {
          if (alarm.source !== 'ratio' || !alarm.date) return true;
          if (alarm.snoozeUntil && alarm.snoozeUntil > nowMs) return true;
          const [y, m, d] = alarm.date.split('-').map(Number);
          const [hh, mm] = alarm.time.split(':').map(Number);
          const targetMs = new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
          const keep = targetMs >= nowMs - 60_000;
          if (!keep) changed = true;
          return keep;
        })
        .map((alarm) => {
          if (!alarm.enabled || triggered || ringingAlarmRef.current) return alarm;

          if (alarm.snoozeUntil && nowMs >= alarm.snoozeUntil) {
            triggered = alarm;
            changed = true;
            return { ...alarm, snoozeUntil: undefined, lastTriggeredKey: triggerKey };
          }

          if (alarm.lastTriggeredKey === triggerKey) return alarm;
          if (alarm.time !== currentHm) return alarm;

          const matchesDay =
            alarm.repeatDays.length > 0
              ? alarm.repeatDays.includes(weekday)
              : alarm.date
                ? alarm.date === todayYmd
                : true;

          if (!matchesDay) return alarm;

          triggered = alarm;
          changed = true;
          return {
            ...alarm,
            lastTriggeredKey: triggerKey,
          };
        });

      if (changed) {
        setAlarms(next);
      }
      if (triggered && !ringingAlarmRef.current) {
        const fired = triggered as AlarmItem;
        setRingingAlarm(fired);
        playAlarmTone(fired.sound || 'radar', true);
      }
    };

    const id = window.setInterval(checkAlarms, 4000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('impluvium-active-module-v1', activeModule);
    } catch {
      // Ignore storage errors
    }
  }, [activeModule]);

  // Supabase Auth session (official login)
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [betaStatus, setBetaStatus] = useState<'idle' | 'checking' | 'allowed' | 'denied'>(
    'idle'
  );
  const [betaGateError, setBetaGateError] = useState<string | null>(null);

  const lastAuthUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    migrateLegacyStorage();
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      const uid = data.session?.user?.id ?? null;
      lastAuthUserIdRef.current = uid;
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, s) => {
      const nextUid = s?.user?.id ?? null;
      const prevUid = lastAuthUserIdRef.current;
      // Clear local caches on session expiration or account switch
      if (prevUid && prevUid !== nextUid) {
        clearUserLocalCaches({ preserveTheme: true });
        if (nextUid && typeof window !== 'undefined') {
          window.location.replace('/');
          return;
        }
      }
      lastAuthUserIdRef.current = nextUid;
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Enforce Beta email allowlist (fail-closed) before loading workspace or cloud data
  const betaCheckedUserRef = useRef<string | null>(null);
  useEffect(() => {
    const userId = session?.user?.id;
    const email = session?.user?.email;
    if (!isSupabaseConfigured || !userId) {
      betaCheckedUserRef.current = null;
      setBetaStatus('idle');
      return;
    }
    if (!email) {
      betaCheckedUserRef.current = null;
      setBetaStatus('denied');
      setBetaGateError('Conta Google sem e-mail verificado.');
      void signOutSupabase();
      return;
    }
    const cacheKey = `${userId}:${email.toLowerCase()}`;
    if (betaCheckedUserRef.current === cacheKey && betaStatus === 'allowed') {
      return;
    }

    let cancelled = false;
    setBetaStatus('checking');
    void isCurrentUserBetaAllowed()
      .then((allowed) => {
        if (cancelled) return;
        if (allowed) {
          betaCheckedUserRef.current = cacheKey;
          setBetaStatus('allowed');
          return;
        }
        betaCheckedUserRef.current = null;
        setBetaStatus('denied');
        setBetaGateError(
          `A conta ${email} ainda não foi liberada no Beta. Informe o e-mail e o código de acesso.`
        );
        void signOutSupabase();
      })
      .catch(() => {
        if (cancelled) return;
        betaCheckedUserRef.current = null;
        setBetaStatus('denied');
        setBetaGateError(
          'Não foi possível validar seu acesso Beta no momento. Tente novamente.'
        );
        void signOutSupabase();
      });

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, session?.user?.email]);

  // Use Google provider_token from Supabase to connect the Calendar account (only once per fresh token)
  const handledProviderTokenRef = useRef<string | null>(null);
  useEffect(() => {
    const token = session?.provider_token;
    if (!token || handledProviderTokenRef.current === token) return;
    handledProviderTokenRef.current = token;
    let cancelled = false;
    const providerRefresh = session?.provider_refresh_token ?? undefined;
    void buildGoogleAccountFromToken(token, Date.now() + 55 * 60_000, providerRefresh)
      .then((conn) => {
        if (cancelled) return;
        setGoogleAccounts((prev) => {
          const existing = prev.find((a) => a.id === conn.id || a.email === conn.email);
          if (!existing) return [conn, ...prev];
          const keepExistingToken =
            Boolean(existing.accessToken) &&
            typeof existing.expiresAt === 'number' &&
            existing.expiresAt > conn.expiresAt;
          return prev.map((a) =>
            a.id === existing.id
              ? {
                  ...conn,
                  accessToken: keepExistingToken ? existing.accessToken : conn.accessToken,
                  expiresAt: keepExistingToken ? existing.expiresAt : conn.expiresAt,
                  refreshToken: conn.refreshToken ?? existing.refreshToken,
                  hasRefreshToken: Boolean(
                    conn.hasRefreshToken || conn.refreshToken || existing.hasRefreshToken || existing.refreshToken
                  ),
                  visibleCalendarIds: a.visibleCalendarIds,
                }
              : a
          );
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [session?.provider_token, session?.provider_refresh_token, setGoogleAccounts]);

  const [googleReconnectRequired, setGoogleReconnectRequired] = useState(false);
  const [googleReconnectReason, setGoogleReconnectReason] = useState<'expired' | 'scope'>('expired');
  const googleReconnectReasonRef = useRef<'expired' | 'scope'>('expired');
  googleReconnectReasonRef.current = googleReconnectReason;
  useEffect(() => {
    const onReconnect = (evt: Event) => {
      const reason = (evt as CustomEvent<{ reason?: 'expired' | 'scope' }>).detail?.reason;
      const nextReason = reason === 'scope' ? 'scope' : 'expired';
      googleReconnectReasonRef.current = nextReason;
      setGoogleReconnectReason(nextReason);
      setGoogleReconnectRequired(true);
    };
    const onTokenRefreshed = (evt: Event) => {
      const detail = (evt as CustomEvent<{
        accountId: string;
        accessToken: string;
        expiresAt: number;
        refreshToken?: string;
      }>).detail;
      if (!detail?.accountId || !detail?.accessToken) return;
      if (googleReconnectReasonRef.current === 'expired') {
        setGoogleReconnectRequired(false);
      }
      setGoogleAccounts((prev) =>
        prev.map((a) =>
          a.id === detail.accountId
            ? {
                ...a,
                accessToken: detail.accessToken,
                expiresAt: detail.expiresAt,
                hasRefreshToken: true,
                ...(detail.refreshToken ? { refreshToken: detail.refreshToken } : {}),
              }
            : a
        )
      );
    };
    window.addEventListener('impluvium:google-reconnect-required', onReconnect);
    window.addEventListener('impluvium:google-token-refreshed', onTokenRefreshed);
    return () => {
      window.removeEventListener('impluvium:google-reconnect-required', onReconnect);
      window.removeEventListener('impluvium:google-token-refreshed', onTokenRefreshed);
    };
  }, [setGoogleAccounts]);

  // Global dialogs
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickNoteOpen, setQuickNoteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  const [editingFilter, setEditingFilter] = useState<PriorityFilter | null>(null);
  const [labelDialogOpen, setLabelDialogOpen] = useState(false);
  const [projectsInitialTab, setProjectsInitialTab] = useState<'goals' | 'projects' | 'departments'>('goals');
  const [editingLabel, setEditingLabel] = useState<TaskLabel | null>(null);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<UserCategory | null>(null);
  const [editingTask, setEditingTask] = useState<PriorityTask | null>(null);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [globalEventDialogOpen, setGlobalEventDialogOpen] = useState(false);
  const [calendarFocusRequest, setCalendarFocusRequest] = useState<{
    event: DisplayCalendarEvent;
    nonce: number;
  } | null>(null);
  const createMenuRef = useRef<HTMLDivElement>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    if (!createMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [createMenuOpen]);

  // Google Calendar & Cloud Sync runtime state
  const [cloudStatus, setCloudStatus] = useState<'off' | 'syncing' | 'synced' | 'setup-needed'>('off');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudBannerDismissed, setCloudBannerDismissed] = useState(false);
  const [modulePrefs, setModulePrefs] = useState<ModulePreferences>({});
  const cloudLoadedUserRef = useRef<string | null>(null);

  const updateModuleSectionPrefs = useCallback(
    <K extends keyof Omit<ModulePreferences, 'activeModule'>>(
      key: K,
      nextVal: ModulePreferences[K]
    ) => {
      setModulePrefs((prev) => {
        if (JSON.stringify(prev[key]) === JSON.stringify(nextVal)) return prev;
        return { ...prev, [key]: nextVal };
      });
    },
    []
  );

  const formatCloudError = (err: unknown): string => {
    if (err instanceof Error) return err.message;
    if (err && typeof err === 'object' && 'message' in err) {
      const msg = String((err as { message: unknown }).message);
      const code = 'code' in err ? String((err as { code: unknown }).code) : '';
      return code ? `${msg} (${code})` : msg;
    }
    return 'Erro desconhecido ao acessar o Supabase.';
  };

  const pushWorkspaceToCloud = async (userId: string) => {
    // Only sync Google account tokens to Supabase; user content lives in Drive appDataFolder.
    await syncGoogleAccountsToCloud(userId, googleAccounts);
  };

  const loadOrSeedCloudWorkspace = async (userId: string, isCancelled?: () => boolean) => {
    setCloudStatus('syncing');
    setCloudError(null);
    try {
      const snap = await loadWorkspaceFromCloud(userId);
      if (isCancelled?.()) return;

      const hasCloudData =
        snap.filters.length > 0 ||
        snap.notes.length > 0 ||
        snap.googleAccounts.length > 0 ||
        snap.openFinanceConnections.length > 0 ||
        snap.preferences !== null;

      if (hasCloudData) {
        if (snap.filters.length > 0) {
          setFilters((prev) => mergeEntityLists(prev, snap.filters).items);
        }
        if (snap.notes.length > 0) {
          setNotes((prev) => mergeEntityLists(prev, snap.notes).items);
        }
        if (snap.googleAccounts.length > 0) {
          setGoogleAccounts((prev) => {
            const merged = new Map<string, GoogleAccountConnection>();
            for (const live of prev) {
              merged.set(live.email.toLowerCase(), live);
            }
            for (const cloudAcc of snap.googleAccounts) {
              const key = cloudAcc.email.toLowerCase();
              const live = merged.get(key);
              if (live) {
                merged.set(key, {
                  ...cloudAcc,
                  accessToken: live.accessToken || cloudAcc.accessToken,
                  expiresAt: live.expiresAt || cloudAcc.expiresAt,
                  refreshToken: live.refreshToken || cloudAcc.refreshToken,
                  hasRefreshToken: Boolean(
                    live.hasRefreshToken ||
                      live.refreshToken ||
                      cloudAcc.hasRefreshToken ||
                      cloudAcc.refreshToken
                  ),
                  calendars: live.calendars.length > 0 ? live.calendars : cloudAcc.calendars,
                  visibleCalendarIds: cloudAcc.visibleCalendarIds,
                });
              } else {
                merged.set(key, cloudAcc);
              }
            }
            return Array.from(merged.values());
          });
          silentRefreshCooldownRef.current.clear();
        }
        if (snap.openFinanceConnections.length > 0) {
          setOpenFinanceConnections(snap.openFinanceConnections);
        }
        if (snap.preferences) {
          // Only use legacy Supabase theme when no local preference is saved
          const hasLocalTheme = (() => {
            try {
              const saved = localStorage.getItem('calc-prioridade-color-scheme');
              return saved === 'light' || saved === 'dark';
            } catch {
              return false;
            }
          })();
          if (!hasLocalTheme && snap.preferences.theme) {
            setTheme(snap.preferences.theme);
          }
          setSettings((prev) => ({
            ...prev,
            pluggyClientId: snap.preferences!.pluggyClientId || prev.pluggyClientId,
            // Secret is write-only on the server; never hydrate it back into client state.
            pluggyClientSecret: '',
          }));
          const mp = snap.preferences.modulePrefs || {};
          setModulePrefs(mp);
          if (Array.isArray(mp.categories) && mp.categories.length > 0) {
            setCategories(mp.categories);
          }
          if (
            mp.activeModule &&
            ['hub', 'priority', 'calendar', 'finance', 'focus', 'notes'].includes(
              mp.activeModule
            )
          ) {
            setActiveModule(mp.activeModule);
          }
        }
      } else {
        await pushWorkspaceToCloud(userId);
      }

      if (!isCancelled?.()) {
        cloudLoadedUserRef.current = userId;
        setCloudStatus('synced');
        setCloudError(null);
      }
    } catch (err) {
      if (!isCancelled?.()) {
        cloudLoadedUserRef.current = null;
        setCloudStatus('setup-needed');
        setCloudError(formatCloudError(err));
        setCloudBannerDismissed(false);
      }
    }
  };

  // Load workspace data from Supabase Postgres only after Beta check passes
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || !supabase) {
      cloudLoadedUserRef.current = null;
      setCloudStatus('off');
      setCloudError(null);
      setSettings((prev) => ({
        ...prev,
        pluggyClientId: '',
        pluggyClientSecret: '',
      }));
      setOpenFinanceConnections([]);
      return;
    }
    if (betaStatus !== 'allowed') return;

    let cancelled = false;
    void loadOrSeedCloudWorkspace(userId, () => cancelled);

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, betaStatus]);

  // Debounced auto-sync to Supabase Postgres whenever workspace data changes
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || cloudLoadedUserRef.current !== userId) return;

    setCloudStatus('syncing');
    const timer = window.setTimeout(() => {
      void pushWorkspaceToCloud(userId)
        .then(() => {
          setCloudStatus('synced');
          setCloudError(null);
        })
        .catch((err) => {
          setCloudStatus('setup-needed');
          setCloudError(formatCloudError(err));
          setCloudBannerDismissed(false);
        });
    }, 700);

    return () => window.clearTimeout(timer);
  }, [
    session?.user?.id,
    filters,
    notes,
    googleAccounts,
    openFinanceConnections,
    settings.pluggyClientId,
    settings.pluggyClientSecret,
    theme,
    modulePrefs,
    activeModule,
    categories,
  ]);

  const toastTimerRef = useRef<number | null>(null);

  const showToast = (text: string, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  };

  // Global 'Ctrl/Cmd+K' command palette + 'q' shortcut for creation choice popup + 't'/'e' when open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.isComposing && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const key = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (isTyping || document.querySelector('dialog[open]')) {
        return;
      }

      if (key === 'q') {
        e.preventDefault();
        setCreateMenuOpen((v) => !v);
        return;
      }

      if (createMenuOpen && key === 't') {
        e.preventDefault();
        setCreateMenuOpen(false);
        setQuickAddOpen(true);
        return;
      }

      if (createMenuOpen && key === 'e') {
        e.preventDefault();
        setCreateMenuOpen(false);
        if (googleAccounts.length === 0) {
          showToast('Conecte uma conta Google no Calendário para criar eventos.', true);
          return;
        }
        setGlobalEventDialogOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [createMenuOpen, googleAccounts.length]);

  const RATIO_MIRROR_PREF_KEY = 'impluvium-ratio-mirror-enabled-v1';
  const RATIO_CALENDAR_ID_KEY = 'impluvium-ratio-calendar-id-v1';
  const [ratioMirrorEnabled, setRatioMirrorEnabled] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(RATIO_MIRROR_PREF_KEY);
      return raw === null ? true : raw !== '0';
    } catch {
      return true;
    }
  });
  const [ratioCalendarId, setRatioCalendarId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(RATIO_CALENDAR_ID_KEY);
    } catch {
      return null;
    }
  });
  const [ratioCalendarLastSyncedAt, setRatioCalendarLastSyncedAt] = useState<number | null>(null);
  const [taskTombstones, setTaskTombstones] = useState<Tombstone[]>([]);
  const ratioSyncTokenRef = useRef<string | null>(null);
  const ratioEchoUpdatedRef = useRef<Map<string, string>>(new Map());
  const ratioMirrorInFlightRef = useRef<boolean>(false);
  const ratioMirrorDebounceRef = useRef<number | null>(null);
  const tasksMigrationRanRef = useRef<string | null>(null);

  const tasksRef = useRef<PriorityTask[]>(tasks);
  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  const resolveTasksAccount = useCallback(
    () => getDataAccount(googleAccounts, session?.user?.email),
    [googleAccounts, session?.user?.email],
  );

  const handleToggleRatioMirror = useCallback((enabled: boolean) => {
    setRatioMirrorEnabled(enabled);
    try {
      localStorage.setItem(RATIO_MIRROR_PREF_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, []);

  const syncRatioCalendarNow = useCallback(
    async (forceAll = false, silent = true) => {
      if (!ratioMirrorEnabled || ratioMirrorInFlightRef.current) return;
      const account = resolveTasksAccount();
      if (!account) return;

      ratioMirrorInFlightRef.current = true;
      try {
        const ensured = await ensureRatioCalendar(account, ratioCalendarId);
        const calId = ensured.calendarId;
        if (calId !== ratioCalendarId) {
          setRatioCalendarId(calId);
          try {
            localStorage.setItem(RATIO_CALENDAR_ID_KEY, calId);
          } catch {
            // ignore
          }
        }
        if (ensured.duplicateWarning && !silent) {
          showToast(ensured.duplicateWarning);
        }

        // 1) Controlled bidirectional pull via syncToken
        try {
          const pulled = await pullRatioCalendarChanges(
            account,
            calId,
            forceAll ? null : ratioSyncTokenRef.current,
          );
          if (pulled.nextSyncToken) {
            ratioSyncTokenRef.current = pulled.nextSyncToken;
          }
          if (!pulled.didFullResync && pulled.events.length > 0) {
            const updatesByRid = new Map<
              string,
              { scheduledAt?: string | null; title?: string; updatedMs: number }
            >();
            for (const ev of pulled.events) {
              const echoTs = ratioEchoUpdatedRef.current.get(ev.id);
              if (echoTs && ev.updated === echoTs) continue;
              const rid = ev.extendedProperties?.private?.impluviumRid;
              if (!rid) continue;
              const updatedMs = ev.updated ? Date.parse(ev.updated) : 0;
              if (ev.status === 'cancelled') {
                updatesByRid.set(rid, { scheduledAt: null, updatedMs });
                continue;
              }
              const nextSched = ev.start?.dateTime
                ? ev.start.dateTime.slice(0, 16)
                : ev.start?.date
                  ? ev.start.date.slice(0, 10)
                  : undefined;
              const cleanTitle = ev.summary?.replace(/^✓\s+/, '');
              updatesByRid.set(rid, {
                scheduledAt: nextSched,
                title: cleanTitle,
                updatedMs,
              });
            }
            if (updatesByRid.size > 0) {
              setTasks((prev) =>
                prev.map((t) => {
                  const patch = updatesByRid.get(t.id);
                  if (!patch) return t;
                  const localTs =
                    typeof t.updatedAt === 'number'
                      ? t.updatedAt
                      : t.updatedAt
                        ? Date.parse(t.updatedAt)
                        : 0;
                  if (patch.updatedMs && localTs && patch.updatedMs <= localTs) return t;
                  return {
                    ...t,
                    ...(patch.scheduledAt === null
                      ? { scheduledAt: undefined, calendarEventId: undefined, calendarHtmlLink: undefined }
                      : patch.scheduledAt
                        ? { scheduledAt: patch.scheduledAt }
                        : {}),
                    ...(patch.title ? { title: patch.title } : {}),
                    updatedAt: Date.now(),
                  };
                }),
              );
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg === 'RATIO_CALENDAR_DELETED') {
            setRatioCalendarId(null);
            ratioSyncTokenRef.current = null;
          }
        }

        // 2) Push changed tasks to RA - Ratio calendar
        const current = tasksRef.current;
        const patchMap = new Map<
          string,
          { calendarEventId?: string; calendarSyncedHash: string; calendarHtmlLink?: string }
        >();
        let processed = 0;

        for (const task of current) {
          const payload = taskToCalendarEvent(task, { categories });
          const nextHash = computeTaskMirrorHash(payload);
          if (!forceAll && task.calendarSyncedHash === nextHash) continue;

          try {
            if (!payload) {
              if (task.calendarEventId) {
                await deleteRatioMirrorEvent(account, calId, task.calendarEventId);
              }
              patchMap.set(task.id, {
                calendarEventId: undefined,
                calendarSyncedHash: nextHash,
                calendarHtmlLink: undefined,
              });
            } else {
              const res = await upsertRatioMirrorEvent(account, calId, task, payload);
              if (res.updated) {
                ratioEchoUpdatedRef.current.set(res.eventId, res.updated);
              }
              patchMap.set(task.id, {
                calendarEventId: res.eventId,
                calendarSyncedHash: nextHash,
                calendarHtmlLink: res.htmlLink,
              });
            }
            processed += 1;
            // Respect Google Calendar quotas gently
            if (processed % 8 === 0) {
              await new Promise((r) => setTimeout(r, 250));
            }
          } catch {
            // Never block Ratio on mirror failure
          }
        }

        if (patchMap.size > 0) {
          setTasks((prev) =>
            prev.map((t) => {
              const p = patchMap.get(t.id);
              return p ? { ...t, ...p } : t;
            }),
          );
        }

        setRatioCalendarLastSyncedAt(Date.now());
        if (!silent) {
          showToast(
            processed > 0
              ? `Calendário RA - Ratio sincronizado (${processed} atualização(ões)).`
              : 'Calendário RA - Ratio já está atualizado.',
          );
        }
      } catch (err) {
        if (!silent) {
          showToast(
            err instanceof Error ? err.message : 'Erro ao sincronizar calendário RA - Ratio.',
            true,
          );
        }
      } finally {
        ratioMirrorInFlightRef.current = false;
      }
    },
    [categories, ratioCalendarId, ratioMirrorEnabled, resolveTasksAccount, setTasks],
  );

  const handleRemoveRatioCalendar = useCallback(async () => {
    const account = resolveTasksAccount();
    if (!account || !ratioCalendarId) return;
    try {
      await removeRatioCalendar(account, ratioCalendarId);
      setRatioCalendarId(null);
      ratioSyncTokenRef.current = null;
      try {
        localStorage.removeItem(RATIO_CALENDAR_ID_KEY);
      } catch {
        // ignore
      }
      setTasks((prev) =>
        prev.map((t) => ({
          ...t,
          calendarEventId: undefined,
          calendarSyncedHash: undefined,
          calendarHtmlLink: undefined,
        })),
      );
      showToast('Calendário RA - Ratio removido (tarefas mantidas no Drive).');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao remover calendário RA - Ratio.',
        true,
      );
    }
  }, [ratioCalendarId, resolveTasksAccount, setTasks]);

  // Debounced mirror push on task changes (3s)
  useEffect(() => {
    if (!ratioMirrorEnabled || !resolveTasksAccount()) return;
    if (ratioMirrorDebounceRef.current) {
      window.clearTimeout(ratioMirrorDebounceRef.current);
    }
    ratioMirrorDebounceRef.current = window.setTimeout(() => {
      void syncRatioCalendarNow(false, true);
    }, 3000);
    return () => {
      if (ratioMirrorDebounceRef.current) {
        window.clearTimeout(ratioMirrorDebounceRef.current);
      }
    };
  }, [tasks, ratioMirrorEnabled, resolveTasksAccount, syncRatioCalendarNow]);

  // Incremental pull from RA - Ratio on focus and every 60s when visible
  useEffect(() => {
    const onFocus = () => {
      if (!ratioMirrorEnabled || document.visibilityState !== 'visible') return;
      void syncRatioCalendarNow(false, true);
    };
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(() => {
      if (!ratioMirrorEnabled || document.visibilityState !== 'visible') return;
      void syncRatioCalendarNow(false, true);
    }, 60_000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [ratioMirrorEnabled, syncRatioCalendarNow]);

  const { setGlobalStatus: setDriveCloudStatus } = useCloudStatus();
  const dataAccount = getDataAccount(googleAccounts, session?.user?.email);
  const [driveMigrationReady, setDriveMigrationReady] = useState(false);
  const [migratedFromSupabase, setMigratedFromSupabase] = useState(false);
  const migratedForAccountRef = useRef<string | null>(null);

  const [moodSyncState, setMoodSyncState] = useState(() => ({
    entries: loadMoodEntries(),
    config: loadMoodReportConfig(),
  }));

  const [financeIgnoredTxIds, setFinanceIgnoredTxIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('impluvium-finance-ignored-tx-v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  });

  const [gravitusUiSyncState, setGravitusUiSyncState] = useState<Record<string, unknown>>(() => {
    try {
      const raw = localStorage.getItem('impluvium-gravitus-ui-v1');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  });

  const [cronosEntries, setCronosEntries] = useState<CronosTimeEntry[]>(() => {
    try {
      const raw = localStorage.getItem('impluvium-cronos-entries-v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as CronosTimeEntry[]) : [];
    } catch {
      return [];
    }
  });
  const [cycleRetrospectives, setCycleRetrospectives] = useState<CycleRetrospectivesMap>(() => {
    try {
      const raw = localStorage.getItem('impluvium-cycles-v1');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? (parsed as CycleRetrospectivesMap) : {};
    } catch {
      return {};
    }
  });
  const [projectsGoals, setProjectsGoals] = useState<ProjectsGoalsState>(() => {
    try {
      const raw = localStorage.getItem('impluvium-projects-goals-v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object'
        ? (parsed as ProjectsGoalsState)
        : EMPTY_PROJECTS_GOALS_STATE;
    } catch {
      return EMPTY_PROJECTS_GOALS_STATE;
    }
  });
  const [financeLedger, setFinanceLedger] = useState<FinanceLedgerState>(() => {
    try {
      const raw = localStorage.getItem('impluvium-finance-ledger-v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object'
        ? (parsed as FinanceLedgerState)
        : EMPTY_FINANCE_LEDGER_STATE;
    } catch {
      return EMPTY_FINANCE_LEDGER_STATE;
    }
  });
  const [activeCronosSync, setActiveCronosSync] = useState<{
    session: ActiveCronosSession | null;
    updatedAt: number;
  }>(() => {
    try {
      const raw = localStorage.getItem('impluvium-cronos-active-v1');
      if (!raw) return { session: null, updatedAt: 0 };
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && 'session' in parsed && 'updatedAt' in parsed) {
        return parsed as { session: ActiveCronosSession | null; updatedAt: number };
      }
      return { session: parsed as ActiveCronosSession, updatedAt: Date.now() };
    } catch {
      return { session: null, updatedAt: 0 };
    }
  });
  const activeCronosSession = activeCronosSync.session;
  const setActiveCronosSession = (
    next:
      | ActiveCronosSession
      | null
      | ((prev: ActiveCronosSession | null) => ActiveCronosSession | null),
  ) => {
    setActiveCronosSync((prev) => ({
      session: typeof next === 'function' ? next(prev.session) : next,
      updatedAt: Date.now(),
    }));
  };

  useEffect(() => {
    try {
      localStorage.setItem('impluvium-cronos-entries-v1', JSON.stringify(cronosEntries));
    } catch {
      // ignore quota
    }
  }, [cronosEntries]);

  useEffect(() => {
    try {
      localStorage.setItem('impluvium-cycles-v1', JSON.stringify(cycleRetrospectives));
    } catch {
      // ignore quota
    }
  }, [cycleRetrospectives]);

  useEffect(() => {
    try {
      localStorage.setItem('impluvium-projects-goals-v1', JSON.stringify(projectsGoals));
    } catch {
      // ignore quota
    }
  }, [projectsGoals]);

  useEffect(() => {
    try {
      localStorage.setItem('impluvium-finance-ledger-v1', JSON.stringify(financeLedger));
    } catch {
      // ignore quota
    }
  }, [financeLedger]);

  useEffect(() => {
    try {
      localStorage.setItem('impluvium-cronos-active-v1', JSON.stringify(activeCronosSync));
    } catch {
      // ignore quota
    }
  }, [activeCronosSync]);

  useEffect(() => {
    const onLocalChanged = (evt: Event) => {
      const domain = (evt as CustomEvent<{ domain?: string }>).detail?.domain;
      if (domain === 'mood.json') {
        setMoodSyncState({
          entries: loadMoodEntries(),
          config: loadMoodReportConfig(),
        });
      } else if (domain === 'finance.json') {
        try {
          const raw = localStorage.getItem('impluvium-finance-ignored-tx-v1');
          const parsed = raw ? JSON.parse(raw) : [];
          if (Array.isArray(parsed)) setFinanceIgnoredTxIds(parsed as string[]);
        } catch {
          // ignore
        }
      } else if (domain === 'gravitus-ui.json') {
        try {
          const raw = localStorage.getItem('impluvium-gravitus-ui-v1');
          const parsed = raw ? JSON.parse(raw) : {};
          if (parsed && typeof parsed === 'object') {
            setGravitusUiSyncState(parsed as Record<string, unknown>);
          }
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('impluvium:local-data-changed', onLocalChanged);
    return () => window.removeEventListener('impluvium:local-data-changed', onLocalChanged);
  }, []);

  // One-time migration from Supabase + legacy impluvium-workspace.json into Drive appDataFolder
  useEffect(() => {
    if (!dataAccount) {
      migratedForAccountRef.current = null;
      setDriveMigrationReady(false);
      return;
    }
    if (migratedForAccountRef.current === dataAccount.id) return;
    let cancelled = false;

    const runMigration = async () => {
      try {
        const manifestEnv = await readDomainFile<DriveManifest>(dataAccount, 'manifest.json', true);
        if (cancelled) return;
        if (manifestEnv?.data) {
          migratedForAccountRef.current = dataAccount.id;
          setMigratedFromSupabase(Boolean(manifestEnv.data.migratedFromSupabase));
          setDriveMigrationReady(true);
          return;
        }

        let hadSupabaseContent = false;
        const uid = session?.user?.id;
        if (uid) {
          const supaSnap = await loadWorkspaceFromCloud(uid).catch(() => null);
          if (supaSnap) {
            hadSupabaseContent =
              supaSnap.filters.length > 0 ||
              supaSnap.notes.length > 0 ||
              supaSnap.openFinanceConnections.length > 0 ||
              supaSnap.preferences !== null;
            if (supaSnap.filters.length > 0) {
              setFilters((prev) => mergeEntityLists(prev, supaSnap.filters).items);
            }
            if (supaSnap.notes.length > 0) {
              setNotes((prev) => mergeEntityLists(prev, supaSnap.notes).items);
            }
            if (supaSnap.openFinanceConnections.length > 0) {
              setOpenFinanceConnections((prev) =>
                mergeEntityLists(prev, supaSnap.openFinanceConnections).items,
              );
            }
          }
        }

        // Read legacy impluvium-workspace.json once as migration source (never delete it)
        const token = await getValidGoogleAccessToken(dataAccount).catch(() => '');
        if (token) {
          const legacy = await loadFromDriveAppData<{
            notes?: typeof notes;
            alarms?: typeof alarms;
            filters?: typeof filters;
            labels?: typeof labels;
            categories?: typeof categories;
          }>(token).catch(() => null);
          if (legacy) {
            if (legacy.notes?.length) setNotes((prev) => mergeEntityLists(prev, legacy.notes!).items);
            if (legacy.alarms?.length) setAlarms((prev) => mergeEntityLists(prev, legacy.alarms!).items);
            if (legacy.filters?.length) setFilters((prev) => mergeEntityLists(prev, legacy.filters!).items);
            if (legacy.labels?.length) setLabels((prev) => mergeEntityLists(prev, legacy.labels!).items);
            if (legacy.categories?.length) setCategories((prev) => mergeEntityLists(prev, legacy.categories!).items);
          }
        }

        await writeDomainFile<DriveManifest>(dataAccount, 'manifest.json', {
          v: 1,
          migratedFromSupabase: hadSupabaseContent,
          migratedLegacyWorkspace: true,
          updatedAt: Date.now(),
        });
        if (cancelled) return;
        migratedForAccountRef.current = dataAccount.id;
        setMigratedFromSupabase(hadSupabaseContent);
        setDriveMigrationReady(true);
      } catch {
        if (!cancelled) setDriveMigrationReady(false);
      }
    };

    void runMigration();
    return () => {
      cancelled = true;
    };
  }, [
    dataAccount,
    session?.user?.id,
    setAlarms,
    setCategories,
    setFilters,
    setLabels,
    setNotes,
    setOpenFinanceConnections,
  ]);

  useDriveDomain({
    domain: 'notes.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: notes,
    setState: setNotes,
    merge: (local, remote) => mergeEntityLists(local, remote).items,
  });

  // Gravitus index synced via lightweight domain file (bodies live in sharded files)
  const gravitusMigrationRanRef = useRef<string | null>(null);
  const [gravitusIndex, setGravitusIndex] = useState<GravitusIndexData>(() => {
    const initial = migrateQuickNotesToGravitus(notes);
    return {
      notes: initial.notes.map(noteToIndexItem),
      systems: initial.systems,
      noteTombstones: [],
      systemTombstones: [],
    };
  });

  const [gravitusMode, setGravitusMode] = useState<'auto' | 'notify' | 'off'>(() => {
    try {
      const raw = localStorage.getItem('impluvium-gravitus-mode-v1');
      if (raw === 'notify' || raw === 'off') return raw;
      return 'auto';
    } catch {
      return 'auto';
    }
  });
  const [focusNoteId, setFocusNoteId] = useState<string | null>(null);
  const handleCreateQuickNoteFromShell = () => {
    setQuickNoteOpen(true);
  };
  const handleSubmitQuickNoteModal = (payload: QuickNoteSubmitPayload) => {
    const now = Date.now();
    const id = crypto.randomUUID();
    setNotes((prev) => [
      { id, title: payload.title, body: payload.body, updatedAt: new Date(now).toISOString() },
      ...prev,
    ]);
    try {
      const storageKey = 'impluvium-gravitus-ui-v1';
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      const metaByNote =
        parsed.metaByNote && typeof parsed.metaByNote === 'object'
          ? (parsed.metaByNote as Record<string, unknown>)
          : {};
      metaByNote[id] = {
        system: payload.systemId,
        ...(payload.isSun ? { isSun: true } : {}),
        ...(payload.hostSunId ? { hostSunId: payload.hostSunId } : {}),
        tags: [],
        createdAt: now,
        lastUsedAt: now,
        accessScore: 0.5,
      };
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          ...parsed,
          metaByNote,
        }),
      );
    } catch {
      // ignore quota
    }
    window.dispatchEvent(
      new CustomEvent('impluvium:gravitus-meta-updated', {
        detail: {
          noteId: id,
          system: payload.systemId,
          isSun: payload.isSun,
          hostSunId: payload.hostSunId,
          createdAt: now,
        },
      }),
    );
    setFocusNoteId(id);
    showToast('Nota criada no Gravitus.');
  };

  useDriveDomain<GravitusIndexData>({
    domain: 'gravitus-index.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: gravitusIndex,
    setState: setGravitusIndex,
    merge: (local, remote) => mergeGravitusIndex(local, remote),
  });

  useDriveDomain<Record<string, unknown>>({
    domain: 'gravitus-ui.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: gravitusUiSyncState,
    setState: (next) => {
      try {
        localStorage.setItem('impluvium-gravitus-ui-v1', JSON.stringify(next));
      } catch {
        // ignore quota
      }
      setGravitusUiSyncState(next);
      window.dispatchEvent(
        new CustomEvent('impluvium:remote-data-applied', {
          detail: { domain: 'gravitus-ui.json' },
        }),
      );
    },
    merge: (local, remote) => {
      const localSystems = Array.isArray(local.systems)
        ? (local.systems as Array<{ id: string; updatedAt?: number }>)
        : [];
      const remoteSystems = Array.isArray(remote.systems)
        ? (remote.systems as Array<{ id: string; updatedAt?: number }>)
        : [];
      const sysMap = new Map<string, { id: string; updatedAt?: number }>();
      for (const s of localSystems) {
        if (s?.id) sysMap.set(s.id, s);
      }
      for (const s of remoteSystems) {
        if (!s?.id) continue;
        const prev = sysMap.get(s.id);
        if (!prev || (s.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) {
          sysMap.set(s.id, s);
        }
      }

      const localMeta =
        local.metaByNote && typeof local.metaByNote === 'object'
          ? (local.metaByNote as Record<string, Record<string, unknown>>)
          : {};
      const remoteMeta =
        remote.metaByNote && typeof remote.metaByNote === 'object'
          ? (remote.metaByNote as Record<string, Record<string, unknown>>)
          : {};
      const mergedMeta: Record<string, Record<string, unknown>> = { ...localMeta };
      for (const [noteId, rEntry] of Object.entries(remoteMeta)) {
        const lEntry = mergedMeta[noteId];
        if (!lEntry) {
          mergedMeta[noteId] = rEntry;
          continue;
        }
        const rTs = Math.max(
          Number(rEntry.deletedAt ?? 0),
          Number(rEntry.lastUsedAt ?? 0),
          Number(rEntry.createdAt ?? 0),
        );
        const lTs = Math.max(
          Number(lEntry.deletedAt ?? 0),
          Number(lEntry.lastUsedAt ?? 0),
          Number(lEntry.createdAt ?? 0),
        );
        if (rTs >= lTs) mergedMeta[noteId] = rEntry;
      }

      const localLog = Array.isArray(local.reorgLog)
        ? (local.reorgLog as Array<{ id: string; at?: number }>)
        : [];
      const remoteLog = Array.isArray(remote.reorgLog)
        ? (remote.reorgLog as Array<{ id: string; at?: number }>)
        : [];
      const logMap = new Map<string, { id: string; at?: number }>();
      for (const entry of [...localLog, ...remoteLog]) {
        if (entry?.id) logMap.set(entry.id, entry);
      }
      const mergedLog = Array.from(logMap.values())
        .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
        .slice(0, 200);

      const localCache = (local.cache as { evaluatedAt?: number } | undefined) ?? undefined;
      const remoteCache = (remote.cache as { evaluatedAt?: number } | undefined) ?? undefined;
      const mergedCache =
        (remoteCache?.evaluatedAt ?? 0) >= (localCache?.evaluatedAt ?? 0)
          ? (remoteCache ?? localCache)
          : (localCache ?? remoteCache);

      const localFlash =
        local.flashcardsProgress && typeof local.flashcardsProgress === 'object'
          ? (local.flashcardsProgress as Record<string, { lastReviewedAt?: number }>)
          : {};
      const remoteFlash =
        remote.flashcardsProgress && typeof remote.flashcardsProgress === 'object'
          ? (remote.flashcardsProgress as Record<string, { lastReviewedAt?: number }>)
          : {};
      const mergedFlash: Record<string, { lastReviewedAt?: number }> = { ...localFlash };
      for (const [cardId, rProg] of Object.entries(remoteFlash)) {
        const lProg = mergedFlash[cardId];
        if (!lProg || (rProg?.lastReviewedAt ?? 0) >= (lProg?.lastReviewedAt ?? 0)) {
          mergedFlash[cardId] = rProg;
        }
      }

      return {
        systems: Array.from(sysMap.values()),
        metaByNote: mergedMeta,
        reorgLog: mergedLog,
        flashcardsProgress: mergedFlash,
        ...(mergedCache ? { cache: mergedCache } : {}),
      };
    },
  });

  // One-time idempotent backup & migration from QuickNote[] -> Gravitus
  useEffect(() => {
    if (!driveMigrationReady || !dataAccount) return;
    if (gravitusMigrationRanRef.current === dataAccount.id) return;
    gravitusMigrationRanRef.current = dataAccount.id;

    void (async () => {
      const manifestEnv = await readDomainFile<DriveManifest>(dataAccount, 'manifest.json').catch(
        () => null,
      );
      const manifestData: DriveManifest = manifestEnv?.data ?? {
        v: 1,
        updatedAt: Date.now(),
      };
      if (manifestData.notesMigratedToGravitus) return;

      await writeDomainFile(dataAccount, GRAVITUS_BACKUP_FILE, {
        backedUpAt: Date.now(),
        notes,
      }).catch(() => undefined);

      const migrated = migrateQuickNotesToGravitus(notes);
      setGravitusIndex((prev) =>
        mergeGravitusIndex(prev, {
          notes: migrated.notes.map(noteToIndexItem),
          systems: migrated.systems,
          noteTombstones: [],
          systemTombstones: [],
        }),
      );

      manifestData.notesMigratedToGravitus = true;
      manifestData.updatedAt = Date.now();
      await writeDomainFile(dataAccount, 'manifest.json', manifestData).catch(() => undefined);
    })();
  }, [driveMigrationReady, dataAccount, notes]);

  useDriveDomain<CronosTimeEntry[]>({
    domain: 'time-entries.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: cronosEntries,
    setState: setCronosEntries,
    merge: (local, remote) => mergeCronosEntries(local, remote),
  });

  useDriveDomain<{ session: ActiveCronosSession | null; updatedAt: number }>({
    domain: 'cronos-active.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: activeCronosSync,
    setState: setActiveCronosSync,
    merge: (local, remote) => (local.updatedAt >= remote.updatedAt ? local : remote),
  });

  useDriveDomain<CycleRetrospectivesMap>({
    domain: 'cycles.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: cycleRetrospectives,
    setState: setCycleRetrospectives,
    merge: (local, remote) => mergeCycleRetrospectives(local, remote),
  });

  useDriveDomain<ProjectsGoalsState>({
    domain: 'projects-goals.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: projectsGoals,
    setState: setProjectsGoals,
    merge: (local, remote) => mergeProjectsGoalsState(local, remote),
  });

  useDriveDomain<FinanceLedgerState>({
    domain: 'finance-ledger.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: financeLedger,
    setState: setFinanceLedger,
    merge: (local, remote) => mergeFinanceLedgerState(local, remote),
  });

  useDriveDomain({
    domain: 'alarms.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: alarms,
    setState: setAlarms,
    merge: (local, remote) => mergeEntityLists(local, remote).items,
  });

  const [ratioDeletedIds, setRatioDeletedIds] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('impluvium-ratio-deleted-ids-v1');
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('impluvium-ratio-deleted-ids-v1', JSON.stringify(ratioDeletedIds));
    } catch {
      // ignore
    }
  }, [ratioDeletedIds]);

  useDriveDomain({
    domain: 'ratio.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: {
      filters,
      labels,
      categories,
      deletedIds: ratioDeletedIds,
      priorityPrefs: modulePrefs.priority,
    },
    setState: (next) => {
      const del = next.deletedIds ?? {};
      setRatioDeletedIds(del);
      setFilters(next.filters.filter((f) => !del[f.id]));
      setLabels(next.labels.filter((l) => !del[l.id]));
      setCategories(next.categories.filter((c) => !del[c.id]));
      if (next.priorityPrefs) {
        updateModuleSectionPrefs('priority', next.priorityPrefs);
      }
    },
    merge: (local, remote) => {
      const mergedDeleted: Record<string, number> = {
        ...(remote.deletedIds ?? {}),
        ...(local.deletedIds ?? {}),
      };
      return {
        filters: mergeEntityLists(local.filters, remote.filters).items.filter(
          (f) => !mergedDeleted[f.id],
        ),
        labels: mergeEntityLists(local.labels, remote.labels).items.filter(
          (l) => !mergedDeleted[l.id],
        ),
        categories: mergeEntityLists(local.categories, remote.categories).items.filter(
          (c) => !mergedDeleted[c.id],
        ),
        deletedIds: mergedDeleted,
        priorityPrefs: remote.priorityPrefs ?? local.priorityPrefs,
      };
    },
  });

  useDriveDomain({
    domain: 'focus.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: modulePrefs.focus ?? {},
    setState: (next) => updateModuleSectionPrefs('focus', next),
    merge: (local, remote) => ({ ...local, ...remote }),
  });

  useDriveDomain({
    domain: 'finance.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: { connections: openFinanceConnections, ignoredTxIds: financeIgnoredTxIds },
    setState: (next) => {
      setOpenFinanceConnections(next.connections);
      if (Array.isArray(next.ignoredTxIds)) {
        try {
          localStorage.setItem(
            'impluvium-finance-ignored-tx-v1',
            JSON.stringify(next.ignoredTxIds)
          );
        } catch {
          // ignore
        }
        setFinanceIgnoredTxIds(next.ignoredTxIds);
      }
    },
    merge: (local, remote) => ({
      connections: mergeEntityLists(local.connections, remote.connections).items,
      ignoredTxIds: Array.from(
        new Set([...(local.ignoredTxIds ?? []), ...(remote.ignoredTxIds ?? [])])
      ),
    }),
  });

  useDriveDomain({
    domain: 'mood.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: moodSyncState,
    setState: (next) => {
      saveMoodEntries(next.entries, false);
      saveMoodReportConfig(next.config, false);
      setMoodSyncState(next);
    },
    merge: (local, remote) => ({
      entries: mergeEntityLists(
        local.entries.map((e) => ({ ...e, updatedAt: e.createdAt })),
        remote.entries.map((e) => ({ ...e, updatedAt: e.createdAt }))
      ).items,
      config: remote.config ?? local.config,
    }),
  });

  const handleChangeTheme = useCallback(
    (next: 'system' | 'light' | 'dark') => {
      setTheme(next);
      try {
        localStorage.setItem('impluvium-theme-updated-at-v1', String(Date.now()));
      } catch {
        // ignore
      }
    },
    [setTheme],
  );

  useDriveDomain({
    domain: 'settings.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: {
      theme,
      modulePrefs,
      settings,
      gravitusMode,
      activeModule,
      ratioMirrorEnabled,
    },
    setState: (next) => {
      if (next.theme) setTheme(next.theme);
      if (next.modulePrefs) setModulePrefs(next.modulePrefs);
      if (next.settings) setSettings(next.settings);
      if (next.gravitusMode === 'auto' || next.gravitusMode === 'notify' || next.gravitusMode === 'off') {
        setGravitusMode(next.gravitusMode);
        try {
          localStorage.setItem('impluvium-gravitus-mode-v1', next.gravitusMode);
        } catch {
          // ignore
        }
      }
      if (typeof next.ratioMirrorEnabled === 'boolean') {
        setRatioMirrorEnabled(next.ratioMirrorEnabled);
      }
    },
    merge: (local, remote, remoteUpdatedAt) => {
      let localThemeUpdatedAt = 0;
      try {
        localThemeUpdatedAt = Number(localStorage.getItem('impluvium-theme-updated-at-v1') || 0);
      } catch {
        localThemeUpdatedAt = 0;
      }
      const winnerTheme =
        remoteUpdatedAt > localThemeUpdatedAt ? (remote.theme ?? local.theme) : local.theme;
      return {
        theme: winnerTheme,
        modulePrefs: { ...local.modulePrefs, ...remote.modulePrefs },
        settings: { ...local.settings, ...remote.settings },
        gravitusMode: remote.gravitusMode ?? local.gravitusMode,
        activeModule: local.activeModule,
        ratioMirrorEnabled:
          typeof remote.ratioMirrorEnabled === 'boolean'
            ? remote.ratioMirrorEnabled
            : local.ratioMirrorEnabled,
      };
    },
  });

  useDriveDomain<{ items: PriorityTask[]; tombstones: Tombstone[] }>({
    domain: 'tasks.json',
    account: dataAccount,
    enabled: driveMigrationReady,
    state: { items: tasks, tombstones: taskTombstones },
    setState: (next) => {
      setTasks(next.items);
      setTaskTombstones(next.tombstones);
    },
    merge: (local, remote) =>
      mergeEntityLists(local.items, remote.items, local.tombstones, remote.tombstones),
  });

  // One-time read-only migration from Google Tasks ("RT - Ratio Tasks") + backup + weekly archiving
  useEffect(() => {
    if (!driveMigrationReady || !dataAccount) return;
    if (tasksMigrationRanRef.current === dataAccount.id) return;
    tasksMigrationRanRef.current = dataAccount.id;

    void (async () => {
      const manifestEnv = await readDomainFile<DriveManifest>(dataAccount, 'manifest.json').catch(
        () => null,
      );
      const manifestData: DriveManifest = manifestEnv?.data ?? {
        v: 1,
        updatedAt: Date.now(),
      };

      // 1) Pre-migration backup & one-time read-only import from Google Tasks
      if (!manifestData.tasksMigratedFromGoogleTasks) {
        await writeDomainFile(dataAccount, 'tasks-premigration-backup.json', {
          backedUpAt: Date.now(),
          tasks: tasksRef.current,
        }).catch(() => undefined);

        let note = 'não importado';
        try {
          const token = await getValidGoogleAccessToken(dataAccount);
          const lists = await listLegacyGoogleTaskLists(token);
          const ratioList = lists.find(
            (l) => l.title.trim().toLowerCase() === 'rt - ratio tasks',
          );
          if (ratioList) {
            const legacyItems = await fetchLegacyGoogleTasks(token, ratioList.id);
            const currentById = new Map(tasksRef.current.map((t) => [t.id, t]));
            const currentByTitle = new Map(
              tasksRef.current.map((t) => [t.title.trim().toLowerCase(), t]),
            );
            const toAdd: PriorityTask[] = [];
            let linked = 0;
            for (const gTask of legacyItems) {
              if (gTask.parent) continue;
              const { meta } = parseRatioMetaFromNotes(gTask.notes);
              const existing =
                (meta?.rid ? currentById.get(meta.rid) : undefined) ??
                currentByTitle.get((gTask.title || '').trim().toLowerCase());
              if (existing) {
                linked += 1;
              } else {
                toAdd.push(legacyGoogleTaskToPriorityTask(gTask));
              }
            }
            if (toAdd.length > 0) {
              setTasks((prev) => [...prev, ...toAdd]);
            }
            note = `importadas=${toAdd.length}, vinculadas=${linked}`;
          } else {
            note = 'lista legada ausente';
          }
        } catch {
          note = 'não importado (sem escopo ou API desativada)';
        }

        manifestData.tasksMigratedFromGoogleTasks = true;
        manifestData.tasksMigrationNote = note;
        manifestData.updatedAt = Date.now();
        await writeDomainFile(dataAccount, 'manifest.json', manifestData).catch(() => undefined);
      }

      // 2) Archive completed tasks older than 90 days (max 1x/week)
      const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
      const shouldArchive =
        !manifestData.lastTasksArchiveAt ||
        Date.now() - manifestData.lastTasksArchiveAt > ONE_WEEK_MS;
      if (shouldArchive) {
        const { activeTasks, archivedByYear } = archiveOldCompletedTasks(tasksRef.current);
        const years = Object.keys(archivedByYear);
        if (years.length > 0) {
          for (const yr of years) {
            const archiveFile = `tasks-archive-${yr}.json` as const;
            const prevEnv = await readDomainFile<{ items: PriorityTask[] }>(
              dataAccount,
              archiveFile,
            ).catch(() => null);
            const mergedArchive = mergeEntityLists(
              prevEnv?.data?.items ?? [],
              archivedByYear[yr],
            );
            await writeDomainFile(dataAccount, archiveFile, {
              items: mergedArchive.items,
            }).catch(() => undefined);
          }
          setTasks(activeTasks);
          manifestData.lastTasksArchiveAt = Date.now();
          manifestData.updatedAt = Date.now();
          await writeDomainFile(dataAccount, 'manifest.json', manifestData).catch(() => undefined);
        }
      }
    })();
  }, [driveMigrationReady, dataAccount, setTasks]);

  const handleCreateTask = (newTask: PriorityTask, newLabelNames: string[]) => {
    ensureLabelsExist(newLabelNames);
    const stamped: PriorityTask = {
      ...newTask,
      updatedAt: Date.now(),
    };
    setTasks((prev) => [stamped, ...prev]);
    showToast('Tarefa salva no Drive!');
  };

  const handleToggleComplete = (task: PriorityTask) => {
    const nextCompleted = !task.completed;
    const nowIso = new Date().toISOString();
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
              completed: nextCompleted,
              completedAt: nextCompleted ? nowIso : undefined,
              updatedAt: Date.now(),
            }
          : t,
      ),
    );
    showToast(nextCompleted ? 'Tarefa concluída!' : 'Tarefa reaberta!');
  };

  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    setTaskTombstones((prev) => [...prev, { id, deletedAt: Date.now() }]);
    showToast('Tarefa removida.');
  };

  const handleSaveTaskDetails = (updated: PriorityTask) => {
    const stamped: PriorityTask = {
      ...updated,
      updatedAt: Date.now(),
    };
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? stamped : t)));
    showToast('Alterações salvas!');
  };

  const handleSaveFilter = (saved: PriorityFilter) => {
    setFilters((prev) => {
      const exists = prev.some((f) => f.id === saved.id);
      return exists ? prev.map((f) => (f.id === saved.id ? saved : f)) : [...prev, saved];
    });
    showToast(`Filtro "${saved.name}" salvo!`);
  };

  const handleDeleteFilter = (filterId: string) => {
    setFilters((prev) => prev.filter((f) => f.id !== filterId));
  };

  const handleSaveCategory = (saved: UserCategory) => {
    setCategories((prev) => {
      const exists = prev.some((c) => c.id === saved.id);
      return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved];
    });
    showToast(`Categoria "${saved.name}" salva!`);
  };

  const handleDeleteCategory = (categoryId: string) => {
    setRatioDeletedIds((prev) => ({ ...prev, [categoryId]: Date.now() }));
    setCategories((prev) => prev.filter((c) => c.id !== categoryId));
  };

  const handleSaveLabel = (saved: TaskLabel) => {
    const previousName = editingLabel?.name;
    const isExisting = labels.some((l) => l.id === saved.id);
    setLabels((prev) =>
      isExisting ? prev.map((l) => (l.id === saved.id ? saved : l)) : [...prev, saved]
    );
    if (previousName && previousName !== saved.name) {
      setTasks((prev) =>
        prev.map((t) => ({
          ...t,
          labels: (t.labels ?? []).map((n) => (n === previousName ? saved.name : n)),
        }))
      );
    }
    showToast(`Etiqueta "@${saved.name}" salva!`);
  };

  const handleDeleteLabel = (lbl: TaskLabel) => {
    setRatioDeletedIds((prev) => ({ ...prev, [lbl.id]: Date.now() }));
    setLabels((prev) => prev.filter((l) => l.id !== lbl.id));
    setTasks((prev) =>
      prev.map((t) => ({
        ...t,
        labels: (t.labels ?? []).filter((n) => n.toLowerCase() !== lbl.name.toLowerCase()),
      }))
    );
    showToast(`Etiqueta "@${lbl.name}" removida.`);
  };

  const handleLogoff = async () => {
    // Flush cloud sync before signing out so added Google accounts & settings are preserved
    if (session?.user?.id) {
      await syncGoogleAccountsToCloud(session.user.id, googleAccounts).catch(() => undefined);
    }
    cloudLoadedUserRef.current = null;
    await signOutSupabase();
    clearUserLocalCaches({ preserveTheme: true });
    lastAuthUserIdRef.current = null;
    setSession(null);
    setTasks([]);
    setNotes([]);
    setOpenFinanceConnections([]);
    setSettings((prev) => ({
      ...prev,
      pluggyClientId: '',
      pluggyClientSecret: '',
    }));
    // Clear ephemeral access tokens locally on logoff while keeping saved accounts in Supabase (and in localStorage when not using Supabase)
    const currentPath =
    typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '/';
  if (currentPath === '/privacidade' || currentPath === '/privacy') {
    return <LegalPage kind="privacy" />;
  }
  if (currentPath === '/termos' || currentPath === '/terms') {
    return <LegalPage kind="terms" />;
  }

  if (isSupabaseConfigured) {
      setGoogleAccounts((prev) =>
        prev.map((acc) => ({ ...acc, accessToken: '', expiresAt: 0 }))
      );
    } else {
      setGoogleAccounts([]);
    }
    setActiveModule('hub');
    showToast('Você saiu da sua conta.');
    if (typeof window !== 'undefined') {
      window.location.replace('/');
    }
  };

  const handleConnectGoogleAccount = async (loginHint?: string, clientIdOverride?: string) => {
    const activeClientId = (clientIdOverride ?? settings.googleClientId).trim();
    if (!activeClientId) {
      const isSamePrimaryUser =
        Boolean(loginHint) &&
        Boolean(session?.user?.email) &&
        loginHint!.toLowerCase() === session!.user!.email!.toLowerCase();

      if (isSupabaseConfigured && isSamePrimaryUser) {
        await signInWithGoogleViaSupabase(loginHint, { forceConsent: true });
        return;
      }
      showToast(
        'Defina VITE_GOOGLE_CLIENT_ID no .env / Vercel para associar contas secundárias de calendário.',
        true
      );
      return;
    }
    try {
      const conn = await connectGoogleAccount(activeClientId, {
        prompt: loginHint ? '' : 'select_account',
        loginHint,
        fallbackToInteractive: Boolean(loginHint),
      });
      setGoogleAccounts((prev) => {
        const existing = prev.find((a) => a.id === conn.id || a.email === conn.email);
        if (!existing) return [...prev, conn];
        return prev.map((a) =>
          a.id === existing.id
            ? {
                ...conn,
                refreshToken: conn.refreshToken ?? existing.refreshToken,
                hasRefreshToken: Boolean(
                  conn.hasRefreshToken || conn.refreshToken || existing.hasRefreshToken || existing.refreshToken
                ),
                visibleCalendarIds:
                  existing.visibleCalendarIds.length > 0
                    ? existing.visibleCalendarIds
                    : conn.visibleCalendarIds,
              }
            : a
        );
      });
      setGoogleReconnectRequired(false);
      showToast(`Conta ${conn.email} conectada!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Falha ao conectar conta Google.', true);
      throw err;
    }
  };

  const handleRemoveGoogleAccount = (accountId: string) => {
    const nextAccounts = googleAccounts.filter((a) => a.id !== accountId);
    setGoogleAccounts(nextAccounts);
    if (session?.user?.id) {
      void syncGoogleAccountsToCloud(session.user.id, nextAccounts);
    }
    showToast('Conta Google desconectada.');
  };

  const handleToggleCalendarVisibility = (accountId: string, calendarId: string) => {
    const nextAccounts = googleAccounts.map((acc) => {
      if (acc.id !== accountId) return acc;
      const exists = acc.visibleCalendarIds.includes(calendarId);
      return {
        ...acc,
        visibleCalendarIds: exists
          ? acc.visibleCalendarIds.filter((id) => id !== calendarId)
          : [...acc.visibleCalendarIds, calendarId],
      };
    });
    setGoogleAccounts(nextAccounts);
    if (session?.user?.id) {
      void syncGoogleAccountsToCloud(session.user.id, nextAccounts);
    }
  };

  const refreshingAccountsRef = useRef(false);
  const silentRefreshCooldownRef = useRef<Map<string, number>>(new Map());

  const refreshExpiredGoogleAccounts = useCallback(
    async (forceAll = false) => {
      if (refreshingAccountsRef.current) return;

      const nowMs = Date.now();
      const targets = googleAccounts.filter((acc) => {
        const needsRefresh = !acc.accessToken || nowMs > acc.expiresAt - 10 * 60_000;
        if (!needsRefresh) return false;
        const cooldownUntil = silentRefreshCooldownRef.current.get(acc.id) ?? 0;
        if (!forceAll && nowMs < cooldownUntil) {
          return false;
        }
        return true;
      });
      if (targets.length === 0) return;

      refreshingAccountsRef.current = true;
      try {
        for (const acc of targets) {
          try {
            const auth = await refreshGoogleTokenSilentServer(acc.id, acc.refreshToken, acc.email);
            if (!auth?.accessToken) {
              silentRefreshCooldownRef.current.set(acc.id, Date.now() + 2 * 60_000);
              continue;
            }

            silentRefreshCooldownRef.current.delete(acc.id);
            const calendars = await listUserCalendars(auth.accessToken).catch(
              () => acc.calendars
            );
            setGoogleAccounts((prev) =>
              prev.map((a) =>
                a.id === acc.id
                  ? {
                      ...a,
                      accessToken: auth.accessToken,
                      expiresAt: auth.expiresAt,
                      hasRefreshToken: true,
                      ...(auth.refreshToken ? { refreshToken: auth.refreshToken } : {}),
                      calendars: calendars.length > 0 ? calendars : a.calendars,
                    }
                  : a
              )
            );
          } catch {
            silentRefreshCooldownRef.current.set(acc.id, Date.now() + 2 * 60_000);
          }
        }
      } finally {
        refreshingAccountsRef.current = false;
      }
    },
    [googleAccounts, setGoogleAccounts]
  );

  // Silently refresh Google Calendar tokens in background via server refresh_token (zero popups!)
  useEffect(() => {
    if (googleAccounts.length === 0) return;

    void refreshExpiredGoogleAccounts(false);
    const id = window.setInterval(() => {
      void refreshExpiredGoogleAccounts(false);
    }, 2 * 60_000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshExpiredGoogleAccounts(false);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [googleAccounts, refreshExpiredGoogleAccounts]);

  const getFreshAccountToken = async (accountId: string): Promise<string> => {
    const acc = googleAccounts.find((a) => a.id === accountId);
    if (!acc) throw new Error('Conta Google não encontrada.');
    if (acc.accessToken && Date.now() < acc.expiresAt - 60_000) {
      return acc.accessToken;
    }

    const serverAuth = await refreshGoogleTokenSilentServer(acc.id, acc.refreshToken, acc.email).catch(
      () => null
    );
    if (serverAuth?.accessToken) {
      silentRefreshCooldownRef.current.delete(acc.id);
      setGoogleAccounts((prev) =>
        prev.map((a) =>
          a.id === acc.id
            ? {
                ...a,
                accessToken: serverAuth.accessToken,
                expiresAt: serverAuth.expiresAt,
                hasRefreshToken: true,
                ...(serverAuth.refreshToken ? { refreshToken: serverAuth.refreshToken } : {}),
              }
            : a
        )
      );
      return serverAuth.accessToken;
    }

    throw new Error(
      `Sessão expirada para ${acc.email}. Clique em "Reconectar" na conta para gerar novo refresh token.`
    );
  };

  const handleCreateOrUpdateGoogleEvent = async (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    sourceAccountId?: string;
    sourceCalendarId?: string;
    targetEventIdForRecurrence?: string;
    payload: CalendarEventPayload;
  }) => {
    try {
      const destToken = await getFreshAccountToken(params.accountId);

      if (params.eventId) {
        const srcAccId = params.sourceAccountId || params.accountId;
        const srcCalId = params.sourceCalendarId || params.calendarId;
        // Effective ID to update (master ID if recurrence rule was explicitly changed on a series)
        const targetId = params.targetEventIdForRecurrence || params.eventId;

        if (srcAccId !== params.accountId) {
          // Cross-account transfer: create in new account (new creator!) then delete from old account
          const srcToken = await getFreshAccountToken(srcAccId);
          await createGoogleEvent(destToken, params.calendarId, params.payload);
          await deleteGoogleEvent(srcToken, srcCalId, targetId);
          showToast('Criador e calendário do evento transferidos!');
        } else if (srcCalId !== params.calendarId) {
          // Same-account calendar move + update fields
          const moved = await moveGoogleEventSameAccount(
            destToken,
            srcCalId,
            params.calendarId,
            targetId
          );
          const updated = await updateGoogleEvent(
            destToken,
            params.calendarId,
            moved.id || targetId,
            params.payload
          );
          showToast('Evento movido de calendário e atualizado!');
          return { hangoutLink: updated.hangoutLink };
        } else {
          const updated = await updateGoogleEvent(destToken, params.calendarId, targetId, params.payload);
          return { hangoutLink: updated.hangoutLink };
        }
      } else {
        const created = await createGoogleEvent(destToken, params.calendarId, params.payload);
        showToast(
          created.hangoutLink
            ? `Evento criado com Google Meet: ${created.hangoutLink}`
            : 'Evento criado no Google Calendar!'
        );
        return { hangoutLink: created.hangoutLink };
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar evento.', true);
      throw err;
    }
  };

  const handleDeleteGoogleEvent = async (event: GoogleCalendarEventItem) => {
    try {
      const token = await getFreshAccountToken(event.accountId);
      await deleteGoogleEvent(token, event.calendarId, event.id);
      showToast('Evento excluído do Google Calendar.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao excluir evento.', true);
      throw err;
    }
  };

  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(id);
  }, []);

  const navbarTimeLabel = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);
  const navbarDateLabel = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(now);

  const userDisplayName =
    (session?.user?.user_metadata?.full_name as string | undefined) ||
    (session?.user?.user_metadata?.name as string | undefined) ||
    googleAccounts[0]?.name ||
    session?.user?.email?.split('@')[0] ||
    googleAccounts[0]?.email?.split('@')[0] ||
    'Usuário';
  const userAvatarUrl =
    (session?.user?.user_metadata?.avatar_url as string | undefined) ||
    (session?.user?.user_metadata?.picture as string | undefined) ||
    googleAccounts[0]?.picture;

  const currentPath =
    typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '/';
  if (currentPath === '/privacidade' || currentPath === '/privacy') {
    return <LegalPage kind="privacy" />;
  }
  if (currentPath === '/termos' || currentPath === '/terms') {
    return <LegalPage kind="terms" />;
  }

  if (isSupabaseConfigured) {
    if (!authReady) return null;
    if (!session) {
      return (
        <LoginScreen
          externalError={betaGateError}
          onGoogleSignIn={(loginHint) => {
            setBetaGateError(null);
            return signInWithGoogleViaSupabase(loginHint);
          }}
        />
      );
    }
    if (betaStatus !== 'allowed') {
      return null;
    }
  } else {
    return (
      <LoginScreen
        configHint="Supabase não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY nas variáveis de ambiente para habilitar o login."
        onGoogleSignIn={async () => {
          throw new Error('Supabase não configurado.');
        }}
      />
    );
  }

  return (
    <>
      <AppShell
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        onOpenCreate={() => setCreateMenuOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        theme={theme}
        onChangeTheme={handleChangeTheme}
        navbarTimeLabel={navbarTimeLabel}
        navbarDateLabel={navbarDateLabel}
        userDisplayName={userDisplayName}
        userEmail={session?.user?.email || googleAccounts[0]?.email}
        userAvatarUrl={userAvatarUrl}
        onSignOut={() => void handleLogoff()}
        cloudStatus={cloudStatus}
        cloudBannerDismissed={cloudBannerDismissed}
        cloudError={cloudError}
        onRetryCloudSync={() => {
          const uid = session?.user?.id;
          if (uid) void loadOrSeedCloudWorkspace(uid);
        }}
        onDismissCloudBanner={() => setCloudBannerDismissed(true)}
        googleReconnectRequired={googleReconnectRequired}
        googleReconnectReason={googleReconnectReason}
        onReconnectGoogle={() => {
          setGoogleReconnectRequired(false);
          void handleConnectGoogleAccount();
        }}
        onDismissGoogleReconnect={() => setGoogleReconnectRequired(false)}
      >
        {activeModule === 'hub' && (
          <HubDashboard
            userName={userDisplayName}
            googleAccounts={googleAccounts}
            onNavigateModule={setActiveModule}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
            onOpenEventInCalendar={(ev) => {
              setCalendarFocusRequest({ event: ev, nonce: Date.now() });
              setActiveModule('calendar');
            }}
            onSaveEvent={handleCreateOrUpdateGoogleEvent}
            onDeleteEvent={handleDeleteGoogleEvent}
            tasks={tasks}
            categories={categories}
            onCompleteTask={(t) => void handleToggleComplete(t)}
            onSelectTask={(t) => setEditingTask(t)}
            notes={notes}
            alarms={alarms}
            todayMoodLabel={(() => {
              const todayYmd = toLocalDateYmd(new Date());
              const entry = loadMoodEntries().find((e) => e.createdAt.startsWith(todayYmd));
              return entry?.baseEmotion ?? null;
            })()}
            onOpenCreateChoice={() => setCreateMenuOpen(true)}
            onNewEvent={() => {
              if (googleAccounts.length === 0) {
                showToast('Conecte uma conta Google no Calendário para criar eventos.', true);
                return;
              }
              setGlobalEventDialogOpen(true);
            }}
            onConnectGoogle={() => void handleConnectGoogleAccount()}
          />
        )}

        {activeModule === 'mail' && (
          <MailModule
            accounts={googleAccounts}
            onConnectAccount={handleConnectGoogleAccount}
            onOpenSettings={() => setSettingsOpen(true)}
            onRefreshAccounts={() => void refreshExpiredGoogleAccounts(true)}
          />
        )}

        {activeModule === 'calendar' && (
          <CalendarModule
            accounts={googleAccounts}
            hasGoogleClientId={Boolean(settings.googleClientId.trim())}
            onConnectAccount={handleConnectGoogleAccount}
            onRemoveAccount={handleRemoveGoogleAccount}
            onToggleCalendarVisibility={handleToggleCalendarVisibility}
            onCreateOrUpdateEvent={handleCreateOrUpdateGoogleEvent}
            onDeleteEvent={handleDeleteGoogleEvent}
            onOpenSettings={() => setSettingsOpen(true)}
            onRefreshAccounts={() => void refreshExpiredGoogleAccounts(true)}
            focusEventRequest={calendarFocusRequest}
            getEventAlarmOffset={(eventId) => {
              const found = alarms.find(
                (a) => a.source === 'calendar' && a.linkedEventId === eventId
              );
              return found ? (found.offsetMinutes ?? 0) : null;
            }}
            onChangeEventAlarm={(ev, offset) => {
              setAlarms((prev) =>
                offset === null
                  ? removeCalendarEventAlarm(prev, ev.id)
                  : upsertCalendarEventAlarm(prev, ev, offset)
              );
              showToast(
                offset === null
                  ? 'Alarme do evento removido.'
                  : `Alarme configurado (${offset === 0 ? 'na hora' : `${offset} min antes`}).`
              );
            }}
            prefs={modulePrefs.calendar}
            onPrefsChange={(next) => updateModuleSectionPrefs('calendar', next)}
          />
        )}

        {activeModule === 'priority' && (
          <PriorityModule
            tasks={tasks}
            filters={filters}
            labels={labels}
            categories={categories}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
            onSelectTask={(task) => setEditingTask(task)}
            onToggleComplete={handleToggleComplete}
            onDeleteTask={handleDeleteTask}
            onClearCompleted={() => setTasks((prev) => prev.filter((t) => !t.completed))}
            onOpenCategoryDialog={(editing) => {
              setEditingCategory(editing);
              setCategoryDialogOpen(true);
            }}
            onDeleteCategory={handleDeleteCategory}
            onOpenFilterDialog={(editing) => {
              setEditingFilter(editing);
              setFilterDialogOpen(true);
            }}
            onDeleteFilter={handleDeleteFilter}
            onOpenLabelDialog={() => {
              setProjectsInitialTab('departments');
              setActiveModule('projects');
            }}
            onDeleteLabel={handleDeleteLabel}
            onSyncRatioCalendar={async () => {
              await syncRatioCalendarNow(true, false);
            }}
            prefs={modulePrefs.priority}
            onPrefsChange={(next) => updateModuleSectionPrefs('priority', next)}
          />
        )}

        {activeModule === 'finance' && (
          <FinanceModule
            pluggyClientId={settings.pluggyClientId}
            pluggyClientSecret={settings.pluggyClientSecret}
            connections={openFinanceConnections}
            ledger={financeLedger}
            setLedger={setFinanceLedger}
            goals={projectsGoals.goals}
            onShowToast={showToast}
            onAddConnection={(conn) =>
              setOpenFinanceConnections((prev) => [
                ...prev.filter((c) => c.itemId !== conn.itemId),
                conn,
              ])
            }
            onUpdateConnection={(conn) =>
              setOpenFinanceConnections((prev) =>
                prev.map((c) => (c.id === conn.id || c.itemId === conn.itemId ? conn : c))
              )
            }
            onRemoveConnection={(id) =>
              setOpenFinanceConnections((prev) => prev.filter((c) => c.id !== id))
            }
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {(activeModule === 'focus' || activeModule === 'clock') && (
          <CronosModule
            entries={cronosEntries}
            setEntries={setCronosEntries}
            activeSession={activeCronosSession}
            setActiveSession={setActiveCronosSession}
            tasks={tasks}
            setTasks={setTasks}
            categories={categories}
            labels={labels}
            projectsGoals={projectsGoals}
            alarms={alarms}
            setAlarms={setAlarms}
            googleAccounts={googleAccounts}
            dataAccount={dataAccount}
            ratioCalendarId={ratioCalendarId}
            onUpdateRatioCalendarId={(calId) => {
              setRatioCalendarId(calId);
              try {
                localStorage.setItem(RATIO_CALENDAR_ID_KEY, calId);
              } catch {
                // ignore
              }
            }}
            onEditTask={(t) => setEditingTask(t)}
            onShowToast={showToast}
            initialTab={activeModule === 'clock' ? 'alarms' : 'timer'}
          />
        )}

        {activeModule === 'notes' && (
          <GravitusModule
            notes={notes}
            setNotes={setNotes}
            automationMode={gravitusMode}
            onShowToast={showToast}
            focusNoteId={focusNoteId}
            goals={projectsGoals.goals}
          />
        )}

        {activeModule === 'mood' && (
          <MoodModule
            googleAccounts={googleAccounts}
            getFreshAccountToken={getFreshAccountToken}
            showToast={showToast}
          />
        )}

        {activeModule === 'cycles' && (
          <CyclesModule
            retrospectives={cycleRetrospectives}
            setRetrospectives={setCycleRetrospectives}
            tasks={tasks}
          />
        )}

        {activeModule === 'projects' && (
          <ProjectsGoalsModule
            state={projectsGoals}
            setState={setProjectsGoals}
            tasks={tasks}
            setTasks={setTasks}
            labels={labels}
            initialTab={projectsInitialTab}
            onOpenLabelDialog={(editing) => {
              setEditingLabel(editing);
              setLabelDialogOpen(true);
            }}
            onDeleteLabel={handleDeleteLabel}
            onShowToast={showToast}
          />
        )}
      </AppShell>

      {/* Global Apple Clock Ringing Banner */}
      {ringingAlarm && (
        <div className="apple-ringing-overlay" role="alertdialog" aria-modal="true" aria-label="Alarme tocando">
          <div className="apple-ringing-card">
            <div className="apple-ringing-pulse">
              <AlarmClock size={28} />
            </div>
            <div className="apple-ringing-time">{ringingAlarm.time}</div>
            <div className="apple-ringing-label">{ringingAlarm.label}</div>
            <div className="apple-ringing-actions">
              <button
                type="button"
                className="btn apple-snooze-btn"
                onClick={() => {
                  stopAlarmTone();
                  const snoozeTarget = Date.now() + 6 * 60_000;
                  const id = ringingAlarm.id;
                  setAlarms((prev) =>
                    prev.map((a) => (a.id === id ? { ...a, snoozeUntil: snoozeTarget } : a))
                  );
                  setRingingAlarm(null);
                }}
              >
                Adiar (6 min)
              </button>
              <button
                type="button"
                className="btn apple-stop-btn"
                onClick={() => {
                  stopAlarmTone();
                  const id = ringingAlarm.id;
                  setAlarms((prev) =>
                    prev.map((a) =>
                      a.id === id && a.repeatDays.length === 0
                        ? { ...a, enabled: false, snoozeUntil: undefined }
                        : a
                    )
                  );
                  setRingingAlarm(null);
                }}
              >
                Parar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Dialogs */}
      <CreateChoiceModal
        open={createMenuOpen}
        onOpenChange={setCreateMenuOpen}
        onCreateTask={() => setQuickAddOpen(true)}
        onCreateEvent={() => {
          if (googleAccounts.length === 0) {
            showToast('Conecte uma conta Google no Calendário para criar eventos.', true);
            return;
          }
          setGlobalEventDialogOpen(true);
        }}
        onCreateNote={() => setQuickNoteOpen(true)}
        onStartCronos={() => setActiveModule('focus')}
      />
      <QuickNoteModal
        open={quickNoteOpen}
        notes={notes}
        onClose={() => setQuickNoteOpen(false)}
        onCreateNote={handleSubmitQuickNoteModal}
      />
      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        onSelectModule={setActiveModule}
        onNewTask={() => setQuickAddOpen(true)}
        onNewNote={handleCreateQuickNoteFromShell}
        notes={notes}
        onOpenNote={(id) => {
          setFocusNoteId(id);
          setActiveModule('notes');
        }}
        tasks={tasks}
        onOpenTask={(task) => {
          setActiveModule('priority');
          setEditingTask(task);
        }}
        onNewEvent={() => {
          if (googleAccounts.length === 0) {
            showToast('Conecte uma conta Google no Calendário para criar eventos.', true);
            return;
          }
          setGlobalEventDialogOpen(true);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onCycleTheme={() => {
          const order = ['system', 'light', 'dark'] as const;
          handleChangeTheme(order[(order.indexOf(theme) + 1) % order.length]);
        }}
      />
      <QuickAddDialog
        open={quickAddOpen}
        labels={labels}
        categories={categories}
        projectsGoals={projectsGoals}
        onClose={() => setQuickAddOpen(false)}
        onCreateTask={handleCreateTask}
        onOpenNewLabel={() => {
          setEditingLabel(null);
          setLabelDialogOpen(true);
        }}
      />

      <EventDialog
        open={globalEventDialogOpen}
        accounts={googleAccounts}
        editingEvent={null}
        onClose={() => setGlobalEventDialogOpen(false)}
        onSaveEvent={handleCreateOrUpdateGoogleEvent}
        onDeleteEvent={handleDeleteGoogleEvent}
      />

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaveSettings={setSettings}
        theme={theme}
        onChangeTheme={handleChangeTheme}
        userEmail={session?.user?.email || googleAccounts[0]?.email || null}
        cloudStatus={cloudStatus}
        cloudError={cloudError}
        onSyncRatioCalendar={async () => {
          await syncRatioCalendarNow(true, false);
        }}
        onRemoveRatioCalendar={handleRemoveRatioCalendar}
        ratioMirrorEnabled={ratioMirrorEnabled}
        onToggleRatioMirror={handleToggleRatioMirror}
        ratioCalendarLastSyncedAt={ratioCalendarLastSyncedAt}
        gravitusMode={gravitusMode}
        onChangeGravitusMode={(next) => {
          setGravitusMode(next);
          try {
            localStorage.setItem('impluvium-gravitus-mode-v1', next);
          } catch {
            // ignore
          }
        }}
        gravitusStats={{
          noteCount: notes.length,
          systemCount: gravitusIndex.systems.length,
          lastEvaluatedAt: null,
        }}
        onExportGravitusVault={() => {
          const exportedNotes = notes.map((qn) => {
            const idx = gravitusIndex.notes.find((i) => i.id === qn.id);
            const ts = Date.parse(qn.updatedAt || '') || Date.now();
            return {
              id: qn.id,
              title: qn.title,
              body: qn.body,
              system: idx?.system ?? 'inbox',
              tags: idx?.tags ?? [],
              createdAt: idx?.createdAt ?? ts,
              updatedAt: ts,
              lastUsedAt: idx?.lastUsedAt ?? ts,
              accessScore: idx?.accessScore ?? 0,
            };
          });
          const files = exportVaultAsMarkdownFiles(exportedNotes, gravitusIndex.systems, {});
          const zipBytes = buildStoredZip(files);
          const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `gravitus-vault-${new Date().toISOString().slice(0, 10)}.zip`;
          a.click();
          URL.revokeObjectURL(url);
          showToast(`Vault exportado (${files.length} notas em .zip).`);
        }}
        onImportGravitusFiles={(fileList) => {
          void (async () => {
            const entries: Array<{ path: string; content: string }> = [];
            for (const f of Array.from(fileList)) {
              const content = await f.text();
              entries.push({ path: f.webkitRelativePath || f.name, content });
            }
            const existing = notes.map((qn) => ({
              id: qn.id,
              title: qn.title,
              body: qn.body,
              system: gravitusIndex.notes.find((i) => i.id === qn.id)?.system ?? 'inbox',
              tags: gravitusIndex.notes.find((i) => i.id === qn.id)?.tags ?? [],
              createdAt: Date.parse(qn.updatedAt || '') || Date.now(),
              updatedAt: Date.parse(qn.updatedAt || '') || Date.now(),
              lastUsedAt: Date.parse(qn.updatedAt || '') || Date.now(),
              accessScore: 0,
            }));
            const report = importMarkdownEntries(entries, existing, gravitusIndex.systems);
            if (report.notesToAdd.length > 0 || report.notesToUpdate.length > 0) {
              setNotes((prev) => {
                const updMap = new Map(report.notesToUpdate.map((u) => [u.id, u]));
                const updatedPrev = prev.map((p) => {
                  const u = updMap.get(p.id);
                  return u
                    ? { ...p, title: u.title, body: u.body, updatedAt: new Date(u.updatedAt).toISOString() }
                    : p;
                });
                const added = report.notesToAdd.map((n) => ({
                  id: n.id,
                  title: n.title,
                  body: n.body,
                  updatedAt: new Date(n.updatedAt).toISOString(),
                }));
                return [...added, ...updatedPrev];
              });
            }
            showToast(
              `Importação: ${report.created} criada(s), ${report.updated} atualizada(s), ${report.ignored} ignorada(s).`,
            );
          })();
        }}
        onRecalculateGravitus={() => {
          showToast('Avaliação do Gravitus solicitada.');
        }}
        googleAccounts={googleAccounts}
        onConnectGoogleAccount={() => handleConnectGoogleAccount()}
        onRemoveGoogleAccount={handleRemoveGoogleAccount}
        migratedFromSupabase={migratedFromSupabase}
        onExportCloudData={(includeCredentials) => {
          const safeSettings = includeCredentials
            ? settings
            : {
                googleClientId: settings.googleClientId,
                pluggyClientId: settings.pluggyClientId ? '***MASKED***' : '',
                pluggyClientSecret: settings.pluggyClientSecret ? '***MASKED***' : '',
              };
          const exportPayload = {
            exportedAt: new Date().toISOString(),
            credentialsIncluded: includeCredentials,
            ratio: { filters, labels, categories, priorityPrefs: modulePrefs.priority },
            tasks,
            notes,
            alarms,
            focus: modulePrefs.focus ?? {},
            finance: { connections: openFinanceConnections, ignoredTxIds: financeIgnoredTxIds },
            mood: moodSyncState,
            settings: { theme, modulePrefs, settings: safeSettings },
          };
          const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
            type: 'application/json',
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `impluvium-backup-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          URL.revokeObjectURL(url);
        }}
        onDeleteCloudData={async () => {
          if (!dataAccount) return;
          setDriveCloudStatus('syncing');
          await deleteAllAppDataFiles(dataAccount);
          setDriveCloudStatus('idle');
          showToast('Dados ocultos no Google Drive removidos.');
        }}
        onDeleteSupabaseCopy={async () => {
          const uid = session?.user?.id;
          if (!uid) return;
          await deleteUserContentFromSupabase(uid);
          if (dataAccount) {
            await writeDomainFile<DriveManifest>(dataAccount, 'manifest.json', {
              v: 1,
              migratedFromSupabase: false,
              migratedLegacyWorkspace: true,
              updatedAt: Date.now(),
            });
          }
          setMigratedFromSupabase(false);
          showToast('Cópia antiga removida do servidor Supabase.');
        }}
        onSyncNow={() => {
          const uid = session?.user?.id;
          if (!uid) return;
          if (cloudLoadedUserRef.current === uid) {
            setCloudStatus('syncing');
            void pushWorkspaceToCloud(uid)
              .then(() => {
                setCloudStatus('synced');
                setCloudError(null);
                showToast('Sincronizado com o Supabase.');
              })
              .catch((err) => {
                setCloudStatus('setup-needed');
                setCloudError(formatCloudError(err));
              });
          } else {
            void loadOrSeedCloudWorkspace(uid);
          }
        }}
        onLogoff={() => void handleLogoff()}
      />

      <FilterDialog
        open={filterDialogOpen}
        editingFilter={editingFilter}
        labels={labels}
        userCategories={categories}
        onClose={() => {
          setFilterDialogOpen(false);
          setEditingFilter(null);
        }}
        onSave={handleSaveFilter}
      />

      <LabelDialog
        open={labelDialogOpen}
        editingLabel={editingLabel}
        onClose={() => {
          setLabelDialogOpen(false);
          setEditingLabel(null);
        }}
        onSave={handleSaveLabel}
      />

      <CategoryDialog
        open={categoryDialogOpen}
        editingCategory={editingCategory}
        labels={labels}
        onClose={() => {
          setCategoryDialogOpen(false);
          setEditingCategory(null);
        }}
        onSave={handleSaveCategory}
      />

      <TaskDetailDialog
        task={editingTask}
        labels={labels}
        categories={categories}
        onClose={() => setEditingTask(null)}
        onSave={handleSaveTaskDetails}
        onDelete={handleDeleteTask}
      />

      {toast && (
        <div
          className={`toast-banner ${toast.isError ? 'is-error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {toast.text}
        </div>
      )}
    </>
  );
}
