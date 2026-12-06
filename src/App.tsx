import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  FileText,
  Home,
  ListChecks,
  Plus,
  Settings,
  Timer,
} from 'lucide-react';
import {
  parseTaskInput,
  type PriorityFilter,
  type PriorityTask,
  type TaskCategory,
  type TaskLabel,
} from './lib/priority';
import {
  closeTodoistTask,
  createTodoistTask,
  fetchTodoistActiveTasks,
  fetchTodoistLabels,
  fetchTodoistProjects,
  reopenTodoistTask,
  updateTodoistTaskPriority,
  type TodoistProject,
} from './lib/todoist';
import {
  buildIcsForTasks,
  connectGoogleAccount,
  createCalendarEventForTask,
  createGoogleEvent,
  deleteGoogleEvent,
  ensureDedicatedCalendar,
  requestGoogleAccessToken,
  updateGoogleEvent,
  type CalendarEventPayload,
  type GoogleCalendarEventItem,
  type GoogleCalendarItem,
} from './lib/googleCalendar';
import { usePriorityStore } from './hooks/usePriorityStore';
import { type ModuleId } from './modules/registry';
import { HubDashboard } from './modules/hub/HubDashboard';
import { PriorityModule } from './modules/priority/PriorityModule';
import { CalendarModule } from './modules/calendar/CalendarModule';
import { FocusModule } from './modules/focus/FocusModule';
import { NotesModule } from './modules/notes/NotesModule';
import { SettingsDialog } from './components/SettingsDialog';
import { ScheduleDialog } from './components/ScheduleDialog';
import { FilterDialog } from './components/FilterDialog';
import { LabelDialog } from './components/LabelDialog';
import { QuickAddDialog } from './components/QuickAddDialog';
import { ImpluviumLogo } from './components/ImpluviumLogo';
import { LoginScreen } from './components/LoginScreen';
import { LogIn } from 'lucide-react';

export default function App() {
  const {
    tasks,
    setTasks,
    filters,
    setFilters,
    labels,
    setLabels,
    settings,
    setSettings,
    googleAccounts,
    setGoogleAccounts,
    theme,
    setTheme,
    ensureLabelsExist,
  } = usePriorityStore();

  const [activeModule, setActiveModule] = useState<ModuleId>('hub');
  const [guestMode, setGuestMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('impluvium-guest-mode-v1') === 'true';
    } catch {
      return false;
    }
  });

  // Global dialogs
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scheduleTarget, setScheduleTarget] = useState<PriorityTask | null>(null);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  const [editingFilter, setEditingFilter] = useState<PriorityFilter | null>(null);
  const [labelDialogOpen, setLabelDialogOpen] = useState(false);
  const [editingLabel, setEditingLabel] = useState<TaskLabel | null>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  // Integrations runtime state
  const [todoistProjects, setTodoistProjects] = useState<TodoistProject[]>([]);
  const [syncingTodoist, setSyncingTodoist] = useState(false);
  const [googleAuth, setGoogleAuth] = useState<{ token: string; expiresAt: number } | null>(null);
  const [googleCalendarSummary, setGoogleCalendarSummary] = useState<string | null>(null);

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

  const handleCreateTask = async (newTask: PriorityTask, newLabelNames: string[]) => {
    ensureLabelsExist(newLabelNames);
    setTasks((prev) => [newTask, ...prev]);

    if (settings.todoistAutoPush && settings.todoistToken.trim()) {
      try {
        const created = await createTodoistTask(
          settings.todoistToken,
          newTask,
          settings.todoistProjectId || undefined
        );
        setTasks((prev) =>
          prev.map((t) =>
            t.id === newTask.id
              ? { ...t, todoistId: created.id, todoistProjectId: created.project_id }
              : t
          )
        );
        showToast('Tarefa adicionada e enviada ao Todoist!');
      } catch (err) {
        showToast(
          err instanceof Error
            ? `Salva localmente, mas falhou no Todoist: ${err.message}`
            : 'Falha ao enviar para o Todoist.',
          true
        );
      }
    }
  };

  const syncUpdatedTaskToTodoist = (updated: PriorityTask) => {
    if (!updated.todoistId || !settings.todoistToken.trim()) return;
    void updateTodoistTaskPriority(settings.todoistToken, updated).catch((err) => {
      showToast(
        err instanceof Error ? `Erro ao atualizar no Todoist: ${err.message}` : 'Erro ao atualizar Todoist.',
        true
      );
    });
  };

  const handleToggleComplete = async (task: PriorityTask) => {
    const nextCompleted = !task.completed;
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

    if (task.todoistId) {
      if (!settings.todoistToken.trim()) {
        showToast('Concluída no app. Configure seu token Todoist para sincronizar lá também.');
        return;
      }
      try {
        if (nextCompleted) {
          await closeTodoistTask(settings.todoistToken, task.todoistId);
          showToast(`"${task.title}" concluída no app e no Todoist!`);
        } else {
          await reopenTodoistTask(settings.todoistToken, task.todoistId);
          showToast(`"${task.title}" reaberta no app e no Todoist!`);
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? `Erro ao sincronizar conclusão com Todoist: ${err.message}`
            : 'Erro ao atualizar Todoist.',
          true
        );
      }
    }
  };

  const handleInlineCountChange = (id: string, delta: number) => {
    const target = tasks.find((t) => t.id === id);
    if (!target) return;
    const updated: PriorityTask = {
      ...target,
      taskCount: Math.max(1, target.taskCount + delta),
    };
    setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
    syncUpdatedTaskToTodoist(updated);
  };

  const handleInlineToggleOcr = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    if (!target) return;
    const nextCategory: TaskCategory = target.category === 'ocr' ? 'tarefa_dev' : 'ocr';
    const updated: PriorityTask = { ...target, category: nextCategory };
    setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
    syncUpdatedTaskToTodoist(updated);
  };

  const handleToggleTaskLabel = (taskId: string, labelName: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const current = target.labels ?? [];
    const exists = current.some((l) => l.toLowerCase() === labelName.toLowerCase());
    const nextLabels = exists
      ? current.filter((l) => l.toLowerCase() !== labelName.toLowerCase())
      : [...current, labelName];
    const updated: PriorityTask = { ...target, labels: nextLabels };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    syncUpdatedTaskToTodoist(updated);
  };

  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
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

  const handleSaveLabel = (saved: TaskLabel) => {
    const previousName = editingLabel?.name;
    setLabels((prev) => {
      const exists = prev.some((l) => l.id === saved.id);
      return exists ? prev.map((l) => (l.id === saved.id ? saved : l)) : [...prev, saved];
    });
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
    setLabels((prev) => prev.filter((l) => l.id !== lbl.id));
    setTasks((prev) =>
      prev.map((t) => ({
        ...t,
        labels: (t.labels ?? []).filter((n) => n.toLowerCase() !== lbl.name.toLowerCase()),
      }))
    );
  };

  const handlePushTaskToTodoist = async (task: PriorityTask) => {
    if (!settings.todoistToken.trim()) {
      setSettingsOpen(true);
      showToast('Configure seu API Token do Todoist primeiro.');
      return;
    }
    try {
      const created = await createTodoistTask(
        settings.todoistToken,
        task,
        settings.todoistProjectId || undefined
      );
      setTasks((prev) =>
        prev.map((t) =>
          t.id === task.id
            ? { ...t, todoistId: created.id, todoistProjectId: created.project_id }
            : t
        )
      );
      showToast(`"${task.title}" enviada ao Todoist!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao enviar ao Todoist.', true);
    }
  };

  const handleImportTodoist = async () => {
    if (!settings.todoistToken.trim()) {
      setSettingsOpen(true);
      showToast('Informe o API Token do Todoist nas configurações.');
      return;
    }
    setSyncingTodoist(true);
    try {
      const [remoteTasks, remoteLabels] = await Promise.all([
        fetchTodoistActiveTasks(settings.todoistToken, settings.todoistProjectId || undefined),
        fetchTodoistLabels(settings.todoistToken).catch(() => []),
      ]);

      const allImportedLabelNames = new Set<string>(remoteLabels.map((l) => l.name));
      for (const rt of remoteTasks) {
        for (const l of rt.labels ?? []) allImportedLabelNames.add(l);
      }
      ensureLabelsExist(Array.from(allImportedLabelNames));

      setTasks((prev) => {
        const existingIds = new Set(prev.map((t) => t.todoistId).filter(Boolean));
        const imported: PriorityTask[] = [];

        for (const rt of remoteTasks) {
          if (existingIds.has(rt.id)) continue;
          const cleanTitle = rt.content.replace(/^\[(P\d+|FIXO)\]\s*/i, '').trim();
          const info = parseTaskInput(cleanTitle);
          const qtyMatch = rt.description?.match(/Qtd tarefas:\s*(\d+)/i);
          const count = qtyMatch ? Math.max(1, Number(qtyMatch[1])) : 1;

          imported.push({
            id: crypto.randomUUID(),
            title: cleanTitle,
            code: info.code,
            category: info.detectedCategory ?? 'tarefa_dev',
            inpSubtype: info.detectedInpSubtype,
            taskCount: count,
            labels: Array.from(new Set([...(rt.labels ?? []), ...info.extractedLabels])),
            completed: false,
            createdAt: new Date().toISOString(),
            scheduledAt: rt.due?.datetime ? rt.due.datetime.slice(0, 16) : undefined,
            todoistId: rt.id,
            todoistProjectId: rt.project_id,
            notes: rt.description || undefined,
          });
        }

        if (imported.length === 0) {
          showToast('Tudo sincronizado! Nenhuma tarefa nova encontrada no Todoist.');
          return prev;
        }
        showToast(`${imported.length} tarefa(s) importada(s) do Todoist!`);
        return [...imported, ...prev];
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Falha ao importar do Todoist.', true);
    } finally {
      setSyncingTodoist(false);
    }
  };

  const handleTestTodoist = async (token: string): Promise<TodoistProject[]> => {
    const projects = await fetchTodoistProjects(token);
    setTodoistProjects(projects);
    return projects;
  };

  const handleConnectGoogleCalendar = async (
    clientId: string,
    calendarName: string
  ): Promise<GoogleCalendarItem> => {
    const auth = await requestGoogleAccessToken(clientId, 'consent');
    setGoogleAuth({ token: auth.accessToken, expiresAt: auth.expiresAt });
    const cal = await ensureDedicatedCalendar(auth.accessToken, calendarName);
    setGoogleCalendarSummary(cal.summary);
    showToast(`Calendário "${cal.summary}" conectado!`);
    return cal;
  };

  const ensureValidGoogleSession = async (): Promise<{ token: string; calendarId: string }> => {
    if (!settings.googleClientId.trim()) {
      throw new Error('Configure o Google OAuth Client ID nas configurações.');
    }

    let token = googleAuth?.token;
    if (!token || !googleAuth || Date.now() > googleAuth.expiresAt - 60_000) {
      const auth = await requestGoogleAccessToken(settings.googleClientId, '');
      token = auth.accessToken;
      setGoogleAuth({ token: auth.accessToken, expiresAt: auth.expiresAt });
    }

    let calId = settings.googleCalendarId;
    if (!calId) {
      const cal = await ensureDedicatedCalendar(token, settings.googleCalendarName);
      calId = cal.id;
      setGoogleCalendarSummary(cal.summary);
      setSettings((prev) => ({ ...prev, googleCalendarId: cal.id, googleCalendarName: cal.summary }));
    }

    return { token, calendarId: calId };
  };

  const handleConfirmSchedule = async (
    task: PriorityTask,
    startIsoLocal: string,
    durationMinutes: number
  ) => {
    if (!settings.googleClientId.trim()) {
      const updatedTask = { ...task, scheduledAt: startIsoLocal, durationMinutes };
      const ics = buildIcsForTasks([updatedTask], settings.googleCalendarName);
      downloadFile(ics, `${task.code || 'tarefa'}.ics`, 'text/calendar');
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, scheduledAt: startIsoLocal, durationMinutes } : t))
      );
      showToast('Arquivo .ics baixado! (Ou conecte o Google OAuth nas Configurações para enviar direto).');
      return;
    }

    try {
      const { token, calendarId } = await ensureValidGoogleSession();
      const created = await createCalendarEventForTask(
        token,
        calendarId,
        task,
        startIsoLocal,
        durationMinutes
      );
      setTasks((prev) =>
        prev.map((t) =>
          t.id === task.id
            ? { ...t, scheduledAt: startIsoLocal, durationMinutes, googleEventId: created.id }
            : t
        )
      );
      showToast(`Evento criado no calendário "${settings.googleCalendarName}"!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao agendar no Google Calendar.', true);
    }
  };

  const handleExportAllIcs = (activePending: PriorityTask[]) => {
    if (activePending.length === 0) {
      showToast('Adicione pelo menos uma tarefa pendente para exportar.');
      return;
    }
    const ics = buildIcsForTasks(activePending, settings.googleCalendarName);
    downloadFile(ics, 'calc-prioridade-agenda.ics', 'text/calendar');
    showToast('Arquivo .ics gerado! Importe no Google Calendar ou conecte via OAuth.');
  };

  const handleConnectGoogleAccount = async (loginHint?: string, clientIdOverride?: string) => {
    const activeClientId = (clientIdOverride ?? settings.googleClientId).trim();
    if (!activeClientId) {
      setSettingsOpen(true);
      showToast('Informe seu Google OAuth Client ID nas Configurações primeiro.');
      return;
    }
    try {
      const conn = await connectGoogleAccount(activeClientId, {
        prompt: loginHint ? '' : 'select_account',
        loginHint,
      });
      setGoogleAccounts((prev) => {
        const existing = prev.find((a) => a.id === conn.id || a.email === conn.email);
        if (!existing) return [...prev, conn];
        return prev.map((a) =>
          a.id === existing.id
            ? {
                ...conn,
                visibleCalendarIds:
                  existing.visibleCalendarIds.length > 0
                    ? existing.visibleCalendarIds
                    : conn.visibleCalendarIds,
              }
            : a
        );
      });
      setGoogleAuth({ token: conn.accessToken, expiresAt: conn.expiresAt });
      setGuestMode(false);
      try {
        localStorage.removeItem('impluvium-guest-mode-v1');
      } catch {
        // Ignore storage errors
      }
      showToast(`Conta ${conn.email} conectada!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Falha ao conectar conta Google.', true);
      throw err;
    }
  };

  const handleRemoveGoogleAccount = (accountId: string) => {
    setGoogleAccounts((prev) => prev.filter((a) => a.id !== accountId));
    showToast('Conta Google desconectada.');
  };

  const handleToggleCalendarVisibility = (accountId: string, calendarId: string) => {
    setGoogleAccounts((prev) =>
      prev.map((acc) => {
        if (acc.id !== accountId) return acc;
        const exists = acc.visibleCalendarIds.includes(calendarId);
        return {
          ...acc,
          visibleCalendarIds: exists
            ? acc.visibleCalendarIds.filter((id) => id !== calendarId)
            : [...acc.visibleCalendarIds, calendarId],
        };
      })
    );
  };

  const getFreshAccountToken = async (accountId: string): Promise<string> => {
    const acc = googleAccounts.find((a) => a.id === accountId);
    if (!acc) throw new Error('Conta Google não encontrada.');
    if (acc.accessToken && Date.now() < acc.expiresAt - 60_000) {
      return acc.accessToken;
    }
    const refreshed = await connectGoogleAccount(settings.googleClientId, {
      prompt: '',
      loginHint: acc.email,
    });
    setGoogleAccounts((prev) =>
      prev.map((a) =>
        a.id === acc.id
          ? { ...refreshed, visibleCalendarIds: a.visibleCalendarIds }
          : a
      )
    );
    return refreshed.accessToken;
  };

  const handleCreateOrUpdateGoogleEvent = async (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    payload: CalendarEventPayload;
  }) => {
    try {
      const token = await getFreshAccountToken(params.accountId);
      if (params.eventId) {
        await updateGoogleEvent(token, params.calendarId, params.eventId, params.payload);
        showToast('Evento atualizado no Google Calendar!');
      } else {
        await createGoogleEvent(token, params.calendarId, params.payload);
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

  const railItems: Array<{ id: ModuleId; label: string; icon: typeof Home }> = [
    { id: 'hub', label: 'Impluvium', icon: Home },
    { id: 'priority', label: 'Ratio', icon: ListChecks },
    { id: 'calendar', label: 'Calendário', icon: Calendar },
    { id: 'focus', label: 'Modo Foco', icon: Timer },
    { id: 'notes', label: 'Notas Rápidas', icon: FileText },
  ];

  if (googleAccounts.length === 0 && !guestMode) {
    return (
      <LoginScreen
        hasGoogleClientId={Boolean(settings.googleClientId.trim())}
        onGoogleSignIn={() => handleConnectGoogleAccount()}
        onContinueLocal={() => {
          setGuestMode(true);
          try {
            localStorage.setItem('impluvium-guest-mode-v1', 'true');
          } catch {
            // Ignore storage errors
          }
        }}
      />
    );
  }

  return (
    <div className="hub-shell">
      {/* Slim Global Impluvium Rail */}
      <nav className="hub-rail" aria-label="Módulos do Impluvium">
        <div className="hub-rail-top">
          <button
            type="button"
            className="hub-rail-logo"
            onClick={() => setActiveModule('hub')}
            title="Impluvium"
            aria-label="Ir para Impluvium"
          >
            <ImpluviumLogo size={20} />
          </button>

          {railItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`hub-rail-btn ${active ? 'is-active' : ''}`}
                onClick={() => setActiveModule(item.id)}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={18} />
              </button>
            );
          })}
        </div>

        <div className="hub-rail-bottom">
          <button
            type="button"
            className="hub-rail-btn hub-rail-add"
            onClick={() => setQuickAddOpen(true)}
            title="Adicionar tarefa (Q)"
            aria-label="Adicionar tarefa"
          >
            <Plus size={18} />
          </button>
          {googleAccounts[0] ? (
            <button
              type="button"
              className="hub-rail-btn"
              onClick={() => setActiveModule('calendar')}
              title={`Conta Google: ${googleAccounts[0].email}`}
              aria-label={`Conta Google: ${googleAccounts[0].email}`}
            >
              {googleAccounts[0].picture ? (
                <img
                  src={googleAccounts[0].picture}
                  alt=""
                  className="cal-avatar"
                  style={{ width: '24px', height: '24px' }}
                />
              ) : (
                <span className="cal-avatar-fallback">
                  {(googleAccounts[0].name || googleAccounts[0].email)[0]?.toUpperCase()}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              className="hub-rail-btn"
              onClick={() => void handleConnectGoogleAccount()}
              title="Entrar com Google"
              aria-label="Entrar com Google"
            >
              <LogIn size={18} />
            </button>
          )}
          <button
            type="button"
            className="hub-rail-btn"
            onClick={() => setSettingsOpen(true)}
            title="Configurações e Integrações"
            aria-label="Configurações e Integrações"
          >
            <Settings size={18} />
          </button>
        </div>
      </nav>

      {/* Active Module Viewport */}
      <div className="hub-viewport">
        {activeModule === 'hub' && (
          <HubDashboard
            tasks={tasks}
            todoistConnected={Boolean(settings.todoistToken)}
            googleAccounts={googleAccounts}
            onNavigateModule={setActiveModule}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onGoogleSignIn={() => void handleConnectGoogleAccount()}
            onScheduleTask={(task) => setScheduleTarget(task)}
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
          />
        )}

        {activeModule === 'priority' && (
          <PriorityModule
            tasks={tasks}
            filters={filters}
            labels={labels}
            syncingTodoist={syncingTodoist}
            integrationsConnected={Boolean(settings.todoistToken || googleAuth)}
            onBackToHub={() => setActiveModule('hub')}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onImportTodoist={handleImportTodoist}
            onExportIcs={handleExportAllIcs}
            onToggleComplete={handleToggleComplete}
            onInlineCountChange={handleInlineCountChange}
            onInlineToggleOcr={handleInlineToggleOcr}
            onToggleTaskLabel={handleToggleTaskLabel}
            onPushTaskToTodoist={handlePushTaskToTodoist}
            onScheduleTask={(task) => setScheduleTarget(task)}
            onDeleteTask={handleDeleteTask}
            onClearCompleted={() => setTasks((prev) => prev.filter((t) => !t.completed))}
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
          />
        )}

        {activeModule === 'focus' && (
          <FocusModule
            tasks={tasks}
            onToggleComplete={handleToggleComplete}
          />
        )}

        {activeModule === 'notes' && <NotesModule />}
      </div>

      {/* Global Dialogs */}
      <QuickAddDialog
        open={quickAddOpen}
        labels={labels}
        todoistAutoPushActive={Boolean(settings.todoistToken && settings.todoistAutoPush)}
        onClose={() => setQuickAddOpen(false)}
        onCreateTask={handleCreateTask}
        onOpenNewLabel={() => {
          setEditingLabel(null);
          setLabelDialogOpen(true);
        }}
      />

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaveSettings={setSettings}
        theme={theme}
        onChangeTheme={setTheme}
        todoistProjects={todoistProjects}
        onTestTodoist={handleTestTodoist}
        googleConnected={Boolean(googleAuth)}
        googleCalendarSummary={
          googleCalendarSummary || (settings.googleCalendarId ? settings.googleCalendarName : null)
        }
        onConnectGoogleCalendar={handleConnectGoogleCalendar}
      />

      <ScheduleDialog
        task={scheduleTarget}
        onClose={() => setScheduleTarget(null)}
        onConfirmSchedule={handleConfirmSchedule}
      />

      <FilterDialog
        open={filterDialogOpen}
        editingFilter={editingFilter}
        labels={labels}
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

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
