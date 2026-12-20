import { useEffect, useRef, useState } from 'react';
import type {
  CalendarEventPayload,
  GoogleAccountConnection,
  GoogleCalendarEventItem,
} from '../lib/googleCalendar';
import type { DisplayCalendarEvent } from '../lib/calendarBlocking';
import { EventInspectorPanel } from './EventInspectorPanel';

interface EventDetailCardProps {
  event: DisplayCalendarEvent;
  accounts: GoogleAccountConnection[];
  dateLabel?: string;
  timeLabel?: string;
  onClose: () => void;
  onOpenInCalendar?: (ev: DisplayCalendarEvent) => void;
  onSaveEvent?: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    sourceAccountId?: string;
    sourceCalendarId?: string;
    targetEventIdForRecurrence?: string;
    payload: CalendarEventPayload;
  }) => Promise<void | { hangoutLink?: string }>;
  onDeleteEvent?: (event: GoogleCalendarEventItem) => Promise<void>;
  className?: string;
}

export function EventDetailCard({
  event,
  accounts,
  onClose,
  onOpenInCalendar,
  onSaveEvent,
  onDeleteEvent,
  className,
}: EventDetailCardProps) {
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const handlePointerDownOutside = (e: PointerEvent) => {
      const el = drawerRef.current;
      if (!el || el.contains(e.target as Node)) return;
      // Delay closing slightly so EventInspectorPanel's mousedown auto-save runs first
      window.setTimeout(() => {
        onCloseRef.current();
      }, 60);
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
    if ((e.target as HTMLElement).closest('button, a, input, select')) return;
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

  return (
    <div
      ref={drawerRef}
      className={[
        'z-40 w-full max-w-[380px] max-h-[82dvh] overflow-y-auto rounded-xl bg-overlay text-overlay-foreground shadow-lg',
        className,
        isDragging ? 'cursor-grabbing select-none' : '',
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
      <EventInspectorPanel
        mode="edit"
        variant="popover"
        accounts={accounts}
        todayEvents={[]}
        editingEvent={event}
        onStartNewEvent={() => undefined}
        onSelectEvent={() => undefined}
        onClearSelection={onClose}
        onCollapsePanel={onClose}
        onOpenInCalendar={onOpenInCalendar}
        onHeaderPointerDown={handleHeadPointerDown}
        onSaveEvent={onSaveEvent ?? (async () => undefined)}
        onDeleteEvent={
          onDeleteEvent
            ? async (ev) => {
                await onDeleteEvent(ev);
                onClose();
              }
            : async () => undefined
        }
      />
    </div>
  );
}
