import { useCallback, useMemo, useState } from 'react';
import {
  Calendar,
  FileText,
  Layers,
  ListChecks,
  Sun,
  Timer,
  Wallet,
} from 'lucide-react';
import { resolveEventColor, type GoogleAccountConnection } from '../../lib/googleCalendar';
import type { DisplayCalendarEvent } from '../../lib/calendarBlocking';
import { HUB_MODULES, type ModuleId } from '../registry';
import { DaySchedule } from '../../components/DaySchedule';
import { EventDetailCard } from '../../components/EventDetailCard';

interface HubDashboardProps {
  userName: string;
  googleAccounts: GoogleAccountConnection[];
  onNavigateModule: (id: ModuleId) => void;
  onOpenQuickAdd: () => void;
  onOpenEventInCalendar?: (ev: DisplayCalendarEvent) => void;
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
}: HubDashboardProps) {
  const [dayInfo, setDayInfo] = useState<{
    selectedDay: Date;
    allDayEvents: DisplayCalendarEvent[];
  }>(() => ({
    selectedDay: new Date(),
    allDayEvents: [],
  }));
  const [selectedAllDayEventId, setSelectedAllDayEventId] = useState<string | null>(null);

  const handleDayEventsChange = useCallback(
    (info: { selectedDay: Date; allDayEvents: DisplayCalendarEvent[] }) => {
      setDayInfo(info);
      setSelectedAllDayEventId((prev) =>
        prev && info.allDayEvents.some((ev) => ev.id === prev) ? prev : null
      );
    },
    []
  );

  const selectedAllDayEvent = useMemo(
    () => dayInfo.allDayEvents.find((ev) => ev.id === selectedAllDayEventId) ?? null,
    [dayInfo.allDayEvents, selectedAllDayEventId]
  );

  const greeting = useMemo(() => getGreetingForHour(new Date().getHours()), []);
  const firstName = userName.trim().split(/\s+/)[0] || userName || 'Usuário';

  const moduleIcons: Record<ModuleId, typeof ListChecks> = {
    hub: Layers,
    priority: ListChecks,
    calendar: Calendar,
    finance: Wallet,
    focus: Timer,
    notes: FileText,
  };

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

  return (
    <div className="home-container">
      {/* Greeting */}
      <header className="home-greeting-bar">
        <h1 className="home-greeting">
          {greeting}, {firstName}!
        </h1>
      </header>

      {/* Module Cards Row */}
      <section aria-label="Módulos" className="home-modules-section">
        <div className="home-modules-row">
          {HUB_MODULES.filter((m) => m.id !== 'hub').map((mod) => {
            const Icon = moduleIcons[mod.id];
            return (
              <button
                key={mod.id}
                type="button"
                className="home-module-tile"
                onClick={() => onNavigateModule(mod.id)}
              >
                <span className="home-module-icon">
                  <Icon size={22} />
                </span>
                <span className="home-module-name">{mod.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Two-Column Bottom Grid: DaySchedule on Left, All-Day Events on Right */}
      <div className="home-grid">
        <div className="home-left-col">
          <DaySchedule
            tasks={[]}
            accounts={googleAccounts}
            onScheduleNewTask={onOpenQuickAdd}
            onOpenEventInCalendar={onOpenEventInCalendar}
            onDayEventsChange={handleDayEventsChange}
          />
        </div>

        <div className="home-right-col">
          <section className="home-allday-card" aria-label="Eventos do dia todo">
            <div className="home-allday-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Sun size={16} style={{ color: 'var(--brand)' }} />
                <strong>Eventos do dia todo</strong>
              </div>
              <span className="hint-text" style={{ textTransform: 'capitalize' }}>
                {dayLabel}
              </span>
            </div>

            {dayInfo.allDayEvents.length === 0 ? (
              <p className="hint-text" style={{ margin: '0.5rem 0 0' }}>
                Nenhum evento de dia inteiro nesta data.
              </p>
            ) : (
              <ul className="home-allday-list">
                {dayInfo.allDayEvents.map((ev) => {
                  const color = resolveEventColor(ev);
                  const calName =
                    googleAccounts
                      .find((a) => a.id === ev.accountId)
                      ?.calendars.find((c) => c.id === ev.calendarId)?.summary ||
                    ev.accountEmail;

                  const isSelected = selectedAllDayEventId === ev.id;

                  return (
                    <li
                      key={ev.id}
                      className={`home-allday-item${isSelected ? ' is-selected' : ''}`}
                    >
                      <button
                        type="button"
                        className="home-allday-item-btn"
                        onClick={() =>
                          setSelectedAllDayEventId((prev) => (prev === ev.id ? null : ev.id))
                        }
                      >
                        <span
                          className="home-allday-bar"
                          style={{ backgroundColor: color }}
                          aria-hidden="true"
                        />
                        <div className="home-allday-info">
                          <span className="home-allday-title">
                            {ev.summary || '(Sem título)'}
                          </span>
                          <span className="home-allday-sub">
                            {calName}
                            {ev.blockedShadows.length > 0
                              ? ` • ${ev.blockedShadows.length} bloqueio(s)`
                              : ''}
                          </span>
                        </div>
                      </button>
                      {onOpenEventInCalendar && (
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => onOpenEventInCalendar(ev)}
                          title="Abrir no Calendário"
                          aria-label="Abrir no Calendário"
                        >
                          <Calendar size={13} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {selectedAllDayEvent && (
              <EventDetailCard
                event={selectedAllDayEvent}
                accounts={googleAccounts}
                dateLabel={dayLabel}
                timeLabel="Dia inteiro"
                onClose={() => setSelectedAllDayEventId(null)}
                onOpenInCalendar={onOpenEventInCalendar}
                className="home-allday-detail-drawer"
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
