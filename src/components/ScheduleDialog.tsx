import { useEffect, useState } from 'react';
import { Button, Input } from '@heroui/react';
import { CalendarPlus } from 'lucide-react';
import type { PriorityTask } from '../lib/priority';
import { ResponsiveModal } from './dialogs/ResponsiveModal';
import { cn } from '../lib/utils';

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

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120] as const;

export function ScheduleDialog({ task, onClose, onConfirmSchedule }: ScheduleDialogProps) {
  const [dateTime, setDateTime] = useState('');
  const [duration, setDuration] = useState(45);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (task) {
      setDateTime(defaultLocalDatetime(task.scheduledAt));
      setDuration(task.durationMinutes ?? (task.taskCount >= 6 ? 90 : task.taskCount <= 2 ? 30 : 45));
    }
  }, [task]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    setSubmitting(true);
    try {
      await onConfirmSchedule(task, dateTime, duration);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      isOpen={Boolean(task)}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Agendar no Google Calendar"
      size="sm"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button type="button" variant="secondary" onPress={onClose} className="rounded-xl">
            Cancelar
          </Button>
          <Button
            type="submit"
            form="schedule-dialog-form"
            variant="primary"
            isPending={submitting}
            isDisabled={submitting}
            className="gap-1.5 rounded-xl font-semibold"
          >
            <CalendarPlus size={16} />
            <span>{submitting ? 'Agendando…' : 'Criar Evento'}</span>
          </Button>
        </div>
      }
    >
      {task && (
        <form id="schedule-dialog-form" onSubmit={handleSubmit} className="space-y-4">
          <p className="text-sm font-semibold text-foreground">{task.title}</p>

          <div className="space-y-1.5">
            <label htmlFor="gcal-datetime" className="text-xs font-medium text-muted">
              Data e Hora de Início
            </label>
            <Input
              id="gcal-datetime"
              type="datetime-local"
              value={dateTime}
              onChange={(e) => setDateTime(e.target.value)}
              required
              className="w-full"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted">Duração (minutos)</span>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDuration(m)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    duration === m
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'bg-surface-secondary text-foreground hover:bg-surface-tertiary'
                  )}
                >
                  {m} min
                </button>
              ))}
            </div>
          </div>
        </form>
      )}
    </ResponsiveModal>
  );
}
