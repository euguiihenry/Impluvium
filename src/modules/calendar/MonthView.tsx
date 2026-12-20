import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { resolveEventColor } from '../../lib/googleCalendar';
import type { DisplayCalendarEvent } from '../../lib/calendarBlocking';
import { isSameDay, toYmd, WEEKDAY_NAMES } from './calendarDateUtils';

interface MonthViewProps {
  visibleDays: Date[];
  anchorDate: Date;
  today: Date;
  displayEvents: DisplayCalendarEvent[];
  onQuickAddAtDay: (day: Date, e?: React.MouseEvent) => void;
  onSelectEvent: (ev: DisplayCalendarEvent) => void;
}

export function MonthView({
  visibleDays,
  anchorDate,
  today,
  displayEvents,
  onQuickAddAtDay,
  onSelectEvent,
}: MonthViewProps) {
  const [expandedDayYmd, setExpandedDayYmd] = useState<string | null>(null);

  return (
    <div className="cal-month-wrap">
      <div className="cal-month-wd-row">
        {WEEKDAY_NAMES.map((w) => (
          <div key={w} className="cal-month-wd">
            {w}
          </div>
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

          const isExpanded = expandedDayYmd === dayYmd;

          return (
            <div
              key={day.toISOString()}
              className={`cal-month-cell ${!inMonth ? 'is-outside' : ''} ${
                isTod ? 'is-today' : ''
              }`}
              onDoubleClick={(e) => onQuickAddAtDay(day, e)}
            >
              <div className="cal-month-cell-top">
                <span className="cal-month-day-num">{day.getDate()}</span>
                <button
                  type="button"
                  className="icon-btn cal-month-add-btn"
                  aria-label={`Novo evento em ${dayYmd}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuickAddAtDay(day, e);
                  }}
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
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEvent(ev);
                      }}
                    >
                      {startStr ? `${startStr} ` : ''}
                      {ev.summary}
                    </button>
                  );
                })}
                {dayEvents.length > 4 && (
                  <button
                    type="button"
                    className="cal-month-more-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedDayYmd(isExpanded ? null : dayYmd);
                    }}
                  >
                    +{dayEvents.length - 4} mais
                  </button>
                )}
              </div>

              {isExpanded && (
                <div
                  className="cal-month-overflow-popover"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="cal-month-overflow-head">
                    <span>
                      {new Intl.DateTimeFormat('pt-BR', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      }).format(day)}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setExpandedDayYmd(null)}
                      aria-label="Fechar"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <div className="cal-month-overflow-list">
                    {dayEvents.map((ev) => {
                      const itemColor = resolveEventColor(ev);
                      const startStr = ev.start.dateTime
                        ? new Date(ev.start.dateTime).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Dia todo';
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
                          onClick={() => {
                            setExpandedDayYmd(null);
                            onSelectEvent(ev);
                          }}
                        >
                          <span className="cal-month-overflow-time">{startStr}</span>{' '}
                          {ev.summary}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
