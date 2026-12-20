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
  ensureRatioCalendar,
  mirrorCronosEntryToCalendar,
} from '../../lib/ratioCalendarMirror';
import type { PriorityTask, UserCategory } from '../../lib/priority';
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
  categories?: UserCategory[];
  alarms: AlarmItem[];
  setAlarms: Dispatch<SetStateAction<AlarmItem[]>>;
  googleAccounts: GoogleAccountConnection[];
  dataAccount: GoogleAccountConnection | null;
  ratioCalendarId?: string | null;
  onUpdateRatioCalendarId?: (id: string) => void;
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
  categories,
  alarms,
  setAlarms,
  googleAccounts,
  dataAccount,
  ratioCalendarId,
  onUpdateRatioCalendarId,
  onShowToast,
  initialTab = 'timer',
}: CronosModuleProps) {
  const [tab, setTab] = useState<CronosTab>(initialTab);

  const finalizeAndMirrorSession = async (session: ActiveCronosSession) => {
    const entry = stopCronosSession(session, Date.now());
    setActiveSession(null);
    setEntries((prev) => [entry, ...prev]);

    if (dataAccount) {
      try {
        let calId = ratioCalendarId || null;
        if (!calId) {
          const ensured = await ensureRatioCalendar(dataAccount, null);
          calId = ensured.calendarId;
          onUpdateRatioCalendarId?.(calId);
        }
        const mirrored = await mirrorCronosEntryToCalendar(dataAccount, calId, entry);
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

  const handleStartManual = (title: string, project?: string) => {
    setActiveSession(
      startCronosSession({
        id: crypto.randomUUID(),
        title,
        sourceKind: 'manual',
        project,
      }),
    );
  };

  const handleStartFromTask = (task: PriorityTask) => {
    if (activeSession && activeSession.taskId === task.id) {
      void finalizeAndMirrorSession(activeSession);
      return;
    }
    setActiveSession(
      startCronosSession({
        id: crypto.randomUUID(),
        title: task.title,
        sourceKind: 'task',
        taskId: task.id,
        project: task.labels?.[0] || task.category,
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
    setEntries((prev) =>
      prev.map((e) => (e.id === id ? { ...e, deletedAt: now, updatedAt: now } : e)),
    );
    onShowToast?.('Sessão removida.');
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
          googleAccounts={googleAccounts}
          ratioCalendarId={ratioCalendarId}
          onStartManual={handleStartManual}
          onStartFromTask={handleStartFromTask}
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
