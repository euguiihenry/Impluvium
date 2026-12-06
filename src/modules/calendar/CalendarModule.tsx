import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Menu,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  listCalendarEventsForRange,
  type CalendarEventPayload,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from '../../lib/googleCalendar';
import { EventDialog } from '../../components/EventDialog';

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
    payload: CalendarEventPayload;
  }) => Promise<void>;
  onDeleteEvent: (event: GoogleCalendarEventItem) => Promise<void>;
  onOpenSettings: () => void;
}

const HOUR_HEIGHT = 46;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const WEEKDAY_NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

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

export function CalendarModule({
  accounts,
  hasGoogleClientId,
  onConnectAccount,
  onRemoveAccount,
  onToggleCalendarVisibility,
  onCreateOrUpdateEvent,
  onDeleteEvent,
  onOpenSettings,
}: CalendarModuleProps) {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [events, setEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [eventDialogOpen, setEventDialogOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<GoogleCalendarEventItem | null>(null);
  const [draftDateTimeLocal, setDraftDateTimeLocal] = useState<string | undefined>(undefined);

  const gridScrollRef = useRef<HTMLDivElement>(null);
  const today = useMemo(() => new Date(), []);

  useEffect(() => {
    if (gridScrollRef.current) {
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
      return;
    }
    let cancelled = false;
    setLoadingEvents(true);
    void Promise.all(
      accounts.map((acc) => listCalendarEventsForRange(acc, rangeStart, rangeEnd))
    )
      .then((chunks) => {
        if (!cancelled) setEvents(chunks.flat());
      })
      .finally(() => {
        if (!cancelled) setLoadingEvents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accounts, rangeStart, rangeEnd, refreshNonce]);

  const miniMonthDays = useMemo(() => {
    const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const start = startOfWeek(first);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [anchorDate]);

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

  const openNewEventAt = (day: Date, hour = 9) => {
    const d = new Date(day);
    d.setHours(hour, 0, 0, 0);
    const local = `${toYmd(d)}T${String(hour).padStart(2, '0')}:00`;
    setEditingEvent(null);
    setDraftDateTimeLocal(local);
    setEventDialogOpen(true);
  };

  const handleSaveAndRefresh = async (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    payload: CalendarEventPayload;
  }) => {
    await onCreateOrUpdateEvent(params);
    setRefreshNonce((n) => n + 1);
  };

  const handleDeleteAndRefresh = async (ev: GoogleCalendarEventItem) => {
    await onDeleteEvent(ev);
    setRefreshNonce((n) => n + 1);
  };

  const nowMinutes = today.getHours() * 60 + today.getMinutes();
  const nowTopPx = (nowMinutes / 60) * HOUR_HEIGHT;

  return (
    <div className="workspace-layout">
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
            {WEEKDAY_NAMES.map((w) => (
              <span key={w} className="mini-cal-wd">{w[0]}</span>
            ))}
            {miniMonthDays.map((day) => {
              const inMonth = day.getMonth() === anchorDate.getMonth();
              const isSelected = isSameDay(day, anchorDate);
              const isTodayCell = isSameDay(day, today);
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  className={`mini-cal-day ${!inMonth ? 'is-outside' : ''} ${
                    isSelected ? 'is-selected' : ''
                  } ${isTodayCell ? 'is-today' : ''}`}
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

          {!hasGoogleClientId && (
            <div className="cal-connect-box">
              <p className="hint-text" style={{ margin: '0 0 0.5rem' }}>
                Configure o Google OAuth Client ID (ou <code>VITE_GOOGLE_CLIENT_ID</code>) para entrar com suas contas Google.
              </p>
              <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
                <Settings size={13} /> Configurar Client ID
              </button>
            </div>
          )}

          {hasGoogleClientId && accounts.length === 0 && (
            <div className="cal-connect-box">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ width: '100%' }}
                onClick={() => void onConnectAccount()}
              >
                <UserPlus size={14} /> Entrar com Google
              </button>
            </div>
          )}

          <div className="cal-accounts-list">
            {accounts.map((acc) => {
              const expired = Date.now() > acc.expiresAt;
              return (
                <div key={acc.id} className="cal-account-block">
                  <div className="cal-account-header">
                    <div className="cal-account-user">
                      {acc.picture ? (
                        <img src={acc.picture} alt="" className="cal-avatar" />
                      ) : (
                        <span className="cal-avatar-fallback">
                          {(acc.name || acc.email)[0]?.toUpperCase()}
                        </span>
                      )}
                      <div className="cal-account-meta">
                        <strong className="cal-account-email">{acc.email}</strong>
                        {expired && (
                          <button
                            type="button"
                            className="cal-reauth-link"
                            onClick={() => void onConnectAccount(acc.email)}
                          >
                            Sessão expirada • Reconectar
                          </button>
                        )}
                      </div>
                    </div>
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

                  <div className="cal-list-checks">
                    {acc.calendars.map((cal) => {
                      const checked = acc.visibleCalendarIds.includes(cal.id);
                      return (
                        <label key={cal.id} className="cal-check-row">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleCalendarVisibility(acc.id, cal.id)}
                            style={{ accentColor: cal.backgroundColor || 'var(--notion-blue)' }}
                          />
                          <span className="cal-summary-text">{cal.summary}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </aside>

      <div className="main-pane">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-sm mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir calendários"
            >
              <Menu size={16} />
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
            <h1 className="cal-header-title">{headerTitle}</h1>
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
                className="icon-btn"
                onClick={() => setRefreshNonce((n) => n + 1)}
                title="Sincronizar eventos"
                aria-label="Sincronizar eventos"
              >
                <RefreshCw size={15} className={loadingEvents ? 'spin' : ''} />
              </button>
            )}

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                if (accounts.length === 0) {
                  void onConnectAccount();
                } else {
                  openNewEventAt(anchorDate, 9);
                }
              }}
            >
              <Plus size={15} /> Novo evento
            </button>
          </div>
        </header>

        {(viewMode === 'week' || viewMode === 'day') && (
          <div className="cal-grid-wrap">
            <div
              className="cal-days-header"
              style={{
                gridTemplateColumns: `54px repeat(${visibleDays.length}, minmax(0, 1fr))`,
              }}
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

            <div
              className="cal-allday-row"
              style={{
                gridTemplateColumns: `54px repeat(${visibleDays.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="cal-allday-label">Dia todo</div>
              {visibleDays.map((day) => {
                const dayYmd = toYmd(day);
                const dayAllDayEvents = events.filter((ev) => {
                  if (!ev.start.date || ev.start.dateTime) return false;
                  const s = ev.start.date;
                  const e = ev.end.date || s;
                  return dayYmd >= s && dayYmd < e;
                });

                return (
                  <div key={day.toISOString()} className="cal-allday-cell">
                    {dayAllDayEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        className="cal-allday-chip"
                        style={{
                          borderLeftColor: ev.calendarColor || 'var(--notion-blue)',
                        }}
                        onClick={() => {
                          setEditingEvent(ev);
                          setEventDialogOpen(true);
                        }}
                      >
                        {ev.summary}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>

            <div className="cal-time-scroll" ref={gridScrollRef}>
              <div
                className="cal-time-grid"
                style={{
                  gridTemplateColumns: `54px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                  height: `${24 * HOUR_HEIGHT}px`,
                }}
              >
                <div className="cal-hours-col">
                  {HOURS.map((h) => (
                    <div key={h} className="cal-hour-cell" style={{ height: `${HOUR_HEIGHT}px` }}>
                      <span>{String(h).padStart(2, '0')}:00</span>
                    </div>
                  ))}
                </div>

                {visibleDays.map((day) => {
                  const isTod = isSameDay(day, today);
                  const dayTimedEvents = events.filter((ev) => {
                    if (!ev.start.dateTime) return false;
                    return isSameDay(new Date(ev.start.dateTime), day);
                  });

                  return (
                    <div key={day.toISOString()} className="cal-day-col">
                      {HOURS.map((h) => (
                        <button
                          key={h}
                          type="button"
                          className="cal-hour-slot"
                          style={{ height: `${HOUR_HEIGHT}px` }}
                          aria-label={`Criar evento em ${toYmd(day)} às ${h}:00`}
                          onClick={() => openNewEventAt(day, h)}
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

                      {dayTimedEvents.map((ev) => {
                        const s = new Date(ev.start.dateTime!);
                        const e = ev.end.dateTime
                          ? new Date(ev.end.dateTime)
                          : new Date(s.getTime() + 45 * 60_000);
                        const startMins = s.getHours() * 60 + s.getMinutes();
                        const durMins = Math.max(
                          25,
                          Math.round((e.getTime() - s.getTime()) / 60_000)
                        );
                        const topPx = (startMins / 60) * HOUR_HEIGHT;
                        const heightPx = Math.max(22, (durMins / 60) * HOUR_HEIGHT - 2);

                        return (
                          <button
                            key={ev.id}
                            type="button"
                            className="cal-timed-event"
                            style={{
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              borderLeftColor: ev.calendarColor || 'var(--notion-blue)',
                            }}
                            onClick={(evt) => {
                              evt.stopPropagation();
                              setEditingEvent(ev);
                              setEventDialogOpen(true);
                            }}
                          >
                            <span className="cal-timed-title">{ev.summary || '(Sem título)'}</span>
                            <span className="cal-timed-time">
                              {s.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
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

                const dayEvents = events.filter((ev) => {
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
                    onDoubleClick={() => openNewEventAt(day, 9)}
                  >
                    <div className="cal-month-cell-top">
                      <span className="cal-month-day-num">{day.getDate()}</span>
                      <button
                        type="button"
                        className="icon-btn cal-month-add-btn"
                        aria-label={`Novo evento em ${dayYmd}`}
                        onClick={() => openNewEventAt(day, 9)}
                      >
                        <Plus size={12} />
                      </button>
                    </div>

                    <div className="cal-month-items">
                      {dayEvents.slice(0, 4).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          className="cal-allday-chip"
                          style={{ borderLeftColor: ev.calendarColor || 'var(--notion-blue)' }}
                          onClick={() => {
                            setEditingEvent(ev);
                            setEventDialogOpen(true);
                          }}
                        >
                          {ev.summary}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <EventDialog
        open={eventDialogOpen}
        accounts={accounts}
        editingEvent={editingEvent}
        initialDateTimeLocal={draftDateTimeLocal}
        onClose={() => {
          setEventDialogOpen(false);
          setEditingEvent(null);
        }}
        onSaveEvent={handleSaveAndRefresh}
        onDeleteEvent={handleDeleteAndRefresh}
      />
    </div>
  );
}
