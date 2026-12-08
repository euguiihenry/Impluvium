import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Clock, MapPin, Trash2, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import type {
  CalendarEventPayload,
  GoogleAccountConnection,
  GoogleCalendarEventItem,
} from '../lib/googleCalendar';
import { sortCalendarsAlphabetically } from '../lib/calendarBlocking';

interface EventDialogProps {
  open: boolean;
  accounts: GoogleAccountConnection[];
  editingEvent: GoogleCalendarEventItem | null;
  initialDateTimeLocal?: string; // YYYY-MM-DDTHH:mm
  onClose: () => void;
  onSaveEvent: (params: {
    accountId: string;
    calendarId: string;
    eventId?: string;
    payload: CalendarEventPayload;
  }) => Promise<void>;
  onDeleteEvent: (event: GoogleCalendarEventItem) => Promise<void>;
}

function toLocalInput(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

export function EventDialog({
  open,
  accounts,
  editingEvent,
  initialDateTimeLocal,
  onClose,
  onSaveEvent,
  onDeleteEvent,
}: EventDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const writableTargets = useMemo(() => {
    const targets: Array<{
      accountId: string;
      accountEmail: string;
      calendarId: string;
      calendarSummary: string;
      color?: string;
    }> = [];
    for (const acc of accounts) {
      for (const cal of sortCalendarsAlphabetically(acc.calendars)) {
        if (cal.accessRole === 'owner' || cal.accessRole === 'writer' || cal.primary) {
          targets.push({
            accountId: acc.id,
            accountEmail: acc.email,
            calendarId: cal.id,
            calendarSummary: cal.summary,
            color: cal.backgroundColor,
          });
        }
      }
    }
    return targets;
  }, [accounts]);

  const [summary, setSummary] = useState('');
  const [targetKey, setTargetKey] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useModalDialog(dialogRef, open, onClose);

  useEffect(() => {
    if (!open) return;
    setConfirmingDelete(false);

    if (editingEvent) {
      setSummary(editingEvent.summary || '');
      setTargetKey(`${editingEvent.accountId}:::${editingEvent.calendarId}`);
      const isAllDay = Boolean(editingEvent.start.date && !editingEvent.start.dateTime);
      setAllDay(isAllDay);
      if (isAllDay) {
        setStartLocal(editingEvent.start.date || '');
        // Google all-day end date is exclusive
        const endDate = editingEvent.end.date ? new Date(`${editingEvent.end.date}T00:00:00`) : new Date();
        endDate.setDate(endDate.getDate() - 1);
        setEndLocal(endDate.toISOString().slice(0, 10));
      } else {
        const s = editingEvent.start.dateTime ? new Date(editingEvent.start.dateTime) : new Date();
        const e = editingEvent.end.dateTime
          ? new Date(editingEvent.end.dateTime)
          : new Date(s.getTime() + 60 * 60_000);
        setStartLocal(toLocalInput(s));
        setEndLocal(toLocalInput(e));
      }
      setLocation(editingEvent.location || '');
      setDescription(editingEvent.description || '');
    } else {
      setSummary('');
      const first = writableTargets[0];
      setTargetKey(first ? `${first.accountId}:::${first.calendarId}` : '');
      setAllDay(false);
      const start = initialDateTimeLocal ? new Date(initialDateTimeLocal) : new Date();
      if (!initialDateTimeLocal) {
        start.setMinutes(0, 0, 0);
        start.setHours(start.getHours() + 1);
      }
      const end = new Date(start.getTime() + 60 * 60_000);
      setStartLocal(toLocalInput(start));
      setEndLocal(toLocalInput(end));
      setLocation('');
      setDescription('');
    }
  }, [open, editingEvent, initialDateTimeLocal, writableTargets]);

  const handleToggleAllDay = (next: boolean) => {
    setAllDay(next);
    if (next) {
      setStartLocal((prev) => prev.slice(0, 10));
      setEndLocal((prev) => prev.slice(0, 10));
    } else {
      setStartLocal((prev) => (prev.length === 10 ? `${prev}T09:00` : prev));
      setEndLocal((prev) => (prev.length === 10 ? `${prev}T10:00` : prev));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || !targetKey) return;
    const [accountId, calendarId] = targetKey.split(':::');
    if (!accountId || !calendarId) return;

    setSubmitting(true);
    try {
      await onSaveEvent({
        accountId,
        calendarId,
        eventId: editingEvent?.id,
        payload: {
          summary: summary.trim(),
          description: description.trim() || undefined,
          location: location.trim() || undefined,
          allDay,
          startLocal,
          endLocal: endLocal || startLocal,
        },
      });
      dialogRef.current?.close();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingEvent) return;
    setSubmitting(true);
    try {
      await onDeleteEvent(editingEvent);
      dialogRef.current?.close();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="event-dialog-title">
      <form className="dialog-inner" onSubmit={handleSubmit}>
        <div className="dialog-header">
          <h1 id="event-dialog-title">
            <Calendar size={17} style={{ verticalAlign: 'text-bottom', marginInlineEnd: '0.35rem' }} />
            {editingEvent ? 'Editar Evento' : 'Novo Evento no Google Calendar'}
          </h1>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        {writableTargets.length === 0 ? (
          <p className="hint-text">
            Conecte pelo menos uma conta Google na barra lateral do Calendário para criar ou editar eventos.
          </p>
        ) : (
          <>
            <div className="field">
              <label htmlFor="event-summary">Título do evento</label>
              <input
                id="event-summary"
                type="text"
                className="notion-title-input"
                placeholder="Ex: Daily, Alinhamento, Revisão RDM..."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="field">
              <label htmlFor="event-calendar-target">Conta &amp; Calendário</label>
              <select
                id="event-calendar-target"
                className="text-input"
                value={targetKey}
                onChange={(e) => setTargetKey(e.target.value)}
                disabled={Boolean(editingEvent)}
              >
                {writableTargets.map((t) => (
                  <option
                    key={`${t.accountId}:::${t.calendarId}`}
                    value={`${t.accountId}:::${t.calendarId}`}
                  >
                    {t.calendarSummary} ({t.accountEmail})
                  </option>
                ))}
              </select>
            </div>

            <div className="dialog-section">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="hint-text" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Clock size={14} /> Horário
                </span>
                <label className="ocr-chip-toggle">
                  <input
                    type="checkbox"
                    checked={allDay}
                    onChange={(e) => handleToggleAllDay(e.target.checked)}
                  />
                  Dia inteiro
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                <div className="field">
                  <label htmlFor="event-start">Início</label>
                  <input
                    id="event-start"
                    type={allDay ? 'date' : 'datetime-local'}
                    className="text-input"
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="event-end">Fim</label>
                  <input
                    id="event-end"
                    type={allDay ? 'date' : 'datetime-local'}
                    className="text-input"
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="field">
              <label htmlFor="event-location">
                <MapPin size={13} style={{ verticalAlign: 'text-bottom', marginInlineEnd: '0.25rem' }} />
                Local / Link da reunião (opcional)
              </label>
              <input
                id="event-location"
                type="text"
                className="text-input"
                placeholder="Google Meet, sala ou endereço..."
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="event-desc">Descrição (opcional)</label>
              <textarea
                id="event-desc"
                className="text-input"
                rows={3}
                style={{ minHeight: '76px', resize: 'vertical' }}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="dialog-footer" style={{ justifyContent: editingEvent ? 'space-between' : 'flex-end' }}>
              {editingEvent && (
                <div>
                  {confirmingDelete ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                      onClick={handleDelete}
                      disabled={submitting}
                    >
                      <Trash2 size={14} /> Confirmar exclusão
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--danger)' }}
                      onClick={() => setConfirmingDelete(true)}
                    >
                      <Trash2 size={14} /> Excluir
                    </button>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => dialogRef.current?.close()}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Salvando...' : editingEvent ? 'Salvar alterações' : 'Criar evento'}
                </button>
              </div>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
