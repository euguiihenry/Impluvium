import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Chip, ScrollShadow } from '@heroui/react';
import {
  Calendar,
  Check,
  Edit3,
  ListChecks,
  Pause,
  Play,
  Square,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { ResponsiveModal } from '../../components/dialogs/ResponsiveModal';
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
import { sortTasksByPriority, type PriorityTask, type TaskLabel, type UserCategory } from '../../lib/priority';
import type { ProjectsGoalsState } from '../../lib/projectsGoals';
import { cn } from '../../lib/utils';

interface CronosTimerViewProps {
  activeSession: ActiveCronosSession | null;
  entries: CronosTimeEntry[];
  tasks: PriorityTask[];
  categories?: UserCategory[];
  labels?: TaskLabel[];
  projectsGoals?: ProjectsGoalsState;
  googleAccounts: GoogleAccountConnection[];
  ratioCalendarId?: string | null;
  onStartManual: (title: string, project?: string, goalName?: string, department?: string) => void;
  onStartFromTask: (task: PriorityTask) => void;
  onEditTask?: (task: PriorityTask) => void;
  onStartFromEvent: (event: GoogleCalendarEventItem, calendarName?: string) => void;
  onPause: () => void;
  onResume: () => void;
  onStopAndSave: () => void;
  onDiscard: () => void;
  onUpdateActiveStartTime?: (newStartedAt: number) => void;
  onUpdateEntryTimes?: (id: string, startedAt: number, endedAt: number) => void;
  onSyncEntryToCalendar?: (entry: CronosTimeEntry) => void;
  onDeleteEntry: (id: string) => void;
}

function toDatetimeLocalValue(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toTimeValue(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CronosTimerView({
  activeSession,
  entries,
  tasks,
  categories,
  labels = [],
  projectsGoals,
  googleAccounts,
  ratioCalendarId,
  onStartManual,
  onStartFromTask,
  onEditTask,
  onStartFromEvent,
  onPause,
  onResume,
  onStopAndSave,
  onDiscard,
  onUpdateActiveStartTime,
  onUpdateEntryTimes,
  onSyncEntryToCalendar,
  onDeleteEntry,
}: CronosTimerViewProps) {
  const [editingEntry, setEditingEntry] = useState<{
    id: string;
    title: string;
    startLocal: string;
    endLocal: string;
  } | null>(null);
  const [manualTitle, setManualTitle] = useState('');
  const [selectedProject, setSelectedProject] = useState('');
  const [selectedGoal, setSelectedGoal] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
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
        .filter(({ ev, calName }) => {
          if (isRatioMirrorEvent(ev, ratioCalendarId)) return false;
          if (ratioCalendarId && ev.calendarId === ratioCalendarId) return false;
          if (calName.trim().toLowerCase() === 'impluvium') return false;
          if (ev.extendedProperties?.private?.impluviumKind === 'cronos-entry') return false;
          return true;
        })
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

  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  // Card "Iniciar de uma tarefa": apenas tarefas de hoje OU tarefas sem data
  const openTasks = useMemo(
    () =>
      sortTasksByPriority(
        tasks.filter((t) => {
          if (t.completed) return false;
          if (!t.scheduledAt) return true;
          return t.scheduledAt.slice(0, 10) === todayIso;
        }),
        categories,
      ).slice(0, 20),
    [tasks, categories, todayIso],
  );

  // Busca ao vivo no campo do nome do cronômetro (todas tarefas pendentes + eventos de hoje)
  const searchMatches = useMemo(() => {
    const q = manualTitle.trim().toLowerCase();
    if (!q) return { tasks: [] as PriorityTask[], events: [] as Array<{ ev: GoogleCalendarEventItem; calName: string }> };
    const matchedTasks = tasks
      .filter((t) => !t.completed && t.title.toLowerCase().includes(q))
      .slice(0, 6);
    const matchedEvents = todayEvents
      .filter(({ ev }) => (ev.summary || '').toLowerCase().includes(q))
      .slice(0, 6);
    return { tasks: matchedTasks, events: matchedEvents };
  }, [manualTitle, tasks, todayEvents]);

  const recentEntries = useMemo(
    () => entries.filter((e) => !e.deletedAt).slice(0, 12),
    [entries],
  );

  const elapsedSec = activeSession ? getActiveSessionElapsedSec(activeSession, tickNow) : 0;
  const isRunning = Boolean(activeSession && activeSession.segmentStartedAt !== null);

  const handleManualSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    onStartManual(
      manualTitle.trim() || 'Sessão livre',
      selectedProject.trim() || undefined,
      selectedGoal.trim() || undefined,
      selectedDept.trim() || undefined,
    );
    setManualTitle('');
    setSelectedProject('');
    setSelectedGoal('');
    setSelectedDept('');
    setSuggestionsOpen(false);
  };

  // Detect inline Toggl-style triggers: @ (Projeto), !! (Meta), # (Departamento)
  const activeTrigger = useMemo(() => {
    const projectMatch = manualTitle.match(/(?:^|\s)@([^\s@#!]*)$/);
    if (projectMatch) {
      return {
        kind: 'project' as const,
        query: projectMatch[1].toLowerCase(),
        raw: `@${projectMatch[1]}`,
      };
    }
    const goalMatch = manualTitle.match(/(?:^|\s)!!([^\s@#!]*)$/);
    if (goalMatch) {
      return {
        kind: 'goal' as const,
        query: goalMatch[1].toLowerCase(),
        raw: `!!${goalMatch[1]}`,
      };
    }
    const deptMatch = manualTitle.match(/(?:^|\s)#([^\s@#!]*)$/);
    if (deptMatch) {
      return {
        kind: 'dept' as const,
        query: deptMatch[1].toLowerCase(),
        raw: `#${deptMatch[1]}`,
      };
    }
    return null;
  }, [manualTitle]);

  const stripTriggerFromTitle = (rawToken: string) => {
    setManualTitle((prev) =>
      prev
        .replace(new RegExp(`(?:^|\\s)${rawToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), '')
        .trimStart(),
    );
  };

  const projectSuggestions = useMemo(() => {
    if (activeTrigger?.kind !== 'project') return [];
    const q = activeTrigger.query;
    return (projectsGoals?.projects ?? [])
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [projectsGoals?.projects, activeTrigger]);

  const goalSuggestions = useMemo(() => {
    if (activeTrigger?.kind !== 'goal') return [];
    const q = activeTrigger.query;
    return (projectsGoals?.goals ?? [])
      .filter((g) => !q || g.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [projectsGoals?.goals, activeTrigger]);

  const deptSuggestions = useMemo(() => {
    if (activeTrigger?.kind !== 'dept') return [];
    const q = activeTrigger.query;
    const list: Array<{ key: string; label: string; kind: string }> = [
      ...(projectsGoals?.subDepartments ?? []).map((sd) => ({
        key: `sd:${sd.id}`,
        label: `${sd.code} — ${sd.name}`,
        kind: sd.parentLabelName,
      })),
      ...labels.map((l) => ({
        key: `lbl:${l.id}`,
        label: l.name,
        kind: 'Grande Depto.',
      })),
    ];
    return list.filter((d) => !q || d.label.toLowerCase().includes(q)).slice(0, 10);
  }, [projectsGoals?.subDepartments, labels, activeTrigger]);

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
                <Chip size="sm" variant="soft" className="h-5 rounded-full bg-surface-secondary px-2 text-[11px] text-muted">
                  {activeSession.sourceKind === 'task'
                    ? 'Ratio'
                    : activeSession.sourceKind === 'event'
                      ? 'Calendário'
                      : 'Livre'}
                </Chip>
                {activeSession.project && (
                  <Chip size="sm" variant="soft" className="h-5 rounded-full bg-surface-secondary px-2 text-[11px] text-foreground">
                    {activeSession.project}
                  </Chip>
                )}
                {activeSession.goalName && (
                  <Chip size="sm" variant="soft" className="h-5 rounded-full bg-accent/15 px-2 text-[11px] text-foreground">
                    {activeSession.goalName}
                  </Chip>
                )}
                {activeSession.department && (
                  <Chip size="sm" variant="soft" className="h-5 rounded-full bg-surface-secondary px-2 text-[11px] text-muted">
                    {activeSession.department}
                  </Chip>
                )}
              </div>
              <h3 className="truncate text-lg font-semibold text-foreground">
                {activeSession.title}
              </h3>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                <span>
                  Ao concluir, o bloco real será salvo no calendário <strong>Impluvium</strong>.
                </span>
                {onUpdateActiveStartTime && (
                  <label className="inline-flex items-center gap-1.5">
                    <span>Início:</span>
                    <input
                      type="time"
                      aria-label="Editar horário de início do cronômetro"
                      value={toTimeValue(activeSession.startedAt)}
                      onChange={(e) => {
                        const [hh, mm] = e.target.value.split(':').map(Number);
                        if (!Number.isFinite(hh) || !Number.isFinite(mm)) return;
                        const d = new Date(activeSession.startedAt);
                        d.setHours(hh, mm, 0, 0);
                        onUpdateActiveStartTime(d.getTime());
                      }}
                      className="h-7 rounded-md border border-field-border bg-field px-1.5 text-xs text-foreground tabular-nums"
                    />
                  </label>
                )}
              </div>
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
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <div className="relative flex flex-wrap items-center gap-2 rounded-xl border border-field-border bg-field px-3 py-1.5 focus-within:ring-2 focus-within:ring-accent">
              <Timer size={18} className="shrink-0 text-accent" />

              <input
                type="text"
                value={manualTitle}
                onFocus={() => setSuggestionsOpen(true)}
                onBlur={() => setTimeout(() => setSuggestionsOpen(false), 150)}
                onChange={(e) => {
                  setManualTitle(e.target.value);
                  setSuggestionsOpen(true);
                }}
                id="cronos-activity-input"
                name="cronos-activity-input"
                aria-label="Atividade atual"
                placeholder="No que você está trabalhando agora?"
                className="min-w-[180px] flex-1 bg-transparent py-1.5 text-sm text-foreground placeholder:text-muted focus:outline-none"
              />

              {/* Selected inline pills (Toggl Track style) */}
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedProject && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-medium text-foreground">
                    @{selectedProject}
                    <button
                      type="button"
                      aria-label="Remover projeto"
                      onClick={() => setSelectedProject('')}
                      className="text-muted hover:text-foreground"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}
                {selectedGoal && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-0.5 text-xs font-medium text-foreground">
                    !! {selectedGoal}
                    <button
                      type="button"
                      aria-label="Remover meta"
                      onClick={() => setSelectedGoal('')}
                      className="text-muted hover:text-foreground"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}
                {selectedDept && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-0.5 text-xs font-medium text-foreground">
                    #{selectedDept}
                    <button
                      type="button"
                      aria-label="Remover departamento"
                      onClick={() => setSelectedDept('')}
                      className="text-muted hover:text-foreground"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}
              </div>

              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="h-9 shrink-0 gap-1.5 rounded-lg px-4 font-semibold"
              >
                <Play size={15} />
                <span>Iniciar</span>
              </Button>

              {/* Unified floating dropdown: @Projeto | !!Meta | #Departamento | Tarefas & Eventos */}
              {suggestionsOpen &&
                (activeTrigger
                  ? projectSuggestions.length > 0 ||
                    goalSuggestions.length > 0 ||
                    deptSuggestions.length > 0
                  : searchMatches.tasks.length > 0 || searchMatches.events.length > 0) && (
                  <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-64 overflow-y-auto rounded-xl bg-overlay p-1.5 shadow-xl">
                    {activeTrigger?.kind === 'project' && (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                          Projetos (@)
                        </p>
                        {projectSuggestions.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              setSelectedProject(p.name);
                              stripTriggerFromTitle(activeTrigger.raw);
                            }}
                            className="block w-full truncate rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-surface-secondary"
                          >
                            @{p.name}
                          </button>
                        ))}
                      </div>
                    )}

                    {activeTrigger?.kind === 'goal' && (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                          Metas (!!)
                        </p>
                        {goalSuggestions.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              setSelectedGoal(g.name);
                              stripTriggerFromTitle(activeTrigger.raw);
                            }}
                            className="block w-full truncate rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-surface-secondary"
                          >
                            !! {g.name}
                          </button>
                        ))}
                      </div>
                    )}

                    {activeTrigger?.kind === 'dept' && (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                          Departamentos (#)
                        </p>
                        {deptSuggestions.map((d) => (
                          <button
                            key={d.key}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              setSelectedDept(d.label);
                              stripTriggerFromTitle(activeTrigger.raw);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-surface-secondary"
                          >
                            <span className="truncate">#{d.label}</span>
                            <span className="shrink-0 text-[10px] text-muted">{d.kind}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {!activeTrigger && searchMatches.tasks.length > 0 && (
                      <div className="mb-1">
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                          Tarefas (Ratio)
                        </p>
                        {searchMatches.tasks.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              onStartFromTask(t);
                              setManualTitle('');
                              setSuggestionsOpen(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-surface-secondary"
                          >
                            <span className="flex min-w-0 items-center gap-1.5 truncate">
                              <ListChecks size={13} className="shrink-0 text-accent" />
                              <span className="truncate">{t.title}</span>
                            </span>
                            <Play size={12} className="shrink-0 text-muted" />
                          </button>
                        ))}
                      </div>
                    )}

                    {!activeTrigger && searchMatches.events.length > 0 && (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                          Eventos de hoje
                        </p>
                        {searchMatches.events.map(({ ev, calName }) => (
                          <button
                            key={ev.id}
                            type="button"
                            onMouseDown={(evClick) => {
                              evClick.preventDefault();
                              onStartFromEvent(ev, calName);
                              setManualTitle('');
                              setSuggestionsOpen(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-surface-secondary"
                          >
                            <span className="flex min-w-0 items-center gap-1.5 truncate">
                              <Calendar size={13} className="shrink-0 text-accent" />
                              <span className="truncate">{ev.summary || '(Sem título)'}</span>
                            </span>
                            <Play size={12} className="shrink-0 text-muted" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
            </div>

            <p className="px-1 text-[11px] text-muted">
              Atalhos no campo: digite <code className="rounded bg-surface-secondary px-1">@</code> para Projeto,{' '}
              <code className="rounded bg-surface-secondary px-1">!!</code> para Meta e{' '}
              <code className="rounded bg-surface-secondary px-1">#</code> para Departamento (ou digite o nome de uma tarefa/evento).
            </p>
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
                        <div className="flex items-center gap-1 shrink-0">
                          {onEditTask && (
                            <Button
                              isIconOnly
                              size="sm"
                              variant="ghost"
                              aria-label={`Editar tarefa ${task.title}`}
                              onPress={() => onEditTask(task)}
                              className="h-8 w-8 rounded-lg text-muted hover:text-foreground"
                            >
                              <Edit3 size={13} />
                            </Button>
                          )}
                          <Button
                            isIconOnly
                            size="sm"
                            variant={isThisActive ? 'primary' : 'secondary'}
                            aria-label={`Iniciar cronômetro em ${task.title}`}
                            onPress={() => onStartFromTask(task)}
                            className="h-8 w-8 rounded-lg"
                          >
                            <Play size={13} />
                          </Button>
                        </div>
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

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                      {formatDurationHuman(entry.durationSec)}
                    </span>
                    {!entry.calendarEventId && onSyncEntryToCalendar && (
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        aria-label={`Anexar ${entry.title} ao calendário Impluvium`}
                        onPress={() => onSyncEntryToCalendar(entry)}
                        className="h-7 w-7 rounded-lg text-muted hover:text-accent"
                      >
                        <Calendar size={13} />
                      </Button>
                    )}
                    {onUpdateEntryTimes && (
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        aria-label={`Editar horários de ${entry.title}`}
                        onPress={() =>
                          setEditingEntry({
                            id: entry.id,
                            title: entry.title,
                            startLocal: toDatetimeLocalValue(entry.startedAt),
                            endLocal: toDatetimeLocalValue(
                              entry.endedAt ?? entry.startedAt + entry.durationSec * 1000,
                            ),
                          })
                        }
                        className="h-7 w-7 rounded-lg text-muted hover:text-foreground"
                      >
                        <Edit3 size={13} />
                      </Button>
                    )}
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

      <ResponsiveModal
        isOpen={Boolean(editingEntry)}
        onOpenChange={(open) => {
          if (!open) setEditingEntry(null);
        }}
        title={editingEntry ? `Editar horários — ${editingEntry.title}` : 'Editar horários'}
        size="sm"
        footer={
          <div className="flex w-full items-center justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onPress={() => setEditingEntry(null)}
              className="rounded-lg"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              variant="primary"
              onPress={() => {
                if (!editingEntry || !onUpdateEntryTimes) return;
                const s = new Date(editingEntry.startLocal).getTime();
                const e = new Date(editingEntry.endLocal).getTime();
                if (!Number.isFinite(s) || !Number.isFinite(e)) return;
                onUpdateEntryTimes(editingEntry.id, s, e);
                setEditingEntry(null);
              }}
              className="rounded-lg font-semibold"
            >
              Salvar horários
            </Button>
          </div>
        }
      >
        {editingEntry && (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                Início
              </label>
              <input
                type="datetime-local"
                value={editingEntry.startLocal}
                onChange={(e) =>
                  setEditingEntry({ ...editingEntry, startLocal: e.target.value })
                }
                className="h-10 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                Fim
              </label>
              <input
                type="datetime-local"
                value={editingEntry.endLocal}
                onChange={(e) =>
                  setEditingEntry({ ...editingEntry, endLocal: e.target.value })
                }
                className="h-10 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground"
              />
            </div>
          </div>
        )}
      </ResponsiveModal>
    </div>
  );
}
