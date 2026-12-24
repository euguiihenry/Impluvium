import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { Alert, Button, Card, Chip, ProgressBar } from '@heroui/react';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  LayoutGrid,
  List,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  buildDefaultRetrospectiveMarkdown,
  formatCycleDatePtBr,
  getCycleForDate,
  getCycleProgress,
  getPlanningYear,
  getPlanningYearForDate,
  isInRetrospectiveWeek,
  type CycleRetrospectivesMap,
  type PlanningCycle,
} from '../../lib/cycles';
import type { PriorityTask } from '../../lib/priority';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { cn } from '../../lib/utils';

interface CyclesModuleProps {
  retrospectives: CycleRetrospectivesMap;
  setRetrospectives: Dispatch<SetStateAction<CycleRetrospectivesMap>>;
  tasks: PriorityTask[];
}

type CyclesViewTab = 'current' | 'board' | 'list';

export function CyclesModule({
  retrospectives,
  setRetrospectives,
  tasks,
}: CyclesModuleProps) {
  const now = useMemo(() => new Date(), []);
  const currentPlanningYear = useMemo(() => getPlanningYearForDate(now), [now]);
  const currentCycle = useMemo(() => getCycleForDate(now), [now]);
  const inRetroWeek = useMemo(() => isInRetrospectiveWeek(now), [now]);

  const [viewTab, setViewTab] = useState<CyclesViewTab>('current');
  const [selectedYear, setSelectedYear] = useState<number>(currentPlanningYear);
  const [selectedCycleId, setSelectedCycleId] = useState<string>(currentCycle.id);

  // New important date inputs
  const [newDateValue, setNewDateValue] = useState('');
  const [newDateLabel, setNewDateLabel] = useState('');

  const planningYearObj = useMemo(() => getPlanningYear(selectedYear), [selectedYear]);
  const allShownYears = useMemo(() => {
    const yearsSet = new Set<number>([currentPlanningYear, currentPlanningYear + 1]);
    for (const retro of Object.values(retrospectives)) {
      const m = retro.cycleId.match(/^(\d{4})-c[1-4]$/);
      if (m) yearsSet.add(Number(m[1]));
    }
    return Array.from(yearsSet)
      .sort((a, b) => a - b)
      .map((y) => getPlanningYear(y));
  }, [currentPlanningYear, retrospectives]);

  const allCyclesFlat = useMemo(
    () => allShownYears.flatMap((y) => y.cycles),
    [allShownYears],
  );

  const activeCycle: PlanningCycle = useMemo(
    () => allCyclesFlat.find((c) => c.id === selectedCycleId) ?? currentCycle,
    [allCyclesFlat, selectedCycleId, currentCycle],
  );

  const activeProgress = useMemo(() => getCycleProgress(activeCycle, now), [activeCycle, now]);
  const activeRetro = retrospectives[activeCycle.id];

  // Count Ratio tasks whose dueDate falls inside the active cycle
  const cycleTaskStats = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const t of tasks) {
      const d = (t.scheduledAt || '').slice(0, 10);
      if (d && d >= activeCycle.startDate && d <= activeCycle.endDate) {
        total += 1;
        if (t.completed) done += 1;
      }
    }
    return { total, done, pending: total - done };
  }, [tasks, activeCycle.startDate, activeCycle.endDate]);

  const updateActiveRetro = (
    updater: (prev: { markdown: string; importantDates: Array<{ id: string; date: string; label: string }> }) => {
      markdown: string;
      importantDates: Array<{ id: string; date: string; label: string }>;
    },
  ) => {
    setRetrospectives((prev) => {
      const existing = prev[activeCycle.id];
      const nextVal = updater({
        markdown: existing?.markdown ?? '',
        importantDates: existing?.importantDates ?? [],
      });
      return {
        ...prev,
        [activeCycle.id]: {
          cycleId: activeCycle.id,
          markdown: nextVal.markdown,
          importantDates: nextVal.importantDates,
          updatedAt: Date.now(),
        },
      };
    });
  };

  const handleAddImportantDate = () => {
    const label = newDateLabel.trim();
    if (!newDateValue || !label) return;
    updateActiveRetro((cur) => ({
      ...cur,
      importantDates: [
        ...cur.importantDates,
        { id: `dt-${Date.now()}`, date: newDateValue, label },
      ].sort((a, b) => a.date.localeCompare(b.date)),
    }));
    setNewDateValue('');
    setNewDateLabel('');
  };

  const handleSelectCycle = (cycle: PlanningCycle) => {
    setSelectedCycleId(cycle.id);
    setSelectedYear(cycle.planningYear);
    setViewTab('current');
  };

  return (
    <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-4 px-4 py-4 sm:px-5 lg:px-6 xl:px-8">
      {/* Retrospective Week Banner (days 14–21 of Mar, Jun, Sep, Dec) */}
      {inRetroWeek && (
        <Alert status="warning" className="rounded-xl">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Semana de Retrospectiva ativa ({currentCycle.title})</Alert.Title>
            <Alert.Description>
              De 14 a 21 é a janela para revisar o ciclo {currentCycle.title} ({currentCycle.zodiac} /{' '}
              {currentCycle.season}), avaliar tarefas e preparar o próximo ciclo que inicia dia 22.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {/* Header + View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-surface text-accent">
            <Compass size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-foreground sm:text-lg">
              Anos e Ciclos
            </h2>
            <p className="text-xs text-muted">
              Ano de planejamento {currentPlanningYear} · Ciclo atual:{' '}
              <strong className="text-foreground">
                {currentCycle.title} ({currentCycle.zodiac} / {currentCycle.season})
              </strong>
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-lg bg-surface p-1">
          {(
            [
              ['current', 'Ciclo & Retrospectiva', FileText],
              ['board', 'Por Ano', LayoutGrid],
              ['list', 'Cronológico', List],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewTab(id)}
              className={cn(
                'flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                viewTab === id
                  ? 'bg-surface-secondary text-foreground shadow-xs'
                  : 'text-muted hover:text-foreground',
              )}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* VIEW 1: Active/Selected Cycle + Markdown Retrospective */}
      {viewTab === 'current' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Cycle Overview (Accent surface — 1 per screen) */}
          <div className="space-y-4 lg:col-span-5">
            <Card className="rounded-xl bg-accent/10 p-4 md:p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Ano {activeCycle.planningYear}
                  </span>
                  <h3 className="mt-0.5 text-xl font-bold text-foreground">
                    {activeCycle.title}
                  </h3>
                  <p className="text-sm font-medium text-foreground/80">
                    {activeCycle.zodiac} · {activeCycle.season}
                  </p>
                </div>
                <Chip
                  size="sm"
                  variant="soft"
                  className={cn(
                    'h-6 rounded-full px-2.5 text-xs font-semibold',
                    activeProgress.status === 'current'
                      ? 'bg-accent text-accent-foreground'
                      : activeProgress.status === 'past'
                        ? 'bg-surface text-muted'
                        : 'bg-surface text-foreground',
                  )}
                >
                  {activeProgress.status === 'current'
                    ? 'Em andamento'
                    : activeProgress.status === 'past'
                      ? 'Encerrado'
                      : 'Futuro'}
                </Chip>
              </div>

              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted tabular-nums">
                  <span>
                    {formatCycleDatePtBr(activeCycle.startDate)} →{' '}
                    {formatCycleDatePtBr(activeCycle.endDate)}
                  </span>
                  <span className="font-semibold text-foreground">{activeProgress.percent}%</span>
                </div>
                <ProgressBar
                  aria-label={`Progresso do ciclo ${activeCycle.title}`}
                  value={activeProgress.percent}
                />
                <p className="text-xs text-muted tabular-nums">
                  Dia {activeProgress.elapsedDays} de {activeProgress.totalDays} · Retrospectiva:{' '}
                  {formatCycleDatePtBr(activeCycle.retrospectiveStart)} a{' '}
                  {formatCycleDatePtBr(activeCycle.retrospectiveEnd)}
                </p>
              </div>

              {/* Quick cycle switcher */}
              <div className="mt-4 flex flex-wrap gap-1.5">
                {getPlanningYear(activeCycle.planningYear).cycles.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCycleId(c.id)}
                    className={cn(
                      'min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors',
                      c.id === activeCycle.id
                        ? 'bg-surface text-foreground font-semibold shadow-xs'
                        : 'bg-surface/50 text-muted hover:bg-surface hover:text-foreground',
                    )}
                  >
                    {c.ordinal}º · {c.season}
                  </button>
                ))}
              </div>
            </Card>

            {/* Ratio Tasks Summary for this Cycle */}
            <Card className="rounded-xl bg-surface p-4 md:p-5">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-foreground">Tarefas no ciclo (Ratio)</h4>
                <CheckCircle2 size={16} className="text-muted" />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-surface-secondary p-2.5">
                  <p className="text-lg font-bold text-foreground tabular-nums">
                    {cycleTaskStats.total}
                  </p>
                  <p className="text-[11px] text-muted">Agendadas</p>
                </div>
                <div className="rounded-lg bg-surface-secondary p-2.5">
                  <p className="text-lg font-bold text-success tabular-nums">
                    {cycleTaskStats.done}
                  </p>
                  <p className="text-[11px] text-muted">Concluídas</p>
                </div>
                <div className="rounded-lg bg-surface-secondary p-2.5">
                  <p className="text-lg font-bold text-warning tabular-nums">
                    {cycleTaskStats.pending}
                  </p>
                  <p className="text-[11px] text-muted">Pendentes</p>
                </div>
              </div>
            </Card>

            {/* Important Dates for this Cycle */}
            <Card className="rounded-xl bg-surface p-4 md:p-5">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-foreground">Datas importantes</h4>
                <Calendar size={16} className="text-muted" />
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  id="cycle-important-date"
                  name="cycle-important-date"
                  type="date"
                  aria-label="Data importante"
                  value={newDateValue}
                  onChange={(e) => setNewDateValue(e.target.value)}
                  className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
                />
                <input
                  id="cycle-important-date-label"
                  name="cycle-important-date-label"
                  type="text"
                  aria-label="Descrição da data importante"
                  value={newDateLabel}
                  onChange={(e) => setNewDateLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddImportantDate();
                    }
                  }}
                  placeholder="Ex.: Entrega projeto X…"
                  className="h-9 flex-1 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  isDisabled={!newDateValue || !newDateLabel.trim()}
                  onPress={handleAddImportantDate}
                  className="h-9 rounded-lg"
                >
                  <Plus size={14} />
                </Button>
              </div>

              {(activeRetro?.importantDates?.length ?? 0) === 0 ? (
                <p className="mt-3 text-xs text-muted">Nenhuma data marcada neste ciclo.</p>
              ) : (
                <ul className="mt-3 divide-y divide-separator">
                  {activeRetro?.importantDates?.map((item) => (
                    <li
                      key={item.id}
                      className="flex min-h-[40px] items-center justify-between gap-2 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-foreground">{item.label}</span>
                        <span className="ml-2 text-muted tabular-nums">
                          {formatCycleDatePtBr(item.date)}
                        </span>
                      </div>
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        aria-label="Remover data"
                        onPress={() =>
                          updateActiveRetro((cur) => ({
                            ...cur,
                            importantDates: cur.importantDates.filter((d) => d.id !== item.id),
                          }))
                        }
                        className="h-7 w-7 rounded-lg text-muted hover:text-danger"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Right: Pure Markdown Retrospective Editor */}
          <Card className="flex flex-col rounded-xl bg-surface p-4 md:p-5 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-separator pb-3">
              <div>
                <h4 className="text-sm font-semibold text-foreground">
                  Retrospectiva em Markdown — {activeCycle.title}
                </h4>
                <p className="text-xs text-muted">
                  Salvo em Markdown puro no Google Drive (`cycles.json`).
                </p>
              </div>
              {!(activeRetro?.markdown || '').trim() && (
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() =>
                    updateActiveRetro((cur) => ({
                      ...cur,
                      markdown: buildDefaultRetrospectiveMarkdown(activeCycle),
                    }))
                  }
                  className="gap-1.5 rounded-lg text-xs"
                >
                  <Sparkles size={13} className="text-accent" />
                  <span>Usar modelo de retrospectiva</span>
                </Button>
              )}
            </div>

            <MarkdownEditor
              docId={activeCycle.id}
              ariaLabel={`Retrospectiva em Markdown do ciclo ${activeCycle.title}`}
              value={activeRetro?.markdown ?? ''}
              onChange={(md) =>
                updateActiveRetro((cur) => ({
                  ...cur,
                  markdown: md,
                }))
              }
              placeholder="Escreva os aprendizados, revisões e prioridades deste ciclo…"
              minHeightClass="min-h-[340px]"
            />
          </Card>
        </div>
      )}

      {/* VIEW 2: Board by Planning Year */}
      {viewTab === 'board' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-surface px-4 py-3">
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Ano anterior"
              onPress={() => setSelectedYear((y) => y - 1)}
              className="h-8 w-8 rounded-lg"
            >
              <ChevronLeft size={16} />
            </Button>
            <div className="text-center">
              <p className="text-sm font-bold text-foreground">{planningYearObj.label}</p>
              <p className="text-xs text-muted">
                {formatCycleDatePtBr(planningYearObj.startDate)} →{' '}
                {formatCycleDatePtBr(planningYearObj.endDate)} (Ano cívico{' '}
                {planningYearObj.civilYearRange})
              </p>
            </div>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Próximo ano"
              onPress={() => setSelectedYear((y) => y + 1)}
              className="h-8 w-8 rounded-lg"
            >
              <ChevronRight size={16} />
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {planningYearObj.cycles.map((c) => {
              const prog = getCycleProgress(c, now);
              const hasRetro = Boolean(retrospectives[c.id]?.markdown?.trim());
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCycle(c)}
                  className={cn(
                    'flex flex-col justify-between rounded-xl p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-focus',
                    prog.status === 'current'
                      ? 'bg-accent/10 ring-1 ring-accent'
                      : 'bg-surface hover:bg-surface-secondary',
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-foreground">{c.title}</span>
                      {prog.status === 'current' && (
                        <Chip size="sm" variant="soft" className="h-5 rounded-full bg-accent text-accent-foreground text-[10px] font-semibold">
                          Atual
                        </Chip>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-muted">
                      {c.zodiac} · {c.season}
                    </p>
                    <p className="mt-2 text-xs text-muted tabular-nums">
                      {formatCycleDatePtBr(c.startDate)} – {formatCycleDatePtBr(c.endDate)}
                    </p>
                  </div>

                  <div className="mt-4 space-y-1.5">
                    <ProgressBar aria-label={c.title} value={prog.percent} />
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>{prog.percent}%</span>
                      <span>{hasRetro ? 'Retrospectiva preenchida' : 'Sem retrospectiva'}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 3: Chronological List */}
      {viewTab === 'list' && (
        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <ul className="divide-y divide-separator">
            {allCyclesFlat.map((c) => {
              const prog = getCycleProgress(c, now);
              const hasRetro = Boolean(retrospectives[c.id]?.markdown?.trim());
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectCycle(c)}
                    className="flex min-h-[48px] w-full flex-wrap items-center justify-between gap-2 py-2.5 text-left transition-colors hover:text-accent"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-semibold text-foreground">{c.title}</span>
                      <span className="text-xs text-muted">
                        {c.zodiac} / {c.season}
                      </span>
                      {prog.status === 'current' && (
                        <Chip size="sm" variant="soft" className="h-5 rounded-full bg-accent text-accent-foreground text-[10px] font-semibold">
                          Atual
                        </Chip>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted tabular-nums">
                      <span>
                        {formatCycleDatePtBr(c.startDate)} → {formatCycleDatePtBr(c.endDate)}
                      </span>
                      <span>{hasRetro ? '✓ Retrospectiva' : '—'}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
