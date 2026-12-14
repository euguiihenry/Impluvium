import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { EventDetailCard } from './EventDetailCard';
import {
  calculatePriority,
  type PriorityTask,
} from '../lib/priority';
import {
  getCachedCalendarEventsForRange,
  invalidateCalendarEventsCache,
  listCalendarEventsForRange,
  resolveEventColor,
  setCachedCalendarEventsForRange,
  type CalendarEventPayload,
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
  refreshNonce?: number;
  onScheduleNewTask: () => void;
  onSelectTask?: (task: PriorityTask) => void;
  onOpenEventInCalendar?: (ev: DisplayCalendarEvent) => void;
  onDayEventsChange?: (info: { selectedDay: Date; allDayEvents: DisplayCalendarEvent[] }) => void;
  onSaveEvent?: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    payload: CalendarEventPayload;
  }) => Promise<void | { hangoutLink?: string }>;
  onDeleteEvent?: (event: GoogleCalendarEventItem) => Promise<void>;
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
  refreshNonce = 0,
  onScheduleNewTask,
  onSelectTask,
  onOpenEventInCalendar,
  onDayEventsChange,
  onSaveEvent,
  onDeleteEvent,
}: DayScheduleProps) {
  const [selectedDay, setSelectedDay] = useState<Date>(() => new Date());
  const [now, setNow] = useState<Date>(() => new Date());
  const [gcalEvents, setGcalEvents] = useState<GoogleCalendarEventItem[]>(() => {
    if (accounts.length === 0) return [];
    const s = new Date();
    s.setHours(0, 0, 0, 0);
    const e = new Date();
    e.setHours(23, 59, 59, 999);
    return getCachedCalendarEventsForRange(accounts, s, e) ?? [];
  });
  const [syncing, setSyncing] = useState(false);
  const [localRefreshNonce, setLocalRefreshNonce] = useState(0);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [resizePreview, setResizePreview] = useState<{
    blockId: string;
    durationMinutes: number;
  } | null>(null);
  const [createDrag, setCreateDrag] = useState<{
    anchorMinutes: number;
    currentMinutes: number;
    originClientY: number;
    hasDragged: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const eventsLayerRef = useRef<HTMLDivElement>(null);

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
      setSyncing(false);
      return;
    }
    const start = new Date(selectedDay);
    start.setHours(0, 0, 0, 0);
    const end = new Date(selectedDay);
    end.setHours(23, 59, 59, 999);

    const cached = getCachedCalendarEventsForRange(accounts, start, end);
    if (cached) {
      setGcalEvents(cached);
    }

    let cancelled = false;
    setSyncing(true);
    void Promise.all(accounts.map((acc) => listCalendarEventsForRange(acc, start, end)))
      .then((chunks) => {
        if (cancelled) return;
        const flat = chunks.flat();
        setCachedCalendarEventsForRange(accounts, start, end, flat);
        setGcalEvents(flat);
      })
      .catch(() => {
        if (!cancelled && !cached) setGcalEvents([]);
      })
      .finally(() => {
        if (!cancelled) setSyncing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accounts, selectedDay, refreshNonce, localRefreshNonce]);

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

    const dayStart = new Date(selectedDay);
    dayStart.setHours(0, 0, 0, 0);
    const dayStartMs = dayStart.getTime();
    const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;

    const mergedGcal = mergeBlockedEvents(gcalEvents);
    const seenOutOfOfficeWindows = new Set<string>();
    for (const ev of mergedGcal) {
      if (seenGcalIds.has(ev.id) || !ev.start?.dateTime) continue;
      seenGcalIds.add(ev.id);
      const start = new Date(ev.start.dateTime);
      const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : new Date(start.getTime() + 45 * 60_000);
      if (Number.isNaN(start.getTime())) continue;

      const startMs = start.getTime();
      const endMs = end.getTime();
      if (endMs <= dayStartMs || startMs >= dayEndMs) continue;

      const clampedStartMs = Math.max(startMs, dayStartMs);
      const clampedEndMs = Math.min(endMs, dayEndMs);
      const startMinutes = Math.round((clampedStartMs - dayStartMs) / 60_000);
      const duration = Math.max(25, Math.round((clampedEndMs - clampedStartMs) / 60_000));

      const isOoo =
        ev.eventType === 'outOfOffice' ||
        /fora do hor[aá]rio|out of office/i.test(ev.summary || '');
      if (isOoo) {
        const oooKey = `${(ev.summary || '').trim().toLowerCase()}::${startMinutes}::${duration}`;
        if (seenOutOfOfficeWindows.has(oooKey)) continue;
        seenOutOfOfficeWindows.add(oooKey);
      }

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

  useEffect(() => {
    if (!createDrag) return;

    const onPointerMove = (e: PointerEvent) => {
      const el = eventsLayerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const rawMins =
        minTimelineMinutes + ((e.clientY - rect.top) / HOUR_HEIGHT) * 60;
      const snapped = Math.max(
        minTimelineMinutes,
        Math.min(maxTimelineMinutes, Math.round(rawMins / 10) * 10)
      );
      const moved =
        createDrag.hasDragged || Math.abs(e.clientY - createDrag.originClientY) >= 8;
      if (!moved) return;
      setCreateDrag((prev) =>
        prev ? { ...prev, currentMinutes: snapped, hasDragged: true } : null
      );
    };

    const onPointerUp = () => {
      if (createDrag.hasDragged) {
        onScheduleNewTask();
      }
      setCreateDrag(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [createDrag, maxTimelineMinutes, minTimelineMinutes, onScheduleNewTask]);

  const startBlockResize = (
    e: React.PointerEvent<HTMLDivElement>,
    block: ScheduleBlock
  ) => {
    if (e.button !== 0 || !block.gcalEvent || !onSaveEvent) return;
    e.preventDefault();
    e.stopPropagation();

    const originY = e.clientY;
    const origDur = block.durationMinutes;
    let latestDur = origDur;
    const maxDur = Math.max(20, 24 * 60 - block.startMinutes);

    setResizePreview({ blockId: block.id, durationMinutes: origDur });

    const onMove = (evMove: PointerEvent) => {
      const deltaMinutes = ((evMove.clientY - originY) / HOUR_HEIGHT) * 60;
      const snapped = Math.round((origDur + deltaMinutes) / 10) * 10;
      latestDur = Math.max(20, Math.min(maxDur, snapped));
      setResizePreview({ blockId: block.id, durationMinutes: latestDur });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setResizePreview(null);

      if (latestDur !== origDur && block.gcalEvent?.start?.dateTime) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 120);

        const gEv = block.gcalEvent;
        const startDt = new Date(gEv.start.dateTime!);
        const endDt = new Date(startDt.getTime() + latestDur * 60_000);
        const toLocalStr = (d: Date) => {
          const offset = d.getTimezoneOffset();
          return new Date(d.getTime() - offset * 60_000).toISOString().slice(0, 16);
        };

        void onSaveEvent({
          accountId: gEv.accountId,
          calendarId: gEv.calendarId,
          eventId: gEv.id,
          payload: {
            summary: gEv.summary || '(Sem título)',
            description: gEv.description,
            location: gEv.location,
            allDay: false,
            startLocal: toLocalStr(startDt),
            endLocal: toLocalStr(endDt),
          },
        }).then(() => {
          invalidateCalendarEventsCache();
          setLocalRefreshNonce((n) => n + 1);
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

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
          {syncing && (
            <span className="cal-sync-pill" title="Sincronizando agenda em segundo plano">
              <RefreshCw size={12} className="spin" />
            </span>
          )}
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
          <div
            ref={eventsLayerRef}
            className="schedule-events-layer"
            onPointerDown={(evt) => {
              if (evt.button !== 0) return;
              if (
                (evt.target as HTMLElement).closest(
                  '.schedule-event, .schedule-resize-handle, .schedule-popover'
                )
              ) {
                return;
              }
              const rect = evt.currentTarget.getBoundingClientRect();
              const rawMins =
                minTimelineMinutes + ((evt.clientY - rect.top) / HOUR_HEIGHT) * 60;
              const snapped = Math.max(
                minTimelineMinutes,
                Math.min(maxTimelineMinutes - 10, Math.round(rawMins / 10) * 10)
              );
              setCreateDrag({
                anchorMinutes: snapped,
                currentMinutes: Math.min(maxTimelineMinutes, snapped + 60),
                originClientY: evt.clientY,
                hasDragged: false,
              });
            }}
          >
            {createDrag && createDrag.hasDragged && (() => {
              const startM = Math.min(createDrag.anchorMinutes, createDrag.currentMinutes);
              const durM = Math.max(
                20,
                Math.abs(createDrag.currentMinutes - createDrag.anchorMinutes)
              );
              const topPx = ((startM - minTimelineMinutes) / 60) * HOUR_HEIGHT;
              const heightPx = Math.max(22, (durM / 60) * HOUR_HEIGHT - 2);
              const fmt = (m: number) =>
                `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
              return (
                <div
                  className="cal-event-block cal-draft-block"
                  style={{
                    top: `${topPx}px`,
                    height: `${heightPx}px`,
                    left: '2px',
                    width: 'calc(100% - 4px)',
                    zIndex: 35,
                  }}
                >
                  <span className="cal-event-title">(Sem título)</span>
                  {durM >= 25 && (
                    <span className="cal-event-time">
                      {fmt(startM)} – {fmt(startM + durM)}
                    </span>
                  )}
                </div>
              );
            })()}
            {blocks.map((block) => {
              const clampedStart = Math.max(minTimelineMinutes, block.startMinutes);
              const effectiveDuration =
                resizePreview?.blockId === block.id
                  ? resizePreview.durationMinutes
                  : block.durationMinutes;
              const topPx = ((clampedStart - minTimelineMinutes) / 60) * HOUR_HEIGHT;
              const visibleDur = Math.max(10, Math.min(effectiveDuration, maxTimelineMinutes - clampedStart));
              const heightPx = Math.max(26, (visibleDur / 60) * HOUR_HEIGHT - 2);
              const pos = blockLayout.get(block.id) ?? {
                leftPercent: 0,
                widthPercent: 100,
                zIndex: 2,
              };
              const isSelected = selectedBlockId === block.id;
              const canResize = block.source === 'gcal' && Boolean(onSaveEvent);

              return (
                <div
                  key={block.id}
                  role="button"
                  tabIndex={0}
                  className={`schedule-event ${block.tierClass} ${isSelected ? 'is-selected' : ''} ${resizePreview?.blockId === block.id ? 'is-resizing' : ''}`}
                  style={{
                    top: `${topPx}px`,
                    height: `${heightPx}px`,
                    left: `${pos.leftPercent}%`,
                    width: `${pos.widthPercent}%`,
                    zIndex: isSelected || resizePreview?.blockId === block.id ? 40 : pos.zIndex,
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
                    if (suppressNextClickRef.current) return;
                    setSelectedBlockId(block.id);
                    if (block.task) onSelectTask?.(block.task);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedBlockId(block.id);
                      if (block.task) onSelectTask?.(block.task);
                    }
                  }}
                  title={`${block.title} (${formatTimeRange(block.startMinutes, effectiveDuration)})`}
                >
                  {block.badgeText && (
                    <span className="schedule-event-badge">{block.badgeText}</span>
                  )}
                  <span className="schedule-event-title">{block.title}</span>
                  <span className="schedule-event-time">
                    {formatTimeRange(block.startMinutes, effectiveDuration)}
                  </span>
                  {canResize && (
                    <div
                      className="schedule-resize-handle"
                      onPointerDown={(e) => startBlockResize(e, block)}
                      title="Arraste para redimensionar duração"
                      aria-hidden="true"
                    />
                  )}
                </div>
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
          onSaveEvent={
            onSaveEvent
              ? async (params) => {
                  const res = await onSaveEvent(params);
                  invalidateCalendarEventsCache();
                  setLocalRefreshNonce((n) => n + 1);
                  return res;
                }
              : undefined
          }
          onDeleteEvent={
            onDeleteEvent
              ? async (ev) => {
                  await onDeleteEvent(ev);
                  invalidateCalendarEventsCache();
                  setLocalRefreshNonce((n) => n + 1);
                }
              : undefined
          }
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
