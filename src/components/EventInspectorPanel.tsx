import { useEffect, useMemo, useRef, useState } from 'react';
import { safeExternalUrl } from '../lib/safeUrl';
import {
  AlarmClock,
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Globe,
  MapPin,
  MoreHorizontal,
  PanelRight,
  Plus,
  Repeat,
  Search,
  ShieldAlert,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react';
import {
  GOOGLE_EVENT_COLOR_MAP,
  fetchMasterRecurrence,
  formatRruleLabel,
  getValidGoogleAccessToken,
  resolveEventColor,
  type CalendarEventPayload,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from '../lib/googleCalendar';
import {
  sortCalendarsAlphabetically,
  type DisplayCalendarEvent,
} from '../lib/calendarBlocking';

export type InspectorMode = 'idle' | 'create' | 'edit';

interface EventInspectorPanelProps {
  mode: InspectorMode;
  variant?: 'sidebar' | 'popover';
  accounts: GoogleAccountConnection[];
  todayEvents: DisplayCalendarEvent[];
  searchableEvents?: DisplayCalendarEvent[];
  editingEvent: DisplayCalendarEvent | null;
  draftDateTimeLocal?: string;
  draftDurationMinutes?: number;
  onStartNewEvent: () => void;
  onSelectEvent: (ev: DisplayCalendarEvent) => void;
  onClearSelection: () => void;
  onCollapsePanel: () => void;
  onOpenInCalendar?: (ev: DisplayCalendarEvent) => void;
  onHeaderPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  eventAlarmOffset?: number | null;
  onChangeEventAlarm?: (event: DisplayCalendarEvent, offsetMinutes: number | null) => void;
  onSaveEvent: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    sourceAccountId?: string;
    sourceCalendarId?: string;
    targetEventIdForRecurrence?: string;
    payload: CalendarEventPayload;
  }) => Promise<void | { hangoutLink?: string }>;
  onDeleteEvent: (event: GoogleCalendarEventItem) => Promise<void>;
}

const BASE_RECURRENCE_OPTIONS = [
  { value: '', label: 'Não se repete' },
  { value: 'RRULE:FREQ=DAILY', label: 'Todos os dias' },
  { value: 'RRULE:FREQ=WEEKLY', label: 'Toda semana' },
  { value: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', label: 'Dias úteis (Seg–Sex)' },
  { value: 'RRULE:FREQ=MONTHLY', label: 'Todo mês' },
  { value: 'RRULE:FREQ=YEARLY', label: 'Todo ano' },
];

const REMINDER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'default', label: 'Padrão do calendário' },
  { value: '0', label: 'Na hora do evento' },
  { value: '10', label: '10 min antes' },
  { value: '30', label: '30 min antes' },
  { value: '60', label: '1 hora antes' },
  { value: '1440', label: '1 dia antes' },
];

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalTimeStr(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDurationLabel(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string
): string {
  const s = new Date(`${startDate}T${startTime || '00:00'}`);
  const e = new Date(`${endDate || startDate}T${endTime || '00:00'}`);
  const mins = Math.round((e.getTime() - s.getTime()) / 60_000);
  if (!Number.isFinite(mins) || mins <= 0) return '';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}

export function EventInspectorPanel({
  mode,
  variant = 'sidebar',
  accounts,
  todayEvents,
  searchableEvents,
  editingEvent,
  draftDateTimeLocal,
  draftDurationMinutes = 60,
  onStartNewEvent,
  onSelectEvent,
  onClearSelection,
  onCollapsePanel,
  onOpenInCalendar,
  onHeaderPointerDown,
  eventAlarmOffset = null,
  onChangeEventAlarm,
  onSaveEvent,
  onDeleteEvent,
}: EventInspectorPanelProps) {
  const groupedWritableCalendars = useMemo(() => {
    return accounts
      .map((acc) => ({
        accountId: acc.id,
        accountEmail: acc.email,
        accessToken: acc.accessToken,
        calendars: sortCalendarsAlphabetically(
          acc.calendars.filter(
            (cal) => cal.accessRole === 'owner' || cal.accessRole === 'writer' || cal.primary
          )
        ),
      }))
      .filter((g) => g.calendars.length > 0);
  }, [accounts]);

  const writableTargets = useMemo(() => {
    return groupedWritableCalendars.flatMap((g) =>
      g.calendars.map((cal) => ({
        accountId: g.accountId,
        accountEmail: g.accountEmail,
        calendarId: cal.id,
        calendarSummary: cal.summary,
        color: cal.backgroundColor,
        primary: cal.primary,
      }))
    );
  }, [groupedWritableCalendars]);

  const [summary, setSummary] = useState('');
  const [targetKey, setTargetKey] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [recurrenceRule, setRecurrenceRule] = useState('');
  const [loadedMasterRule, setLoadedMasterRule] = useState('');
  const [idleSearchQuery, setIdleSearchQuery] = useState('');
  const [attendees, setAttendees] = useState<string[]>([]);
  const [newAttendee, setNewAttendee] = useState('');
  const [addGoogleMeet, setAddGoogleMeet] = useState(false);
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [transparency, setTransparency] = useState<'opaque' | 'transparent'>('opaque');
  const [visibility, setVisibility] = useState<'default' | 'public' | 'private'>('default');
  const [reminderValue, setReminderValue] = useState<string>('default');
  const [colorId, setColorId] = useState<string>('');

  // Popover for Calendar + Event Color (Screenshot 3 style)
  const [calMenuOpen, setCalMenuOpen] = useState(false);
  const calMenuRef = useRef<HTMLDivElement>(null);

  // Calendar Blocking (Busy block on another calendar)
  const [blockTargetKey, setBlockTargetKey] = useState('');
  const [blockingBusy, setBlockingBusy] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const inspectorAsideRef = useRef<HTMLElement>(null);
  const loadedSnapshotRef = useRef<string | null>(null);
  const saveCurrentEventRef = useRef<() => Promise<void>>(async () => {});

  const timeZoneLabel = useMemo(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
    return tz.replace(/_/g, ' ');
  }, []);

  // Close calendar popover or more menu on outside click
  useEffect(() => {
    if (!calMenuOpen && !moreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (calMenuOpen && calMenuRef.current && !calMenuRef.current.contains(e.target as Node)) {
        setCalMenuOpen(false);
      }
      if (moreMenuOpen && moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [calMenuOpen, moreMenuOpen]);

  useEffect(() => {
    setConfirmDelete(false);
    setNewAttendee('');
    setAddGoogleMeet(false);
    setCalMenuOpen(false);

    if (mode === 'edit' && editingEvent) {
      setSummary(editingEvent.summary || '');
      const currentKey = `${editingEvent.accountId}:::${editingEvent.calendarId}`;
      setTargetKey(currentKey);

      const altTarget = writableTargets.find(
        (t) => `${t.accountId}:::${t.calendarId}` !== currentKey
      );
      setBlockTargetKey(altTarget ? `${altTarget.accountId}:::${altTarget.calendarId}` : '');

      const isAllDay = Boolean(editingEvent.start.date && !editingEvent.start.dateTime);
      setAllDay(isAllDay);
      if (isAllDay) {
        setStartDate(editingEvent.start.date || toLocalDateStr(new Date()));
        const eDate = editingEvent.end.date
          ? new Date(`${editingEvent.end.date}T00:00:00`)
          : new Date();
        eDate.setDate(eDate.getDate() - 1);
        setEndDate(toLocalDateStr(eDate));
        setStartTime('09:00');
        setEndTime('10:00');
      } else {
        const s = editingEvent.start.dateTime ? new Date(editingEvent.start.dateTime) : new Date();
        const e = editingEvent.end.dateTime
          ? new Date(editingEvent.end.dateTime)
          : new Date(s.getTime() + 60 * 60_000);
        setStartDate(toLocalDateStr(s));
        setEndDate(toLocalDateStr(e));
        setStartTime(toLocalTimeStr(s));
        setEndTime(toLocalTimeStr(e));
      }

      const directRule = editingEvent.recurrence?.find((r) => r.toUpperCase().startsWith('RRULE:')) ?? '';
      setRecurrenceRule(directRule);
      setLoadedMasterRule(directRule);

      // Fetch master recurrence rule if this is an expanded instance of a recurring series!
      if (!directRule && editingEvent.recurringEventId) {
        const acc = accounts.find((a) => a.id === editingEvent.accountId);
        if (acc) {
          let cancelled = false;
          void getValidGoogleAccessToken(acc)
            .then((token) =>
              fetchMasterRecurrence(
                token,
                editingEvent.calendarId,
                editingEvent.recurringEventId!
              )
            )
            .then((rules) => {
            if (cancelled) return;
            const rrule = rules.find((r) => r.toUpperCase().startsWith('RRULE:')) ?? '';
            if (rrule) {
              setRecurrenceRule(rrule);
              setLoadedMasterRule(rrule);
            }
          });
          return () => {
            cancelled = true;
          };
        }
      }

      setAttendees((editingEvent.attendees ?? []).map((a) => a.email));
      setLocation(editingEvent.location || '');
      setDescription(editingEvent.description || '');
      setTransparency(editingEvent.transparency ?? 'opaque');
      setVisibility(editingEvent.visibility ?? 'default');
      setColorId(editingEvent.colorId ?? '');
      if (editingEvent.reminders && !editingEvent.reminders.useDefault) {
        const firstMin = editingEvent.reminders.overrides?.[0]?.minutes;
        setReminderValue(firstMin !== undefined ? String(firstMin) : 'default');
      } else {
        setReminderValue('default');
      }
    } else if (mode === 'create') {
      setSummary('');
      const first = writableTargets[0];
      const firstKey = first ? `${first.accountId}:::${first.calendarId}` : '';
      setTargetKey(firstKey);
      const second = writableTargets.find((t) => `${t.accountId}:::${t.calendarId}` !== firstKey);
      setBlockTargetKey(second ? `${second.accountId}:::${second.calendarId}` : '');

      setAllDay(false);
      const s = draftDateTimeLocal ? new Date(draftDateTimeLocal) : new Date();
      if (!draftDateTimeLocal) {
        s.setMinutes(0, 0, 0);
        s.setHours(s.getHours() + 1);
      }
      const e = new Date(s.getTime() + (draftDurationMinutes || 60) * 60_000);
      setStartDate(toLocalDateStr(s));
      setEndDate(toLocalDateStr(e));
      setStartTime(toLocalTimeStr(s));
      setEndTime(toLocalTimeStr(e));
      setRecurrenceRule('');
      setLoadedMasterRule('');
      setAttendees([]);
      setLocation('');
      setDescription('');
      setTransparency('opaque');
      setVisibility('default');
      setReminderValue('default');
      setColorId('');
    }
  }, [mode, editingEvent, draftDateTimeLocal, draftDurationMinutes, writableTargets, accounts]);

  // Also sync non-recurrence fields when editingEvent changes (even if recurrence async effect returned cleanup)
  useEffect(() => {
    if (mode !== 'edit' || !editingEvent) return;
    setAttendees((editingEvent.attendees ?? []).map((a) => a.email));
    setLocation(editingEvent.location || '');
    setDescription(editingEvent.description || '');
    setTransparency(editingEvent.transparency ?? 'opaque');
    setVisibility(editingEvent.visibility ?? 'default');
    setColorId(editingEvent.colorId ?? '');
    if (editingEvent.reminders && !editingEvent.reminders.useDefault) {
      const firstMin = editingEvent.reminders.overrides?.[0]?.minutes;
      setReminderValue(firstMin !== undefined ? String(firstMin) : 'default');
    } else {
      setReminderValue('default');
    }
  }, [mode, editingEvent]);

  const recurrenceOptions = useMemo(() => {
    const exists = BASE_RECURRENCE_OPTIONS.some((o) => o.value === recurrenceRule);
    if (exists || !recurrenceRule) return BASE_RECURRENCE_OPTIONS;
    return [
      ...BASE_RECURRENCE_OPTIONS,
      { value: recurrenceRule, label: formatRruleLabel(recurrenceRule) },
    ];
  }, [recurrenceRule]);

  const [selectedAccountId, selectedCalendarId] = targetKey.split(':::');

  const currentTarget = useMemo(() => {
    const acc = accounts.find((a) => a.id === selectedAccountId);
    const cal = acc?.calendars.find((c) => c.id === selectedCalendarId);
    const resolvedColor = colorId
      ? GOOGLE_EVENT_COLOR_MAP[colorId]
      : cal?.backgroundColor || (editingEvent ? resolveEventColor(editingEvent) : '#2383e2');
    return {
      accountId: selectedAccountId || '',
      email: acc?.email || editingEvent?.accountEmail || '',
      calendarName: cal?.summary || 'Selecionar calendário',
      color: resolvedColor,
    };
  }, [selectedAccountId, selectedCalendarId, accounts, editingEvent, colorId]);

  const handleChangeCreatorAccount = (newAccountId: string) => {
    const group = groupedWritableCalendars.find((g) => g.accountId === newAccountId);
    if (!group || group.calendars.length === 0) return;
    const preferred = group.calendars.find((c) => c.primary) ?? group.calendars[0];
    setTargetKey(`${newAccountId}:::${preferred.id}`);
  };

  const handleAddAttendee = () => {
    const email = newAttendee.trim();
    if (!email || !email.includes('@')) return;
    if (!attendees.some((a) => a.toLowerCase() === email.toLowerCase())) {
      setAttendees((prev) => [...prev, email]);
    }
    setNewAttendee('');
  };

  const handleStartTimeChange = (nextTime: string) => {
    if (!nextTime) {
      setStartTime(nextTime);
      return;
    }
    const prevS = new Date(`${startDate}T${startTime || '00:00'}`).getTime();
    const prevE = new Date(`${endDate || startDate}T${endTime || '00:00'}`).getTime();
    const nextS = new Date(`${startDate}T${nextTime}`).getTime();
    const durMs = prevE - prevS;
    setStartTime(nextTime);
    if (Number.isFinite(durMs) && durMs > 0 && Number.isFinite(nextS)) {
      const nextEnd = new Date(nextS + durMs);
      setEndDate(toLocalDateStr(nextEnd));
      setEndTime(toLocalTimeStr(nextEnd));
    }
  };

  const handleStartDateChange = (nextDate: string) => {
    if (!nextDate) {
      setStartDate(nextDate);
      return;
    }
    if (allDay) {
      const prevS = new Date(`${startDate}T00:00:00`).getTime();
      const prevE = new Date(`${endDate || startDate}T00:00:00`).getTime();
      const nextS = new Date(`${nextDate}T00:00:00`).getTime();
      const diffMs = prevE - prevS;
      setStartDate(nextDate);
      if (Number.isFinite(diffMs) && diffMs >= 0 && Number.isFinite(nextS)) {
        setEndDate(toLocalDateStr(new Date(nextS + diffMs)));
      }
      return;
    }
    const prevS = new Date(`${startDate}T${startTime || '00:00'}`).getTime();
    const prevE = new Date(`${endDate || startDate}T${endTime || '00:00'}`).getTime();
    const nextS = new Date(`${nextDate}T${startTime || '00:00'}`).getTime();
    const durMs = prevE - prevS;
    setStartDate(nextDate);
    if (Number.isFinite(durMs) && durMs > 0 && Number.isFinite(nextS)) {
      const nextEnd = new Date(nextS + durMs);
      setEndDate(toLocalDateStr(nextEnd));
      setEndTime(toLocalTimeStr(nextEnd));
    } else if (!endDate || endDate < nextDate) {
      setEndDate(nextDate);
    }
  };

  const buildCurrentPayload = (includeRecurrence: boolean): CalendarEventPayload => ({
    summary: summary.trim(),
    location: location.trim() || undefined,
    description: description.trim() || undefined,
    allDay,
    startLocal: allDay ? startDate : `${startDate}T${startTime}`,
    endLocal: allDay ? endDate || startDate : `${endDate || startDate}T${endTime}`,
    ...(includeRecurrence ? { recurrenceRule } : {}),
    // Preserve existing RSVP statuses when saving attendees
    attendeesOverride: attendees.map(
      (email) =>
        editingEvent?.attendees?.find((a) => a.email.toLowerCase() === email.toLowerCase()) ?? { email }
    ),
    addGoogleMeet: addGoogleMeet && !editingEvent?.hangoutLink,
    transparency,
    visibility,
    reminderMinutes: reminderValue === 'default' ? 'default' : Number(reminderValue),
    colorId,
  });

  const getEditSnapshot = () =>
    JSON.stringify({
      targetKey,
      summary: summary.trim(),
      location: location.trim(),
      description: description.trim(),
      allDay,
      startDate,
      startTime,
      endDate,
      endTime,
      recurrenceRule,
      attendees,
      addGoogleMeet,
      transparency,
      visibility,
      reminderValue,
      colorId,
    });

  useEffect(() => {
    if (mode === 'edit' && editingEvent) {
      // Capture initial snapshot after state settles on event selection
      const id = window.setTimeout(() => {
        loadedSnapshotRef.current = getEditSnapshot();
      }, 0);
      return () => window.clearTimeout(id);
    }
    loadedSnapshotRef.current = null;
  }, [mode, editingEvent?.id]);

  const saveCurrentEvent = async () => {
    if (!summary.trim() || !targetKey || submitting) return;
    const [accountId, calendarId] = targetKey.split(':::');
    if (!accountId || !calendarId) return;

    const recurrenceChanged = recurrenceRule !== loadedMasterRule;
    const isExpandedInstance = Boolean(
      mode === 'edit' && editingEvent?.recurringEventId && !editingEvent?.recurrence
    );
    const includeRecurrence = mode === 'create' || !isExpandedInstance || recurrenceChanged;
    const targetEventIdForRecurrence =
      isExpandedInstance && recurrenceChanged
        ? editingEvent?.recurringEventId
        : undefined;

    setSubmitting(true);
    try {
      const nextPayload = buildCurrentPayload(includeRecurrence);
      await onSaveEvent({
        accountId,
        calendarId,
        eventId: mode === 'edit' ? editingEvent?.id : undefined,
        sourceAccountId: mode === 'edit' ? editingEvent?.accountId : undefined,
        sourceCalendarId: mode === 'edit' ? editingEvent?.calendarId : undefined,
        targetEventIdForRecurrence,
        payload: nextPayload,
      });

      if (mode === 'edit' && editingEvent?.blockedShadows?.length) {
        await Promise.all(
          editingEvent.blockedShadows.map((shadow) =>
            onSaveEvent({
              accountId: shadow.accountId,
              calendarId: shadow.calendarId,
              eventId: shadow.id,
              payload: {
                summary: shadow.summary || 'Busy',
                description: shadow.description,
                location: shadow.location,
                allDay: nextPayload.allDay,
                startLocal: nextPayload.startLocal,
                endLocal: nextPayload.endLocal,
                transparency: shadow.transparency ?? 'opaque',
                visibility: shadow.visibility ?? 'private',
                colorId: shadow.colorId ?? '8',
                blockedFromEventId: editingEvent.id,
              },
            }).catch(() => undefined)
          )
        );
      }

      if (mode === 'edit') {
        loadedSnapshotRef.current = getEditSnapshot();
      } else if (mode === 'create') {
        onClearSelection();
      }
    } finally {
      setSubmitting(false);
    }
  };

  saveCurrentEventRef.current = saveCurrentEvent;

  // Auto-save edits when clicking outside the inspector sidebar
  useEffect(() => {
    if (mode !== 'edit' || !editingEvent) return;
    const onOutsideMouseDown = (e: MouseEvent) => {
      const aside = inspectorAsideRef.current;
      if (!aside || aside.contains(e.target as Node)) return;
      if (!loadedSnapshotRef.current) return;
      const currentSnap = getEditSnapshot();
      if (currentSnap !== loadedSnapshotRef.current && summary.trim()) {
        loadedSnapshotRef.current = currentSnap;
        void saveCurrentEventRef.current();
      }
    };
    document.addEventListener('mousedown', onOutsideMouseDown);
    return () => document.removeEventListener('mousedown', onOutsideMouseDown);
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCurrentEvent();
  };

  const handleCreateBusyBlock = async () => {
    if (!blockTargetKey) return;
    const [bAccId, bCalId] = blockTargetKey.split(':::');
    if (!bAccId || !bCalId) return;

    setBlockingBusy(true);
    try {
      await onSaveEvent({
        accountId: bAccId,
        calendarId: bCalId,
        payload: {
          summary: 'Busy',
          description: summary.trim()
            ? `Horário bloqueado automaticamente pelo Impluvium (${summary.trim()})`
            : 'Horário bloqueado pelo Impluvium',
          allDay,
          startLocal: allDay ? startDate : `${startDate}T${startTime}`,
          endLocal: allDay ? endDate || startDate : `${endDate || startDate}T${endTime}`,
          transparency: 'opaque',
          visibility: 'private',
          colorId: '8', // Graphite (classic Notion Calendar Busy gray!)
          blockedFromEventId: editingEvent?.id,
        },
      });
    } finally {
      setBlockingBusy(false);
    }
  };

  const handleDuplicate = async () => {
    if (!editingEvent || !targetKey) return;
    const [accountId, calendarId] = targetKey.split(':::');
    if (!accountId || !calendarId) return;

    setSubmitting(true);
    try {
      await onSaveEvent({
        accountId,
        calendarId,
        payload: {
          ...buildCurrentPayload(false),
          summary: `${summary.trim()} (cópia)`,
        },
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingEvent) return;
    setSubmitting(true);
    try {
      await onDeleteEvent(editingEvent);
      onClearSelection();
    } finally {
      setSubmitting(false);
    }
  };

  const idleSearchResults = useMemo(() => {
    const q = idleSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const pool = searchableEvents ?? todayEvents;
    return pool
      .filter((ev) => {
        const hay = `${ev.summary || ''} ${ev.location || ''} ${ev.description || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 8);
  }, [idleSearchQuery, searchableEvents, todayEvents]);

  if (mode === 'idle') {
    const todayFormatted = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    }).format(new Date());

    return (
      <aside className="cal-inspector" aria-label="Resumo e atalhos do Calendário">
        <div className="cal-inspector-topbar">
          <span className="cal-inspector-kind" style={{ textTransform: 'capitalize' }}>
            {todayFormatted}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
            <button
              type="button"
              className="icon-btn"
              onClick={onStartNewEvent}
              title="Novo evento (C)"
              aria-label="Novo evento"
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onCollapsePanel}
              title="Recolher painel (])"
              aria-label="Recolher painel"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="cal-inspector-scroll">
          <div className="cal-inspector-block">
            <div className="cal-search-box">
              <Search size={14} className="cal-search-icon" aria-hidden="true" />
              <input
                id="calendar-event-search"
                name="calendar-event-search"
                type="text"
                aria-label="Buscar eventos"
                className="cal-search-input"
                placeholder="Buscar eventos..."
                value={idleSearchQuery}
                onChange={(e) => setIdleSearchQuery(e.target.value)}
              />
              {idleSearchQuery && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: '20px', height: '20px' }}
                  onClick={() => setIdleSearchQuery('')}
                  aria-label="Limpar busca"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            {idleSearchQuery.trim() !== '' && (
              <div className="cal-today-list" style={{ marginTop: '0.45rem' }}>
                {idleSearchResults.length === 0 ? (
                  <p className="hint-text" style={{ margin: '0.2rem 0' }}>
                    Nenhum evento encontrado.
                  </p>
                ) : (
                  idleSearchResults.map((ev) => {
                    const color = resolveEventColor(ev);
                    const dateLabel = ev.start.dateTime
                      ? new Date(ev.start.dateTime).toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                        })
                      : ev.start.date?.slice(5).split('-').reverse().join('/') || '';
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        className="cal-today-item"
                        onClick={() => onSelectEvent(ev)}
                      >
                        <span className="cal-color-square" style={{ backgroundColor: color }} />
                        <span className="cal-today-title">{ev.summary || '(Sem título)'}</span>
                        <span className="cal-today-time">{dateLabel}</span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="cal-inspector-block">
            <span className="sidebar-section-title">Agenda de hoje ({todayEvents.length})</span>
            {todayEvents.length === 0 ? (
              <p className="hint-text" style={{ margin: '0.25rem 0' }}>
                Nenhum evento hoje. Clique em qualquer horário na grade ou pressione <kbd className="kbd-hint">C</kbd>.
              </p>
            ) : (
              <div className="cal-today-list">
                {todayEvents.map((ev) => {
                  const color = resolveEventColor(ev);
                  const timeStr = ev.start.dateTime
                    ? new Date(ev.start.dateTime).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Dia todo';
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      className="cal-today-item"
                      onClick={() => onSelectEvent(ev)}
                    >
                      <span className="cal-color-square" style={{ backgroundColor: color }} />
                      <span className="cal-today-title">{ev.summary || '(Sem título)'}</span>
                      <span className="cal-today-time">{timeStr}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="cal-inspector-block">
            <span className="sidebar-section-title">Atalhos (Notion Calendar)</span>
            <div className="cal-shortcuts-grid">
              <span>Ir para hoje</span><kbd className="kbd-hint">T</kbd>
              <span>Visão Dia / Semana / Mês</span>
              <span>
                <kbd className="kbd-hint">D</kbd> <kbd className="kbd-hint">W</kbd> <kbd className="kbd-hint">M</kbd>
              </span>
              <span>Novo evento</span><kbd className="kbd-hint">C</kbd>
              <span>Navegar período</span>
              <span>
                <kbd className="kbd-hint">←</kbd> <kbd className="kbd-hint">→</kbd>
              </span>
              <span>Alternar painel</span><kbd className="kbd-hint">]</kbd>
            </div>
            <p className="hint-text" style={{ margin: '0.35rem 0 0' }}>
              Arraste qualquer card livremente (de 10 em 10 min) ou puxe a borda inferior para redimensionar.
            </p>
          </div>
        </div>
      </aside>
    );
  }

  const selfAttendee =
    mode === 'edit' && editingEvent
      ? editingEvent.attendees?.find(
          (a) => a.self || a.email.toLowerCase() === editingEvent.accountEmail.toLowerCase()
        )
      : undefined;

  const handleRsvp = async (status: 'accepted' | 'tentative' | 'declined') => {
    if (!editingEvent || !selfAttendee) return;
    const updated = (editingEvent.attendees ?? []).map((a) =>
      a.email === selfAttendee.email ? { ...a, responseStatus: status } : a
    );
    setSubmitting(true);
    try {
      await onSaveEvent({
        accountId: editingEvent.accountId,
        calendarId: editingEvent.calendarId,
        eventId: editingEvent.id,
        payload: { ...buildCurrentPayload(false), attendeesOverride: updated },
      });
    } finally {
      setSubmitting(false);
    }
  };

  const durationText = !allDay
    ? formatDurationLabel(startDate, startTime, endDate, endTime)
    : '';

  const blockTargets = writableTargets.filter(
    (t) => `${t.accountId}:::${t.calendarId}` !== targetKey
  );

  return (
    <aside
      ref={inspectorAsideRef}
      className={`cal-inspector${variant === 'popover' ? ' is-popover' : ''}`}
      aria-label="Editor lateral de evento"
    >
      <form className="cal-inspector-form" onSubmit={handleSubmit}>
        <div
          className="cal-inspector-topbar"
          onPointerDown={onHeaderPointerDown}
          style={variant === 'popover' ? { cursor: 'grab' } : undefined}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span className="cal-inspector-kind">
              {mode === 'edit' ? 'Evento' : 'Novo evento'}
            </span>
            {submitting && mode === 'edit' && (
              <span className="hint-text" style={{ fontSize: '0.72rem' }}>
                Salvando...
              </span>
            )}
            {mode === 'create' && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: '0.72rem', padding: '0.12rem 0.45rem' }}
                onClick={() => {
                  setSummary('Busy');
                  setTransparency('opaque');
                  setVisibility('private');
                  setColorId('8');
                }}
                title="Preencher como bloqueio de horário Busy"
              >
                + Bloqueio Busy
              </button>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
            {mode === 'edit' && editingEvent && (
              <div ref={moreMenuRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  title="Mais opções"
                  aria-label="Mais opções"
                  aria-expanded={moreMenuOpen}
                >
                  <MoreHorizontal size={16} />
                </button>
                {moreMenuOpen && (
                  <div className="cal-more-menu" role="menu">
                    {safeExternalUrl(editingEvent.htmlLink) && (
                      <a
                        href={safeExternalUrl(editingEvent.htmlLink)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cal-more-item"
                        role="menuitem"
                        onClick={() => setMoreMenuOpen(false)}
                      >
                        <ExternalLink size={13} />
                        <span>Abrir no Google Calendar</span>
                      </a>
                    )}
                    <button
                      type="button"
                      className="cal-more-item"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void handleDuplicate();
                      }}
                      disabled={submitting}
                    >
                      <Copy size={13} />
                      <span>Duplicar evento</span>
                    </button>
                    <button
                      type="button"
                      className="cal-more-item is-danger"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setConfirmDelete(true);
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Excluir evento</span>
                    </button>
                  </div>
                )}
              </div>
            )}
            {variant === 'popover' && onOpenInCalendar && editingEvent && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  onClearSelection();
                  onOpenInCalendar(editingEvent);
                }}
                title="Abrir no Calendário"
                aria-label="Abrir no Calendário"
              >
                <PanelRight size={15} />
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={onClearSelection}
              title="Fechar edição (Esc)"
              aria-label="Fechar edição"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="cal-inspector-scroll">
          {/* Title */}
          <div className="cal-inspector-block">
            <input
              type="text"
              aria-label="Título do evento"
              className="cal-inspector-title-input"
              placeholder="Título do evento..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              required
              autoFocus={mode === 'create'}
            />
          </div>

          {/* Time, Date, All-Day, Timezone & Recurrence */}
          <div className="cal-inspector-block">
            {!allDay && (
              <div className="cal-inspector-row">
                <Clock size={15} className="cal-inspector-icon" />
                <div className="cal-inspector-time-pair">
                  <input
                    type="time"
                    step={600}
                    aria-label="Hora de início"
                    className="cal-inline-input"
                    value={startTime}
                    onChange={(e) => handleStartTimeChange(e.target.value)}
                    required
                  />
                  <ArrowRight size={13} className="cal-inspector-icon" />
                  <input
                    type="time"
                    step={600}
                    aria-label="Hora de fim"
                    className="cal-inline-input"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                  />
                  {durationText && (
                    <span className="cal-inspector-dur">{durationText}</span>
                  )}
                </div>
              </div>
            )}

            <div className="cal-inspector-row" style={{ paddingInlineStart: allDay ? 0 : '1.65rem' }}>
              <input
                type="date"
                aria-label="Data de início"
                className="cal-inline-input"
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                required
              />
              {allDay && (
                <>
                  <ArrowRight size={13} className="cal-inspector-icon" />
                  <input
                    type="date"
                    aria-label="Data de fim"
                    className="cal-inline-input"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                  />
                </>
              )}
            </div>

            <label className="cal-inspector-switch-row">
              <span className="notion-toggle-switch">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                />
                <span className="notion-toggle-track" />
              </span>
              <span>Dia inteiro</span>
            </label>

            <div className="cal-inspector-row">
              <Globe size={15} className="cal-inspector-icon" />
              <span className="hint-text">{timeZoneLabel}</span>
            </div>

            <div className="cal-inspector-row">
              <Repeat size={15} className="cal-inspector-icon" />
              <select
                aria-label="Recorrência"
                className="cal-inline-select"
                value={recurrenceRule}
                onChange={(e) => setRecurrenceRule(e.target.value)}
              >
                {recurrenceOptions.map((opt) => (
                  <option key={opt.value || 'none'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Creator Switcher (editable for both new & existing events!) & Participants */}
          <div className="cal-inspector-block">
            <div className="cal-inspector-row">
              <User size={15} className="cal-inspector-icon" />
              <span className="hint-text" style={{ flexShrink: 0 }}>Criado por</span>
              <select
                aria-label="Trocar conta criadora do evento"
                className="cal-inline-select"
                value={currentTarget.accountId}
                onChange={(e) => handleChangeCreatorAccount(e.target.value)}
              >
                {groupedWritableCalendars.map((g) => (
                  <option key={g.accountId} value={g.accountId}>
                    {g.accountEmail}
                  </option>
                ))}
              </select>
            </div>

            {selfAttendee && (
              <div className="cal-rsvp-row">
                <span className="hint-text">Vai participar?</span>
                {(['accepted', 'tentative', 'declined'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`cal-rsvp-btn rsvp-${s} ${selfAttendee.responseStatus === s ? 'is-active' : ''}`}
                    onClick={() => void handleRsvp(s)}
                    disabled={submitting}
                  >
                    {s === 'accepted' ? 'Sim' : s === 'tentative' ? 'Talvez' : 'Não'}
                  </button>
                ))}
              </div>
            )}

            {attendees.length > 0 && (
              <div className="cal-attendees-list">
                {attendees.map((email) => (
                  <span key={email} className="cal-attendee-chip">
                    <span>{email}</span>
                    <button
                      type="button"
                      aria-label={`Remover ${email}`}
                      onClick={() => setAttendees((prev) => prev.filter((a) => a !== email))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="cal-inspector-row">
              <input
                type="email"
                aria-label="Adicionar participante"
                className="cal-inline-text"
                placeholder="Adicionar participante (e-mail)..."
                value={newAttendee}
                onChange={(e) => setNewAttendee(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddAttendee();
                  }
                }}
              />
              {newAttendee.includes('@') && (
                <button type="button" className="btn btn-sm" onClick={handleAddAttendee}>
                  +
                </button>
              )}
            </div>
          </div>

          {/* Conferencing & Location */}
          <div className="cal-inspector-block">
            <div className="cal-inspector-row">
              <Video size={15} className="cal-inspector-icon" />
              {safeExternalUrl(editingEvent?.hangoutLink) ? (
                <a
                  href={safeExternalUrl(editingEvent?.hangoutLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  Entrar no Google Meet <ExternalLink size={12} />
                </a>
              ) : (
                <label className="cal-inspector-switch-row" style={{ flex: 1 }}>
                  <span className="notion-toggle-switch">
                    <input
                      type="checkbox"
                      checked={addGoogleMeet}
                      onChange={(e) => setAddGoogleMeet(e.target.checked)}
                    />
                    <span className="notion-toggle-track" />
                  </span>
                  <span>Adicionar Google Meet</span>
                </label>
              )}
            </div>

            <div className="cal-inspector-row">
              <MapPin size={15} className="cal-inspector-icon" />
              <input
                type="text"
                aria-label="Local"
                className="cal-inline-text"
                placeholder="Local"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
          </div>

          {/* Description */}
          <div className="cal-inspector-block">
            <textarea
              aria-label="Descrição"
              className="cal-inspector-textarea"
              placeholder="Descrição / Notas da reunião"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {/* Notion Calendar Grouped Calendar + Event Color Popover (Screenshot 3!) */}
          <div className="cal-inspector-block">
            <div className="cal-picker-anchor" ref={calMenuRef}>
              <button
                type="button"
                className="cal-picker-trigger"
                onClick={() => setCalMenuOpen((v) => !v)}
                aria-expanded={calMenuOpen}
              >
                <span className="cal-picker-trigger-left">
                  <span
                    className="cal-color-square"
                    style={{ backgroundColor: currentTarget.color }}
                  />
                  <span className="cal-inspector-cal-name">{currentTarget.calendarName}</span>
                </span>
                <ChevronDown size={14} className="cal-inspector-icon" />
              </button>

              {calMenuOpen && (
                <div className="cal-picker-popover" role="listbox" aria-label="Selecionar calendário e cor">
                  <div className="cal-picker-groups">
                    {groupedWritableCalendars.map((group) => (
                      <div key={group.accountId} className="cal-picker-group">
                        <div className="cal-picker-group-title">{group.accountEmail}</div>
                        {group.calendars.map((cal) => {
                          const key = `${group.accountId}:::${cal.id}`;
                          const isCurrent = key === targetKey;
                          return (
                            <button
                              key={key}
                              type="button"
                              className={`cal-picker-item ${isCurrent ? 'is-selected' : ''}`}
                              onClick={() => {
                                setTargetKey(key);
                                setCalMenuOpen(false);
                              }}
                            >
                              <span className="cal-picker-check">
                                {isCurrent && <Check size={13} />}
                              </span>
                              <span
                                className="cal-color-square"
                                style={{ backgroundColor: cal.backgroundColor || '#2383e2' }}
                              />
                              <span className="cal-picker-item-name">{cal.summary}</span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  <div className="cal-picker-colors-footer">
                    <span className="cal-picker-group-title">Cor do evento</span>
                    <div className="cal-picker-swatches">
                      <button
                        type="button"
                        className={`cal-swatch-circle ${colorId === '' ? 'is-selected' : ''}`}
                        style={{
                          backgroundColor:
                            accounts
                              .find((a) => a.id === selectedAccountId)
                              ?.calendars.find((c) => c.id === selectedCalendarId)
                              ?.backgroundColor || '#64748b',
                        }}
                        title="Cor padrão do calendário"
                        onClick={() => setColorId('')}
                      >
                        {colorId === '' && <Check size={11} color="#fff" strokeWidth={3} />}
                      </button>
                      {Object.entries(GOOGLE_EVENT_COLOR_MAP).map(([id, hex]) => (
                        <button
                          key={id}
                          type="button"
                          className={`cal-swatch-circle ${colorId === id ? 'is-selected' : ''}`}
                          style={{ backgroundColor: hex }}
                          title={`Cor ${id}`}
                          onClick={() => setColorId(id)}
                        >
                          {colorId === id && <Check size={11} color="#fff" strokeWidth={3} />}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="cal-two-selects">
              <select
                aria-label="Disponibilidade"
                className="cal-inline-select"
                value={transparency}
                onChange={(e) => setTransparency(e.target.value as 'opaque' | 'transparent')}
              >
                <option value="opaque">Ocupado</option>
                <option value="transparent">Livre</option>
              </select>

              <select
                aria-label="Visibilidade"
                className="cal-inline-select"
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as 'default' | 'public' | 'private')
                }
              >
                <option value="default">Visibilidade padrão</option>
                <option value="public">Público</option>
                <option value="private">Privado</option>
              </select>
            </div>

            <div className="cal-inspector-row">
              <Bell size={15} className="cal-inspector-icon" />
              <select
                aria-label="Lembrete"
                className="cal-inline-select"
                value={reminderValue}
                onChange={(e) => setReminderValue(e.target.value)}
              >
                {REMINDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {mode === 'edit' && editingEvent && onChangeEventAlarm && (
              <div className="cal-inspector-row">
                <AlarmClock size={15} className="cal-inspector-icon" />
                <select
                  aria-label="Alarme associado"
                  className="cal-inline-select"
                  value={eventAlarmOffset === null ? 'none' : String(eventAlarmOffset)}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChangeEventAlarm(editingEvent, val === 'none' ? null : Number(val));
                  }}
                >
                  <option value="none">Sem alarme</option>
                  <option value="0">Alarme na hora</option>
                  <option value="5">Alarme 5 min antes</option>
                  <option value="10">Alarme 10 min antes</option>
                  <option value="15">Alarme 15 min antes</option>
                  <option value="30">Alarme 30 min antes</option>
                </select>
              </div>
            )}
          </div>

          {/* Notion Calendar Block on Another Calendar ("Busy") */}
          {(blockTargets.length > 0 || (editingEvent?.blockedShadows?.length ?? 0) > 0) && (
            <div className="cal-inspector-block">
              <div className="cal-inspector-row">
                <ShieldAlert size={15} className="cal-inspector-icon" />
                <span className="hint-text" style={{ fontWeight: 600 }}>
                  Bloqueios em outros calendários
                </span>
              </div>

              {editingEvent && editingEvent.blockedShadows.length > 0 && (
                <div className="cal-blocked-list">
                  {editingEvent.blockedShadows.map((shadow) => {
                    const shadowAcc = accounts.find((a) => a.id === shadow.accountId);
                    const shadowCal = shadowAcc?.calendars.find(
                      (c) => c.id === shadow.calendarId
                    );
                    const dotColor = shadowCal?.backgroundColor || resolveEventColor(shadow);
                    return (
                      <div key={shadow.id} className="cal-blocked-item">
                        <span
                          className="cal-color-square"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span className="cal-blocked-name">
                          {shadowCal?.summary || 'Calendário'} ({shadow.summary || 'Busy'})
                        </span>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Editar este evento de bloqueio"
                          aria-label="Editar este evento de bloqueio"
                          onClick={() => onSelectEvent({ ...shadow, blockedShadows: [] })}
                        >
                          <Edit3 size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Remover bloqueio deste calendário"
                          aria-label="Remover bloqueio"
                          onClick={() => void onDeleteEvent(shadow)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {blockTargets.length > 0 && (
                <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                  <select
                    aria-label="Calendário onde criar bloqueio Busy"
                    className="cal-inline-select"
                    value={blockTargetKey}
                    onChange={(e) => setBlockTargetKey(e.target.value)}
                  >
                    {blockTargets.map((t) => (
                      <option
                        key={`${t.accountId}:::${t.calendarId}`}
                        value={`${t.accountId}:::${t.calendarId}`}
                      >
                        {t.calendarSummary} ({t.accountEmail})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleCreateBusyBlock()}
                    disabled={blockingBusy || !blockTargetKey}
                    title="Cria um bloco 'Busy' privado neste horário no calendário escolhido"
                  >
                    {blockingBusy ? '...' : 'Bloquear'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer: only show primary submit in create mode or confirmDelete in edit mode (Notion Calendar auto-saves edits) */}
        {(mode === 'create' || confirmDelete) && (
          <div className="cal-inspector-footer">
            {confirmDelete ? (
              <div style={{ display: 'flex', gap: '0.4rem', width: '100%' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1, color: 'var(--danger)', borderColor: 'var(--danger)' }}
                  onClick={handleDelete}
                  disabled={submitting}
                >
                  Confirmar
                </button>
              </div>
            ) : (
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                style={{ width: '100%' }}
                disabled={submitting || writableTargets.length === 0}
              >
                {submitting ? 'Criando...' : 'Criar evento'}
              </button>
            )}
          </div>
        )}
      </form>
    </aside>
  );
}
