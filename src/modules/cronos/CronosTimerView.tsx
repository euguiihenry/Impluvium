import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Chip, Input, ScrollShadow } from '@heroui/react';
import {
  Calendar,
  Check,
  ListChecks,
  Pause,
  Play,
  Square,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDurationHms,
  formatDurationHuman,
  getActiveSessionElapsedSec,
  type ActiveCronosSession,
  type CronosTimeEntry,
} from '../../lib/cronos';
import {
  listCalendarEventsForRange,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from '../../lib/googleCalendar';
import { isRatioMirrorEvent } from '../../lib/ratioCalendarMirror';
import { sortTasksByPriority, type PriorityTask, type UserCategory } from '../../lib/priority';
import { cn } from '../../lib/utils';

interface CronosTimerViewProps {
  activeSession: ActiveCronosSession | null;
  entries: CronosTimeEntry[];
  tasks: PriorityTask[];
  categories?: UserCategory[];
  googleAccounts: GoogleAccountConnection[];
  ratioCalendarId?: string | null;
  onStartManual: (title: string, project?: string) => void;
  onStartFromTask: (task: PriorityTask) => void;
  onStartFromEvent: (event: GoogleCalendarEventItem, calendarName?: string) => void;
  onPause: () => void;
  onResume: () => void;
  onStopAndSave: () => void;
  onDiscard: () => void;
  onDeleteEntry: (id: string) => void;
}

export function CronosTimerView({
  activeSession,
  entries,
  tasks,
  categories,
  googleAccounts,
  ratioCalendarId,
  onStartManual,
  onStartFromTask,
  onStartFromEvent,
  onPause,
  onResume,
  onStopAndSave,
  onDiscard,
  onDeleteEntry,
}: CronosTimerViewProps) {
  const [manualTitle, setManualTitle] = useState('');
  const [manualProject, setManualProject] = useState('');
  const [tickNow, setTickNow] = useState(() => Date.now());
  const [todayEvents, setTodayEvents] = useState<Array<{ ev: GoogleCalendarEventItem; calName: string }>>([]);

  useEffect(() => {
    if (!activeSession || activeSession.segmentStartedAt === null) return;
    setTickNow(Date.now());
    const id = window.setInterval(() => setTickNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeSession]);

  useEffect(() => {
    if (googleAccounts.length === 0) {
      setTodayEvents([]);
      return;
    }
    let active = true;
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    Promise.all(
      googleAccounts.map((acc) =>
        listCalendarEventsForRange(acc, start, end)
          .then((list) =>
            list.map((ev) => ({
              ev,
              calName:
                acc.calendars.find((c) => c.id === ev.calendarId)?.summary || acc.email,
            })),
          )
          .catch(() => []),
      ),
    ).then((groups) => {
      if (!active) return;
      const merged = groups
        .flat()
        .filter(({ ev }) => !isRatioMirrorEvent(ev, ratioCalendarId))
        .filter(({ ev }) => Boolean(ev.start?.dateTime))
        .sort(
          (a, b) =>
            new Date(a.ev.start!.dateTime!).getTime() -
            new Date(b.ev.start!.dateTime!).getTime(),
        );
      setTodayEvents(merged);
    });
    return () => {
      active = false;
    };
  }, [googleAccounts, ratioCalendarId]);

  const openTasks = useMemo(
    () => sortTasksByPriority(tasks.filter((t) => !t.completed), categories).slice(0, 12),
    [tasks, categories],
  );

  const recentEntries = useMemo(
    () => entries.filter((e) => !e.deletedAt).slice(0, 12),
    [entries],
  );

  const elapsedSec = activeSession ? getActiveSessionElapsedSec(activeSession, tickNow) : 0;
  const isRunning = Boolean(activeSession && activeSession.segmentStartedAt !== null);

  const handleManualSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    onStartManual(manualTitle.trim() || 'Sessão livre', manualProject.trim() || undefined);
    setManualTitle('');
    setManualProject('');
  };

  return (
    <div className="space-y-4">
      {/* Main Timer Bar (OpenTickly-inspired) */}
      <Card className="rounded-xl bg-surface p-4 md:p-5">
        {activeSession ? (
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Chip
                  size="sm"
                  variant="soft"
                  className={cn(
                    'h-5 rounded-full px-2 text-xs font-medium',
                    isRunning
                      ? 'bg-accent/20 text-foreground'
                      : 'bg-surface-secondary text-muted',
                  )}
                >
                  {isRunning ? 'Em execução' : 'Pausado'}
                </Chip>
                <span className="text-xs text-muted">
                  {activeSession.sourceKind === 'task'
                    ? 'Tarefa (Ratio)'
                    : activeSession.sourceKind === 'event'
                      ? 'Evento (Calendário)'
                      : 'Sessão livre'}
                  {activeSession.project ? ` · ${activeSession.project}` : ''}
                </span>
              </div>
              <h3 className="truncate text-lg font-semibold text-foreground">
                {activeSession.title}
              </h3>
              <p className="text-xs text-muted">
                Ao concluir, o bloco real será salvo no calendário <strong>Impluvium</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-3xl font-bold tabular-nums text-foreground sm:text-4xl">
                {formatDurationHms(elapsedSec)}
              </span>

              <div className="flex items-center gap-2">
                {isRunning ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={onPause}
                    className="h-9 gap-1.5 rounded-lg"
                  >
                    <Pause size={15} />
                    <span>Pausar</span>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={onResume}
                    className="h-9 gap-1.5 rounded-lg"
                  >
                    <Play size={15} />
                    <span>Retomar</span>
                  </Button>
                )}

                <Button
                  size="sm"
                  variant="primary"
                  onPress={onStopAndSave}
                  className="h-9 gap-1.5 rounded-lg font-semibold"
                >
                  <Square size={14} />
                  <span>Concluir</span>
                </Button>

                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label="Descartar sessão"
                  onPress={onDiscard}
                  className="h-9 w-9 rounded-lg text-muted hover:text-danger"
                >
                  <X size={16} />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleManualSubmit} className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Timer size={18} className="shrink-0 text-accent" />
              <Input
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="No que você está trabalhando agora?"
                className="w-full rounded-lg"
              />
            </div>
            <Input
              value={manualProject}
              onChange={(e) => setManualProject(e.target.value)}
              placeholder="Projeto / categoria (opcional)"
              className="w-full rounded-lg md:w-52"
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="h-9 shrink-0 gap-1.5 rounded-lg px-4 font-semibold"
            >
              <Play size={15} />
              <span>Iniciar</span>
            </Button>
          </form>
        )}
      </Card>

      {/* Quick Start from Tasks & Today's Events */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <Card.Header className="flex flex-row items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <ListChecks size={16} className="text-accent" />
              <Card.Title className="text-sm font-semibold text-foreground">
                Iniciar de uma tarefa (Ratio)
              </Card.Title>
            </div>
            <span className="text-xs text-muted tabular-nums">{openTasks.length}</span>
          </Card.Header>
          <Card.Content>
            {openTasks.length === 0 ? (
              <p className="py-2 text-xs text-muted">Nenhuma tarefa aberta no Ratio.</p>
            ) : (
              <ScrollShadow className="max-h-[260px] overflow-y-auto pr-1">
                <ul className="divide-y divide-separator">
                  {openTasks.map((task) => {
                    const isThisActive = activeSession?.taskId === task.id;
                    return (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {task.title}
                          </p>
                          {(task.category || task.labels?.[0]) && (
                            <p className="truncate text-xs text-muted">
                              {task.labels?.[0] || task.category}
                            </p>
                          )}
                        </div>
                        <Button
                          isIconOnly
                          size="sm"
                          variant={isThisActive ? 'primary' : 'secondary'}
                          aria-label={`Iniciar cronômetro em ${task.title}`}
                          onPress={() => onStartFromTask(task)}
                          className="h-8 w-8 shrink-0 rounded-lg"
                        >
                          <Play size={13} />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </ScrollShadow>
            )}
          </Card.Content>
        </Card>

        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <Card.Header className="flex flex-row items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-accent" />
              <Card.Title className="text-sm font-semibold text-foreground">
                Iniciar de um evento de hoje
              </Card.Title>
            </div>
            <span className="text-xs text-muted tabular-nums">{todayEvents.length}</span>
          </Card.Header>
          <Card.Content>
            {todayEvents.length === 0 ? (
              <p className="py-2 text-xs text-muted">
                {googleAccounts.length === 0
                  ? 'Conecte uma conta Google para iniciar cronômetros a partir de eventos.'
                  : 'Nenhum evento com horário hoje.'}
              </p>
            ) : (
              <ScrollShadow className="max-h-[260px] overflow-y-auto pr-1">
                <ul className="divide-y divide-separator">
                  {todayEvents.map(({ ev, calName }) => {
                    const isThisActive = activeSession?.eventId === ev.id;
                    const startLabel = ev.start?.dateTime
                      ? new Date(ev.start.dateTime).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';
                    return (
                      <li
                        key={ev.id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {ev.summary || '(Sem título)'}
                          </p>
                          <p className="truncate text-xs text-muted">
                            {startLabel ? `${startLabel} · ` : ''}
                            {calName}
                          </p>
                        </div>
                        <Button
                          isIconOnly
                          size="sm"
                          variant={isThisActive ? 'primary' : 'secondary'}
                          aria-label={`Iniciar cronômetro em ${ev.summary || 'evento'}`}
                          onPress={() => onStartFromEvent(ev, calName)}
                          className="h-8 w-8 shrink-0 rounded-lg"
                        >
                          <Play size={13} />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </ScrollShadow>
            )}
          </Card.Content>
        </Card>
      </div>

      {/* Recent Time Entries */}
      <Card className="rounded-xl bg-surface p-4 md:p-5">
        <Card.Header className="flex flex-row items-center justify-between gap-2 pb-2">
          <Card.Title className="text-sm font-semibold text-foreground">
            Sessões recentes
          </Card.Title>
          <span className="text-xs text-muted tabular-nums">
            {recentEntries.length} exibida(s)
          </span>
        </Card.Header>
        <Card.Content>
          {recentEntries.length === 0 ? (
            <p className="py-3 text-xs text-muted">
              Nenhuma sessão registrada ainda. Inicie o cronômetro acima ou escolha uma tarefa/evento.
            </p>
          ) : (
            <ul className="divide-y divide-separator">
              {recentEntries.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {entry.title}
                      </span>
                      {entry.project && (
                        <Chip
                          size="sm"
                          variant="soft"
                          className="h-5 rounded-full bg-surface-secondary px-2 text-xs text-muted"
                        >
                          {entry.project}
                        </Chip>
                      )}
                      {entry.calendarEventId && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[11px] text-success"
                          title="Espelhado no calendário Impluvium"
                        >
                          <Check size={12} /> Impluvium
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted tabular-nums">
                      {new Date(entry.startedAt).toLocaleDateString('pt-BR')} ·{' '}
                      {new Date(entry.startedAt).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {entry.endedAt
                        ? ` – ${new Date(entry.endedAt).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                      {formatDurationHuman(entry.durationSec)}
                    </span>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-label={`Excluir sessão ${entry.title}`}
                      onPress={() => onDeleteEntry(entry.id)}
                      className="h-7 w-7 rounded-lg text-muted hover:text-danger"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card.Content>
      </Card>
    </div>
  );
}
