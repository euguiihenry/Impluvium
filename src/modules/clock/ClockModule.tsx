import { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Bell,
  Calendar,
  Clock,
  Globe,
  ListChecks,
  Plus,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  WEEKDAY_LETTER_PT,
  formatAlarmScheduleLabel,
  formatCountdownLabel,
  getNextAlarmOccurrence,
  loadAlarmVolume,
  playAlarmTone,
  removeCalendarEventAlarm,
  saveAlarmVolume,
  upsertCalendarEventAlarm,
  type AlarmItem,
  type AlarmSound,
  type AlarmSource,
} from '../../lib/alarms';
import {
  getCachedCalendarEventsForRange,
  listCalendarEventsForRange,
  setCachedCalendarEventsForRange,
  type GoogleAccountConnection,
  type GoogleCalendarEventItem,
} from '../../lib/googleCalendar';

import type { PriorityTask } from '../../lib/priority';

interface ClockModuleProps {
  alarms: AlarmItem[];
  setAlarms: React.Dispatch<React.SetStateAction<AlarmItem[]>>;
  googleAccounts: GoogleAccountConnection[];
  tasks?: PriorityTask[];
  forcedTab?: ClockViewTab;
}

type ClockViewTab = 'alarms' | 'world';
type AlarmSourceFilter = 'all' | AlarmSource;

const WORLD_CITIES = [
  { id: 'local', city: 'Brasília / São Paulo', timeZone: 'America/Sao_Paulo' },
  { id: 'nyc', city: 'Nova York', timeZone: 'America/New_York' },
  { id: 'london', city: 'Londres', timeZone: 'Europe/London' },
  { id: 'lisbon', city: 'Lisboa', timeZone: 'Europe/Lisbon' },
  { id: 'tokyo', city: 'Tóquio', timeZone: 'Asia/Tokyo' },
];

export function ClockModule({
  alarms,
  setAlarms,
  googleAccounts,
  tasks = [],
  forcedTab,
}: ClockModuleProps) {
  const [internalTab, setTab] = useState<ClockViewTab>('alarms');
  const tab = forcedTab ?? internalTab;
  const [sourceFilter, setSourceFilter] = useState<AlarmSourceFilter>('all');
  const [now, setNow] = useState<Date>(() => new Date());

  // Manual alarm modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAlarmId, setEditingAlarmId] = useState<string | null>(null);
  const [formTime, setFormTime] = useState('07:30');
  const [formLabel, setFormLabel] = useState('Alarme');
  const [formRepeatDays, setFormRepeatDays] = useState<number[]>([]);
  const [formDate, setFormDate] = useState('');
  const [formSound, setFormSound] = useState<AlarmSound>('radar');
  const [alarmVolume, setAlarmVolume] = useState<number>(() => loadAlarmVolume());

  const handleVolumeChange = (nextVol: number) => {
    setAlarmVolume(nextVol);
    saveAlarmVolume(nextVol);
  };

  // Calendar event alarm linker modal state
  const [calPickerOpen, setCalPickerOpen] = useState(false);
  const [upcomingEvents, setUpcomingEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [calOffsetMinutes, setCalOffsetMinutes] = useState<number>(10);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isRatioCalendarEvent = (ev: GoogleCalendarEventItem): boolean => {
    if (tasks.some((t) => t.googleEventId && t.googleEventId === ev.id)) return true;
    const calSummary =
      googleAccounts
        .find((a) => a.id === ev.accountId)
        ?.calendars.find((c) => c.id === ev.calendarId)?.summary || '';
    if (/ratio\s*tasks/i.test(calSummary)) return true;
    const summary = (ev.summary || '').trim();
    if (/^\[(P\d+|FIXO)\]\s+/i.test(summary)) return true;
    if (/^busy$/i.test(summary) || ev.extendedProperties?.private?.impluviumBlockedFromId) {
      return true;
    }
    return false;
  };

  // Fetch next 7 days of Google Calendar events when opening the Calendar Alarm picker
  useEffect(() => {
    if (!calPickerOpen || googleAccounts.length === 0) return;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    end.setHours(23, 59, 59, 999);

    const cached = getCachedCalendarEventsForRange(googleAccounts, start, end);
    if (cached) {
      setUpcomingEvents(
        cached.filter((ev) => Boolean(ev.start?.dateTime) && !isRatioCalendarEvent(ev))
      );
    }

    let cancelled = false;
    setLoadingEvents(true);
    void Promise.all(
      googleAccounts.map((acc) => listCalendarEventsForRange(acc, start, end))
    )
      .then((chunks) => {
        if (cancelled) return;
        const flat = chunks.flat();
        setCachedCalendarEventsForRange(googleAccounts, start, end, flat);
        const nowMs = Date.now();
        setUpcomingEvents(
          flat
            .filter((ev) => {
              if (!ev.start?.dateTime || isRatioCalendarEvent(ev)) return false;
              return new Date(ev.start.dateTime).getTime() >= nowMs - 15 * 60_000;
            })
            .sort(
              (a, b) =>
                new Date(a.start.dateTime!).getTime() -
                new Date(b.start.dateTime!).getTime()
            )
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingEvents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [calPickerOpen, googleAccounts]);

  const sortedAlarms = useMemo(() => {
    return alarms
      .filter((a) => (sourceFilter === 'all' ? true : a.source === sourceFilter))
      .slice()
      .sort((a, b) => a.time.localeCompare(b.time));
  }, [alarms, sourceFilter]);

  const nextAlarmInfo = useMemo(() => {
    let best: { alarm: AlarmItem; at: Date } | null = null;
    for (const alarm of alarms) {
      const occ = getNextAlarmOccurrence(alarm, now);
      if (!occ) continue;
      if (!best || occ.getTime() < best.at.getTime()) {
        best = { alarm, at: occ };
      }
    }
    return best;
  }, [alarms, now]);

  const openNewAlarmModal = () => {
    setEditingAlarmId(null);
    const nextHour = new Date(now.getTime() + 60 * 60_000);
    setFormTime(
      `${String(nextHour.getHours()).padStart(2, '0')}:00`
    );
    setFormLabel('Alarme');
    setFormRepeatDays([]);
    setFormDate('');
    setFormSound('radar');
    setModalOpen(true);
  };

  const openEditAlarmModal = (alarm: AlarmItem) => {
    setEditingAlarmId(alarm.id);
    setFormTime(alarm.time);
    setFormLabel(alarm.label);
    setFormRepeatDays(alarm.repeatDays ?? []);
    setFormDate(alarm.date || '');
    setFormSound(alarm.sound || 'radar');
    setModalOpen(true);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTime) return;
    if (editingAlarmId) {
      setAlarms((prev) =>
        prev.map((a) =>
          a.id === editingAlarmId
            ? {
                ...a,
                time: formTime,
                label: formLabel.trim() || 'Alarme',
                repeatDays: a.source === 'manual' ? formRepeatDays : a.repeatDays,
                date:
                  a.source === 'manual'
                    ? formRepeatDays.length === 0
                      ? formDate || undefined
                      : undefined
                    : a.date,
                sound: formSound,
                snoozeEnabled: true,
                lastTriggeredKey: undefined,
                snoozeUntil: undefined,
              }
            : a
        )
      );
    } else {
      const created: AlarmItem = {
        id: `manual-${crypto.randomUUID()}`,
        time: formTime,
        date: formRepeatDays.length === 0 && formDate ? formDate : undefined,
        repeatDays: formRepeatDays,
        label: formLabel.trim() || 'Alarme',
        enabled: true,
        snoozeEnabled: true,
        sound: formSound,
        source: 'manual',
      };
      setAlarms((prev) => [...prev, created]);
    }
    setModalOpen(false);
  };

  const toggleAlarm = (id: string) => {
    setAlarms((prev) =>
      prev.map((a) =>
        a.id === id
          ? { ...a, enabled: !a.enabled, snoozeUntil: undefined, lastTriggeredKey: undefined }
          : a
      )
    );
  };

  const deleteAlarm = (id: string) => {
    setAlarms((prev) => prev.filter((a) => a.id !== id));
  };

  const toggleRepeatDay = (dayIdx: number) => {
    setFormRepeatDays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx]
    );
  };

  const liveTimeStr = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(now);

  const liveDateStr = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);

  return (
    <div className="apple-clock-shell">
      {/* Apple Clock Top Segmented Header */}
      <header className="apple-clock-header">
        <div className="apple-clock-title-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', flexWrap: 'wrap' }}>
            <h1>Relógio</h1>

            <div className="apple-segmented" role="tablist" aria-label="Modo do Relógio">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'alarms'}
                className={`apple-seg-btn ${tab === 'alarms' ? 'is-active' : ''}`}
                onClick={() => setTab('alarms')}
              >
                Alarmes
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'world'}
                className={`apple-seg-btn ${tab === 'world' ? 'is-active' : ''}`}
                onClick={() => setTab('world')}
              >
                Relógio Mundial
              </button>
            </div>
          </div>

          <div className="apple-clock-actions">
            <label className="apple-volume-control" title={`Volume dos alarmes: ${Math.round(alarmVolume * 100)}%`}>
              <Volume2 size={14} />
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={alarmVolume}
                aria-label="Volume dos alarmes"
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
              />
            </label>
            {googleAccounts.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setCalPickerOpen(true)}
                title="Associar alarme a evento do Calendário"
              >
                <Calendar size={14} /> Evento
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={openNewAlarmModal}
            >
              <Plus size={15} /> Novo Alarme
            </button>
          </div>
        </div>

        {/* Live Hero Clock */}
        <div className="apple-clock-hero">
          <div className="apple-clock-digits">{liveTimeStr}</div>
          <div className="apple-clock-date" style={{ textTransform: 'capitalize' }}>
            {liveDateStr}
          </div>
          {nextAlarmInfo && (
            <div className="apple-next-alarm-pill">
              <Bell size={13} />
              <span>
                Próximo: <strong>{nextAlarmInfo.alarm.time}</strong> ({nextAlarmInfo.alarm.label}) •{' '}
                {formatCountdownLabel(nextAlarmInfo.at, now)}
              </span>
            </div>
          )}
        </div>
      </header>

      {tab === 'alarms' ? (
        <main className="apple-clock-content">
          {/* Source filter pills */}
          <div className="apple-filter-row" role="group" aria-label="Filtrar origem dos alarmes">
            {(
              [
                { key: 'all', label: 'Todos' },
                { key: 'manual', label: 'Manuais' },
                { key: 'ratio', label: 'Ratio (Tarefas)' },
                { key: 'calendar', label: 'Calendário' },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                className={`apple-filter-pill ${sourceFilter === f.key ? 'is-active' : ''}`}
                onClick={() => setSourceFilter(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {sortedAlarms.length === 0 ? (
            <div className="apple-empty-card">
              <AlarmClock size={30} style={{ color: 'var(--text-muted)' }} />
              <p className="hint-text" style={{ margin: '0.4rem 0 0.75rem' }}>
                Nenhum alarme neste filtro. Tarefas agendadas no Ratio criam alarmes automaticamente aqui.
              </p>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={openNewAlarmModal}
              >
                <Plus size={14} /> Criar Alarme
              </button>
            </div>
          ) : (
            <div className="apple-alarm-grid">
              {sortedAlarms.map((alarm) => (
                <article
                  key={alarm.id}
                  className={`apple-alarm-card ${alarm.enabled ? 'is-enabled' : 'is-disabled'}`}
                >
                  <div className="apple-alarm-main" onClick={() => openEditAlarmModal(alarm)}>
                    <div className="apple-alarm-time-row">
                      <span className="apple-alarm-time">{alarm.time}</span>
                      <span className={`apple-source-badge is-${alarm.source}`}>
                        {alarm.source === 'ratio' && <ListChecks size={11} />}
                        {alarm.source === 'calendar' && <Calendar size={11} />}
                        {alarm.source === 'manual' && <Clock size={11} />}
                        {alarm.source === 'ratio'
                          ? 'Ratio'
                          : alarm.source === 'calendar'
                            ? 'Calendário'
                            : 'Manual'}
                      </span>
                    </div>
                    <div className="apple-alarm-label">{alarm.label}</div>
                    <div className="apple-alarm-sub">
                      {formatAlarmScheduleLabel(alarm)}
                      {alarm.snoozeUntil && alarm.snoozeUntil > now.getTime()
                        ? ' • Adiado'
                        : ''}
                    </div>
                  </div>

                  <div className="apple-alarm-controls">
                    <label className="apple-ios-switch" aria-label={`Ativar alarme ${alarm.label}`}>
                      <input
                        type="checkbox"
                        checked={alarm.enabled}
                        onChange={() => toggleAlarm(alarm.id)}
                      />
                      <span className="apple-ios-track" />
                    </label>

                    {alarm.source !== 'ratio' && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => deleteAlarm(alarm.id)}
                        title="Excluir alarme"
                        aria-label="Excluir alarme"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </main>
      ) : (
        <main className="apple-clock-content">
          <div className="apple-world-grid">
            {WORLD_CITIES.map((item) => {
              const cityTime = new Intl.DateTimeFormat('pt-BR', {
                timeZone: item.timeZone,
                hour: '2-digit',
                minute: '2-digit',
              }).format(now);
              const cityDate = new Intl.DateTimeFormat('pt-BR', {
                timeZone: item.timeZone,
                weekday: 'short',
                day: '2-digit',
                month: 'short',
              }).format(now);
              return (
                <div key={item.id} className="apple-world-card">
                  <div>
                    <div className="apple-world-city">
                      <Globe size={14} />
                      <span>{item.city}</span>
                    </div>
                    <div className="hint-text" style={{ textTransform: 'capitalize' }}>
                      {cityDate}
                    </div>
                  </div>
                  <div className="apple-world-time">{cityTime}</div>
                </div>
              );
            })}
          </div>
        </main>
      )}

      {/* Create / Edit Alarm Modal */}
      {modalOpen && (
        <div
          className="create-choice-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={editingAlarmId ? 'Editar alarme' : 'Novo alarme'}
          onClick={() => setModalOpen(false)}
        >
          <form
            className="apple-alarm-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveModal}
          >
            <div className="create-choice-head">
              <strong>{editingAlarmId ? 'Editar Alarme' : 'Novo Alarme'}</strong>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="apple-time-picker-wrap">
              <input
                type="time"
                aria-label="Horário do alarme"
                className="apple-time-picker-input"
                value={formTime}
                onChange={(e) => setFormTime(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="alarm-label-input">Etiqueta</label>
              <input
                id="alarm-label-input"
                type="text"
                className="text-input"
                value={formLabel}
                onChange={(e) => setFormLabel(e.target.value)}
                placeholder="Ex: Acordar, Reunião, Remédio..."
              />
            </div>

            {(!editingAlarmId || alarms.find((a) => a.id === editingAlarmId)?.source === 'manual') && (
              <>
                <div className="field">
                  <label>Repetir</label>
                  <div className="apple-weekdays-row">
                    {WEEKDAY_LETTER_PT.map((letter, idx) => {
                      const active = formRepeatDays.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          className={`apple-weekday-pill ${active ? 'is-active' : ''}`}
                          onClick={() => toggleRepeatDay(idx)}
                        >
                          {letter}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {formRepeatDays.length === 0 && (
                  <div className="field">
                    <label htmlFor="alarm-date-input">Data específica (opcional)</label>
                    <input
                      id="alarm-date-input"
                      type="date"
                      className="text-input"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                    />
                  </div>
                )}
              </>
            )}

            <div className="field">
              <label htmlFor="alarm-sound-select">Som</label>
              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <select
                  id="alarm-sound-select"
                  className="text-input"
                  value={formSound}
                  onChange={(e) => setFormSound(e.target.value as AlarmSound)}
                >
                  <option value="radar">Radar (Apple)</option>
                  <option value="chime">Chime (Suave)</option>
                  <option value="beacon">Beacon (Pulso)</option>
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => playAlarmTone(formSound, false, alarmVolume)}
                  title="Testar som"
                >
                  <Volume2 size={14} /> Testar
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="alarm-volume-range">
                Volume ({Math.round(alarmVolume * 100)}%)
              </label>
              <input
                id="alarm-volume-range"
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={alarmVolume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.3rem' }}>
              <button
                type="button"
                className="btn"
                onClick={() => setModalOpen(false)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Link Calendar Event Alarm Modal */}
      {calPickerOpen && (
        <div
          className="create-choice-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Associar alarme a evento do Calendário"
          onClick={() => setCalPickerOpen(false)}
        >
          <div
            className="apple-alarm-modal"
            style={{ maxWidth: '460px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="create-choice-head">
              <strong>Alarme de Evento (Calendário)</strong>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setCalPickerOpen(false)}
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="field">
              <label htmlFor="cal-alarm-offset">Disparar alarme</label>
              <select
                id="cal-alarm-offset"
                className="text-input"
                value={calOffsetMinutes}
                onChange={(e) => setCalOffsetMinutes(Number(e.target.value))}
              >
                <option value={0}>Na hora do evento</option>
                <option value={5}>5 minutos antes</option>
                <option value={10}>10 minutos antes</option>
                <option value={15}>15 minutos antes</option>
                <option value={30}>30 minutos antes</option>
              </select>
            </div>

            <div className="apple-cal-event-list">
              {loadingEvents && upcomingEvents.length === 0 ? (
                <p className="hint-text">Carregando próximos eventos...</p>
              ) : upcomingEvents.length === 0 ? (
                <p className="hint-text">Nenhum evento com horário nos próximos 7 dias.</p>
              ) : (
                upcomingEvents.slice(0, 20).map((ev) => {
                  const linked = alarms.find(
                    (a) => a.source === 'calendar' && a.linkedEventId === ev.id
                  );
                  const dt = new Date(ev.start.dateTime!);
                  const whenLabel = new Intl.DateTimeFormat('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(dt);
                  return (
                    <div key={ev.id} className="apple-cal-event-row">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.84rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {ev.summary || '(Sem título)'}
                        </div>
                        <div className="hint-text">{whenLabel}</div>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm ${linked ? 'btn-primary' : ''}`}
                        onClick={() => {
                          setAlarms((prev) =>
                            linked
                              ? removeCalendarEventAlarm(prev, ev.id)
                              : upsertCalendarEventAlarm(prev, ev, calOffsetMinutes)
                          );
                        }}
                      >
                        {linked ? 'Remover' : 'Criar alarme'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
