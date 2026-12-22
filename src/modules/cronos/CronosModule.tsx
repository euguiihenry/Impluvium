import { useState, type Dispatch, type SetStateAction } from 'react';
import { AlarmClock, BarChart3, Globe, Timer } from 'lucide-react';
import type { AlarmItem } from '../../lib/alarms';
import {
  pauseCronosSession,
  resumeCronosSession,
  startCronosSession,
  stopCronosSession,
  type ActiveCronosSession,
  type CronosTimeEntry,
} from '../../lib/cronos';
import type { GoogleAccountConnection, GoogleCalendarEventItem } from '../../lib/googleCalendar';
import {
  deleteCronosCalendarEvent,
  ensureRatioCalendar,
  mirrorCronosEntryToCalendar,
} from '../../lib/ratioCalendarMirror';
import type { PriorityTask, TaskLabel, UserCategory } from '../../lib/priority';
import type { ProjectsGoalsState } from '../../lib/projectsGoals';
import { ClockModule } from '../clock/ClockModule';
import { CronosReportView } from './CronosReportView';
import { CronosTimerView } from './CronosTimerView';
import { cn } from '../../lib/utils';

type CronosTab = 'timer' | 'report' | 'alarms' | 'world';

interface CronosModuleProps {
  entries: CronosTimeEntry[];
  setEntries: Dispatch<SetStateAction<CronosTimeEntry[]>>;
  activeSession: ActiveCronosSession | null;
  setActiveSession: Dispatch<SetStateAction<ActiveCronosSession | null>>;
  tasks: PriorityTask[];
  setTasks?: Dispatch<SetStateAction<PriorityTask[]>>;
  categories?: UserCategory[];
  labels?: TaskLabel[];
  projectsGoals?: ProjectsGoalsState;
  alarms: AlarmItem[];
  setAlarms: Dispatch<SetStateAction<AlarmItem[]>>;
  googleAccounts: GoogleAccountConnection[];
  dataAccount: GoogleAccountConnection | null;
  ratioCalendarId?: string | null;
  onUpdateRatioCalendarId?: (id: string) => void;
  onEditTask?: (task: PriorityTask) => void;
  onShowToast?: (text: string, isError?: boolean) => void;
  initialTab?: CronosTab;
}

const TABS: Array<{ id: CronosTab; label: string; icon: typeof Timer }> = [
  { id: 'timer', label: 'Timer', icon: Timer },
  { id: 'report', label: 'Relatório', icon: BarChart3 },
  { id: 'alarms', label: 'Alarmes', icon: AlarmClock },
  { id: 'world', label: 'Relógio Mundial', icon: Globe },
];

export function CronosModule({
  entries,
  setEntries,
  activeSession,
  setActiveSession,
  tasks,
  setTasks,
  categories,
  labels = [],
  projectsGoals,
  alarms,
  setAlarms,
  googleAccounts,
  dataAccount,
  ratioCalendarId,
  onUpdateRatioCalendarId,
  onEditTask,
  onShowToast,
  initialTab = 'timer',
}: CronosModuleProps) {
  const [tab, setTab] = useState<CronosTab>(initialTab);

  const finalizeAndMirrorSession = async (session: ActiveCronosSession) => {
    const entry = stopCronosSession(session, Date.now());
    setActiveSession(null);
    setEntries((prev) => [entry, ...prev]);

    // Item 8: ao concluir um timer associado a uma tarefa do Ratio, concluir a tarefa também
    const linkedTask = session.taskId ? tasks.find((t) => t.id === session.taskId) : undefined;
    if (session.taskId && setTasks) {
      const nowIso = new Date().toISOString();
      setTasks((prev) =>
        prev.map((t) =>
          t.id === session.taskId && !t.completed
            ? { ...t, completed: true, completedAt: nowIso, updatedAt: nowIso }
            : t,
        ),
      );
    }

    const mirrorAccount = dataAccount || googleAccounts[0] || null;
    if (mirrorAccount) {
      try {
        let calId = ratioCalendarId || null;
        if (!calId) {
          const ensured = await ensureRatioCalendar(mirrorAccount, null);
          calId = ensured.calendarId;
          onUpdateRatioCalendarId?.(calId);
        }
        // Item 5: se a tarefa tinha evento agendado no calendário, remover para substituir pelo registro do Cronos sem duplicar
        if (linkedTask?.calendarEventId && calId) {
          await deleteCronosCalendarEvent(mirrorAccount, calId, linkedTask.calendarEventId).catch(() => {});
          if (setTasks) {
            setTasks((prev) =>
              prev.map((t) =>
                t.id === linkedTask.id
                  ? { ...t, calendarEventId: undefined, googleEventId: undefined }
                  : t,
              ),
            );
          }
        }
        const mirrored = await mirrorCronosEntryToCalendar(mirrorAccount, calId, entry);
        setEntries((prev) =>
          prev.map((item) =>
            item.id === entry.id
              ? { ...item, calendarEventId: mirrored.eventId, updatedAt: Date.now() }
              : item,
          ),
        );
        onShowToast?.('Sessão salva e adicionada ao calendário Impluvium.');
      } catch {
        onShowToast?.('Sessão salva no Drive. Não foi possível espelhar no calendário agora.', true);
      }
    } else {
      onShowToast?.('Sessão salva no Cronos.');
    }
  };

  const mirrorExistingEntry = async (entry: CronosTimeEntry) => {
    const mirrorAccount = dataAccount || googleAccounts[0] || null;
    if (!mirrorAccount) {
      onShowToast?.('Conecte uma conta Google para espelhar no calendário.', true);
      return;
    }
    try {
      let calId = ratioCalendarId || null;
      if (!calId) {
        const ensured = await ensureRatioCalendar(mirrorAccount, null);
        calId = ensured.calendarId;
        onUpdateRatioCalendarId?.(calId);
      }
      const mirrored = await mirrorCronosEntryToCalendar(mirrorAccount, calId, entry);
      setEntries((prev) =>
        prev.map((item) =>
          item.id === entry.id
            ? { ...item, calendarEventId: mirrored.eventId, updatedAt: Date.now() }
            : item,
        ),
      );
      onShowToast?.('Sessão sincronizada com o calendário Impluvium.');
    } catch {
      onShowToast?.('Não foi possível sincronizar com o calendário agora.', true);
    }
  };

  const handleStartManual = (
    title: string,
    project?: string,
    goalName?: string,
    department?: string,
  ) => {
    setActiveSession(
      startCronosSession({
        id: crypto.randomUUID(),
        title,
        sourceKind: 'manual',
        project,
        goalName,
        department,
      }),
    );
  };

  const handleStartFromTask = (task: PriorityTask) => {
    if (activeSession && activeSession.taskId === task.id) {
      void finalizeAndMirrorSession(activeSession);
      return;
    }
    const linkedGoal = task.goalId
      ? projectsGoals?.goals.find((g) => g.id === task.goalId)
      : undefined;
    const linkedProject = linkedGoal?.projectId
      ? projectsGoals?.projects.find((p) => p.id === linkedGoal.projectId)
      : undefined;
    const matchedSubDept = projectsGoals?.subDepartments.find((sd) =>
      new RegExp(`^${sd.code}\\b`, 'i').test(task.title.trim()),
    );
    const department = matchedSubDept
      ? `${matchedSubDept.code} — ${matchedSubDept.name}`
      : task.labels?.[0];

    setActiveSession(
      startCronosSession({
        id: crypto.randomUUID(),
        title: task.title,
        sourceKind: 'task',
        taskId: task.id,
        project: linkedProject?.name || task.labels?.[0] || task.category,
        goalName: linkedGoal?.name,
        department,
        tags: task.labels,
      }),
    );
    onShowToast?.(`Cronômetro iniciado em "${task.title}".`);
  };

  const handleStartFromEvent = (event: GoogleCalendarEventItem, calendarName?: string) => {
    if (activeSession && activeSession.eventId === event.id) {
      void finalizeAndMirrorSession(activeSession);
      return;
    }
    const title = event.summary || 'Evento';
    setActiveSession(
      startCronosSession({
        id: crypto.randomUUID(),
        title,
        sourceKind: 'event',
        eventId: event.id,
        project: calendarName,
      }),
    );
    onShowToast?.(`Cronômetro iniciado em "${title}".`);
  };

  const handleDeleteEntry = (id: string) => {
    const now = Date.now();
    const target = entries.find((e) => e.id === id);
    setEntries((prev) =>
      prev.map((e) => (e.id === id ? { ...e, deletedAt: now, updatedAt: now } : e)),
    );

    // If linked to a Ratio task, uncheck it so it can be completed again
    if (target?.sourceKind === 'task' && target.taskId && setTasks) {
      const nowIso = new Date().toISOString();
      setTasks((prev) =>
        prev.map((t) =>
          t.id === target.taskId
            ? { ...t, completed: false, completedAt: undefined, updatedAt: nowIso }
            : t,
        ),
      );
    }

    // Delete mirrored event from Google Calendar as well
    const mirrorAccount = dataAccount || googleAccounts[0] || null;
    if (target?.calendarEventId && mirrorAccount && ratioCalendarId) {
      void deleteCronosCalendarEvent(
        mirrorAccount,
        ratioCalendarId,
        target.calendarEventId,
      ).catch(() => undefined);
    }

    onShowToast?.('Sessão removida (calendário e tarefa atualizados).');
  };

  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-4 px-4 py-4 sm:px-5 sm:py-5 lg:px-6 xl:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground sm:text-xl">Cronos</h2>
          <p className="text-xs text-muted">
            Cronômetro vinculado a tarefas e eventos, relatórios de tempo, alarmes e relógio mundial.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Seções do Cronos"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-surface p-1"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                  active
                    ? 'bg-surface-secondary font-semibold text-foreground'
                    : 'text-muted hover:text-foreground',
                )}
              >
                <Icon size={14} className={active ? 'text-accent' : undefined} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {tab === 'timer' && (
        <CronosTimerView
          activeSession={activeSession}
          entries={entries}
          tasks={tasks}
          categories={categories}
          labels={labels}
          projectsGoals={projectsGoals}
          googleAccounts={googleAccounts}
          ratioCalendarId={ratioCalendarId}
          onStartManual={handleStartManual}
          onStartFromTask={handleStartFromTask}
          onEditTask={onEditTask}
          onStartFromEvent={handleStartFromEvent}
          onPause={() =>
            setActiveSession((prev) => (prev ? pauseCronosSession(prev, Date.now()) : null))
          }
          onResume={() =>
            setActiveSession((prev) => (prev ? resumeCronosSession(prev, Date.now()) : null))
          }
          onStopAndSave={() => {
            if (activeSession) void finalizeAndMirrorSession(activeSession);
          }}
          onDiscard={() => {
            setActiveSession(null);
            onShowToast?.('Sessão descartada.');
          }}
          onUpdateActiveStartTime={(newStartedAt) => {
            setActiveSession((prev) => {
              if (!prev) return null;
              const deltaSec = Math.round((prev.startedAt - newStartedAt) / 1000);
              return {
                ...prev,
                startedAt: newStartedAt,
                accumulatedSec: Math.max(0, prev.accumulatedSec + deltaSec),
              };
            });
            onShowToast?.('Horário de início atualizado.');
          }}
          onUpdateEntryTimes={(id, startedAt, endedAt) => {
            const safeEnd = Math.max(startedAt + 60_000, endedAt);
            const durationSec = Math.max(60, Math.round((safeEnd - startedAt) / 1000));
            const target = entries.find((e) => e.id === id);
            setEntries((prev) =>
              prev.map((e) =>
                e.id === id
                  ? { ...e, startedAt, endedAt: safeEnd, durationSec, updatedAt: Date.now() }
                  : e,
              ),
            );
            onShowToast?.('Horários da sessão atualizados.');
            if (target) {
              void mirrorExistingEntry({
                ...target,
                startedAt,
                endedAt: safeEnd,
                durationSec,
              });
            }
          }}
          onSyncEntryToCalendar={(entry) => void mirrorExistingEntry(entry)}
          onDeleteEntry={handleDeleteEntry}
        />
      )}

      {tab === 'report' && <CronosReportView entries={entries} />}

      {(tab === 'alarms' || tab === 'world') && (
        <ClockModule
          alarms={alarms}
          setAlarms={setAlarms}
          googleAccounts={googleAccounts}
          tasks={tasks}
          forcedTab={tab}
        />
      )}
    </div>
  );
}
