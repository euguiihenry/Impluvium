import { useEffect, useState } from 'react';
import { Button, Card, Chip } from '@heroui/react';
import { ArrowRight, Calendar, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import type { DisplayCalendarEvent } from '../../lib/calendarBlocking';
import { calculateTaskPriority, type PriorityTask, type UserCategory } from '../../lib/priority';

interface NowCardProps {
  nextEvent?: DisplayCalendarEvent | null;
  topTask?: PriorityTask | null;
  categories?: UserCategory[];
  onOpenEventInCalendar?: (ev: DisplayCalendarEvent) => void;
  onCompleteTask?: (task: PriorityTask) => void;
  onOpenQuickAdd: () => void;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diffMin = Math.round((targetMs - nowMs) / 60_000);
  if (diffMin <= 0) return 'Agora';
  if (diffMin < 60) return `em ${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `em ${h}h ${m}m` : `em ${h}h`;
}

export function NowCard({
  nextEvent,
  topTask,
  categories,
  onOpenEventInCalendar,
  onCompleteTask,
  onOpenQuickAdd,
}: NowCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  if (nextEvent) {
    const startIso = nextEvent.start?.dateTime;
    const endIso = nextEvent.end?.dateTime;
    const startMs = startIso ? new Date(startIso).getTime() : 0;
    const endMs = endIso ? new Date(endIso).getTime() : 0;
    const isOngoing = startMs > 0 && nowMs >= startMs && nowMs < endMs;
    const timeRange =
      startIso && endIso
        ? `${new Date(startIso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} – ${new Date(endIso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
        : 'Hoje';

    return (
      <Card className="h-full rounded-xl bg-accent/10 p-4 md:p-5">
        <Card.Header className="flex flex-row items-center justify-between gap-2 pb-2">
          <div className="flex items-center gap-2">
            <Chip size="sm" variant="soft" className="h-5 bg-accent text-accent-foreground font-semibold rounded-full">
              {isOngoing ? 'Em andamento' : 'Próximo evento'}
            </Chip>
            {startMs > 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-muted">
                <Clock size={13} />
                {isOngoing ? 'Acontecendo agora' : formatCountdown(startMs, nowMs)}
              </span>
            )}
          </div>
          <span className="text-xs font-medium tabular-nums text-muted">{timeRange}</span>
        </Card.Header>

        <Card.Content className="space-y-3">
          <h3 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
            {nextEvent.summary || '(Sem título)'}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenEventInCalendar && (
              <Button
                variant="primary"
                size="sm"
                onPress={() => onOpenEventInCalendar(nextEvent)}
                className="rounded-lg gap-1.5 font-semibold"
              >
                <Calendar size={15} />
                <span>Abrir no Calendário</span>
                <ArrowRight size={14} />
              </Button>
            )}
          </div>
        </Card.Content>
      </Card>
    );
  }

  if (topTask) {
    const { score } = calculateTaskPriority(topTask, categories);

    return (
      <Card className="h-full rounded-xl bg-accent/10 p-4 md:p-5">
        <Card.Header className="flex flex-row items-center justify-between gap-2 pb-2">
          <Chip size="sm" variant="soft" className="h-5 bg-accent text-accent-foreground font-semibold rounded-full">
            Prioridade #1 do Ratio
          </Chip>
          {score !== null && (
            <span className="text-xs font-semibold tabular-nums text-muted">
              P{String(score).padStart(2, '0')}
            </span>
          )}
        </Card.Header>

        <Card.Content className="space-y-3">
          <h3 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
            {topTask.title}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {onCompleteTask && (
              <Button
                variant="primary"
                size="sm"
                onPress={() => onCompleteTask(topTask)}
                className="rounded-lg gap-1.5 font-semibold"
              >
                <CheckCircle2 size={15} />
                <span>Concluir tarefa</span>
              </Button>
            )}
          </div>
        </Card.Content>
      </Card>
    );
  }

  return (
    <Card className="h-full rounded-xl bg-accent/10 p-4 md:p-5">
      <Card.Content className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-accent">
            <Sparkles size={16} />
            <span className="text-xs font-semibold uppercase tracking-wider">Dia livre</span>
          </div>
          <h3 className="text-base font-bold text-foreground">
            Nenhum evento próximo ou tarefa pendente
          </h3>
          <p className="text-xs text-muted">
            Aproveite para planejar seu próximo bloco de foco ou adicionar uma tarefa.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onPress={onOpenQuickAdd}
          className="shrink-0 rounded-lg font-semibold"
        >
          Criar algo agora
        </Button>
      </Card.Content>
    </Card>
  );
}
