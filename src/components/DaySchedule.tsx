import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Button, Card, Spinner } from '@heroui/react';
import { cn } from '../lib/utils';
import { EventDetailCard } from './EventDetailCard';
import { ResponsiveModal } from './dialogs/ResponsiveModal';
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
import { isRatioMirrorEvent } from '../lib/ratioCalendarMirror';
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
      setGcalEvents(cached.filter((ev) => !isRatioMirrorEvent(ev)));
    }

    let cancelled = false;
    setSyncing(true);
    void Promise.all(accounts.map((acc) => listCalendarEventsForRange(acc, start, end)))
      .then((chunks) => {
        if (cancelled) return;
        const flat = chunks.flat().filter((ev) => !isRatioMirrorEvent(ev));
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

    const cronosEventTitles = new Set(
      gcalEvents
        .filter((ev) => ev.extendedProperties?.private?.impluviumKind === 'cronos-entry')
        .map((ev) =>
          (ev.summary || '')
            .replace(/^⏱\s*/, '')
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    );

    for (const task of tasks) {
      if (!task.scheduledAt) continue;
      // Tarefas apenas com data (YYYY-MM-DD, sem horário) não têm bloco horário
      // e não devem ser interpretadas como UTC 00:00 (que vira 21:00 do dia anterior em UTC-3).
      if (/^\d{4}-\d{2}-\d{2}$/.test(task.scheduledAt.trim())) continue;
      // Se já existe um registro do Cronos para esta tarefa hoje, o registro do Cronos substitui a tarefa agendada
      if (cronosEventTitles.has(task.title.trim().toLowerCase())) continue;
      const d = new Date(task.scheduledAt);
      if (Number.isNaN(d.getTime()) || !isSameLocalDay(d, selectedDay)) continue;

      if (task.googleEventId) seenGcalIds.add(task.googleEventId);
      const calc = calculatePriority(task.category, task.taskCount, task.labels);
      const startMinutes = d.getHours() * 60 + d.getMinutes();
      const duration = task.durationMinutes ?? 45;
      const displayTitle = task.completed
        ? task.title.startsWith('✅ ')
          ? task.title
          : `✅ ${task.title}`
        : task.title;

      list.push({
        id: `task-${task.id}`,
        title: displayTitle,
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

  const scrolledDayKeyRef = useRef<string>('');
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const dayKey = `${selectedDay.getFullYear()}-${selectedDay.getMonth()}-${selectedDay.getDate()}`;
    if (scrolledDayKeyRef.current === dayKey) return;
    scrolledDayKeyRef.current = dayKey;

    const firstBlockStart = blocks[0]?.startMinutes;
    let targetMinutes: number;
    if (isToday) {
      targetMinutes = Math.max(minTimelineMinutes, nowMinutes - 60);
    } else if (typeof firstBlockStart === 'number') {
      targetMinutes = Math.max(minTimelineMinutes, firstBlockStart - 30);
    } else {
      targetMinutes = 7 * 60;
    }

    el.scrollTop = Math.max(0, ((targetMinutes - minTimelineMinutes) / 60) * HOUR_HEIGHT);
  }, [selectedDay, blocks, isToday, nowMinutes, minTimelineMinutes]);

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
    <Card
      aria-label="Agenda do dia"
      className="relative flex h-full flex-col overflow-hidden rounded-xl bg-surface"
    >
      <Card.Header className="flex flex-row items-center justify-between gap-3 border-b border-separator px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Calendar size={16} />
          </span>
          <div className="min-w-0">
            <Card.Title className="text-sm font-semibold text-foreground sm:text-base">
              Agenda do Dia
            </Card.Title>
            <p className="truncate text-xs capitalize text-muted">
              {isToday ? `Hoje • ${dayHeading}` : dayHeading}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {syncing && (
            <span
              className="mr-1 flex items-center"
              title="Sincronizando agenda em segundo plano"
              aria-label="Sincronizando agenda"
            >
              <Spinner size="sm" />
            </span>
          )}
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={() => shiftDay(-1)}
            aria-label="Dia anterior"
            className="rounded-full text-muted hover:text-foreground"
          >
            <ChevronLeft size={16} />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => setSelectedDay(new Date())}
            className="rounded-full px-3 text-xs font-medium"
          >
            Hoje
          </Button>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={() => shiftDay(1)}
            aria-label="Próximo dia"
            className="rounded-full text-muted hover:text-foreground"
          >
            <ChevronRight size={16} />
          </Button>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={onScheduleNewTask}
            aria-label="Adicionar tarefa agendada"
            className="rounded-full text-muted hover:text-foreground"
          >
            <Plus size={16} />
          </Button>
        </div>
      </Card.Header>

      <div className="relative flex-1 min-h-[380px] max-h-[560px] overflow-y-auto px-2 py-2 sm:px-3" ref={scrollRef}>
        <div
          className="relative w-full select-none"
          style={{ height: `${hours.length * HOUR_HEIGHT}px` }}
        >
          {/* Hour grid lines */}
          {hours.map((h) => (
            <div
              key={h}
              className="flex items-start"
              style={{ height: `${HOUR_HEIGHT}px` }}
            >
              <span className="w-12 shrink-0 -translate-y-2 pr-2 text-right text-xs font-medium tabular-nums text-muted">
                {formatHour(h)}
              </span>
              <div className="h-px flex-1 bg-separator/80" />
            </div>
          ))}

          {/* Current time red indicator */}
          {showNowLine && (
            <div
              className="pointer-events-none absolute right-0 left-12 z-30 flex items-center"
              style={{ top: `${nowOffsetPx}px` }}
              aria-hidden="true"
            >
              <span className="-ml-1.5 size-2.5 rounded-full bg-danger shadow-xs" />
              <div className="h-[1.5px] flex-1 bg-danger" />
            </div>
          )}

          {/* Event blocks */}
          <div
            ref={eventsLayerRef}
            className="absolute inset-y-0 right-1 left-12"
            onPointerDown={(evt) => {
              if (evt.button !== 0) return;
              if (
                (evt.target as HTMLElement).closest(
                  '[data-schedule-event], [data-schedule-resize]'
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

              const evColor = block.accentColor || 'var(--accent)';

              return (
                <div
                  key={block.id}
                  data-schedule-event="true"
                  role="button"
                  tabIndex={0}
                  className={cn(
                    'group absolute flex cursor-pointer flex-col overflow-hidden rounded-xl border border-l-4 px-2.5 py-1 text-left transition-shadow focus-visible:outline-2 focus-visible:outline-focus',
                    'border-(--ev)/40 border-l-(--ev) bg-[color-mix(in_srgb,var(--ev)_16%,var(--surface))] hover:bg-[color-mix(in_srgb,var(--ev)_24%,var(--surface))]',
                    isSelected && 'ring-2 ring-(--ev) shadow-md',
                    resizePreview?.blockId === block.id && 'opacity-90 shadow-lg'
                  )}
                  style={
                    {
                      '--ev': evColor,
                      top: `${topPx}px`,
                      height: `${heightPx}px`,
                      left: `${pos.leftPercent}%`,
                      width: `${pos.widthPercent}%`,
                      zIndex: isSelected || resizePreview?.blockId === block.id ? 40 : pos.zIndex,
                    } as CSSProperties
                  }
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
                  <div className="flex min-w-0 items-center gap-1.5">
                    {block.badgeText && (
                      <span className="shrink-0 rounded bg-surface/80 px-1 py-0.5 text-[10px] font-semibold text-foreground">
                        {block.badgeText}
                      </span>
                    )}
                    <span className="truncate text-xs font-semibold text-foreground">
                      {block.title}
                    </span>
                  </div>
                  <span className="truncate text-[11px] tabular-nums text-muted">
                    {formatTimeRange(block.startMinutes, effectiveDuration)}
                  </span>
                  {canResize && (
                    <div
                      data-schedule-resize="true"
                      className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 transition-opacity group-hover:opacity-100"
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

      <ResponsiveModal
        isOpen={Boolean(selectedBlock?.gcalEvent)}
        onOpenChange={(open) => {
          if (!open) setSelectedBlockId(null);
        }}
        title={selectedBlock?.gcalEvent?.summary || 'Evento'}
        description={
          selectedBlock
            ? `${dayHeading} · ${formatTimeRange(selectedBlock.startMinutes, selectedBlock.durationMinutes)}`
            : undefined
        }
        size="md"
      >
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
            className="max-w-none border-0 bg-transparent p-0 shadow-none"
          />
        )}
      </ResponsiveModal>

      {blocks.length === 0 && (
        <div className="border-t border-separator bg-surface-secondary/50 px-4 py-3 text-center text-xs text-muted">
          Nenhum compromisso agendado neste dia.
        </div>
      )}
    </Card>
  );
}
