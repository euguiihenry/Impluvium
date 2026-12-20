import { Card } from '@heroui/react';
import { HUB_MODULES, type ModuleGroup, type ModuleId } from '../registry';
import { cn } from '../../lib/utils';

interface ModulePulseProps {
  onNavigateModule: (id: ModuleId) => void;
  openTasksCount?: number;
  activeAlarmsCount?: number;
  notesCount?: number;
  systemsCount?: number;
  todayMoodLabel?: string | null;
  connectedGoogleCount?: number;
}

const GROUP_ICON_STYLE: Record<ModuleGroup, string> = {
  hoje: 'bg-accent/15 text-accent',
  produtividade: 'bg-accent/15 text-accent',
  comunicacao: 'bg-surface-tertiary text-foreground',
  vida: 'bg-success/15 text-success',
};

export function ModulePulse({
  onNavigateModule,
  openTasksCount,
  activeAlarmsCount,
  notesCount,
  systemsCount,
  todayMoodLabel,
  connectedGoogleCount,
}: ModulePulseProps) {
  const modules = HUB_MODULES.filter((m) => m.id !== 'hub');

  const getMetric = (id: ModuleId, fallback: string): string => {
    if (id === 'priority' && typeof openTasksCount === 'number') {
      return openTasksCount === 1 ? '1 tarefa aberta' : `${openTasksCount} tarefas abertas`;
    }
    if (id === 'clock' && typeof activeAlarmsCount === 'number') {
      return activeAlarmsCount === 1 ? '1 alarme ativo' : `${activeAlarmsCount} alarmes ativos`;
    }
    if (id === 'notes' && typeof notesCount === 'number') {
      const notesTxt = notesCount === 1 ? '1 nota' : `${notesCount} notas`;
      if (typeof systemsCount === 'number' && systemsCount > 0) {
        return `${notesTxt} · ${systemsCount} sistema${systemsCount === 1 ? '' : 's'}`;
      }
      return notesTxt;
    }
    if (id === 'mood' && todayMoodLabel) {
      return `Hoje: ${todayMoodLabel}`;
    }
    if (id === 'calendar' && typeof connectedGoogleCount === 'number') {
      return connectedGoogleCount === 1
        ? '1 conta conectada'
        : `${connectedGoogleCount} contas conectadas`;
    }
    return fallback;
  };

  const liveModules = modules.filter((mod) => {
    if (mod.id === 'priority') return typeof openTasksCount === 'number';
    if (mod.id === 'clock') return typeof activeAlarmsCount === 'number';
    if (mod.id === 'notes') return typeof notesCount === 'number';
    if (mod.id === 'mood') return Boolean(todayMoodLabel);
    if (mod.id === 'calendar') return typeof connectedGoogleCount === 'number';
    return false;
  });

  return (
    <section aria-label="Acesso rápido aos módulos" className="space-y-2">
      {/* Desktop (sidebar visible): compact live-data strip only */}
      {liveModules.length > 0 && (
        <div className="hidden lg:flex lg:flex-wrap lg:items-center lg:gap-2">
          {liveModules.map((mod) => {
            const Icon = mod.icon;
            const metric = getMetric(mod.id, mod.tagline);
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigateModule(mod.id)}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus"
              >
                <Icon size={15} className="shrink-0 text-accent" />
                <span className="font-semibold">{mod.shortLabel ?? mod.name}</span>
                <span className="text-muted">• {metric}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Mobile / Tablet (no sidebar): full quick-access module grid */}
      <div className="space-y-2 lg:hidden">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Módulos
        </h3>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2.5">
          {modules.map((mod) => {
            const Icon = mod.icon;
            const metric = getMetric(mod.id, mod.tagline);

            return (
              <Card
                key={mod.id}
                className="group rounded-xl bg-surface p-0 transition-colors hover:bg-surface-secondary"
              >
                <button
                  type="button"
                  onClick={() => onNavigateModule(mod.id)}
                  className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <span
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-lg',
                      GROUP_ICON_STYLE[mod.group]
                    )}
                  >
                    <Icon size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {mod.shortLabel ?? mod.name}
                    </p>
                    <p className="truncate text-xs text-muted">{metric}</p>
                  </div>
                </button>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}
