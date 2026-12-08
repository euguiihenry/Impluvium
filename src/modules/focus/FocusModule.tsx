import { useEffect, useMemo, useState } from 'react';
import { Check, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import {
  calculatePriority,
  sortTasksByPriority,
  type PriorityTask,
} from '../../lib/priority';

interface FocusModuleProps {
  tasks: PriorityTask[];
  initialTaskId?: string | null;
  onToggleComplete: (task: PriorityTask) => void;
  prefs?: { selectedTaskId?: string; presetMinutes?: number };
  onPrefsChange?: (next: { selectedTaskId: string; presetMinutes: number }) => void;
}

const PRESETS = [
  { id: 'pomodoro', label: 'Foco 25m', minutes: 25 },
  { id: 'deep', label: 'Deep Work 50m', minutes: 50 },
  { id: 'break', label: 'Pausa 5m', minutes: 5 },
] as const;

export function FocusModule({
  tasks,
  initialTaskId,
  onToggleComplete,
  prefs,
  onPrefsChange,
}: FocusModuleProps) {
  const pending = useMemo(
    () => sortTasksByPriority(tasks).filter((t) => !t.completed),
    [tasks]
  );

  const [selectedTaskId, setSelectedTaskId] = useState<string>(() => {
    if (initialTaskId) return initialTaskId;
    if (prefs?.selectedTaskId && pending.some((t) => t.id === prefs.selectedTaskId)) {
      return prefs.selectedTaskId;
    }
    try {
      const raw = localStorage.getItem('impluvium-focus-prefs-v1');
      const parsed = raw ? (JSON.parse(raw) as { selectedTaskId?: string }) : null;
      if (parsed?.selectedTaskId && pending.some((t) => t.id === parsed.selectedTaskId)) {
        return parsed.selectedTaskId;
      }
    } catch {
      // Ignore storage errors
    }
    return pending[0]?.id || '';
  });
  const [presetMinutes, setPresetMinutes] = useState<number>(() => {
    if (prefs?.presetMinutes && [5, 25, 50].includes(prefs.presetMinutes)) {
      return prefs.presetMinutes;
    }
    try {
      const raw = localStorage.getItem('impluvium-focus-prefs-v1');
      const parsed = raw ? (JSON.parse(raw) as { presetMinutes?: number }) : null;
      return parsed?.presetMinutes && [5, 25, 50].includes(parsed.presetMinutes)
        ? parsed.presetMinutes
        : 25;
    } catch {
      return 25;
    }
  });
  const [secondsLeft, setSecondsLeft] = useState(() => presetMinutes * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (prefs?.selectedTaskId && pending.some((t) => t.id === prefs.selectedTaskId)) {
      setSelectedTaskId(prefs.selectedTaskId);
    }
    if (prefs?.presetMinutes && [5, 25, 50].includes(prefs.presetMinutes)) {
      setPresetMinutes(prefs.presetMinutes);
    }
  }, [prefs?.selectedTaskId, prefs?.presetMinutes]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'impluvium-focus-prefs-v1',
        JSON.stringify({ selectedTaskId, presetMinutes })
      );
    } catch {
      // Ignore storage errors
    }
    onPrefsChange?.({ selectedTaskId, presetMinutes });
  }, [selectedTaskId, presetMinutes]);

  useEffect(() => {
    if (initialTaskId) {
      setSelectedTaskId(initialTaskId);
    }
  }, [initialTaskId]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const activeTask = pending.find((t) => t.id === selectedTaskId) ?? pending[0] ?? null;
  const activeCalc = activeTask
    ? calculatePriority(activeTask.category, activeTask.taskCount, activeTask.labels)
    : null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const handleSelectPreset = (minutes: number) => {
    setRunning(false);
    setPresetMinutes(minutes);
    setSecondsLeft(minutes * 60);
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            <Timer size={24} /> Modo Foco
          </h1>
          <p className="page-subtitle">
            Execute sua tarefa de maior prioridade sem distrações e conclua direto na sua fila.
          </p>
        </div>
      </div>

      <div className="focus-card">
        <div className="pill-group" style={{ justifyContent: 'center' }}>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`btn btn-sm ${presetMinutes === p.minutes ? 'btn-primary' : ''}`}
              onClick={() => handleSelectPreset(p.minutes)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="focus-clock" aria-live="off">
          {mins}:{secs}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.6rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setRunning((r) => !r)}
          >
            {running ? <Pause size={16} /> : <Play size={16} />}
            {running ? 'Pausar' : 'Iniciar'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setRunning(false);
              setSecondsLeft(presetMinutes * 60);
            }}
          >
            <RotateCcw size={15} /> Reiniciar
          </button>
        </div>

        <div className="focus-task-box">
          <div className="field">
            <label htmlFor="focus-task-select">Tarefa em foco (da fila Ratio)</label>
            <select
              id="focus-task-select"
              className="text-input"
              value={activeTask?.id ?? ''}
              onChange={(e) => setSelectedTaskId(e.target.value)}
            >
              {pending.length === 0 ? (
                <option value="">Nenhuma tarefa pendente</option>
              ) : (
                pending.map((t) => {
                  const c = calculatePriority(t.category, t.taskCount, t.labels);
                  return (
                    <option key={t.id} value={t.id}>
                      [{c.score !== null ? `P${c.score}` : 'FIXO'}] {t.title}
                    </option>
                  );
                })
              )}
            </select>
          </div>

          {activeTask && activeCalc && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBlockStart: '0.75rem' }}>
              <span className="hint-text">
                Prioridade:{' '}
                <strong>{activeCalc.score !== null ? `P${activeCalc.score}` : 'Horário Fixo'}</strong> •{' '}
                {activeCalc.sizeLabel}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onToggleComplete(activeTask)}
              >
                <Check size={14} /> Concluir tarefa
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
