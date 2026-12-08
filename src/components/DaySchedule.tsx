import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { EventDetailCard } from './EventDetailCard';
import {
  calculatePriority,
  type PriorityTask,
} from '../lib/priority';
import {
  listCalendarEventsForRange,
  resolveEventColor,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from '../lib/googleCalendar';
import { layoutOverlappingEvents } from '../lib/calendarLayout';
import {
  getBlockedStripeColors,
  mergeBlockedEvents,
  type DisplayCalendarEvent,
} from '../lib/calendarBlocking';

interface DayScheduleProps {
  tasks: PriorityTask[];
  accounts?: GoogleAccountConnection[];
  onScheduleNewTask: () => void;
  onSelectTask?: (task: PriorityTask) => void;
  onOpenEventInCalendar?: (ev: DisplayCalendarEvent) => void;
  onDayEventsChange?: (info: { selectedDay: Date; allDayEvents: DisplayCalendarEvent[] }) => void;
}

interface ScheduleBlock {
  id: string;
  title: string;
  startMinutes: number; // minutes from 00:00
  durationMinutes: number;
  tierClass: string;
  accentColor?: string;
  blockedColors?: string[];
  badgeText: string;
  source: 'task' | 'gcal';
  task?: PriorityTask;
  gcalEvent?: DisplayCalendarEvent;
}

const START_HOUR = 0;
const END_HOUR = 23;
const HOUR_HEIGHT = 44; // px per hour

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function getTierClass(score: number | null): string {
  if (score === null) return 'tier-fixed';
  if (score >= 9) return 'tier-critical';
  if (score >= 7) return 'tier-high';
  if (score >= 4) return 'tier-medium';
  return 'tier-low';
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function formatTimeRange(startMinutes: number, durationMinutes: number): string {
  const sH = Math.floor(startMinutes / 60);
  const sM = startMinutes % 60;
  const endTotal = startMinutes + durationMinutes;
  const eH = Math.floor(endTotal / 60) % 24;
  const eM = endTotal % 60;
  return `${String(sH).padStart(2, '0')}:${String(sM).padStart(2, '0')} – ${String(eH).padStart(2, '0')}:${String(eM).padStart(2, '0')}`;
}

export function DaySchedule({
  tasks,
  accounts = [],
  onScheduleNewTask,
  onSelectTask,
  onOpenEventInCalendar,
  onDayEventsChange,
}: DayScheduleProps) {
  const [selectedDay, setSelectedDay] = useState<Date>(() => new Date());
  const [now, setNow] = useState<Date>(() => new Date());
  const [gcalEvents, setGcalEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const focusHour = Math.max(0, new Date().getHours() - 1);
    el.scrollTop = focusHour * HOUR_HEIGHT;
  }, []);

  useEffect(() => {
    if (accounts.length === 0) {
      setGcalEvents([]);
      return;
    }
    const start = new Date(selectedDay);
    start.setHours(0, 0, 0, 0);
    const end = new Date(selectedDay);
    end.setHours(23, 59, 59, 999);

    let cancelled = false;
    void Promise.all(accounts.map((acc) => listCalendarEventsForRange(acc, start, end)))
      .then((chunks) => {
        if (!cancelled) setGcalEvents(chunks.flat());
      })
      .catch(() => {
        if (!cancelled) setGcalEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [accounts, selectedDay]);

  useEffect(() => {
    if (!onDayEventsChange) return;
    const ymd = `${selectedDay.getFullYear()}-${String(selectedDay.getMonth() + 1).padStart(2, '0')}-${String(selectedDay.getDate()).padStart(2, '0')}`;
    const rawAllDay = gcalEvents.filter((ev) => {
      if (ev.start?.dateTime || !ev.start?.date) return false;
      const startD = ev.start.date;
      const endD = ev.end?.date || startD;
      return endD > startD ? ymd >= startD && ymd < endD : ymd === startD;
    });
    onDayEventsChange({
      selectedDay,
      allDayEvents: mergeBlockedEvents(rawAllDay),
    });
  }, [gcalEvents, selectedDay, onDayEventsChange]);

  const blocks = useMemo<ScheduleBlock[]>(() => {
    const list: ScheduleBlock[] = [];
    const seenGcalIds = new Set<string>();

    for (const task of tasks) {
      if (task.completed || !task.scheduledAt) continue;
      const d = new Date(task.scheduledAt);
      if (Number.isNaN(d.getTime()) || !isSameLocalDay(d, selectedDay)) continue;

      if (task.googleEventId) seenGcalIds.add(task.googleEventId);
      const calc = calculatePriority(task.category, task.taskCount, task.labels);
      const startMinutes = d.getHours() * 60 + d.getMinutes();
      const duration = task.durationMinutes ?? 45;

      list.push({
        id: `task-${task.id}`,
        title: task.title,
        startMinutes,
        durationMinutes: Math.max(25, duration),
        tierClass: getTierClass(calc.score),
        badgeText: calc.score !== null ? `P${calc.score}` : 'FIXO',
        source: 'task',
        task,
      });
    }

    const mergedGcal = mergeBlockedEvents(gcalEvents);
    for (const ev of mergedGcal) {
      if (seenGcalIds.has(ev.id) || !ev.start?.dateTime) continue;
      const start = new Date(ev.start.dateTime);
      const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : new Date(start.getTime() + 45 * 60_000);
      if (Number.isNaN(start.getTime())) continue;

      const startMinutes = start.getHours() * 60 + start.getMinutes();
      const duration = Math.max(25, Math.round((end.getTime() - start.getTime()) / 60_000));
      list.push({
        id: `gcal-${ev.id}`,
        title: ev.summary || '(Sem título)',
        startMinutes,
        durationMinutes: duration,
        tierClass: 'tier-medium',
        accentColor: resolveEventColor(ev),
        blockedColors: getBlockedStripeColors(ev),
        badgeText: '',
        source: 'gcal',
        gcalEvent: ev,
      });
    }

    return list.sort((a, b) => a.startMinutes - b.startMinutes);
  }, [tasks, gcalEvents, selectedDay]);

  const blockLayout = useMemo(
    () =>
      layoutOverlappingEvents(
        blocks.map((b) => ({
          id: b.id,
          startMinutes: b.startMinutes,
          endMinutes: b.startMinutes + b.durationMinutes,
        }))
      ),
    [blocks]
  );

  const isToday = isSameLocalDay(selectedDay, now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const minTimelineMinutes = START_HOUR * 60;
  const maxTimelineMinutes = (END_HOUR + 1) * 60;
  const showNowLine =
    isToday && nowMinutes >= minTimelineMinutes && nowMinutes <= maxTimelineMinutes;
  const nowOffsetPx = ((nowMinutes - minTimelineMinutes) / 60) * HOUR_HEIGHT;

  const selectedBlock = useMemo(
    () => blocks.find((b) => b.id === selectedBlockId) ?? null,
    [blocks, selectedBlockId]
  );

  const shiftDay = (delta: number) => {
    setSelectedBlockId(null);
    setSelectedDay((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() + delta);
      return next;
    });
  };

  const dayHeading = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(selectedDay);

  const hours = Array.from(
    { length: END_HOUR - START_HOUR + 1 },
    (_, i) => START_HOUR + i
  );

  return (
    <section className="schedule-card" aria-label="Agenda do dia">
      <div className="schedule-header">
        <div className="schedule-title-wrap">
          <Calendar size={16} className="schedule-icon" />
          <div>
            <h2 className="schedule-title">Agenda do Dia</h2>
            <span className="hint-text" style={{ textTransform: 'capitalize' }}>
              {isToday ? `Hoje • ${dayHeading}` : dayHeading}
            </span>
          </div>
        </div>

        <div className="schedule-controls">
          <button
            type="button"
            className="icon-btn"
            onClick={() => shiftDay(-1)}
            aria-label="Dia anterior"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setSelectedDay(new Date())}
          >
            Hoje
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => shiftDay(1)}
            aria-label="Próximo dia"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onScheduleNewTask}
            title="Adicionar tarefa agendada"
            aria-label="Adicionar tarefa agendada"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>

      <div className="schedule-scroll" ref={scrollRef}>
        <div
          className="schedule-timeline"
          style={{ height: `${hours.length * HOUR_HEIGHT}px` }}
        >
          {/* Hour grid lines */}
          {hours.map((h) => (
            <div
              key={h}
              className="schedule-hour-row"
              style={{ height: `${HOUR_HEIGHT}px` }}
            >
              <span className="schedule-hour-label">{formatHour(h)}</span>
              <div className="schedule-hour-line" />
            </div>
          ))}

          {/* Current time red indicator */}
          {showNowLine && (
            <div
              className="schedule-now-line"
              style={{ top: `${nowOffsetPx}px` }}
              aria-hidden="true"
            >
              <span className="schedule-now-dot" />
            </div>
          )}

          {/* Event blocks */}
          <div className="schedule-events-layer">
            {blocks.map((block) => {
              const clampedStart = Math.max(minTimelineMinutes, block.startMinutes);
              const topPx = ((clampedStart - minTimelineMinutes) / 60) * HOUR_HEIGHT;
              const visibleDur = Math.max(10, Math.min(block.durationMinutes, maxTimelineMinutes - clampedStart));
              const heightPx = Math.max(26, (visibleDur / 60) * HOUR_HEIGHT - 2);
              const pos = blockLayout.get(block.id) ?? {
                leftPercent: 0,
                widthPercent: 100,
                zIndex: 2,
              };
              const isSelected = selectedBlockId === block.id;

              return (
                <button
                  key={block.id}
                  type="button"
                  className={`schedule-event ${block.tierClass} ${isSelected ? 'is-selected' : ''}`}
                  style={{
                    top: `${topPx}px`,
                    height: `${heightPx}px`,
                    left: `${pos.leftPercent}%`,
                    width: `${pos.widthPercent}%`,
                    zIndex: isSelected ? 40 : pos.zIndex,
                    ...(block.accentColor
                      ? {
                          borderColor: isSelected
                            ? block.accentColor
                            : `color-mix(in srgb, ${block.accentColor} 42%, transparent)`,
                          borderLeftColor: block.accentColor,
                          backgroundColor: isSelected
                            ? `color-mix(in srgb, ${block.accentColor} 45%, var(--bg-surface))`
                            : `color-mix(in srgb, ${block.accentColor} 28%, var(--bg-surface))`,
                        }
                      : {}),
                  }}
                  onClick={() => {
                    setSelectedBlockId(block.id);
                    if (block.task) onSelectTask?.(block.task);
                  }}
                  title={`${block.title} (${formatTimeRange(block.startMinutes, block.durationMinutes)})`}
                >
                  {block.badgeText && (
                    <span className="schedule-event-badge">{block.badgeText}</span>
                  )}
                  <span className="schedule-event-title">{block.title}</span>
                  <span className="schedule-event-time">
                    {formatTimeRange(block.startMinutes, block.durationMinutes)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {selectedBlock?.gcalEvent && (
        <EventDetailCard
          event={selectedBlock.gcalEvent}
          accounts={accounts}
          dateLabel={dayHeading}
          timeLabel={formatTimeRange(selectedBlock.startMinutes, selectedBlock.durationMinutes)}
          onClose={() => setSelectedBlockId(null)}
          onOpenInCalendar={onOpenEventInCalendar}
        />
      )}

      {blocks.length === 0 && (
        <div className="schedule-empty-note">
          Nenhum compromisso agendado neste dia. Agende RDMs ou tarefas pelo botão{' '}
          <strong>Agendar</strong>.
        </div>
      )}
    </section>
  );
}
