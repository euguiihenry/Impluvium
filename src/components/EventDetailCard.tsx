import { useEffect, useRef, useState } from 'react';
import { Calendar, Clock, MapPin, Video, X } from 'lucide-react';
import {
  resolveEventColor,
  type GoogleAccountConnection,
} from '../lib/googleCalendar';
import type { DisplayCalendarEvent } from '../lib/calendarBlocking';
import { safeExternalUrl } from '../lib/safeUrl';

interface EventDetailCardProps {
  event: DisplayCalendarEvent;
  accounts: GoogleAccountConnection[];
  dateLabel: string;
  timeLabel: string;
  onClose: () => void;
  onOpenInCalendar?: (ev: DisplayCalendarEvent) => void;
  className?: string;
}

export function EventDetailCard({
  event,
  accounts,
  dateLabel,
  timeLabel,
  onClose,
  onOpenInCalendar,
  className,
}: EventDetailCardProps) {
  const drawerRef = useRef<HTMLElement | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const handlePointerDownOutside = (e: PointerEvent) => {
      const el = drawerRef.current;
      if (!el || el.contains(e.target as Node)) return;
      onCloseRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      document.removeEventListener('keydown', handleKeyDown);
      cleanupDragRef.current?.();
    };
  }, []);

  const handleHeadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    const el = drawerRef.current;
    if (!el) return;

    e.preventDefault();
    const rect = el.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const originLeft = rect.left;
    const originTop = rect.top;

    setIsDragging(true);

    const onPointerMove = (moveEvent: PointerEvent) => {
      const nextLeft = Math.max(
        8,
        Math.min(window.innerWidth - 80, originLeft + (moveEvent.clientX - startX))
      );
      const nextTop = Math.max(
        8,
        Math.min(window.innerHeight - 48, originTop + (moveEvent.clientY - startY))
      );
      setDragPos({ left: nextLeft, top: nextTop });
    };

    const stopDrag = () => {
      setIsDragging(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
      cleanupDragRef.current = null;
    };

    cleanupDragRef.current?.();
    cleanupDragRef.current = stopDrag;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
  };

  const accentColor = resolveEventColor(event);
  const calendarName =
    accounts
      .find((a) => a.id === event.accountId)
      ?.calendars.find((c) => c.id === event.calendarId)?.summary ||
    event.accountEmail;
  const trimmedDescription = event.description?.trim();

  return (
    <aside
      ref={drawerRef}
      className={[
        'schedule-detail-drawer',
        className,
        isDragging ? 'is-dragging' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        dragPos
          ? {
              position: 'fixed',
              left: `${dragPos.left}px`,
              top: `${dragPos.top}px`,
              right: 'auto',
              maxHeight: 'calc(100vh - 16px)',
              zIndex: 1000,
            }
          : undefined
      }
      aria-label="Detalhes do evento"
    >
      <div
        className="schedule-detail-head"
        onPointerDown={handleHeadPointerDown}
        title="Arraste para mover"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
          <span
            className="color-dot"
            style={{
              backgroundColor: accentColor || 'var(--brand)',
              width: '10px',
              height: '10px',
            }}
          />
          <strong className="schedule-detail-title">
            {event.summary || '(Sem título)'}
          </strong>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Fechar detalhes"
        >
          <X size={15} />
        </button>
      </div>

      <div className="schedule-detail-body">
        <div className="schedule-detail-row">
          <Clock size={14} />
          <span>
            {dateLabel} • {timeLabel}
          </span>
        </div>

        <div className="schedule-detail-row">
          <Calendar size={14} />
          <span>
            {calendarName}
            {event.accountEmail ? ` (${event.accountEmail})` : ''}
          </span>
        </div>

        {event.blockedShadows.length > 0 && (
          <div className="schedule-detail-row" style={{ color: 'var(--text-muted)' }}>
            <span>
              Bloqueado em {event.blockedShadows.length} calendário(s)
            </span>
          </div>
        )}

        {event.location && (
          <div className="schedule-detail-row">
            <MapPin size={14} />
            <span>{event.location}</span>
          </div>
        )}

        {safeExternalUrl(event.hangoutLink) && (
          <div className="schedule-detail-row">
            <Video size={14} />
            <a
              href={safeExternalUrl(event.hangoutLink)}
              target="_blank"
              rel="noreferrer"
              className="cal-reauth-link"
            >
              Entrar no Google Meet
            </a>
          </div>
        )}

        {trimmedDescription && (
          <p className="schedule-detail-desc">{trimmedDescription}</p>
        )}

        {onOpenInCalendar && (
          <div className="schedule-detail-footer">
            <button
              type="button"
              className="btn btn-sm schedule-detail-action-btn"
              onClick={() => {
                onClose();
                onOpenInCalendar(event);
              }}
            >
              <Calendar size={13} /> Abrir no Calendário
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
