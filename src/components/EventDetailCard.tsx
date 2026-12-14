import { useEffect, useRef, useState } from 'react';
import { Calendar, Clock, Edit3, MapPin, Trash2, Video, X } from 'lucide-react';
import {
  GOOGLE_EVENT_COLOR_MAP,
  resolveEventColor,
  type CalendarEventPayload,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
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
  onSaveEvent?: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    payload: CalendarEventPayload;
  }) => Promise<void | { hangoutLink?: string }>;
  onDeleteEvent?: (event: GoogleCalendarEventItem) => Promise<void>;
  className?: string;
}

function toLocalInputVal(d: Date): string {
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function EventDetailCard({
  event,
  accounts,
  dateLabel,
  timeLabel,
  onClose,
  onOpenInCalendar,
  onSaveEvent,
  onDeleteEvent,
  className,
}: EventDetailCardProps) {
  const drawerRef = useRef<HTMLElement | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [summary, setSummary] = useState(event.summary || '');
  const [allDay, setAllDay] = useState(Boolean(event.start?.date && !event.start?.dateTime));
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [location, setLocation] = useState(event.location || '');
  const [description, setDescription] = useState(event.description || '');
  const [colorId, setColorId] = useState(event.colorId || '');
  const [addGoogleMeet, setAddGoogleMeet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    setConfirmDelete(false);
    setSummary(event.summary || '');
    const isAllDayEv = Boolean(event.start?.date && !event.start?.dateTime);
    setAllDay(isAllDayEv);
    if (isAllDayEv) {
      setStartLocal(event.start.date || '');
      const eDate = event.end?.date ? new Date(`${event.end.date}T00:00:00`) : new Date();
      eDate.setDate(eDate.getDate() - 1);
      setEndLocal(eDate.toISOString().slice(0, 10));
    } else {
      const s = event.start?.dateTime ? new Date(event.start.dateTime) : new Date();
      const e = event.end?.dateTime
        ? new Date(event.end.dateTime)
        : new Date(s.getTime() + 60 * 60_000);
      setStartLocal(toLocalInputVal(s));
      setEndLocal(toLocalInputVal(e));
    }
    setLocation(event.location || '');
    setDescription(event.description || '');
    setColorId(event.colorId || '');
    setAddGoogleMeet(false);
  }, [event]);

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

  const accentColor = colorId && GOOGLE_EVENT_COLOR_MAP[colorId]
    ? GOOGLE_EVENT_COLOR_MAP[colorId]
    : resolveEventColor(event);
  const calendarName =
    accounts
      .find((a) => a.id === event.accountId)
      ?.calendars.find((c) => c.id === event.calendarId)?.summary ||
    event.accountEmail;
  const trimmedDescription = event.description?.trim();

  const handleStartLocalChange = (nextStart: string) => {
    if (!nextStart) {
      setStartLocal(nextStart);
      return;
    }
    if (allDay) {
      const prevS = new Date(`${startLocal.slice(0, 10)}T00:00:00`).getTime();
      const prevE = new Date(`${(endLocal || startLocal).slice(0, 10)}T00:00:00`).getTime();
      const nextS = new Date(`${nextStart.slice(0, 10)}T00:00:00`).getTime();
      const diff = prevE - prevS;
      setStartLocal(nextStart);
      if (Number.isFinite(diff) && diff >= 0 && Number.isFinite(nextS)) {
        setEndLocal(new Date(nextS + diff).toISOString().slice(0, 10));
      }
      return;
    }
    const prevS = new Date(startLocal).getTime();
    const prevE = new Date(endLocal).getTime();
    const nextS = new Date(nextStart).getTime();
    const dur = prevE - prevS;
    setStartLocal(nextStart);
    if (Number.isFinite(dur) && dur > 0 && Number.isFinite(nextS)) {
      setEndLocal(toLocalInputVal(new Date(nextS + dur)));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveEvent || !summary.trim()) return;
    setSaving(true);
    try {
      await onSaveEvent({
        accountId: event.accountId,
        calendarId: event.calendarId,
        eventId: event.id,
        payload: {
          summary: summary.trim(),
          location: location.trim() || undefined,
          description: description.trim() || undefined,
          allDay,
          startLocal,
          endLocal: endLocal || startLocal,
          colorId: colorId || undefined,
          addGoogleMeet: addGoogleMeet && !event.hangoutLink ? true : undefined,
        },
      });
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!onDeleteEvent) return;
    setSaving(true);
    try {
      await onDeleteEvent(event);
      onClose();
    } finally {
      setSaving(false);
    }
  };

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
        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
          {onSaveEvent && (
            <button
              type="button"
              className={`icon-btn ${isEditing ? 'is-active' : ''}`}
              onClick={() => setIsEditing((v) => !v)}
              title={isEditing ? 'Cancelar edição' : 'Editar evento'}
              aria-label={isEditing ? 'Cancelar edição' : 'Editar evento'}
            >
              <Edit3 size={14} />
            </button>
          )}
          {onDeleteEvent && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setConfirmDelete((v) => !v)}
              title="Excluir evento"
              aria-label="Excluir evento"
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Fechar detalhes"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {confirmDelete && (
        <div className="schedule-detail-confirm-del">
          <span>Excluir este evento?</span>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setConfirmDelete(false)}
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#ef4444', color: '#fff', borderColor: '#ef4444' }}
              onClick={() => void handleDelete()}
              disabled={saving}
            >
              {saving ? 'Excluindo...' : 'Excluir'}
            </button>
          </div>
        </div>
      )}

      {isEditing ? (
        <form className="schedule-detail-edit-form" onSubmit={handleSave}>
          <input
            type="text"
            className="text-input"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Título do evento..."
            required
          />

          <div className="schedule-detail-time-grid">
            <label>
              <span className="hint-text">Início</span>
              <input
                type={allDay ? 'date' : 'datetime-local'}
                className="text-input"
                value={startLocal}
                onChange={(e) => handleStartLocalChange(e.target.value)}
                required
              />
            </label>
            <label>
              <span className="hint-text">Fim</span>
              <input
                type={allDay ? 'date' : 'datetime-local'}
                className="text-input"
                value={endLocal}
                onChange={(e) => setEndLocal(e.target.value)}
                required
              />
            </label>
          </div>

          <input
            type="text"
            className="text-input"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Localização (opcional)..."
          />

          <textarea
            className="text-input"
            rows={2}
            style={{ minHeight: '54px', resize: 'vertical' }}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descrição (opcional)..."
          />

          <div className="schedule-detail-colors" aria-label="Cor do evento">
            {Object.entries(GOOGLE_EVENT_COLOR_MAP).map(([id, hex]) => (
              <button
                key={id}
                type="button"
                className={`schedule-color-dot ${colorId === id ? 'is-selected' : ''}`}
                style={{ backgroundColor: hex }}
                onClick={() => setColorId((prev) => (prev === id ? '' : id))}
                title={`Cor ${id}`}
              />
            ))}
          </div>

          {!event.hangoutLink && (
            <label className="ocr-chip-toggle" style={{ width: 'fit-content' }}>
              <input
                type="checkbox"
                checked={addGoogleMeet}
                onChange={(e) => setAddGoogleMeet(e.target.checked)}
              />
              <Video size={13} style={{ color: '#00897b' }} />
              <span>Adicionar Google Meet</span>
            </label>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setIsEditing(false)}
              disabled={saving}
            >
              Cancelar
            </button>
            <button type="submit" className="btn btn-sm btn-primary" disabled={saving}>
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      ) : (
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
      )}
    </aside>
  );
}
