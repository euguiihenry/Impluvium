import type { CSSProperties } from 'react';
import { Button, Card, Chip } from '@heroui/react';
import { Calendar, Sun } from 'lucide-react';
import type { DisplayCalendarEvent } from '../../lib/calendarBlocking';
import {
  resolveEventColor,
  type CalendarEventPayload,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from '../../lib/googleCalendar';
import { EventDetailCard } from '../../components/EventDetailCard';
import { ResponsiveModal } from '../../components/dialogs/ResponsiveModal';
import { cn } from '../../lib/utils';

interface AllDayListProps {
  events: DisplayCalendarEvent[];
  accounts: GoogleAccountConnection[];
  dayLabel: string;
  selectedEventId: string | null;
  onSelectEventId: (id: string | null) => void;
  onOpenEventInCalendar?: (ev: DisplayCalendarEvent) => void;
  onSaveEvent?: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    payload: CalendarEventPayload;
  }) => Promise<void | { hangoutLink?: string }>;
  onDeleteEvent?: (event: GoogleCalendarEventItem) => Promise<void>;
}

export function AllDayList({
  events,
  accounts,
  dayLabel,
  selectedEventId,
  onSelectEventId,
  onOpenEventInCalendar,
  onSaveEvent,
  onDeleteEvent,
}: AllDayListProps) {
  const selectedEvent = events.find((ev) => ev.id === selectedEventId) ?? null;

  return (
    <Card
      aria-label="Eventos do dia todo"
      className="relative flex flex-col rounded-xl bg-surface p-4 md:p-5"
    >
      <Card.Header className="flex flex-row items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-2">
          <Sun size={16} className="text-accent shrink-0" />
          <Card.Title className="text-sm font-semibold text-foreground">
            Eventos do dia todo
          </Card.Title>
        </div>
        <Chip size="sm" variant="soft" className="h-5 rounded-full capitalize text-muted">
          {dayLabel}
        </Chip>
      </Card.Header>

      <Card.Content className="space-y-2">
        {events.length === 0 ? (
          <p className="py-2 text-xs text-muted">
            Nenhum evento de dia inteiro nesta data.
          </p>
        ) : (
          <ul className="divide-y divide-separator">
            {events.map((ev) => {
              const color = resolveEventColor(ev);
              const calName =
                accounts
                  .find((a) => a.id === ev.accountId)
                  ?.calendars.find((c) => c.id === ev.calendarId)?.summary ||
                ev.accountEmail;
              const isSelected = selectedEventId === ev.id;

              return (
                <li
                  key={ev.id}
                  style={{ '--ev': color } as CSSProperties}
                  className={cn(
                    'flex min-h-[44px] items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition-colors sm:min-h-[38px]',
                    isSelected
                      ? 'bg-surface-secondary ring-1 ring-accent'
                      : 'hover:bg-surface-secondary'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelectEventId(isSelected ? null : ev.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      aria-hidden="true"
                      className="h-6 w-1 shrink-0 rounded-full bg-(--ev)"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {ev.summary || '(Sem título)'}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {calName}
                        {ev.blockedShadows.length > 0
                          ? ` • ${ev.blockedShadows.length} bloqueio(s)`
                          : ''}
                      </p>
                    </div>
                  </button>

                  {onOpenEventInCalendar && (
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-label="Abrir no Calendário"
                      onPress={() => onOpenEventInCalendar(ev)}
                      className="shrink-0 rounded-lg text-muted hover:text-foreground"
                    >
                      <Calendar size={14} />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

      </Card.Content>

      <ResponsiveModal
        isOpen={Boolean(selectedEvent)}
        onOpenChange={(open) => {
          if (!open) onSelectEventId(null);
        }}
        title={selectedEvent?.summary || 'Evento'}
        description={`${dayLabel} · Dia inteiro`}
        size="md"
      >
        {selectedEvent && (
          <EventDetailCard
            event={selectedEvent}
            accounts={accounts}
            dateLabel={dayLabel}
            timeLabel="Dia inteiro"
            onClose={() => onSelectEventId(null)}
            onOpenInCalendar={onOpenEventInCalendar}
            onSaveEvent={onSaveEvent}
            onDeleteEvent={onDeleteEvent}
            className="max-w-none border-0 bg-transparent p-0 shadow-none"
          />
        )}
      </ResponsiveModal>
    </Card>
  );
}
