import { useMemo, useState } from 'react';
import { Button, Card, Chip } from '@heroui/react';
import { BarChart3, Download } from 'lucide-react';
import {
  buildCronosReport,
  exportCronosEntriesToCsv,
  formatDurationHuman,
  type CronosTimeEntry,
} from '../../lib/cronos';
import { cn } from '../../lib/utils';

interface CronosReportViewProps {
  entries: CronosTimeEntry[];
}

type RangePreset = 'today' | '7d' | '14d' | '30d' | 'all';

const PRESET_OPTIONS: Array<{ id: RangePreset; label: string }> = [
  { id: 'today', label: 'Hoje' },
  { id: '7d', label: '7 dias' },
  { id: '14d', label: '14 dias' },
  { id: '30d', label: '30 dias' },
  { id: 'all', label: 'Tudo' },
];

export function CronosReportView({ entries }: CronosReportViewProps) {
  const [preset, setPreset] = useState<RangePreset>('7d');

  const { startMs, endMs, rangeLabel } = useMemo(() => {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
    if (preset === 'today') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      return { startMs: start, endMs: end, rangeLabel: 'Hoje' };
    }
    if (preset === 'all') {
      return { startMs: 0, endMs: end, rangeLabel: 'Todo o período' };
    }
    const days = preset === '7d' ? 7 : preset === '14d' ? 14 : 30;
    const start = end - days * 86_400_000 + 1;
    return { startMs: start, endMs: end, rangeLabel: `Últimos ${days} dias` };
  }, [preset]);

  const report = useMemo(
    () => buildCronosReport(entries, startMs, endMs),
    [entries, startMs, endMs],
  );

  const periodEntries = useMemo(
    () =>
      entries
        .filter((e) => !e.deletedAt && e.startedAt >= startMs && e.startedAt <= endMs)
        .sort((a, b) => b.startedAt - a.startedAt),
    [entries, startMs, endMs],
  );

  const maxDaySec = useMemo(
    () => Math.max(1, ...report.byDay.map((d) => d.totalSec)),
    [report.byDay],
  );

  const handleExportCsv = () => {
    const csv = exportCronosEntriesToCsv(periodEntries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cronos-relatorio-${preset}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESET_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPreset(opt.id)}
              className={cn(
                'h-8 rounded-lg px-3 text-xs font-medium transition-colors',
                preset === opt.id
                  ? 'bg-accent text-accent-foreground'
                  : 'bg-surface text-muted hover:text-foreground',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <Button
          size="sm"
          variant="secondary"
          isDisabled={periodEntries.length === 0}
          onPress={handleExportCsv}
          className="h-8 gap-1.5 rounded-lg text-xs"
        >
          <Download size={14} />
          <span>Exportar CSV</span>
        </Button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Card className="rounded-xl bg-surface p-4">
          <p className="text-xs text-muted">Tempo total</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
            {formatDurationHuman(report.totalSec)}
          </p>
          <p className="mt-0.5 text-xs text-muted">{rangeLabel}</p>
        </Card>
        <Card className="rounded-xl bg-surface p-4">
          <p className="text-xs text-muted">Sessões</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
            {report.entryCount}
          </p>
          <p className="mt-0.5 text-xs text-muted">Registradas no período</p>
        </Card>
        <Card className="rounded-xl bg-surface p-4">
          <p className="text-xs text-muted">Média por sessão</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
            {formatDurationHuman(report.averageSec)}
          </p>
          <p className="mt-0.5 text-xs text-muted">Tempo efetivo</p>
        </Card>
        <Card className="rounded-xl bg-surface p-4">
          <p className="text-xs text-muted">Projeto principal</p>
          <p className="mt-1 truncate text-lg font-bold text-foreground">
            {report.byProject[0]?.label ?? '—'}
          </p>
          <p className="mt-0.5 text-xs text-muted tabular-nums">
            {report.byProject[0]
              ? `${report.byProject[0].percentage}% (${formatDurationHuman(report.byProject[0].totalSec)})`
              : 'Sem registros'}
          </p>
        </Card>
      </div>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <Card.Header className="flex flex-row items-center gap-2 pb-3">
            <BarChart3 size={16} className="text-accent" />
            <Card.Title className="text-sm font-semibold text-foreground">
              Tempo por projeto / categoria
            </Card.Title>
          </Card.Header>
          <Card.Content className="space-y-3">
            {report.byProject.length === 0 ? (
              <p className="text-xs text-muted">Sem registros neste período.</p>
            ) : (
              report.byProject.map((bucket) => (
                <div key={bucket.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-foreground">
                      {bucket.label}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">
                      {formatDurationHuman(bucket.totalSec)} ({bucket.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-secondary">
                    <div
                      style={{ width: `${Math.max(4, bucket.percentage)}%` }}
                      className="h-full rounded-full bg-accent transition-all duration-300"
                    />
                  </div>
                </div>
              ))
            )}
          </Card.Content>
        </Card>

        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <Card.Header className="pb-3">
            <Card.Title className="text-sm font-semibold text-foreground">
              Tempo por origem
            </Card.Title>
          </Card.Header>
          <Card.Content className="space-y-3">
            {report.bySource.length === 0 ? (
              <p className="text-xs text-muted">Sem registros neste período.</p>
            ) : (
              report.bySource.map((bucket) => (
                <div key={bucket.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-foreground">{bucket.label}</span>
                    <span className="tabular-nums text-muted">
                      {formatDurationHuman(bucket.totalSec)} · {bucket.count} sessão(ões)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-secondary">
                    <div
                      style={{ width: `${Math.max(4, bucket.percentage)}%` }}
                      className="h-full rounded-full bg-foreground/60 transition-all duration-300"
                    />
                  </div>
                </div>
              ))
            )}
          </Card.Content>
        </Card>
      </div>

      {/* Daily Activity Bars */}
      {report.byDay.length > 0 && (
        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <Card.Header className="pb-3">
            <Card.Title className="text-sm font-semibold text-foreground">
              Distribuição diária
            </Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="flex h-36 items-end gap-2 overflow-x-auto pb-1">
              {report.byDay.map((d) => {
                const heightPct = Math.max(8, Math.round((d.totalSec / maxDaySec) * 100));
                return (
                  <div
                    key={d.ymd}
                    className="flex min-w-[44px] flex-1 flex-col items-center justify-end gap-1"
                    title={`${d.label}: ${formatDurationHuman(d.totalSec)}`}
                  >
                    <span className="text-[11px] tabular-nums text-muted">
                      {formatDurationHuman(d.totalSec)}
                    </span>
                    <div
                      style={{ height: `${heightPct}%` }}
                      className="w-full max-w-[36px] rounded-t-md bg-accent/85 transition-all"
                    />
                    <span className="text-[11px] tabular-nums text-muted">{d.label}</span>
                  </div>
                );
              })}
            </div>
          </Card.Content>
        </Card>
      )}

      {/* Detailed Entries */}
      <Card className="rounded-xl bg-surface p-4 md:p-5">
        <Card.Header className="flex flex-row items-center justify-between gap-2 pb-2">
          <Card.Title className="text-sm font-semibold text-foreground">
            Detalhamento de sessões
          </Card.Title>
          <Chip size="sm" variant="soft" className="h-5 rounded-full text-xs tabular-nums">
            {periodEntries.length}
          </Chip>
        </Card.Header>
        <Card.Content>
          {periodEntries.length === 0 ? (
            <p className="py-2 text-xs text-muted">Nenhuma sessão encontrada para este filtro.</p>
          ) : (
            <ul className="divide-y divide-separator">
              {periodEntries.map((e) => (
                <li
                  key={e.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{e.title}</p>
                    <p className="text-muted tabular-nums">
                      {new Date(e.startedAt).toLocaleDateString('pt-BR')} ·{' '}
                      {e.project || 'Sem projeto'} ·{' '}
                      {e.sourceKind === 'task'
                        ? 'Tarefa'
                        : e.sourceKind === 'event'
                          ? 'Evento'
                          : 'Livre'}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                    {formatDurationHuman(e.durationSec)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card.Content>
      </Card>
    </div>
  );
}
