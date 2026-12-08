import { useEffect, useMemo, useRef, useState } from 'react';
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
  const [open, setOpen] = useState(false);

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

  return (
    <div ref={wrapRef} className="sched-picker-wrap">
      <div className={`qa-chip-btn sched-chip ${value ? 'is-scheduled' : ''}`}>
        <button
          type="button"
          className="sched-chip-trigger"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          <Calendar size={13} />
          <span>{chipLabel || 'Horário'}</span>
          {isRecurring && <Repeat size={11} aria-label="Recorrente" />}
        </button>
        {value && (
          <button
            type="button"
            className="sched-chip-clear"
            onClick={handleClearAll}
            aria-label="Limpar horário"
            title="Remover data/horário"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {open && (
        <div className="sched-popover" role="dialog" aria-label="Selecionar data e horário">
          {/* Header Preview */}
          <div className="sched-popover-header">
            <span className="sched-popover-preview">
              {chipLabel || 'Definir data e horário'}
            </span>
            {value && (
              <button
                type="button"
                className="sched-clear-link"
                onClick={handleClearAll}
              >
                Limpar
              </button>
            )}
          </div>

          {/* 1-Click Presets */}
          <div className="sched-presets">
            {presets.map((p) => {
              const Icon = p.icon;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`sched-preset-row ${datePart === p.ymd ? 'is-selected' : ''}`}
                  onClick={() => applyDate(p.ymd, !showTimeInput)}
                >
                  <span className="sched-preset-left">
                    <Icon size={15} style={{ color: p.color }} />
                    <span>{p.label}</span>
                  </span>
                  <span className="sched-preset-hint">{p.hint}</span>
                </button>
              );
            })}
            {value && (
              <button
                type="button"
                className="sched-preset-row"
                onClick={handleClearAll}
              >
                <span className="sched-preset-left">
                  <Ban size={15} style={{ color: 'var(--text-muted)' }} />
                  <span>Sem data</span>
                </span>
              </button>
            )}
          </div>

          {/* Mini Calendar */}
          <div className="sched-cal">
            <div className="sched-cal-head">
              <span className="sched-cal-title">{monthTitle}</span>
              <div className="sched-cal-nav">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Mês anterior"
                  onClick={() =>
                    setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                  }
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Ir para hoje"
                  title="Hoje"
                  onClick={() =>
                    setViewMonth(new Date(today.getFullYear(), today.getMonth(), 1))
                  }
                >
                  <span className="sched-today-dot" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Próximo mês"
                  onClick={() =>
                    setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                  }
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            <div className="sched-cal-grid">
              {WEEKDAY_INITIALS.map((w, i) => (
                <span key={i} className="sched-cal-dow">
                  {w}
                </span>
              ))}
              {calendarCells.map((cell, idx) =>
                cell ? (
                  <button
                    key={cell.ymd}
                    type="button"
                    className={`sched-cal-day ${
                      cell.ymd === datePart ? 'is-selected' : ''
                    } ${cell.ymd === todayYmd ? 'is-today' : ''} ${
                      cell.ymd < todayYmd ? 'is-past' : ''
                    }`}
                    onClick={() => applyDate(cell.ymd)}
                  >
                    {cell.day}
                  </button>
                ) : (
                  <span key={`empty-${idx}`} />
                )
              )}
            </div>
          </div>

          {/* Time & Duration Section */}
          <div className="sched-time-section">
            {!showTimeInput ? (
              <button
                type="button"
                className="sched-add-time-btn"
                onClick={() => {
                  setShowTimeInput(true);
                  if (!timePart) {
                    const nextHour = String((new Date().getHours() + 1) % 24).padStart(2, '0');
                    applyTime(`${nextHour}:00`);
                  }
                }}
              >
                <Clock size={14} />
                <span>Adicionar horário</span>
              </button>
            ) : (
              <div className="sched-time-panel">
                <div className="sched-time-row">
                  <label htmlFor="sched-time-input" className="sched-time-label">
                    <Clock size={13} /> Horário
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flex: 1 }}>
                    <input
                      id="sched-time-input"
                      type="time"
                      className="text-input sched-time-input"
                      value={timePart}
                      onChange={(e) => applyTime(e.target.value)}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Remover horário"
                      title="Remover horário"
                      onClick={() => applyTime('')}
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>

                <div className="sched-quick-times">
                  {QUICK_TIMES.map((qt) => (
                    <button
                      key={qt}
                      type="button"
                      className={`qa-num-btn ${timePart === qt ? 'is-active' : ''}`}
                      style={{ width: 'auto', paddingInline: '0.4rem' }}
                      onClick={() => applyTime(qt)}
                    >
                      {qt}
                    </button>
                  ))}
                </div>

                <div className="sched-time-row">
                  <label htmlFor="sched-duration-input" className="sched-time-label">
                    Duração
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flex: 1 }}>
                    <input
                      id="sched-duration-input"
                      type="number"
                      min={1}
                      max={1440}
                      step={1}
                      className="text-input sched-duration-select"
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
                    />
                    <span className="hint-text" style={{ fontSize: '0.74rem' }}>min</span>
                    {durationMinutes && durationMinutes > 0 && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Limpar duração"
                        title="Remover duração"
                        onClick={() => onChange(value || todayYmd, undefined, currentRec)}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Recurrence row */}
            <div className="sched-time-row" style={{ marginTop: '0.45rem' }}>
              <label htmlFor="sched-recurrence-select" className="sched-time-label">
                <Repeat size={13} /> Repetir
              </label>
              <select
                id="sched-recurrence-select"
                className="select-input sched-duration-select"
                style={{ flex: 1 }}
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
                <option value="__custom__">Personalizado...</option>
              </select>
            </div>

            {(customMode ||
              (isRecurring &&
                Boolean(dueString) &&
                !RECURRENCE_PRESETS.some((p) => p.value === dueString))) && (
              <div className="sched-time-row" style={{ marginTop: '0.35rem' }}>
                <span className="sched-time-label" />
                <input
                  type="text"
                  className="text-input sched-duration-select"
                  style={{ flex: 1 }}
                  placeholder="ex: every 2 weeks, every Mon"
                  value={dueString}
                  onChange={(e) =>
                    onChange(value || todayYmd, durationMinutes, {
                      isRecurring: true,
                      dueString: e.target.value,
                    })
                  }
                />
              </div>
            )}
          </div>

          <div className="sched-popover-footer">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setOpen(false)}
            >
              Confirmar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
