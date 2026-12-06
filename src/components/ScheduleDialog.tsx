import { useEffect, useRef, useState } from 'react';
import { CalendarPlus, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { PriorityTask } from '../lib/priority';

interface ScheduleDialogProps {
  task: PriorityTask | null;
  onClose: () => void;
  onConfirmSchedule: (task: PriorityTask, startIsoLocal: string, durationMinutes: number) => Promise<void>;
}

function defaultLocalDatetime(existing?: string): string {
  if (existing) return existing.slice(0, 16);
  const now = new Date();
  const mins = Math.ceil((now.getMinutes() + 10) / 15) * 15;
  now.setMinutes(mins, 0, 0);
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

export function ScheduleDialog({ task, onClose, onConfirmSchedule }: ScheduleDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [dateTime, setDateTime] = useState('');
  const [duration, setDuration] = useState(45);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (task) {
      setDateTime(defaultLocalDatetime(task.scheduledAt));
      setDuration(task.durationMinutes ?? (task.taskCount >= 6 ? 90 : task.taskCount <= 2 ? 30 : 45));
    }
  }, [task]);

  useModalDialog(dialogRef, Boolean(task), onClose);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    setSubmitting(true);
    try {
      await onConfirmSchedule(task, dateTime, duration);
      dialogRef.current?.close();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="schedule-dialog-title">
      <form className="dialog-inner" onSubmit={handleSubmit}>
        <div className="dialog-header">
          <h1 id="schedule-dialog-title">Agendar no Google Calendar</h1>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        {task && (
          <>
            <p style={{ margin: 0, fontWeight: 600 }}>{task.title}</p>

            <div className="field">
              <label htmlFor="gcal-datetime">Data e Hora de Início</label>
              <input
                id="gcal-datetime"
                type="datetime-local"
                className="text-input"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="gcal-duration">Duração (minutos)</label>
              <div className="pill-group">
                {[15, 30, 45, 60, 90, 120].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn btn-sm ${duration === m ? 'btn-primary' : ''}`}
                    onClick={() => setDuration(m)}
                  >
                    {m} min
                  </button>
                ))}
              </div>
            </div>

            <div className="dialog-footer">
              <button
                type="button"
                className="btn"
                onClick={() => dialogRef.current?.close()}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <CalendarPlus size={16} />
                {submitting ? 'Agendando...' : 'Criar Evento'}
              </button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
