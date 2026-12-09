import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  ListChecks,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Settings,
  Sun,
} from 'lucide-react';
import {
  type PriorityFilter,
  type PriorityTask,
  type SubtaskItem,
  type TaskLabel,
  type UserCategory,
} from './lib/priority';
import {
  buildGoogleAccountFromToken,
  connectGoogleAccount,
  createGoogleEvent,
  deleteGoogleEvent,
  listUserCalendars,
  moveGoogleEventSameAccount,
  refreshGoogleTokenSilentServer,
  silentRefreshGoogleToken,
  updateGoogleEvent,
  type CalendarEventPayload,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from './lib/googleCalendar';
import {
  closeTodoistTask,
  createTodoistLabel,
  createTodoistSubtask,
  createTodoistTask,
  deleteTodoistLabel,
  deleteTodoistTask,
  fetchTodoistActiveTasks,
  fetchTodoistLabels,
  fetchTodoistTask,
  mapTodoistColorToTagColor,
  reopenTodoistTask,
  todoistTaskToPriorityTask,
  updateTodoistLabel,
  updateTodoistTask,
} from './lib/todoist';
import { usePriorityStore } from './hooks/usePriorityStore';
import { type ModuleId } from './modules/registry';
import { HubDashboard } from './modules/hub/HubDashboard';
import { PriorityModule } from './modules/priority/PriorityModule';
import { CalendarModule } from './modules/calendar/CalendarModule';
import { FinanceModule } from './modules/finance/FinanceModule';
import { FocusModule } from './modules/focus/FocusModule';
import { NotesModule } from './modules/notes/NotesModule';
import { SettingsDialog } from './components/SettingsDialog';
import { FilterDialog } from './components/FilterDialog';
import { CategoryDialog } from './components/CategoryDialog';
import { TaskDetailDialog } from './components/TaskDetailDialog';
import { AvatarImg } from './components/AvatarImg';
import { EventDialog } from './components/EventDialog';
import type { DisplayCalendarEvent } from './lib/calendarBlocking';
import { LabelDialog } from './components/LabelDialog';
import { QuickAddDialog } from './components/QuickAddDialog';
import { ImpluviumLogo } from './components/ImpluviumLogo';
import { LoginScreen } from './components/LoginScreen';
import type { Session } from '@supabase/supabase-js';
import {
  isCurrentUserBetaAllowed,
  isSupabaseConfigured,
  signInWithGoogleViaSupabase,
  signOutSupabase,
  supabase,
} from './lib/supabase';
import {
  loadWorkspaceFromCloud,
  type ModulePreferences,
  syncFiltersToCloud,
  syncGoogleAccountsToCloud,
  syncNotesToCloud,
  syncOpenFinanceConnectionsToCloud,
  syncPreferencesToCloud,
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
      return saved && ['hub', 'priority', 'calendar', 'focus', 'notes'].includes(saved)
        ? saved
        : 'hub';
    } catch {
      return 'hub';
    }
  });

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

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, s) => setSession(s));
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

  // Use Google provider_token from Supabase to connect the Calendar account
  useEffect(() => {
    const token = session?.provider_token;
    if (!token) return;
    let cancelled = false;
    const providerRefresh = session?.provider_refresh_token ?? undefined;
    void buildGoogleAccountFromToken(token, Date.now() + 55 * 60_000, providerRefresh)
      .then((conn) => {
        if (cancelled) return;
        setGoogleAccounts((prev) => {
          const existing = prev.find((a) => a.id === conn.id || a.email === conn.email);
          if (!existing) return [conn, ...prev];
          return prev.map((a) =>
            a.id === existing.id
              ? {
                  ...conn,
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

  // Global dialogs
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  const [editingFilter, setEditingFilter] = useState<PriorityFilter | null>(null);
  const [labelDialogOpen, setLabelDialogOpen] = useState(false);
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

  // Google Calendar, Todoist & Cloud Sync runtime state
  const lastSyncedTodoistTokenRef = useRef<string>('');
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
    await Promise.all([
      syncFiltersToCloud(userId, filters),
      syncNotesToCloud(userId, notes),
      syncGoogleAccountsToCloud(userId, googleAccounts),
      syncOpenFinanceConnectionsToCloud(userId, openFinanceConnections),
      syncPreferencesToCloud(userId, {
        todoistToken: settings.todoistToken,
        todoistProjectId: settings.todoistProjectId,
        pluggyClientId: settings.pluggyClientId,
        pluggyClientSecret: settings.pluggyClientSecret,
        theme,
        modulePrefs: { ...modulePrefs, activeModule, categories },
      }),
    ]);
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
        if (snap.filters.length > 0) setFilters(snap.filters);
        if (snap.preferences !== null || snap.notes.length > 0) setNotes(snap.notes);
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
                  calendars: live.calendars.length > 0 ? live.calendars : cloudAcc.calendars,
                  visibleCalendarIds: cloudAcc.visibleCalendarIds,
                });
              } else {
                merged.set(key, cloudAcc);
              }
            }
            return Array.from(merged.values());
          });
        }
        if (snap.openFinanceConnections.length > 0) {
          setOpenFinanceConnections(snap.openFinanceConnections);
        }
        if (snap.preferences) {
          setTheme(snap.preferences.theme);
          setSettings((prev) => ({
            ...prev,
            todoistToken: snap.preferences!.todoistToken || prev.todoistToken,
            todoistProjectId: snap.preferences!.todoistProjectId || prev.todoistProjectId,
            pluggyClientId: snap.preferences!.pluggyClientId || prev.pluggyClientId,
            pluggyClientSecret:
              snap.preferences!.pluggyClientSecret || prev.pluggyClientSecret,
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
        todoistToken: '',
        todoistProjectId: '',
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
    settings.todoistToken,
    settings.todoistProjectId,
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

  // Global 'q' shortcut for Quick Add anywhere in the Hub
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'q' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.isComposing
      ) {
        const target = e.target as HTMLElement | null;
        const isTyping =
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement ||
          Boolean(target?.isContentEditable);

        if (isTyping || document.querySelector('dialog[open]')) {
          return;
        }
        e.preventDefault();
        setQuickAddOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const syncWithTodoist = useCallback(
    async (tokenOverride?: string, silent = false) => {
      const token = (tokenOverride ?? settings.todoistToken).trim();
      if (!token) return;

      try {
        const [todoistLabels, todoistTasks] = await Promise.all([
          fetchTodoistLabels(token),
          fetchTodoistActiveTasks(token, settings.todoistProjectId || undefined),
        ]);

        setLabels(
          todoistLabels.map((lbl) => ({
            id: lbl.id,
            name: lbl.name,
            color: mapTodoistColorToTagColor(lbl.color),
          }))
        );

        setTasks((prev) => {
          const existingByTodoistId = new Map<string, PriorityTask>();
          for (const t of prev) {
            if (t.todoistId) existingByTodoistId.set(t.todoistId, t);
          }

          const childrenByParentId = new Map<string, SubtaskItem[]>();
          const topLevelTasks = [];
          for (const tt of todoistTasks) {
            if (tt.parent_id) {
              const list = childrenByParentId.get(tt.parent_id) ?? [];
              list.push({
                id: `todoist-sub-${tt.id}`,
                title: tt.content,
                completed: false,
                todoistId: tt.id,
              });
              childrenByParentId.set(tt.parent_id, list);
            } else {
              topLevelTasks.push(tt);
            }
          }

          const imported = topLevelTasks.map((tt) =>
            todoistTaskToPriorityTask(
              tt,
              existingByTodoistId.get(tt.id),
              categories,
              childrenByParentId.get(tt.id)
            )
          );
          const completedHistory = prev.filter((t) => t.completed);
          const localUnsynced = prev.filter((t) => !t.completed && !t.todoistId);
          return [...imported, ...localUnsynced, ...completedHistory];
        });

        lastSyncedTodoistTokenRef.current = token;
        if (!silent) {
          showToast(
            `Todoist sincronizado: ${todoistTasks.length} tarefas e ${todoistLabels.length} labels.`
          );
        }
      } catch (err) {
        if (!silent) {
          showToast(
            err instanceof Error ? err.message : 'Erro ao sincronizar com o Todoist.',
            true
          );
        }
      }
    },
    [settings.todoistToken, settings.todoistProjectId, setLabels, setTasks]
  );

  useEffect(() => {
    const token = settings.todoistToken.trim();
    if (!token || lastSyncedTodoistTokenRef.current === token) return;
    void syncWithTodoist(token, true);
  }, [settings.todoistToken, syncWithTodoist]);

  const handleCreateTask = async (newTask: PriorityTask, newLabelNames: string[]) => {
    const token = settings.todoistToken.trim();
    const missingLabels = newLabelNames.filter(
      (name) => !labels.some((l) => l.name.toLowerCase() === name.toLowerCase())
    );
    ensureLabelsExist(newLabelNames);
    setTasks((prev) => [newTask, ...prev]);

    if (!token) return;

    try {
      for (const lblName of missingLabels) {
        try {
          const createdLbl = await createTodoistLabel(token, lblName, 'blue');
          setLabels((prev) =>
            prev.map((l) =>
              l.name.toLowerCase() === lblName.toLowerCase()
                ? { ...l, id: createdLbl.id, color: mapTodoistColorToTagColor(createdLbl.color) }
                : l
            )
          );
        } catch {
          // Ignore if label already exists on Todoist
        }
      }

      const created = await createTodoistTask(
        token,
        newTask,
        settings.todoistProjectId || undefined,
        categories
      );

      let syncedSubtasks = newTask.subtasks;
      if (newTask.subtasks && newTask.subtasks.length > 0) {
        const nextSubs = [...newTask.subtasks];
        for (let i = 0; i < nextSubs.length; i++) {
          try {
            const createdSub = await createTodoistSubtask(
              token,
              created.id,
              nextSubs[i].title,
              created.project_id
            );
            nextSubs[i] = { ...nextSubs[i], todoistId: createdSub.id };
          } catch {
            // Keep subtask locally even if Todoist child creation fails
          }
        }
        syncedSubtasks = nextSubs;
      }

      setTasks((prev) =>
        prev.map((t) =>
          t.id === newTask.id
            ? {
                ...t,
                todoistId: created.id,
                todoistProjectId: created.project_id,
                subtasks: syncedSubtasks,
              }
            : t
        )
      );
      showToast('Tarefa salva no Todoist!');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao salvar tarefa no Todoist.',
        true
      );
    }
  };

  const handleToggleComplete = async (task: PriorityTask) => {
    const nextCompleted = !task.completed;
    const token = settings.todoistToken.trim();
    const isSyncedRecurring = Boolean(nextCompleted && task.isRecurring && token && task.todoistId);

    if (!isSyncedRecurring) {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === task.id
            ? {
                ...t,
                completed: nextCompleted,
                completedAt: nextCompleted ? new Date().toISOString() : undefined,
              }
            : t
        )
      );
    }

    if (!token || !task.todoistId) return;

    try {
      if (nextCompleted) {
        await closeTodoistTask(token, task.todoistId);
        if (task.isRecurring) {
          const refreshed = await fetchTodoistTask(token, task.todoistId);
          const nextTask = todoistTaskToPriorityTask(
            refreshed,
            { ...task, completed: false, completedAt: undefined },
            categories,
            task.subtasks
          );
          setTasks((prev) =>
            prev.map((t) => (t.id === task.id ? { ...nextTask, completed: false } : t))
          );
          showToast('Próxima recorrência atualizada no Todoist!');
        } else {
          showToast('Tarefa concluída no Todoist!');
        }
      } else {
        await reopenTodoistTask(token, task.todoistId);
        showToast('Tarefa reaberta no Todoist!');
      }
    } catch (err) {
      if (!isSyncedRecurring) {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === task.id
              ? { ...t, completed: task.completed, completedAt: task.completedAt }
              : t
          )
        );
      }
      showToast(
        err instanceof Error ? err.message : 'Erro ao atualizar conclusão no Todoist.',
        true
      );
    }
  };

  const handleDeleteTask = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
    const token = settings.todoistToken.trim();
    if (token && target?.todoistId) {
      void deleteTodoistTask(token, target.todoistId).catch(() => undefined);
    }
  };

  const handleSaveTaskDetails = async (updated: PriorityTask) => {
    const previous = tasks.find((t) => t.id === updated.id);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));

    const token = settings.todoistToken.trim();
    if (!token || !updated.todoistId) {
      showToast('Tarefa atualizada!');
      return;
    }

    try {
      await updateTodoistTask(token, updated, categories);
      if (previous && previous.completed !== updated.completed) {
        if (updated.completed) {
          await closeTodoistTask(token, updated.todoistId);
        } else {
          await reopenTodoistTask(token, updated.todoistId);
        }
      }
      if (updated.subtasks && updated.subtasks.length > 0) {
        const nextSubs = [...updated.subtasks];
        let changed = false;
        for (let i = 0; i < nextSubs.length; i++) {
          if (!nextSubs[i].todoistId) {
            try {
              const createdSub = await createTodoistSubtask(
                token,
                updated.todoistId,
                nextSubs[i].title,
                updated.todoistProjectId
              );
              nextSubs[i] = { ...nextSubs[i], todoistId: createdSub.id };
              changed = true;
            } catch {
              // Keep locally
            }
          }
        }
        if (changed) {
          setTasks((prev) =>
            prev.map((t) => (t.id === updated.id ? { ...t, subtasks: nextSubs } : t))
          );
        }
      }
      showToast('Alterações salvas no Todoist!');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao atualizar tarefa no Todoist.',
        true
      );
    }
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
    setCategories((prev) => prev.filter((c) => c.id !== categoryId));
  };

  const handleSaveLabel = async (saved: TaskLabel) => {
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

    const token = settings.todoistToken.trim();
    if (!token) {
      showToast(`Etiqueta "@${saved.name}" salva!`);
      return;
    }

    try {
      if (isExisting) {
        const updated = await updateTodoistLabel(token, saved.id, saved.name, saved.color);
        setLabels((prev) =>
          prev.map((l) =>
            l.id === saved.id
              ? { id: updated.id, name: updated.name, color: mapTodoistColorToTagColor(updated.color) }
              : l
          )
        );
      } else {
        const created = await createTodoistLabel(token, saved.name, saved.color);
        setLabels((prev) =>
          prev.map((l) =>
            l.id === saved.id
              ? { id: created.id, name: created.name, color: mapTodoistColorToTagColor(created.color) }
              : l
          )
        );
      }
      showToast(`Etiqueta "@${saved.name}" salva no Todoist!`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao salvar etiqueta no Todoist.',
        true
      );
    }
  };

  const handleDeleteLabel = async (lbl: TaskLabel) => {
    setLabels((prev) => prev.filter((l) => l.id !== lbl.id));
    setTasks((prev) =>
      prev.map((t) => ({
        ...t,
        labels: (t.labels ?? []).filter((n) => n.toLowerCase() !== lbl.name.toLowerCase()),
      }))
    );

    const token = settings.todoistToken.trim();
    if (!token) return;

    try {
      await deleteTodoistLabel(token, lbl.id);
      showToast(`Etiqueta "@${lbl.name}" removida do Todoist.`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao remover etiqueta no Todoist.',
        true
      );
    }
  };

  const handleLogoff = async () => {
    // Flush cloud sync before signing out so added Google accounts & settings are preserved
    if (session?.user?.id) {
      await syncGoogleAccountsToCloud(session.user.id, googleAccounts).catch(() => undefined);
    }
    cloudLoadedUserRef.current = null;
    await signOutSupabase();
    setSession(null);
    // Clear ephemeral access tokens locally on logoff while keeping saved accounts in Supabase (and in localStorage when not using Supabase)
    if (isSupabaseConfigured) {
      setGoogleAccounts((prev) =>
        prev.map((acc) => ({ ...acc, accessToken: '', expiresAt: 0 }))
      );
    } else {
      setGoogleAccounts([]);
    }
    setActiveModule('hub');
    showToast('Você saiu da sua conta.');
  };

  const handleConnectGoogleAccount = async (loginHint?: string, clientIdOverride?: string) => {
    const activeClientId = (clientIdOverride ?? settings.googleClientId).trim();
    if (!activeClientId) {
      const isSamePrimaryUser =
        Boolean(loginHint) &&
        Boolean(session?.user?.email) &&
        loginHint!.toLowerCase() === session!.user!.email!.toLowerCase();

      if (isSupabaseConfigured && isSamePrimaryUser) {
        await signInWithGoogleViaSupabase(loginHint);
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
  const silentRefreshFailedRef = useRef<Set<string>>(new Set());

  const refreshExpiredGoogleAccounts = useCallback(
    async (forceAll = false) => {
      if (refreshingAccountsRef.current) return;

      const clientId = settings.googleClientId.trim();
      const nowMs = Date.now();
      const targets = googleAccounts.filter((acc) => {
        const needsRefresh = !acc.accessToken || nowMs > acc.expiresAt - 5 * 60_000;
        if (!needsRefresh) return false;
        // Background runs (!forceAll) only refresh accounts that have a refreshToken (zero popups!)
        if (!forceAll && !acc.hasRefreshToken && !acc.refreshToken) return false;
        if (!forceAll && silentRefreshFailedRef.current.has(acc.email.toLowerCase())) {
          return false;
        }
        return true;
      });
      if (targets.length === 0) return;

      refreshingAccountsRef.current = true;
      try {
        for (const acc of targets) {
          try {
            let auth: { accessToken: string; expiresAt: number } | null = null;
            if (acc.hasRefreshToken || acc.refreshToken) {
              auth = await refreshGoogleTokenSilentServer(acc.id, acc.refreshToken);
            }
            if (!auth && forceAll && clientId) {
              auth = await silentRefreshGoogleToken(clientId, acc.email);
            }
            if (!auth) continue;

            silentRefreshFailedRef.current.delete(acc.email.toLowerCase());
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
                      calendars: calendars.length > 0 ? calendars : a.calendars,
                    }
                  : a
              )
            );
          } catch {
            silentRefreshFailedRef.current.add(acc.email.toLowerCase());
          }
        }
      } finally {
        refreshingAccountsRef.current = false;
      }
    },
    [googleAccounts, settings.googleClientId, setGoogleAccounts]
  );

  // Silently refresh Google Calendar tokens in background via server refresh_token (zero popups!)
  useEffect(() => {
    if (googleAccounts.length === 0) return;
    const hasRefreshable = googleAccounts.some((a) =>
      Boolean(a.hasRefreshToken || a.refreshToken)
    );
    if (!hasRefreshable) return;

    void refreshExpiredGoogleAccounts(false);
    const id = window.setInterval(() => {
      void refreshExpiredGoogleAccounts(false);
    }, 5 * 60_000);
    return () => window.clearInterval(id);
  }, [googleAccounts, refreshExpiredGoogleAccounts]);

  const getFreshAccountToken = async (accountId: string): Promise<string> => {
    const acc = googleAccounts.find((a) => a.id === accountId);
    if (!acc) throw new Error('Conta Google não encontrada.');
    if (acc.accessToken && Date.now() < acc.expiresAt - 60_000) {
      return acc.accessToken;
    }
    if (acc.hasRefreshToken || acc.refreshToken) {
      const serverAuth = await refreshGoogleTokenSilentServer(acc.id, acc.refreshToken).catch(
        () => null
      );
      if (serverAuth?.accessToken) {
        setGoogleAccounts((prev) =>
          prev.map((a) =>
            a.id === acc.id
              ? { ...a, accessToken: serverAuth.accessToken, expiresAt: serverAuth.expiresAt }
              : a
          )
        );
        return serverAuth.accessToken;
      }
    }
    const refreshed = await connectGoogleAccount(settings.googleClientId, {
      prompt: '',
      loginHint: acc.email,
      fallbackToInteractive: true,
    });
    silentRefreshFailedRef.current.delete(acc.email.toLowerCase());
    setGoogleAccounts((prev) =>
      prev.map((a) =>
        a.id === acc.id
          ? {
              ...refreshed,
              refreshToken: refreshed.refreshToken ?? a.refreshToken,
              hasRefreshToken: Boolean(
                refreshed.hasRefreshToken || refreshed.refreshToken || a.hasRefreshToken || a.refreshToken
              ),
              visibleCalendarIds: a.visibleCalendarIds,
            }
          : a
      )
    );
    return refreshed.accessToken;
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
          await updateGoogleEvent(
            destToken,
            params.calendarId,
            moved.id || targetId,
            params.payload
          );
          showToast('Evento movido de calendário e atualizado!');
        } else {
          await updateGoogleEvent(destToken, params.calendarId, targetId, params.payload);
          showToast('Evento atualizado no Google Calendar!');
        }
      } else {
        await createGoogleEvent(destToken, params.calendarId, params.payload);
        showToast('Evento criado no Google Calendar!');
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
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(now)
    .replace(/\./g, '');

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
    <div className="hub-shell">
      {/* Global Top Navbar */}
      <header className="hub-navbar" aria-label="Barra superior do Impluvium">
        <button
          type="button"
          className="hub-navbar-brand"
          onClick={() => setActiveModule('hub')}
          title="Ir para o Hub Impluvium"
          aria-label="Ir para o Hub Impluvium"
        >
          <span className="hub-rail-logo">
            <ImpluviumLogo size={20} />
          </span>
          <span className="hub-navbar-title">Impluvium</span>
        </button>

        <div className="hub-navbar-clock" aria-label={`${navbarTimeLabel}, ${navbarDateLabel}`}>
          <span className="hub-navbar-time">{navbarTimeLabel}</span>
          <span className="hub-navbar-sep" aria-hidden="true">•</span>
          <span className="hub-navbar-date">{navbarDateLabel}</span>
        </div>

        <div className="hub-navbar-actions">
          <div ref={createMenuRef} className="navbar-create-wrap">
            <button
              type="button"
              className="hub-rail-btn hub-rail-add"
              onClick={() => setCreateMenuOpen((v) => !v)}
              title="Criar tarefa ou evento"
              aria-label="Criar tarefa ou evento"
              aria-expanded={createMenuOpen}
            >
              <Plus size={18} />
            </button>

            {createMenuOpen && (
              <div className="navbar-create-menu" role="menu" aria-label="Escolher tipo de criação">
                <button
                  type="button"
                  role="menuitem"
                  className="navbar-create-item"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    setQuickAddOpen(true);
                  }}
                >
                  <ListChecks size={15} />
                  <span>Tarefa</span>
                  <kbd className="kbd-hint" style={{ marginInlineStart: 'auto' }}>Q</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="navbar-create-item"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    if (googleAccounts.length === 0) {
                      showToast('Conecte uma conta Google no Calendário para criar eventos.', true);
                      return;
                    }
                    setGlobalEventDialogOpen(true);
                  }}
                >
                  <Calendar size={15} />
                  <span>Evento</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className="hub-rail-btn"
            onClick={() => {
              const order = ['system', 'light', 'dark'] as const;
              const next = order[(order.indexOf(theme) + 1) % order.length];
              setTheme(next);
            }}
            title={
              theme === 'system'
                ? 'Tema: Automático (Sistema) — clique para alternar'
                : theme === 'light'
                  ? 'Tema: Claro — clique para alternar'
                  : 'Tema: Escuro — clique para alternar'
            }
            aria-label="Alternar tema"
          >
            {theme === 'light' ? (
              <Sun size={18} />
            ) : theme === 'dark' ? (
              <Moon size={18} />
            ) : (
              <Monitor size={18} />
            )}
          </button>

          <button
            type="button"
            className="hub-rail-btn"
            onClick={() => setSettingsOpen(true)}
            title="Configurações"
            aria-label="Configurações"
          >
            <Settings size={18} />
          </button>

          <div
            className="hub-navbar-user"
            title={session?.user?.email || googleAccounts[0]?.email || userDisplayName}
          >
            <AvatarImg src={userAvatarUrl} name={userDisplayName} size={28} />
            <span className="hub-navbar-username">{userDisplayName}</span>
          </div>

          <button
            type="button"
            className="hub-rail-btn"
            onClick={() => void handleLogoff()}
            title="Sair (Logoff)"
            aria-label="Sair (Logoff)"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Active Module Viewport */}
      <div className="hub-viewport">
        {cloudStatus === 'setup-needed' && !cloudBannerDismissed && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              padding: '0.55rem 0.9rem',
              background: 'rgba(239, 68, 68, 0.14)',
              borderBottom: '1px solid rgba(239, 68, 68, 0.35)',
              color: 'var(--text-primary)',
              fontSize: '0.82rem',
              flexWrap: 'wrap',
            }}
          >
            <span>
              <strong>Sync Supabase pendente:</strong> execute <code>supabase/schema.sql</code> no SQL Editor do Supabase para salvar seus dados online.
              {cloudError ? ` (${cloudError})` : ''}
            </span>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const uid = session?.user?.id;
                  if (uid) void loadOrSeedCloudWorkspace(uid);
                }}
              >
                Tentar novamente
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setCloudBannerDismissed(true)}
              >
                Dispensar
              </button>
            </div>
          </div>
        )}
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
            onOpenLabelDialog={(editing) => {
              setEditingLabel(editing);
              setLabelDialogOpen(true);
            }}
            onDeleteLabel={handleDeleteLabel}
            prefs={modulePrefs.priority}
            onPrefsChange={(next) => updateModuleSectionPrefs('priority', next)}
          />
        )}

        {activeModule === 'finance' && (
          <FinanceModule
            pluggyClientId={settings.pluggyClientId}
            pluggyClientSecret={settings.pluggyClientSecret}
            connections={openFinanceConnections}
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

        {activeModule === 'focus' && (
          <FocusModule
            tasks={tasks}
            onToggleComplete={handleToggleComplete}
            prefs={modulePrefs.focus}
            onPrefsChange={(next) => updateModuleSectionPrefs('focus', next)}
          />
        )}

        {activeModule === 'notes' && <NotesModule notes={notes} setNotes={setNotes} />}
      </div>

      {/* Global Dialogs */}
      <QuickAddDialog
        open={quickAddOpen}
        labels={labels}
        categories={categories}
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
        onChangeTheme={setTheme}
        userEmail={session?.user?.email || googleAccounts[0]?.email || null}
        cloudStatus={cloudStatus}
        cloudError={cloudError}
        onSyncTodoist={(token) => syncWithTodoist(token)}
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
        todoistToken={settings.todoistToken}
        userName={userDisplayName}
        userAvatarUrl={userAvatarUrl}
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
    </div>
  );
}
