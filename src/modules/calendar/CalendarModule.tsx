import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  EyeOff,
  PanelLeft,
  PanelRight,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  getCachedCalendarEventsForRange,
  invalidateCalendarEventsCache,
  listCalendarEventsForRange,
  resolveEventColor,
  setCachedCalendarEventsForRange,
  type CalendarEventPayload,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from '../../lib/googleCalendar';
import { layoutOverlappingEvents } from '../../lib/calendarLayout';
import { AvatarImg } from '../../components/AvatarImg';
import {
  getBlockedStripeColors,
  mergeBlockedEvents,
  sortCalendarsAlphabetically,
  type DisplayCalendarEvent,
} from '../../lib/calendarBlocking';
import {
  EventInspectorPanel,
  type InspectorMode,
} from '../../components/EventInspectorPanel';

type CalendarViewMode = 'week' | 'day' | 'month';

interface CalendarModuleProps {
  accounts: GoogleAccountConnection[];
  hasGoogleClientId: boolean;
  onConnectAccount: (loginHint?: string) => Promise<void>;
  onRemoveAccount: (accountId: string) => void;
  onToggleCalendarVisibility: (accountId: string, calendarId: string) => void;
  onCreateOrUpdateEvent: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    sourceAccountId?: string;
    sourceCalendarId?: string;
    targetEventIdForRecurrence?: string;
    payload: CalendarEventPayload;
  }) => Promise<void | { hangoutLink?: string }>;
  onDeleteEvent: (event: GoogleCalendarEventItem) => Promise<void>;
  onOpenSettings: () => void;
  onRefreshAccounts?: () => void;
  focusEventRequest?: { event: DisplayCalendarEvent; nonce: number } | null;
  getEventAlarmOffset?: (eventId: string) => number | null;
  onChangeEventAlarm?: (event: DisplayCalendarEvent, offsetMinutes: number | null) => void;
  prefs?: { viewMode?: CalendarViewMode; panelOpen?: boolean };
  onPrefsChange?: (next: { viewMode: CalendarViewMode; panelOpen: boolean }) => void;
}

interface DragInteraction {
  mode: 'move' | 'resize';
  event: DisplayCalendarEvent;
  originClientX: number;
  originClientY: number;
  grabOffsetMinutes: number;
  origStartMinutes: number;
  origDurationMinutes: number;
  currentDayIndex: number;
  currentStartMinutes: number;
  currentDurationMinutes: number;
  hasMoved: boolean;
}

const HOUR_HEIGHT = 48; // 48px/h => 8px per 10 minutes (crisp integer pixels!)
const SNAP_MINUTES = 10;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const WEEKDAY_NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const TIME_GUTTER_PX = 56;

function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function endOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

function startOfWeek(d: Date): Date {
  const copy = startOfDay(d);
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

function addDays(d: Date, days: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatMinutesHm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, totalMinutes));
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function snapTo10Min(mins: number): number {
  return Math.round(mins / SNAP_MINUTES) * SNAP_MINUTES;
}

export function CalendarModule({
  accounts,
  onConnectAccount,
  onRemoveAccount,
  onToggleCalendarVisibility,
  onCreateOrUpdateEvent,
  onDeleteEvent,
  onRefreshAccounts,
  focusEventRequest,
  getEventAlarmOffset,
  onChangeEventAlarm,
  prefs,
  onPrefsChange,
}: CalendarModuleProps) {
  const [viewMode, setViewMode] = useState<CalendarViewMode>(() => {
    if (prefs?.viewMode && ['week', 'day', 'month'].includes(prefs.viewMode)) {
      return prefs.viewMode;
    }
    try {
      const raw = localStorage.getItem('impluvium-cal-prefs-v1');
      const parsed = raw ? (JSON.parse(raw) as { viewMode?: CalendarViewMode }) : null;
      return parsed?.viewMode && ['week', 'day', 'month'].includes(parsed.viewMode)
        ? parsed.viewMode
        : 'week';
    } catch {
      return 'week';
    }
  });
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [events, setEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [allDayExpanded, setAllDayExpanded] = useState(false);

  const [panelOpen, setPanelOpen] = useState<boolean>(() => {
    if (typeof prefs?.panelOpen === 'boolean') return prefs.panelOpen;
    try {
      const raw = localStorage.getItem('impluvium-cal-prefs-v1');
      const parsed = raw ? (JSON.parse(raw) as { panelOpen?: boolean }) : null;
      return typeof parsed?.panelOpen === 'boolean' ? parsed.panelOpen : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (prefs?.viewMode && ['week', 'day', 'month'].includes(prefs.viewMode)) {
      setViewMode(prefs.viewMode);
    }
    if (typeof prefs?.panelOpen === 'boolean') {
      setPanelOpen(prefs.panelOpen);
    }
  }, [prefs?.viewMode, prefs?.panelOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'impluvium-cal-prefs-v1',
        JSON.stringify({ viewMode, panelOpen })
      );
    } catch {
      // Ignore storage errors
    }
    onPrefsChange?.({ viewMode, panelOpen });
  }, [viewMode, panelOpen]);
  const [inspectorMode, setInspectorMode] = useState<InspectorMode>('idle');
  const [collapsedAccounts, setCollapsedAccounts] = useState<Record<string, boolean>>({});
  const [editingEvent, setEditingEvent] = useState<DisplayCalendarEvent | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [draftDateTimeLocal, setDraftDateTimeLocal] = useState<string | undefined>(undefined);
  const [draftDurationMinutes, setDraftDurationMinutes] = useState<number>(60);
  const [previewSlot, setPreviewSlot] = useState<{
    dayYmd: string;
    startMinutes: number;
    durationMinutes: number;
  } | null>(null);
  const [createDrag, setCreateDrag] = useState<{
    day: Date;
    dayYmd: string;
    anchorMinutes: number;
    currentMinutes: number;
    originClientY: number;
    hasDragged: boolean;
  } | null>(null);
  const suppressNextColClickRef = useRef(false);

  const [dragState, setDragState] = useState<DragInteraction | null>(null);

  const gridScrollRef = useRef<HTMLDivElement>(null);
  const timeGridRef = useRef<HTMLDivElement>(null);
  const today = useMemo(() => new Date(), []);

  useEffect(() => {
    if (gridScrollRef.current && (viewMode === 'week' || viewMode === 'day')) {
      const targetHour = Math.max(0, new Date().getHours() - 2);
      gridScrollRef.current.scrollTop = targetHour * HOUR_HEIGHT;
    }
  }, [viewMode]);

  const { rangeStart, rangeEnd, visibleDays } = useMemo(() => {
    if (viewMode === 'day') {
      const s = startOfDay(anchorDate);
      return { rangeStart: s, rangeEnd: endOfDay(s), visibleDays: [s] };
    }
    if (viewMode === 'week') {
      const s = startOfWeek(anchorDate);
      const days = Array.from({ length: 7 }, (_, i) => addDays(s, i));
      return { rangeStart: s, rangeEnd: endOfDay(days[6]), visibleDays: days };
    }
    const firstOfMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const gridStart = startOfWeek(firstOfMonth);
    const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
    return { rangeStart: gridStart, rangeEnd: endOfDay(days[41]), visibleDays: days };
  }, [viewMode, anchorDate]);

  useEffect(() => {
    if (accounts.length === 0) {
      setEvents([]);
      setLoadingEvents(false);
      return;
    }

    const cached = getCachedCalendarEventsForRange(accounts, rangeStart, rangeEnd);
    if (cached) {
      setEvents(cached);
    }

    let cancelled = false;
    setLoadingEvents(true);
    void Promise.all(
      accounts.map((acc) => listCalendarEventsForRange(acc, rangeStart, rangeEnd))
    )
      .then((chunks) => {
        if (cancelled) return;
        const flat = chunks.flat();
        setCachedCalendarEventsForRange(accounts, rangeStart, rangeEnd, flat);
        setEvents(flat);
      })
      .finally(() => {
        if (!cancelled) setLoadingEvents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accounts, rangeStart, rangeEnd, refreshNonce]);

  // Notion Calendar keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedEventId(null);
        setEditingEvent(null);
        setInspectorMode('idle');
        setDragState(null);
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);
      if (isTyping || document.querySelector('dialog[open]')) return;

      const k = e.key.toLowerCase();
      if (k === 't') {
        e.preventDefault();
        setAnchorDate(new Date());
      } else if (k === 'd') {
        e.preventDefault();
        setViewMode('day');
      } else if (k === 'w') {
        e.preventDefault();
        setViewMode('week');
      } else if (k === 'm') {
        e.preventDefault();
        setViewMode('month');
      } else if (k === 'c') {
        e.preventDefault();
        setSelectedEventId(null);
        setEditingEvent(null);
        setDraftDateTimeLocal(undefined);
        setInspectorMode('create');
        setPanelOpen(true);
      } else if (k === ']') {
        e.preventDefault();
        setPanelOpen((v) => !v);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setAnchorDate((prev) => {
          const next = new Date(prev);
          if (viewMode === 'day') next.setDate(prev.getDate() - 1);
          else if (viewMode === 'week') next.setDate(prev.getDate() - 7);
          else next.setMonth(prev.getMonth() - 1);
          return next;
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setAnchorDate((prev) => {
          const next = new Date(prev);
          if (viewMode === 'day') next.setDate(prev.getDate() + 1);
          else if (viewMode === 'week') next.setDate(prev.getDate() + 7);
          else next.setMonth(prev.getMonth() + 1);
          return next;
        });
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [viewMode]);

  const handleSaveAndRefresh = async (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    sourceAccountId?: string;
    sourceCalendarId?: string;
    targetEventIdForRecurrence?: string;
    payload: CalendarEventPayload;
  }) => {
    await onCreateOrUpdateEvent(params);
    invalidateCalendarEventsCache();
    setRefreshNonce((n) => n + 1);
  };

  const handleDeleteAndRefresh = async (ev: GoogleCalendarEventItem) => {
    await onDeleteEvent(ev);
    invalidateCalendarEventsCache();
    setRefreshNonce((n) => n + 1);
  };

  const selectEventForInspector = (ev: DisplayCalendarEvent) => {
    setSelectedEventId(ev.id);
    setEditingEvent(ev);
    setInspectorMode('edit');
    setPanelOpen(true);
  };

  // Merged display events: hides duplicate Busy shadow blocks from other calendars
  // and attaches them to the main event (`blockedShadows`) for Notion-style card stripes!
  const displayEvents = useMemo(() => mergeBlockedEvents(events), [events]);

  // Keep editingEvent fresh when events reload (e.g., after adding/removing a Busy block)
  useEffect(() => {
    if (!selectedEventId || inspectorMode !== 'edit') return;
    const found = displayEvents.find((d) => d.id === selectedEventId);
    if (found) setEditingEvent(found);
  }, [displayEvents, selectedEventId, inspectorMode]);

  // Open & focus a specific event when navigated from Hub's DaySchedule / All-Day list
  useEffect(() => {
    if (!focusEventRequest) return;
    const ev = focusEventRequest.event;
    if (ev.start.dateTime) {
      setAnchorDate(new Date(ev.start.dateTime));
    } else if (ev.start.date) {
      setAnchorDate(new Date(`${ev.start.date}T00:00:00`));
    }
    selectEventForInspector(ev);
  }, [focusEventRequest?.nonce]);

  // Free 10-minute snapped pointer drag & resize handler across the entire grid
  useEffect(() => {
    if (!dragState) return;

    const onPointerMove = (e: PointerEvent) => {
      const gridEl = timeGridRef.current;
      if (!gridEl) return;

      const dx = e.clientX - dragState.originClientX;
      const dy = e.clientY - dragState.originClientY;
      const movedEnough = dragState.hasMoved || Math.hypot(dx, dy) >= 4;
      if (!movedEnough) return;

      const rect = gridEl.getBoundingClientRect();
      const relY = e.clientY - rect.top;
      const rawMinutesAtCursor = (relY / HOUR_HEIGHT) * 60;

      if (dragState.mode === 'move') {
        const colsLeft = rect.left + TIME_GUTTER_PX;
        const colsWidth = Math.max(1, rect.width - TIME_GUTTER_PX);
        const colRatio = (e.clientX - colsLeft) / colsWidth;
        const dayIdx = Math.max(
          0,
          Math.min(visibleDays.length - 1, Math.floor(colRatio * visibleDays.length))
        );

        const unsnappedStart = rawMinutesAtCursor - dragState.grabOffsetMinutes;
        const maxStart = 24 * 60 - SNAP_MINUTES;
        const snappedStart = Math.max(0, Math.min(maxStart, snapTo10Min(unsnappedStart)));

        setDragState((prev) =>
          prev
            ? {
                ...prev,
                hasMoved: true,
                currentDayIndex: dayIdx,
                currentStartMinutes: snappedStart,
              }
            : null
        );
      } else {
        // Resize bottom edge in 10-minute increments
        const unsnappedEnd = rawMinutesAtCursor;
        const snappedEnd = Math.max(
          dragState.origStartMinutes + SNAP_MINUTES,
          Math.min(24 * 60, snapTo10Min(unsnappedEnd))
        );
        const newDuration = snappedEnd - dragState.origStartMinutes;
        setDragState((prev) =>
          prev
            ? {
                ...prev,
                hasMoved: true,
                currentDurationMinutes: newDuration,
              }
            : null
        );
      }
    };

    const onPointerUp = () => {
      const finished = dragState;
      setDragState(null);
      if (!finished) return;

      if (!finished.hasMoved) {
        // Treated as clean click -> select event in right inspector!
        selectEventForInspector(finished.event);
        return;
      }

      const targetDay = visibleDays[finished.currentDayIndex];
      if (!targetDay) return;

      const newStart = new Date(targetDay);
      newStart.setHours(
        Math.floor(finished.currentStartMinutes / 60),
        finished.currentStartMinutes % 60,
        0,
        0
      );
      const newEnd = new Date(
        newStart.getTime() + finished.currentDurationMinutes * 60_000
      );

      // Optimistic local state update so card stays right where dropped without flicker
      const shadowIds = new Set(finished.event.blockedShadows.map((s) => s.id));
      setEvents((prev) =>
        prev.map((item) => {
          if (item.id === finished.event.id || shadowIds.has(item.id)) {
            return {
              ...item,
              start: { ...item.start, dateTime: newStart.toISOString() },
              end: { ...item.end, dateTime: newEnd.toISOString() },
            };
          }
          return item;
        })
      );

      const toLocalDateTime = (dt: Date) =>
        `${toYmd(dt)}T${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;

      void Promise.all([
        onCreateOrUpdateEvent({
          accountId: finished.event.accountId,
          calendarId: finished.event.calendarId,
          eventId: finished.event.id,
          payload: {
            summary: finished.event.summary || '(Sem título)',
            description: finished.event.description,
            location: finished.event.location,
            allDay: false,
            startLocal: toLocalDateTime(newStart),
            endLocal: toLocalDateTime(newEnd),
          },
        }),
        ...finished.event.blockedShadows.map((shadow) =>
          onCreateOrUpdateEvent({
            accountId: shadow.accountId,
            calendarId: shadow.calendarId,
            eventId: shadow.id,
            payload: {
              summary: shadow.summary || 'Busy',
              description: shadow.description,
              location: shadow.location,
              allDay: false,
              startLocal: toLocalDateTime(newStart),
              endLocal: toLocalDateTime(newEnd),
              transparency: shadow.transparency ?? 'opaque',
              visibility: shadow.visibility ?? 'private',
              colorId: shadow.colorId ?? '8',
              blockedFromEventId: finished.event.id,
            },
          }).catch(() => undefined)
        ),
      ]).then(() => setRefreshNonce((n) => n + 1));
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [dragState, visibleDays, editingEvent]);

  // Drag-to-create ghost block on empty grid slots (Notion Calendar style)
  useEffect(() => {
    if (!createDrag) return;

    const onPointerMove = (e: PointerEvent) => {
      const gridEl = timeGridRef.current;
      if (!gridEl) return;
      const rect = gridEl.getBoundingClientRect();
      const rawMins = ((e.clientY - rect.top) / HOUR_HEIGHT) * 60;
      const snapped = Math.max(0, Math.min(24 * 60, snapTo10Min(rawMins)));
      const moved = createDrag.hasDragged || Math.abs(e.clientY - createDrag.originClientY) >= 8;
      if (!moved) return;
      setCreateDrag((prev) => (prev ? { ...prev, currentMinutes: snapped, hasDragged: true } : null));
    };

    const onPointerUp = () => {
      if (createDrag.hasDragged) {
        suppressNextColClickRef.current = true;
        const startMins = Math.min(createDrag.anchorMinutes, createDrag.currentMinutes);
        const durMins = Math.max(20, Math.abs(createDrag.currentMinutes - createDrag.anchorMinutes));
        openNewEventAtMinutes(createDrag.day, startMins, durMins);
      }
      setCreateDrag(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [createDrag]);

  const startCardDrag = (
    evt: React.PointerEvent,
    ev: DisplayCalendarEvent,
    dayIndex: number,
    mode: 'move' | 'resize'
  ) => {
    if (evt.button !== 0 || !ev.start.dateTime) return;
    evt.stopPropagation();

    const s = new Date(ev.start.dateTime);
    const e = ev.end.dateTime
      ? new Date(ev.end.dateTime)
      : new Date(s.getTime() + 45 * 60_000);
    const startMins = s.getHours() * 60 + s.getMinutes();
    const durMins = Math.max(
      SNAP_MINUTES,
      Math.round((e.getTime() - s.getTime()) / 60_000)
    );

    const gridRect = timeGridRef.current?.getBoundingClientRect();
    const cursorMins = gridRect
      ? ((evt.clientY - gridRect.top) / HOUR_HEIGHT) * 60
      : startMins;
    const grabOffset = Math.max(0, Math.min(durMins, cursorMins - startMins));

    setDragState({
      mode,
      event: ev,
      originClientX: evt.clientX,
      originClientY: evt.clientY,
      grabOffsetMinutes: grabOffset,
      origStartMinutes: startMins,
      origDurationMinutes: durMins,
      currentDayIndex: dayIndex,
      currentStartMinutes: startMins,
      currentDurationMinutes: durMins,
      hasMoved: false,
    });
  };

  const miniMonthDays = useMemo(() => {
    const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const start = startOfWeek(first);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [anchorDate]);

  const miniMonthWeeks = useMemo(() => {
    const weeks: Array<{ weekNum: number; days: Date[] }> = [];
    for (let i = 0; i < miniMonthDays.length; i += 7) {
      const slice = miniMonthDays.slice(i, i + 7);
      const ref = slice[3] || slice[0];
      const utc = new Date(Date.UTC(ref.getFullYear(), ref.getMonth(), ref.getDate()));
      const dayNum = utc.getUTCDay() || 7;
      utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
      const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
      const weekNum = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
      weeks.push({ weekNum, days: slice });
    }
    return weeks;
  }, [miniMonthDays]);

  const activeWeekNumber = useMemo(() => {
    const utc = new Date(Date.UTC(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate()));
    const dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    return Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  }, [anchorDate]);

  const activeWeekStartMs = useMemo(() => startOfWeek(anchorDate).getTime(), [anchorDate]);
  const activeWeekEndMs = useMemo(() => addDays(startOfWeek(anchorDate), 7).getTime(), [anchorDate]);

  const shiftPeriod = (delta: number) => {
    setAnchorDate((prev) => {
      const next = new Date(prev);
      if (viewMode === 'day') next.setDate(prev.getDate() + delta);
      else if (viewMode === 'week') next.setDate(prev.getDate() + delta * 7);
      else next.setMonth(prev.getMonth() + delta);
      return next;
    });
  };

  const headerTitle = useMemo(() => {
    if (viewMode === 'day') {
      return new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(anchorDate);
    }
    return new Intl.DateTimeFormat('pt-BR', {
      month: 'long',
      year: 'numeric',
    }).format(anchorDate);
  }, [viewMode, anchorDate]);

  const openNewEventAtMinutes = (day: Date, totalMinutes = 9 * 60, durationMinutes = 60) => {
    const clamped = Math.max(0, Math.min(23 * 60 + 50, snapTo10Min(totalMinutes)));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    const local = `${toYmd(day)}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    setPreviewSlot(null);
    setSelectedEventId(null);
    setEditingEvent(null);
    setDraftDateTimeLocal(local);
    setDraftDurationMinutes(durationMinutes);
    setInspectorMode('create');
    setPanelOpen(true);
  };

  const todayEvents = useMemo(() => {
    const todayYmd = toYmd(today);
    return displayEvents
      .filter((ev) => {
        if (ev.start.dateTime) return isSameDay(new Date(ev.start.dateTime), today);
        if (ev.start.date) {
          const e = ev.end.date || ev.start.date;
          return todayYmd >= ev.start.date && todayYmd < e;
        }
        return false;
      })
      .sort((a, b) => {
        const ta = a.start.dateTime ? new Date(a.start.dateTime).getTime() : 0;
        const tb = b.start.dateTime ? new Date(b.start.dateTime).getTime() : 0;
        return ta - tb;
      });
  }, [displayEvents, today]);

  const nowMinutes = today.getHours() * 60 + today.getMinutes();
  const nowTopPx = (nowMinutes / 60) * HOUR_HEIGHT;
  const gridColsTemplate = `${TIME_GUTTER_PX}px repeat(${visibleDays.length}, minmax(0, 1fr))`;

  return (
    <div className={`workspace-layout cal-workspace ${sidebarCollapsed ? 'is-sidebar-collapsed' : ''}`}>
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'is-open' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside className={`sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label="Contas e Calendários">
        <div className="sidebar-brand">
          <span className="brand-name">Calendário</span>
          <button
            type="button"
            className="icon-btn mobile-menu-btn"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fechar menu"
          >
            <X size={17} />
          </button>
        </div>

        <div className="mini-cal">
          <div className="mini-cal-header">
            <span className="mini-cal-month">
              {new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' }).format(anchorDate)}
            </span>
            <div style={{ display: 'flex', gap: '2px' }}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
                aria-label="Mês anterior"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
                aria-label="Próximo mês"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          <div className="mini-cal-grid">
            <span className="mini-cal-wd" aria-hidden="true" />
            {WEEKDAY_NAMES.map((w) => (
              <span key={w} className="mini-cal-wd">{w[0]}</span>
            ))}
            {miniMonthWeeks.map((week) => (
              <div key={week.weekNum + '-' + week.days[0].toISOString()} className="mini-cal-week-row">
                <span className="mini-cal-weeknum" title={`Semana ${week.weekNum}`}>
                  {week.weekNum}
                </span>
                {week.days.map((day) => {
                  const inMonth = day.getMonth() === anchorDate.getMonth();
                  const isSelected = isSameDay(day, anchorDate);
                  const isTodayCell = isSameDay(day, today);
                  const dayMs = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
                  const isInActiveWeek =
                    viewMode === 'week' && dayMs >= activeWeekStartMs && dayMs < activeWeekEndMs;
                  return (
                    <button
                      key={day.toISOString()}
                      type="button"
                      className={`mini-cal-day ${!inMonth ? 'is-outside' : ''} ${
                        isInActiveWeek ? 'is-in-week' : ''
                      } ${isSelected ? 'is-selected' : ''} ${isTodayCell ? 'is-today' : ''}`}
                      onClick={() => {
                        setAnchorDate(day);
                        setSidebarOpen(false);
                      }}
                    >
                      {day.getDate()}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <section aria-label="Contas Google">
          <div className="sidebar-section-header">
            <span className="sidebar-section-title">Contas Google</span>
            <button
              type="button"
              className="icon-btn"
              title="Adicionar conta Google"
              aria-label="Adicionar conta Google"
              onClick={() => void onConnectAccount()}
            >
              <UserPlus size={14} />
            </button>
          </div>

          <div className="cal-accounts-list">
            {accounts.map((acc) => {
              const expired = Date.now() > acc.expiresAt;
              return (
                <div key={acc.id} className="cal-account-block">
                  <div className="cal-account-header">
                    <button
                      type="button"
                      className="cal-account-collapse-btn"
                      onClick={() =>
                        setCollapsedAccounts((prev) => ({ ...prev, [acc.id]: !prev[acc.id] }))
                      }
                      aria-expanded={!collapsedAccounts[acc.id]}
                    >
                      <AvatarImg src={acc.picture} name={acc.name || acc.email} />
                      <div className="cal-account-meta">
                        <strong className="cal-account-email">{acc.email}</strong>
                      </div>
                      <ChevronDown
                        size={13}
                        className={`cal-account-chevron ${collapsedAccounts[acc.id] ? 'is-collapsed' : ''}`}
                      />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onRemoveAccount(acc.id)}
                      title="Sair desta conta"
                      aria-label={`Sair de ${acc.email}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  {expired && (
                    <button
                      type="button"
                      className="cal-reauth-link"
                      onClick={() => void onConnectAccount(acc.email)}
                    >
                      Sessão expirada • Reconectar
                    </button>
                  )}

                  {!collapsedAccounts[acc.id] && (
                  <div className="cal-list-checks">
                    {sortCalendarsAlphabetically(acc.calendars).map((cal) => {
                      const checked = acc.visibleCalendarIds.includes(cal.id);
                      const swatchColor = cal.backgroundColor || 'var(--notion-blue)';
                      return (
                        <button
                          key={cal.id}
                          type="button"
                          className={`cal-notion-row ${!checked ? 'is-hidden' : ''}`}
                          onClick={() => onToggleCalendarVisibility(acc.id, cal.id)}
                          title={checked ? `Ocultar ${cal.summary}` : `Mostrar ${cal.summary}`}
                        >
                          <span
                            className={`cal-notion-swatch ${cal.primary ? 'is-primary' : ''} ${
                              !checked ? 'is-unchecked' : ''
                            }`}
                            style={{ '--swatch-color': swatchColor } as React.CSSProperties}
                            aria-hidden="true"
                          />
                          <span className="cal-summary-text">{cal.summary}</span>
                          {cal.primary && <span className="cal-primary-badge">Padrão</span>}
                          <span className="cal-notion-eye" aria-hidden="true">
                            {checked ? <Eye size={13} /> : <EyeOff size={13} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </aside>

      <div className={`cal-main-split ${panelOpen ? 'has-inspector' : ''}`}>
        <div className="main-pane">
          <header className="topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="btn btn-sm sidebar-toggle-btn"
                style={{ height: '32px', minHeight: '32px', width: '32px', padding: 0, justifyContent: 'center' }}
                onClick={() => {
                  if (window.innerWidth <= 900) {
                    setSidebarOpen((v) => !v);
                  } else {
                    setSidebarCollapsed((v) => !v);
                  }
                }}
                title="Mostrar/ocultar barra lateral"
                aria-label="Mostrar/ocultar barra lateral"
              >
                <PanelLeft size={16} />
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setAnchorDate(new Date())}>
                Hoje
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => shiftPeriod(-1)}
                  aria-label="Período anterior"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => shiftPeriod(1)}
                  aria-label="Próximo período"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <h1 className="cal-header-title">
                <span>{headerTitle}</span>
                <span className="cal-header-week-pill">Sem {activeWeekNumber}</span>
              </h1>
            </div>

            <div className="topbar-right">
              <div className="cal-view-switch" role="group" aria-label="Modo de visualização">
                {(
                  [
                    { id: 'day', label: 'Dia' },
                    { id: 'week', label: 'Semana' },
                    { id: 'month', label: 'Mês' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`btn btn-sm ${viewMode === m.id ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setViewMode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {accounts.length > 0 && (
                <button
                  type="button"
                  className={`icon-btn cal-sync-btn ${loadingEvents ? 'is-syncing' : ''}`}
                  onClick={() => {
                    invalidateCalendarEventsCache();
                    onRefreshAccounts?.();
                    setRefreshNonce((n) => n + 1);
                  }}
                  title={loadingEvents ? 'Sincronizando em segundo plano...' : 'Sincronizar eventos'}
                  aria-label="Sincronizar eventos"
                >
                  <RefreshCw size={15} className={loadingEvents ? 'spin' : ''} />
                  {loadingEvents && <span className="cal-sync-text">Sincronizando</span>}
                </button>
              )}

              <button
                type="button"
                className={`icon-btn ${panelOpen ? 'is-active' : ''}`}
                onClick={() => setPanelOpen((v) => !v)}
                title="Alternar painel lateral (])"
                aria-label="Alternar painel lateral"
              >
                <PanelRight size={16} />
              </button>
            </div>
          </header>

          {/* WEEK or DAY VIEW — Unified scroll container so column borders ALWAYS align 100% */}
          {(viewMode === 'week' || viewMode === 'day') && (
            <div className="cal-time-scroll" ref={gridScrollRef}>
              {/* Sticky Header + All-day inside the SAME scroll container -> zero scrollbar shift! */}
              <div className="cal-sticky-header">
                <div
                  className="cal-days-header"
                  style={{ gridTemplateColumns: gridColsTemplate }}
                >
                  <div className="cal-tz-cell">GMT-3</div>
                  {visibleDays.map((day) => {
                    const isTod = isSameDay(day, today);
                    return (
                      <div
                        key={day.toISOString()}
                        className={`cal-day-head ${isTod ? 'is-today' : ''}`}
                      >
                        <span className="cal-day-wd">{WEEKDAY_NAMES[day.getDay()]}</span>
                        <span className="cal-day-num">{day.getDate()}</span>
                      </div>
                    );
                  })}
                </div>

                {(() => {
                  const allDayByDay = visibleDays.map((day) => {
                    const dayYmd = toYmd(day);
                    return displayEvents.filter((ev) => {
                      if (!ev.start.date || ev.start.dateTime) return false;
                      const s = ev.start.date;
                      const e = ev.end.date || s;
                      return dayYmd >= s && dayYmd < e;
                    });
                  });
                  const hasManyAllDay = allDayByDay.some((list) => list.length > 2);
                  const hasAnyAllDay = allDayByDay.some((list) => list.length > 0);
                  const isCollapsed = hasManyAllDay && !allDayExpanded;

                  return (
                    <div
                      className={`cal-allday-row ${isCollapsed ? 'is-collapsed' : ''}`}
                      style={{ gridTemplateColumns: gridColsTemplate }}
                    >
                      <div className="cal-allday-label">
                        {hasManyAllDay ? (
                          <button
                            type="button"
                            className="cal-allday-chevron-btn"
                            onClick={() => setAllDayExpanded((v) => !v)}
                            title={isCollapsed ? 'Expandir eventos de dia inteiro' : 'Recolher eventos de dia inteiro'}
                            aria-label={isCollapsed ? 'Expandir eventos de dia inteiro' : 'Recolher eventos de dia inteiro'}
                          >
                            {isCollapsed ? <ChevronsUpDown size={14} /> : <ChevronsDownUp size={14} />}
                          </button>
                        ) : (
                          <span>{hasAnyAllDay ? 'Dia todo' : ''}</span>
                        )}
                      </div>
                      {visibleDays.map((day, idx) => {
                        const dayAllDayEvents = allDayByDay[idx];
                        return (
                          <div key={day.toISOString()} className="cal-allday-cell">
                            {isCollapsed ? (
                              dayAllDayEvents.length > 0 ? (
                                <button
                                  type="button"
                                  className="cal-allday-count-btn"
                                  onClick={() => setAllDayExpanded(true)}
                                  title="Clique para expandir eventos do dia todo"
                                >
                                  {dayAllDayEvents.length}{' '}
                                  {dayAllDayEvents.length === 1 ? 'evento' : 'eventos'}
                                </button>
                              ) : null
                            ) : (
                              dayAllDayEvents.map((ev) => {
                                const itemColor = resolveEventColor(ev);
                                const blockedColors = getBlockedStripeColors(ev);
                                const isSelected = selectedEventId === ev.id;
                                return (
                                  <button
                                    key={ev.id}
                                    type="button"
                                    className={`cal-allday-chip ${isSelected ? 'is-selected' : ''}`}
                                    style={{
                                      borderColor: isSelected
                                        ? itemColor
                                        : `color-mix(in srgb, ${itemColor} 38%, transparent)`,
                                      borderLeftColor: itemColor,
                                      backgroundColor: isSelected
                                        ? itemColor
                                        : `color-mix(in srgb, ${itemColor} 24%, var(--bg-surface))`,
                                      ...(isSelected ? { color: '#fff' } : {}),
                                    }}
                                    onClick={() => selectEventForInspector(ev)}
                                  >
                                    {blockedColors.length > 0 && (
                                      <span className="cal-blocked-stripes" aria-hidden="true">
                                        {blockedColors.map((bc) => (
                                          <span key={bc} style={{ backgroundColor: bc }} />
                                        ))}
                                      </span>
                                    )}
                                    <span>{ev.summary}</span>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* 00h–23h Grid */}
              <div
                ref={timeGridRef}
                className={`cal-time-grid ${dragState?.hasMoved ? 'is-dragging' : ''}`}
                style={{
                  gridTemplateColumns: gridColsTemplate,
                  height: `${24 * HOUR_HEIGHT}px`,
                }}
              >
                <div className="cal-hours-col">
                  {HOURS.map((h) => (
                    <div key={h} className="cal-hour-cell" style={{ height: `${HOUR_HEIGHT}px` }}>
                      <span>{h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}</span>
                    </div>
                  ))}
                  {visibleDays.some((d) => isSameDay(d, today)) && (
                    <div
                      className="cal-now-time-pill"
                      style={{ top: `${nowTopPx}px` }}
                      aria-hidden="true"
                    >
                      {formatMinutesHm(today.getHours() * 60 + today.getMinutes())}
                    </div>
                  )}
                </div>

                {visibleDays.map((day, dayIdx) => {
                  const isTod = isSameDay(day, today);
                  const dayTimedEvents = displayEvents.filter((ev) => {
                    if (!ev.start.dateTime) return false;
                    // While actively dragging an event across days, render it in its live target day!
                    if (dragState?.hasMoved && dragState.event.id === ev.id) {
                      return dragState.currentDayIndex === dayIdx;
                    }
                    return isSameDay(new Date(ev.start.dateTime), day);
                  });

                  const layoutInput = dayTimedEvents.map((ev) => {
                    const isDragged = dragState?.hasMoved && dragState.event.id === ev.id;
                    if (isDragged && dragState) {
                      return {
                        id: ev.id,
                        startMinutes: dragState.currentStartMinutes,
                        endMinutes:
                          dragState.currentStartMinutes + dragState.currentDurationMinutes,
                      };
                    }
                    const s = new Date(ev.start.dateTime!);
                    const e = ev.end.dateTime
                      ? new Date(ev.end.dateTime)
                      : new Date(s.getTime() + 45 * 60_000);
                    const startMinutes = s.getHours() * 60 + s.getMinutes();
                    const dur = Math.max(
                      SNAP_MINUTES,
                      Math.round((e.getTime() - s.getTime()) / 60_000)
                    );
                    return { id: ev.id, startMinutes, endMinutes: startMinutes + dur };
                  });
                  const layoutMap = layoutOverlappingEvents(layoutInput);

                  const dayYmd = toYmd(day);
                  let ghostStartMins: number | null = null;
                  let ghostDurMins = 60;
                  let ghostIsPreview = false;

                  if (createDrag && createDrag.dayYmd === dayYmd && createDrag.hasDragged) {
                    ghostStartMins = Math.min(createDrag.anchorMinutes, createDrag.currentMinutes);
                    ghostDurMins = Math.max(20, Math.abs(createDrag.currentMinutes - createDrag.anchorMinutes));
                  } else if (
                    inspectorMode === 'create' &&
                    draftDateTimeLocal &&
                    draftDateTimeLocal.startsWith(dayYmd)
                  ) {
                    const [, tStr = '09:00'] = draftDateTimeLocal.split('T');
                    const [gh, gm] = tStr.split(':').map(Number);
                    ghostStartMins = (gh || 0) * 60 + (gm || 0);
                    ghostDurMins = draftDurationMinutes;
                  } else if (previewSlot && previewSlot.dayYmd === dayYmd) {
                    ghostStartMins = previewSlot.startMinutes;
                    ghostDurMins = previewSlot.durationMinutes;
                    ghostIsPreview = true;
                  }

                  return (
                    <div
                      key={day.toISOString()}
                      className="cal-day-col"
                      onPointerDown={(evt) => {
                        if (evt.button !== 0) return;
                        if ((evt.target as HTMLElement).closest('.cal-event-block, .cal-draft-block')) {
                          return;
                        }
                        const rect = evt.currentTarget.getBoundingClientRect();
                        const rawMins = ((evt.clientY - rect.top) / HOUR_HEIGHT) * 60;
                        const snapped = Math.max(0, Math.min(23 * 60 + 50, snapTo10Min(rawMins)));
                        setCreateDrag({
                          day,
                          dayYmd,
                          anchorMinutes: snapped,
                          currentMinutes: Math.min(24 * 60, snapped + 60),
                          originClientY: evt.clientY,
                          hasDragged: false,
                        });
                      }}
                      onClick={(evt) => {
                        if ((evt.target as HTMLElement).closest('.cal-event-block, .cal-draft-block')) {
                          return;
                        }
                        if (suppressNextColClickRef.current) {
                          suppressNextColClickRef.current = false;
                          return;
                        }
                        if (dragState?.hasMoved) return;
                        if (selectedEventId || inspectorMode !== 'idle') {
                          setSelectedEventId(null);
                          setEditingEvent(null);
                          setInspectorMode('idle');
                          setPreviewSlot(null);
                          return;
                        }
                        const rect = evt.currentTarget.getBoundingClientRect();
                        const clickMins = Math.max(
                          0,
                          Math.min(23 * 60 + 40, snapTo10Min(((evt.clientY - rect.top) / HOUR_HEIGHT) * 60))
                        );
                        setPreviewSlot({
                          dayYmd,
                          startMinutes: clickMins,
                          durationMinutes: 60,
                        });
                      }}
                      onDoubleClick={(evt) => {
                        if ((evt.target as HTMLElement).closest('.cal-event-block')) return;
                        const rect = evt.currentTarget.getBoundingClientRect();
                        const clickMins = ((evt.clientY - rect.top) / HOUR_HEIGHT) * 60;
                        openNewEventAtMinutes(day, clickMins, 60);
                      }}
                    >
                      {HOURS.map((h) => (
                        <div
                          key={h}
                          className="cal-hour-line-cell"
                          style={{ height: `${HOUR_HEIGHT}px` }}
                        />
                      ))}

                      {isTod && (
                        <div
                          className="schedule-now-line"
                          style={{ top: `${nowTopPx}px`, left: 0 }}
                          aria-hidden="true"
                        >
                          <span className="schedule-now-dot" />
                        </div>
                      )}

                      {ghostStartMins !== null && (
                        <div
                          className="cal-event-block cal-draft-block"
                          style={{
                            top: `${(ghostStartMins / 60) * HOUR_HEIGHT}px`,
                            height: `${Math.max(18, (ghostDurMins / 60) * HOUR_HEIGHT - 2)}px`,
                            left: '3px',
                            width: 'calc(100% - 6px)',
                            zIndex: 35,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (ghostIsPreview && previewSlot) {
                              openNewEventAtMinutes(
                                day,
                                previewSlot.startMinutes,
                                previewSlot.durationMinutes
                              );
                            }
                          }}
                        >
                          <span className="cal-event-title">(Sem título)</span>
                          {ghostDurMins >= 25 && (
                            <span className="cal-event-time">
                              {formatMinutesHm(ghostStartMins)} – {formatMinutesHm(ghostStartMins + ghostDurMins)}
                            </span>
                          )}
                        </div>
                      )}

                      {dayTimedEvents.map((ev) => {
                        const isDragged = dragState?.hasMoved && dragState.event.id === ev.id;
                        const s = new Date(ev.start.dateTime!);
                        const e = ev.end.dateTime
                          ? new Date(ev.end.dateTime)
                          : new Date(s.getTime() + 45 * 60_000);

                        const startMins =
                          isDragged && dragState
                            ? dragState.currentStartMinutes
                            : s.getHours() * 60 + s.getMinutes();
                        const durMins =
                          isDragged && dragState
                            ? dragState.currentDurationMinutes
                            : Math.max(
                                SNAP_MINUTES,
                                Math.round((e.getTime() - s.getTime()) / 60_000)
                              );

                        const topPx = (startMins / 60) * HOUR_HEIGHT;
                        // Clamp so blocks never overflow past 24:00 (end of the grid)
                        const visibleDur = Math.max(SNAP_MINUTES, Math.min(durMins, 24 * 60 - startMins));
                        const heightPx = Math.max(18, (visibleDur / 60) * HOUR_HEIGHT - 1);
                        const itemColor = resolveEventColor(ev);
                        const blockedColors = getBlockedStripeColors(ev);
                        const extraLeftPad = blockedColors.length > 0 ? 4 + blockedColors.length * 4 : 0;
                        const pos = layoutMap.get(ev.id) ?? {
                          leftPercent: 0,
                          widthPercent: 100,
                          zIndex: 2,
                        };
                        const isSelected = selectedEventId === ev.id || isDragged;
                        const startOnlyText = formatMinutesHm(startMins);
                        const fullRangeText = `${startOnlyText}–${formatMinutesHm(
                          startMins + durMins
                        )}`;

                        // Point 3: Small cards (<= 45 min) show ONLY name and start time!
                        const isSmallCard = durMins <= 45;

                        // RSVP / availability visual state (Notion Calendar style)
                        const selfAtt = ev.attendees?.find(
                          (a) => a.self || a.email?.toLowerCase() === ev.accountEmail.toLowerCase()
                        );
                        const rsvp = selfAtt?.responseStatus;
                        const availClass =
                          rsvp === 'declined'
                            ? 'is-declined'
                            : rsvp === 'tentative'
                              ? 'is-tentative'
                              : rsvp === 'needsAction'
                                ? 'is-pending'
                                : ev.transparency === 'transparent'
                                  ? 'is-free'
                                  : '';
                        const softBg = availClass !== '' && availClass !== 'is-declined';
                        const isPast = !isDragged && e.getTime() < today.getTime();

                        return (
                          <div
                            key={ev.id}
                            role="button"
                            tabIndex={0}
                            onPointerDown={(pEvt) => startCardDrag(pEvt, ev, dayIdx, 'move')}
                            onClick={(cEvt) => cEvt.stopPropagation()}
                            onKeyDown={(kEvt) => {
                              if (kEvt.key === 'Enter') {
                                kEvt.preventDefault();
                                selectEventForInspector(ev);
                              }
                            }}
                            className={`cal-timed-event ${isSelected ? 'is-selected' : ''} ${
                              isSmallCard ? 'is-small' : ''
                            } ${isPast ? 'is-past' : ''} ${availClass}`}
                            style={{
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              left: isDragged ? '2px' : `calc(${pos.leftPercent}% + 2px)`,
                              width: isDragged ? 'calc(100% - 4px)' : `calc(${pos.widthPercent}% - 4px)`,
                              zIndex: isDragged ? 60 : isSelected ? 40 : pos.zIndex,
                              '--event-accent': itemColor,
                              ...(extraLeftPad ? { paddingInlineStart: `${extraLeftPad + 8}px` } : {}),
                              borderColor: isSelected
                                ? itemColor
                                : `color-mix(in srgb, ${itemColor} 25%, transparent)`,
                              backgroundColor: isSelected
                                ? itemColor
                                : softBg
                                  ? `color-mix(in srgb, ${itemColor} 9%, var(--bg-surface))`
                                  : `color-mix(in srgb, ${itemColor} 22%, var(--bg-surface))`,
                              ...(softBg && !isSelected ? { borderStyle: 'dashed' } : {}),
                            } as React.CSSProperties}
                          >
                            {blockedColors.length > 0 && (
                              <span
                                className="cal-card-blocked-bars"
                                title={`Bloqueando ${ev.blockedShadows.length} calendário(s)`}
                                aria-hidden="true"
                              >
                                {blockedColors.map((bc) => (
                                  <span key={bc} style={{ backgroundColor: bc }} />
                                ))}
                              </span>
                            )}
                            {isSmallCard ? (
                              <div className="cal-small-row">
                                <span className="cal-timed-title">{ev.summary || '(Sem título)'}</span>
                                <span className="cal-timed-time">{startOnlyText}</span>
                              </div>
                            ) : (
                              <>
                                <div className="cal-timed-head">
                                  <span className="cal-timed-title">{ev.summary || '(Sem título)'}</span>
                                </div>
                                <span className="cal-timed-time">{fullRangeText}</span>
                              </>
                            )}

                            {/* Bottom 10-min resize handle */}
                            <div
                              className="cal-resize-handle"
                              onPointerDown={(pEvt) => startCardDrag(pEvt, ev, dayIdx, 'resize')}
                              title="Arraste para ajustar a duração (10 em 10 min)"
                            />
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === 'month' && (
            <div className="cal-month-wrap">
              <div className="cal-month-wd-row">
                {WEEKDAY_NAMES.map((w) => (
                  <div key={w} className="cal-month-wd">{w}</div>
                ))}
              </div>
              <div className="cal-month-grid">
                {visibleDays.map((day) => {
                  const inMonth = day.getMonth() === anchorDate.getMonth();
                  const isTod = isSameDay(day, today);
                  const dayYmd = toYmd(day);

                  const dayEvents = displayEvents.filter((ev) => {
                    if (ev.start.dateTime) {
                      return isSameDay(new Date(ev.start.dateTime), day);
                    }
                    if (ev.start.date) {
                      const e = ev.end.date || ev.start.date;
                      return dayYmd >= ev.start.date && dayYmd < e;
                    }
                    return false;
                  });

                  return (
                    <div
                      key={day.toISOString()}
                      className={`cal-month-cell ${!inMonth ? 'is-outside' : ''} ${
                        isTod ? 'is-today' : ''
                      }`}
                      onDoubleClick={() => openNewEventAtMinutes(day, 9 * 60)}
                    >
                      <div className="cal-month-cell-top">
                        <span className="cal-month-day-num">{day.getDate()}</span>
                        <button
                          type="button"
                          className="icon-btn cal-month-add-btn"
                          aria-label={`Novo evento em ${dayYmd}`}
                          onClick={() => openNewEventAtMinutes(day, 9 * 60)}
                        >
                          <Plus size={12} />
                        </button>
                      </div>

                      <div className="cal-month-items">
                        {dayEvents.slice(0, 4).map((ev) => {
                          const itemColor = resolveEventColor(ev);
                          const startStr = ev.start.dateTime
                            ? new Date(ev.start.dateTime).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '';
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              className="cal-allday-chip"
                              style={{
                                borderColor: `color-mix(in srgb, ${itemColor} 38%, transparent)`,
                                borderLeftColor: itemColor,
                                backgroundColor: `color-mix(in srgb, ${itemColor} 22%, var(--bg-surface))`,
                              }}
                              onClick={() => selectEventForInspector(ev)}
                            >
                              {startStr ? `${startStr} ` : ''}{ev.summary}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {panelOpen && (
          <EventInspectorPanel
            mode={inspectorMode}
            accounts={accounts}
            todayEvents={todayEvents}
            searchableEvents={displayEvents}
            editingEvent={editingEvent}
            draftDateTimeLocal={draftDateTimeLocal}
            draftDurationMinutes={draftDurationMinutes}
            onStartNewEvent={() => openNewEventAtMinutes(anchorDate, 9 * 60)}
            onSelectEvent={selectEventForInspector}
            onClearSelection={() => {
              setSelectedEventId(null);
              setEditingEvent(null);
              setInspectorMode('idle');
            }}
            onCollapsePanel={() => setPanelOpen(false)}
            eventAlarmOffset={
              editingEvent && getEventAlarmOffset
                ? getEventAlarmOffset(editingEvent.id)
                : null
            }
            onChangeEventAlarm={onChangeEventAlarm}
            onSaveEvent={handleSaveAndRefresh}
            onDeleteEvent={handleDeleteAndRefresh}
          />
        )}
      </div>
    </div>
  );
}
