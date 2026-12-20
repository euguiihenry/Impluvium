import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card } from '@heroui/react';
import { motion, useReducedMotion } from 'framer-motion';
import { Calendar } from 'lucide-react';
import {
  invalidateCalendarEventsCache,
  type CalendarEventPayload,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from '../../lib/googleCalendar';
import type { DisplayCalendarEvent } from '../../lib/calendarBlocking';
import { fetchLocalAutoWeather, type AutoWeatherSnapshot } from '../../lib/moodData';
import {
  sortTasksByPriority,
  type PriorityTask,
  type UserCategory,
} from '../../lib/priority';
import type { AlarmItem } from '../../lib/alarms';
import type { QuickNote } from '../../hooks/usePriorityStore';
import type { ModuleId } from '../registry';
import { DaySchedule } from '../../components/DaySchedule';
import { HubHeader } from './HubHeader';
import { PriorityList } from './PriorityList';
import { AllDayList } from './AllDayList';
import { ModulePulse } from './ModulePulse';

interface HubDashboardProps {
  userName: string;
  googleAccounts: GoogleAccountConnection[];
  onNavigateModule: (id: ModuleId) => void;
  onOpenQuickAdd: () => void;
  onOpenEventInCalendar?: (ev: DisplayCalendarEvent) => void;
  onSaveEvent?: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    payload: CalendarEventPayload;
  }) => Promise<void | { hangoutLink?: string }>;
  onDeleteEvent?: (event: GoogleCalendarEventItem) => Promise<void>;
  tasks?: PriorityTask[];
  categories?: UserCategory[];
  onCompleteTask?: (task: PriorityTask) => void;
  onSelectTask?: (task: PriorityTask) => void;
  notes?: QuickNote[];
  alarms?: AlarmItem[];
  todayMoodLabel?: string | null;
  onOpenCreateChoice?: () => void;
  onNewEvent?: () => void;
  onConnectGoogle?: () => void;
}

function getGreetingForHour(hour: number): string {
  if (hour < 5) return 'Boa madrugada';
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function HubDashboard({
  userName,
  googleAccounts,
  onNavigateModule,
  onOpenQuickAdd,
  onOpenEventInCalendar,
  onSaveEvent,
  onDeleteEvent,
  tasks = [],
  categories,
  onCompleteTask,
  onSelectTask,
  notes = [],
  alarms = [],
  todayMoodLabel,
  onConnectGoogle,
}: HubDashboardProps) {
  const prefersReducedMotion = useReducedMotion();
  const [scheduleRefreshNonce, setScheduleRefreshNonce] = useState(0);
  const [weather, setWeather] = useState<AutoWeatherSnapshot | null>(null);
  const [dayInfo, setDayInfo] = useState<{
    selectedDay: Date;
    allDayEvents: DisplayCalendarEvent[];
  }>(() => ({
    selectedDay: new Date(),
    allDayEvents: [],
  }));
  const [selectedAllDayEventId, setSelectedAllDayEventId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchLocalAutoWeather()
      .then((snap) => {
        if (active) setWeather(snap);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleDayEventsChange = useCallback(
    (info: { selectedDay: Date; allDayEvents: DisplayCalendarEvent[] }) => {
      setDayInfo(info);
      setSelectedAllDayEventId((prev) =>
        prev && info.allDayEvents.some((ev) => ev.id === prev) ? prev : null
      );
    },
    []
  );

  const greeting = useMemo(() => getGreetingForHour(new Date().getHours()), []);
  const displayName = userName.trim() || 'Usuário';

  const fullDateLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date()),
    []
  );

  const dayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
      })
        .format(dayInfo.selectedDay)
        .replace(/\./g, ''),
    [dayInfo.selectedDay]
  );

  const openTasks = useMemo(
    () => sortTasksByPriority(tasks.filter((t) => !t.completed), categories),
    [tasks, categories]
  );
  const selectedDayYmd = useMemo(() => {
    const d = dayInfo.selectedDay;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, [dayInfo.selectedDay]);
  const dayTasks = useMemo(
    () => openTasks.filter((t) => t.scheduledAt?.slice(0, 10) === selectedDayYmd),
    [openTasks, selectedDayYmd]
  );
  const activeAlarmsCount = useMemo(
    () => alarms.filter((a) => a.enabled).length,
    [alarms]
  );

  const refreshAllDay = useCallback(() => {
    invalidateCalendarEventsCache();
    setScheduleRefreshNonce((n) => n + 1);
  }, []);

  const motionProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.22 },
      };

  return (
    <div className="mx-auto w-full max-w-[1680px] px-4 py-4 sm:px-5 sm:py-5 lg:px-6 xl:px-8 space-y-4">
      <motion.div {...motionProps} className="space-y-3">
        <HubHeader
          greeting={greeting}
          displayName={displayName}
          fullDateLabel={fullDateLabel}
          weather={weather}
        />
        <ModulePulse
          onNavigateModule={onNavigateModule}
          openTasksCount={openTasks.length}
          activeAlarmsCount={activeAlarmsCount}
          notesCount={notes.length}
          todayMoodLabel={todayMoodLabel}
          connectedGoogleCount={googleAccounts.length}
        />
      </motion.div>

      {/* Hole-free responsive layout:
          < md: 1 col stack
          md:   2 cols (Agenda span-2, AllDay + Tasks stacked side-by-side)
          lg+:  12 cols (Agenda 7/8 cols wider | Right 5/4 cols single stack: AllDay above Tasks) */}
      <motion.div
        {...motionProps}
        className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 md:gap-4 lg:grid-cols-12"
      >
        {/* Agenda column (wider on desktop) */}
        {googleAccounts.length === 0 ? (
          <section
            aria-label="Conectar Google Calendar"
            className="order-3 md:col-span-2 lg:order-1 lg:col-span-7 xl:col-span-8"
          >
            <Card className="flex h-full flex-col items-start justify-center gap-3 rounded-xl bg-surface p-4 md:p-5">
              <div className="flex size-9 items-center justify-center rounded-lg bg-surface-secondary text-accent">
                <Calendar size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-foreground">
                  Conecte sua conta Google
                </h3>
                <p className="text-xs text-muted">
                  Veja sua agenda do dia, eventos de dia inteiro e bloqueios diretamente no Hub.
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                onPress={onConnectGoogle ?? (() => onNavigateModule('calendar'))}
                className="rounded-lg font-semibold"
              >
                Conectar conta Google
              </Button>
            </Card>
          </section>
        ) : (
          <section
            aria-label="Agenda de hoje"
            className="order-3 md:col-span-2 lg:order-1 lg:col-span-7 xl:col-span-8"
          >
            <DaySchedule
              tasks={tasks}
              accounts={googleAccounts}
              refreshNonce={scheduleRefreshNonce}
              onScheduleNewTask={onOpenQuickAdd}
              onOpenEventInCalendar={onOpenEventInCalendar}
              onDayEventsChange={handleDayEventsChange}
              onSaveEvent={
                onSaveEvent
                  ? async (params) => {
                      const res = await onSaveEvent(params);
                      refreshAllDay();
                      return res;
                    }
                  : undefined
              }
              onDeleteEvent={
                onDeleteEvent
                  ? async (ev) => {
                      await onDeleteEvent(ev);
                      refreshAllDay();
                    }
                  : undefined
              }
            />
          </section>
        )}

        {/* Right single column: Eventos do dia todo above Tarefas do dia */}
        <div className="order-1 flex flex-col gap-3 md:col-span-2 md:gap-4 lg:order-2 lg:col-span-5 xl:col-span-4">
          {googleAccounts.length > 0 && (
            <AllDayList
              events={dayInfo.allDayEvents}
              accounts={googleAccounts}
              dayLabel={dayLabel}
              selectedEventId={selectedAllDayEventId}
              onSelectEventId={setSelectedAllDayEventId}
              onOpenEventInCalendar={onOpenEventInCalendar}
              onSaveEvent={
                onSaveEvent
                  ? async (params) => {
                      const res = await onSaveEvent(params);
                      refreshAllDay();
                      return res;
                    }
                  : undefined
              }
              onDeleteEvent={
                onDeleteEvent
                  ? async (ev) => {
                      await onDeleteEvent(ev);
                      refreshAllDay();
                    }
                  : undefined
              }
            />
          )}

          <section aria-label="Tarefas do dia">
            <PriorityList
              tasks={dayTasks}
              categories={categories}
              onCompleteTask={onCompleteTask}
              onSelectTask={onSelectTask}
              onNavigatePriority={() => onNavigateModule('priority')}
              onOpenQuickAdd={onOpenQuickAdd}
            />
          </section>
        </div>
      </motion.div>
    </div>
  );
}
