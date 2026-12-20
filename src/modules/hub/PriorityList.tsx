import { Button, Card, Checkbox, Chip, ScrollShadow } from '@heroui/react';
import { ArrowRight, ListChecks } from 'lucide-react';
import {
  calculateTaskPriority,
  type PriorityTask,
  type UserCategory,
} from '../../lib/priority';
import { cn } from '../../lib/utils';

interface PriorityListProps {
  tasks: PriorityTask[];
  categories?: UserCategory[];
  onCompleteTask?: (task: PriorityTask) => void;
  onSelectTask?: (task: PriorityTask) => void;
  onNavigatePriority: () => void;
  onOpenQuickAdd: () => void;
}

function getPriorityTone(score: number | null): string {
  if (score === null) return 'bg-surface-tertiary text-foreground';
  if (score >= 7) return 'bg-danger/15 text-danger';
  if (score >= 4) return 'bg-warning/15 text-warning';
  return 'bg-success/15 text-success';
}

function formatTaskTimeOnly(raw?: string): string {
  if (!raw || !raw.includes('T')) return '';
  return raw.slice(11, 16);
}

export function PriorityList({
  tasks,
  categories,
  onCompleteTask,
  onSelectTask,
  onNavigatePriority,
  onOpenQuickAdd,
}: PriorityListProps) {
  return (
    <Card className="flex h-full flex-col rounded-xl bg-surface p-4 md:p-5">
      <Card.Header className="flex flex-row items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-2">
          <ListChecks size={16} className="text-accent shrink-0" />
          <Card.Title className="text-sm font-semibold text-foreground">
            Tarefas do dia
          </Card.Title>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onPress={onNavigatePriority}
          className="h-7 gap-1 rounded-lg px-2 text-xs text-muted hover:text-foreground"
        >
          <span>Ver todas</span>
          <ArrowRight size={13} />
        </Button>
      </Card.Header>

      <Card.Content className="flex-1 min-h-0">
        {tasks.length === 0 ? (
          <div className="flex flex-col items-start gap-2 py-2">
            <p className="text-xs text-muted">Nenhuma tarefa agendada para este dia.</p>
            <Button size="sm" variant="secondary" onPress={onOpenQuickAdd} className="rounded-lg">
              Adicionar tarefa
            </Button>
          </div>
        ) : (
          <ScrollShadow className="max-h-[320px] overflow-y-auto pr-1">
            <ul className="divide-y divide-separator" aria-label="Tarefas do dia">
              {tasks.map((task) => {
                const { score } = calculateTaskPriority(task, categories);
                const label = task.labels?.[0];
                const timeLabel = formatTaskTimeOnly(task.scheduledAt);

                return (
                  <li
                    key={task.id}
                    className="flex min-h-[44px] items-center justify-between gap-3 py-2 sm:min-h-[40px]"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <Checkbox
                        aria-label={`Concluir ${task.title}`}
                        isSelected={task.completed}
                        onChange={() => onCompleteTask?.(task)}
                      />
                      <button
                        type="button"
                        onClick={() => onSelectTask?.(task)}
                        className="min-w-0 flex-1 space-y-0.5 rounded-lg text-left transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-focus"
                      >
                        <p className="truncate text-sm font-medium text-foreground">
                          {task.title}
                        </p>
                        {(timeLabel || label) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                            {timeLabel && <span>{timeLabel}</span>}
                            {label && (
                              <Chip
                                size="sm"
                                variant="soft"
                                className="h-5 rounded-full bg-surface-secondary px-2 text-xs text-muted"
                              >
                                {label}
                              </Chip>
                            )}
                          </div>
                        )}
                      </button>
                    </div>

                    <Chip
                      size="sm"
                      variant="soft"
                      className={cn(
                        'h-5 shrink-0 rounded-full px-2 text-xs font-semibold tabular-nums',
                        getPriorityTone(score)
                      )}
                    >
                      {score === null ? 'Fixo' : `P${String(score).padStart(2, '0')}`}
                    </Chip>
                  </li>
                );
              })}
            </ul>
          </ScrollShadow>
        )}
      </Card.Content>
    </Card>
  );
}
