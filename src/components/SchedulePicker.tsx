import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button, Drawer, Input, Separator } from '@heroui/react';
import {
  Ban,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Repeat,
  Sun,
  X,
} from 'lucide-react';
import { useIsMobile } from '../hooks/useIsMobile';
import { cn } from '../lib/utils';

interface SchedulePickerProps {
  value: string; // '' | 'YYYY-MM-DD' | 'YYYY-MM-DDTHH:mm'
  durationMinutes?: number;
  isRecurring?: boolean;
  dueString?: string;
  onChange: (
    nextValue: string,
    nextDuration?: number,
    nextRecurring?: { isRecurring: boolean; dueString?: string }
  ) => void;
}

const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const QUICK_TIMES = ['09:00', '11:00', '14:00', '16:00', '18:00'];
const RECURRENCE_PRESETS = [
  { value: '', label: 'Não repetir' },
  { value: 'every day', label: 'Todo dia' },
  { value: 'every weekday', label: 'Dias úteis (Seg–Sex)' },
  { value: 'every week', label: 'Toda semana' },
  { value: 'every month', label: 'Todo mês' },
  { value: 'every year', label: 'Todo ano' },
];

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, days: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function parseScheduleValue(val: string): { datePart: string; timePart: string } {
  if (!val) return { datePart: '', timePart: '' };
  const [datePart = '', rawTime = ''] = val.split('T');
  return { datePart, timePart: rawTime.slice(0, 5) };
}

export function formatScheduleLabel(val: string): string {
  if (!val) return '';
  const { datePart, timePart } = parseScheduleValue(val);
  if (!datePart) return '';
  const [y, m, d] = datePart.split('-').map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  const today = new Date();
  const todayYmd = toYmd(today);
  const tomorrowYmd = toYmd(addDays(today, 1));

  let dayLabel = '';
  if (datePart === todayYmd) {
    dayLabel = 'Hoje';
  } else if (datePart === tomorrowYmd) {
    dayLabel = 'Amanhã';
  } else {
    dayLabel = new Intl.DateTimeFormat('pt-BR', {
      day: 'numeric',
      month: 'short',
    })
      .format(target)
      .replace(/\./g, '');
  }

  return timePart ? `${dayLabel} ${timePart}` : dayLabel;
}

export function SchedulePicker({
  value,
  durationMinutes,
  isRecurring = false,
  dueString = '',
  onChange,
}: SchedulePickerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number; maxHeight: number } | null>(null);

  useEffect(() => {
    if (!open || isMobile) {
      setPopoverCoords(null);
      return;
    }
    const updatePosition = () => {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = 300;
      const margin = 12;
      const estimatedHeight = 460;
      const left = Math.max(
        margin,
        Math.min(rect.left, window.innerWidth - width - margin),
      );
      const spaceBelow = window.innerHeight - rect.bottom - margin;
      const spaceAbove = rect.top - margin;
      const openBelow = spaceBelow >= 280 || spaceBelow >= spaceAbove;
      const top = openBelow
        ? Math.max(margin, rect.bottom + 8)
        : Math.max(margin, rect.top - Math.min(estimatedHeight, spaceAbove - 8) - 8);
      const maxHeight = Math.max(
        200,
        Math.min(520, window.innerHeight - top - margin),
      );
      setPopoverCoords({ top, left, maxHeight });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, isMobile]);

  const { datePart, timePart } = useMemo(() => parseScheduleValue(value), [value]);
  const [showTimeInput, setShowTimeInput] = useState(Boolean(timePart));
  const [customMode, setCustomMode] = useState(false);

  const currentRec = useMemo(
    () => ({ isRecurring, dueString: dueString || undefined }),
    [isRecurring, dueString]
  );

  const [viewMonth, setViewMonth] = useState<Date>(() => {
    if (datePart) {
      const [y, m] = datePart.split('-').map(Number);
      return new Date(y, (m || 1) - 1, 1);
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  useEffect(() => {
    if (timePart) setShowTimeInput(true);
  }, [timePart]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const today = new Date();
  const todayYmd = toYmd(today);

  const presets = useMemo(() => {
    const t = new Date();
    const tomorrow = addDays(t, 1);
    const dayOfWeek = t.getDay(); // 0=Sun..6=Sat
    const daysToSat = (6 - dayOfWeek + 7) % 7 || 7;
    const weekend = addDays(t, daysToSat);
    const daysToNextMon = (8 - dayOfWeek) % 7 || 7;
    const nextWeek = addDays(t, daysToNextMon);

    const fmtWeekday = (d: Date) =>
      new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
        .format(d)
        .replace(/\./g, '');
    const fmtShortDate = (d: Date) =>
      new Intl.DateTimeFormat('pt-BR', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
        .format(d)
        .replace(/\./g, '');

    return [
      { id: 'today', label: 'Hoje', hint: fmtWeekday(t), ymd: toYmd(t), icon: Calendar, color: '#299438' },
      { id: 'tomorrow', label: 'Amanhã', hint: fmtWeekday(tomorrow), ymd: toYmd(tomorrow), icon: Sun, color: '#eb8909' },
      { id: 'weekend', label: 'Este fim de semana', hint: fmtWeekday(weekend), ymd: toYmd(weekend), icon: Coffee, color: '#246fe0' },
      { id: 'next-week', label: 'Próxima semana', hint: fmtShortDate(nextWeek), ymd: toYmd(nextWeek), icon: Calendar, color: '#884dff' },
    ];
  }, []);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number; ymd: string } | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, ymd: toYmd(new Date(year, month, d)) });
    }
    return cells;
  }, [viewMonth]);

  const monthTitle = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' })
        .format(viewMonth)
        .replace(/\./g, ''),
    [viewMonth]
  );

  const applyDate = (nextYmd: string, closeAfter = false) => {
    const nextVal = timePart ? `${nextYmd}T${timePart}` : nextYmd;
    onChange(nextVal, durationMinutes, currentRec);
    if (closeAfter) setOpen(false);
  };

  const applyTime = (nextTime: string) => {
    const targetDate = datePart || todayYmd;
    if (!nextTime) {
      onChange(datePart, undefined, currentRec);
      setShowTimeInput(false);
      return;
    }
    onChange(`${targetDate}T${nextTime}`, durationMinutes, currentRec);
  };

  const handleClearAll = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setCustomMode(false);
    onChange('', undefined, { isRecurring: false, dueString: undefined });
    setShowTimeInput(false);
    setOpen(false);
  };

  const baseChipLabel = formatScheduleLabel(value);
  const durSuffix =
    durationMinutes && durationMinutes > 0
      ? durationMinutes < 60
        ? ` • ${durationMinutes}m`
        : ` • ${Math.floor(durationMinutes / 60)}h${durationMinutes % 60 > 0 ? String(durationMinutes % 60).padStart(2, '0') : ''}`
      : '';
  const chipLabel = baseChipLabel ? `${baseChipLabel}${durSuffix}` : '';

  const pickerContent = (
    <div className="space-y-3">
      {/* Header Preview */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">
          {chipLabel || 'Definir data e horário'}
        </span>
        {value && (
          <button
            type="button"
            className="text-xs font-medium text-danger hover:underline"
            onClick={handleClearAll}
          >
            Limpar
          </button>
        )}
      </div>

      {/* 1-Click Presets */}
      <div className="space-y-1">
        {presets.map((p) => {
          const Icon = p.icon;
          const isSelected = datePart === p.ymd;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => applyDate(p.ymd, !showTimeInput)}
              className={cn(
                'flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors',
                isSelected
                  ? 'bg-accent/15 font-semibold text-foreground'
                  : 'text-foreground hover:bg-surface-secondary'
              )}
            >
              <span className="flex items-center gap-2">
                <Icon
                  size={15}
                  style={{ '--p-color': p.color } as CSSProperties}
                  className="text-(--p-color)"
                />
                <span>{p.label}</span>
              </span>
              <span className="text-[11px] text-muted">{p.hint}</span>
            </button>
          );
        })}
        {value && (
          <button
            type="button"
            onClick={handleClearAll}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs text-muted hover:bg-surface-secondary hover:text-foreground"
          >
            <Ban size={15} />
            <span>Sem data</span>
          </button>
        )}
      </div>

      <Separator />

      {/* Mini Calendar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold capitalize text-foreground">
            {monthTitle}
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Mês anterior"
              onPress={() =>
                setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
              }
              className="h-7 w-7 rounded-full"
            >
              <ChevronLeft size={14} />
            </Button>
            <Button
              type="button"
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Ir para hoje"
              onPress={() =>
                setViewMonth(new Date(today.getFullYear(), today.getMonth(), 1))
              }
              className="h-7 w-7 rounded-full"
            >
              <span className="size-2 rounded-full bg-accent" />
            </Button>
            <Button
              type="button"
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Próximo mês"
              onPress={() =>
                setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
              }
              className="h-7 w-7 rounded-full"
            >
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAY_INITIALS.map((w, i) => (
            <span key={i} className="py-1 text-[10px] font-semibold text-muted">
              {w}
            </span>
          ))}
          {calendarCells.map((cell, idx) =>
            cell ? (
              <button
                key={cell.ymd}
                type="button"
                onClick={() => applyDate(cell.ymd)}
                className={cn(
                  'flex h-7 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors',
                  cell.ymd === datePart
                    ? 'bg-accent font-semibold text-accent-foreground'
                    : cell.ymd === todayYmd
                      ? 'border border-accent/60 font-semibold text-accent'
                      : cell.ymd < todayYmd
                        ? 'text-muted/60 hover:bg-surface-secondary'
                        : 'text-foreground hover:bg-surface-secondary'
                )}
              >
                {cell.day}
              </button>
            ) : (
              <span key={`empty-${idx}`} />
            )
          )}
        </div>
      </div>

      <Separator />

      {/* Time & Duration Section */}
      <div className="space-y-2.5">
        {!showTimeInput ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onPress={() => {
              setShowTimeInput(true);
              if (!timePart) {
                const nextHour = String((new Date().getHours() + 1) % 24).padStart(2, '0');
                applyTime(`${nextHour}:00`);
              }
            }}
            className="w-full justify-center gap-1.5 rounded-xl"
          >
            <Clock size={14} />
            <span>Adicionar horário</span>
          </Button>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <label htmlFor="sched-time-input" className="inline-flex items-center gap-1 text-xs font-medium text-muted w-16 shrink-0">
                <Clock size={13} /> Horário
              </label>
              <Input
                id="sched-time-input"
                type="time"
                value={timePart}
                onChange={(e) => applyTime(e.target.value)}
                className="flex-1 h-8 text-xs"
              />
              <Button
                type="button"
                isIconOnly
                size="sm"
                variant="ghost"
                aria-label="Remover horário"
                onPress={() => applyTime('')}
                className="h-7 w-7 rounded-full"
              >
                <X size={13} />
              </Button>
            </div>

            <div className="flex flex-wrap gap-1">
              {QUICK_TIMES.map((qt) => (
                <button
                  key={qt}
                  type="button"
                  onClick={() => applyTime(qt)}
                  className={cn(
                    'rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors',
                    timePart === qt
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'bg-surface-secondary text-foreground hover:bg-surface-tertiary'
                  )}
                >
                  {qt}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="sched-duration-input" className="text-xs font-medium text-muted w-16 shrink-0">
                Duração
              </label>
              <Input
                id="sched-duration-input"
                type="number"
                min={1}
                max={1440}
                step={1}
                placeholder="min (ex: 40)"
                value={durationMinutes ? String(durationMinutes) : ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
                  onChange(
                    value || todayYmd,
                    Number.isFinite(parsed) && parsed > 0 ? Math.min(1440, parsed) : undefined,
                    currentRec
                  );
                }}
                className="flex-1 h-8 text-xs"
              />
              <span className="text-xs text-muted">min</span>
              {durationMinutes && durationMinutes > 0 && (
                <Button
                  type="button"
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label="Limpar duração"
                  onPress={() => onChange(value || todayYmd, undefined, currentRec)}
                  className="h-7 w-7 rounded-full"
                >
                  <X size={13} />
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Recurrence row */}
        <div className="flex items-center gap-2">
          <label htmlFor="sched-recurrence-select" className="inline-flex items-center gap-1 text-xs font-medium text-muted w-16 shrink-0">
            <Repeat size={13} /> Repetir
          </label>
          <select
            id="sched-recurrence-select"
            className="h-8 flex-1 rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
            value={
              customMode ||
              (isRecurring &&
                dueString &&
                !RECURRENCE_PRESETS.some((p) => p.value === dueString))
                ? '__custom__'
                : isRecurring
                  ? dueString || 'every day'
                  : ''
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__custom__') {
                setCustomMode(true);
                onChange(value || todayYmd, durationMinutes, {
                  isRecurring: true,
                  dueString: dueString || 'every 2 weeks',
                });
                return;
              }
              setCustomMode(false);
              if (!val) {
                onChange(value, durationMinutes, {
                  isRecurring: false,
                  dueString: undefined,
                });
              } else {
                onChange(value || todayYmd, durationMinutes, {
                  isRecurring: true,
                  dueString: val,
                });
              }
            }}
          >
            {RECURRENCE_PRESETS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
            <option value="__custom__">Personalizado…</option>
          </select>
        </div>

        {(customMode ||
          (isRecurring &&
            Boolean(dueString) &&
            !RECURRENCE_PRESETS.some((p) => p.value === dueString))) && (
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0" />
            <Input
              type="text"
              placeholder="ex: every 2 weeks, every Mon"
              value={dueString}
              onChange={(e) =>
                onChange(value || todayYmd, durationMinutes, {
                  isRecurring: true,
                  dueString: e.target.value,
                })
              }
              className="flex-1 h-8 text-xs"
            />
          </div>
        )}
      </div>

      <div className="flex justify-end pt-1">
        <Button
          type="button"
          variant="primary"
          size="sm"
          onPress={() => setOpen(false)}
          className="rounded-xl font-semibold"
        >
          Confirmar
        </Button>
      </div>
    </div>
  );

  return (
    <div ref={wrapRef} className="relative inline-flex">
      <div
        className={cn(
          'inline-flex items-center rounded-full border text-xs font-medium transition-colors',
          value
            ? 'border-accent/50 bg-accent/15 text-foreground'
            : 'bg-surface-secondary text-muted hover:text-foreground'
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 px-3 py-1.5"
        >
          <Calendar size={13} />
          <span>{chipLabel || 'Horário'}</span>
          {isRecurring && <Repeat size={11} aria-label="Recorrente" />}
        </button>
        {value && (
          <button
            type="button"
            onClick={handleClearAll}
            aria-label="Limpar horário"
            title="Remover data/horário"
            className="pr-2.5 pl-0.5 text-muted hover:text-danger"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {open && !isMobile && popoverCoords && (
        <div
          role="dialog"
          aria-label="Selecionar data e horário"
          style={
            {
              top: `${popoverCoords.top}px`,
              left: `${popoverCoords.left}px`,
              maxHeight: `${popoverCoords.maxHeight}px`,
            } as CSSProperties
          }
          className="fixed z-[120] w-[300px] overflow-y-auto rounded-xl bg-overlay p-3.5 text-overlay-foreground shadow-xl"
        >
          {pickerContent}
        </div>
      )}

      {isMobile && (
        <Drawer isOpen={open} onOpenChange={setOpen}>
          <Drawer.Backdrop>
            <Drawer.Content placement="bottom">
              <Drawer.Dialog className="rounded-t-2xl bg-overlay text-overlay-foreground pb-[env(safe-area-inset-bottom)]">
                <Drawer.Handle />
                <Drawer.Header className="border-b border-separator pb-2">
                  <Drawer.Heading className="text-sm font-semibold">
                    Data e horário
                  </Drawer.Heading>
                </Drawer.Header>
                <Drawer.Body className="py-3">{pickerContent}</Drawer.Body>
              </Drawer.Dialog>
            </Drawer.Content>
          </Drawer.Backdrop>
        </Drawer>
      )}
    </div>
  );
}
