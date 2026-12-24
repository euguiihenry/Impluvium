import { memoryStore } from './memoryStore';
import type { GoogleCalendarEventItem } from './googleCalendar';
import { isRatioMirrorEvent } from './ratioCalendarMirror';
import type { PriorityTask } from './priority';

export type AlarmSound = 'radar' | 'chime' | 'beacon';
export type AlarmSource = 'manual' | 'ratio' | 'calendar';

export interface AlarmItem {
  id: string;
  time: string; // HH:mm
  date?: string; // YYYY-MM-DD (for dated one-shot alarms like tasks/events)
  repeatDays: number[]; // 0 (Dom) .. 6 (Sáb)
  label: string;
  enabled: boolean;
  snoozeEnabled: boolean;
  sound: AlarmSound;
  source: AlarmSource;
  linkedTaskId?: string;
  linkedEventId?: string;
  linkedAccountId?: string;
  linkedCalendarId?: string;
  offsetMinutes?: number;
  snoozeUntil?: number;
  lastTriggeredKey?: string;
  updatedAt?: string | number;
}

const ALARMS_STORAGE_KEY = 'impluvium-alarms-v1';
const ALARM_VOLUME_KEY = 'impluvium-alarm-volume-v1';

export function loadAlarmVolume(): number {
  try {
    const raw = memoryStore.getItem(ALARM_VOLUME_KEY);
    if (raw === null) return 0.85;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0.05, Math.min(1, n)) : 0.85;
  } catch {
    return 0.85;
  }
}

export function saveAlarmVolume(vol: number): void {
  try {
    memoryStore.setItem(ALARM_VOLUME_KEY, String(Math.max(0.05, Math.min(1, vol))));
  } catch {
    // Ignore storage errors
  }
}

export const WEEKDAY_SHORT_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
export const WEEKDAY_LETTER_PT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;

export function toLocalDateYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toLocalTimeHm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function loadAlarmsFromStorage(): AlarmItem[] {
  try {
    const raw = memoryStore.getItem(ALARMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AlarmItem[]) : [];
  } catch {
    return [];
  }
}

export function saveAlarmsToStorage(alarms: AlarmItem[]): void {
  try {
    memoryStore.setItem(ALARMS_STORAGE_KEY, JSON.stringify(alarms));
  } catch {
    // Ignore storage errors
  }
}

export function syncRatioTaskAlarms(
  existingAlarms: AlarmItem[],
  tasks: PriorityTask[]
): AlarmItem[] {
  const nonRatio = existingAlarms.filter((a) => a.source !== 'ratio');
  const existingByTaskId = new Map<string, AlarmItem>();
  for (const a of existingAlarms) {
    if (a.source === 'ratio' && a.linkedTaskId) {
      existingByTaskId.set(a.linkedTaskId, a);
    }
  }

  const nowMs = Date.now();
  const ratioAlarms: AlarmItem[] = [];
  for (const task of tasks) {
    if (task.completed || !task.scheduledAt || !task.scheduledAt.includes('T')) continue;
    const baseDate = new Date(task.scheduledAt);
    if (Number.isNaN(baseDate.getTime())) continue;

    const prev = existingByTaskId.get(task.id);
    const offset = prev?.offsetMinutes ?? 0;
    const triggerDate = new Date(baseDate.getTime() - offset * 60_000);
    const hasActiveSnooze = Boolean(prev?.snoozeUntil && prev.snoozeUntil > nowMs);
    if (triggerDate.getTime() < nowMs - 60_000 && !hasActiveSnooze) {
      continue;
    }
    const nextDateStr = toLocalDateYmd(triggerDate);
    const nextTimeStr = toLocalTimeHm(triggerDate);

    if (prev) {
      const timeOrDateChanged = prev.date !== nextDateStr || prev.time !== nextTimeStr;
      ratioAlarms.push({
        ...prev,
        label: task.title || 'Tarefa agendada',
        date: nextDateStr,
        time: nextTimeStr,
        ...(timeOrDateChanged ? { lastTriggeredKey: undefined, snoozeUntil: undefined } : {}),
      });
    } else {
      ratioAlarms.push({
        id: `ratio-${task.id}`,
        time: nextTimeStr,
        date: nextDateStr,
        repeatDays: [],
        label: task.title || 'Tarefa agendada',
        enabled: true,
        snoozeEnabled: true,
        sound: 'chime',
        source: 'ratio',
        linkedTaskId: task.id,
        offsetMinutes: 0,
      });
    }
  }

  return [...nonRatio, ...ratioAlarms];
}

export function upsertCalendarEventAlarm(
  alarms: AlarmItem[],
  event: Pick<GoogleCalendarEventItem, 'id' | 'accountId' | 'calendarId' | 'summary' | 'start' | 'extendedProperties'>,
  offsetMinutes: number
): AlarmItem[] {
  if (isRatioMirrorEvent(event)) return alarms;
  const rawStart = event.start?.dateTime || (event.start?.date ? `${event.start.date}T09:00` : '');
  const baseDate = rawStart ? new Date(rawStart) : null;
  if (!baseDate || Number.isNaN(baseDate.getTime())) return alarms;

  const triggerDate = new Date(baseDate.getTime() - offsetMinutes * 60_000);
  const nextDateStr = toLocalDateYmd(triggerDate);
  const nextTimeStr = toLocalTimeHm(triggerDate);

  const existing = alarms.find(
    (a) => a.source === 'calendar' && a.linkedEventId === event.id
  );

  const updated: AlarmItem = {
    id: existing?.id ?? `cal-${event.id}`,
    time: nextTimeStr,
    date: nextDateStr,
    repeatDays: [],
    label: event.summary || 'Evento do Calendário',
    enabled: true,
    snoozeEnabled: existing?.snoozeEnabled ?? true,
    sound: existing?.sound ?? 'radar',
    source: 'calendar',
    linkedEventId: event.id,
    linkedAccountId: event.accountId,
    linkedCalendarId: event.calendarId,
    offsetMinutes,
  };

  if (existing) {
    return alarms.map((a) => (a.id === existing.id ? updated : a));
  }
  return [...alarms, updated];
}

export function removeCalendarEventAlarm(alarms: AlarmItem[], eventId: string): AlarmItem[] {
  return alarms.filter((a) => !(a.source === 'calendar' && a.linkedEventId === eventId));
}

export function getNextAlarmOccurrence(alarm: AlarmItem, now = new Date()): Date | null {
  if (!alarm.enabled) return null;
  if (alarm.snoozeUntil && alarm.snoozeUntil > now.getTime()) {
    return new Date(alarm.snoozeUntil);
  }

  const [hh, mm] = alarm.time.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;

  if (alarm.repeatDays.length > 0) {
    for (let offset = 0; offset <= 7; offset++) {
      const candidate = new Date(now);
      candidate.setDate(candidate.getDate() + offset);
      candidate.setHours(hh, mm, 0, 0);
      if (alarm.repeatDays.includes(candidate.getDay()) && candidate.getTime() > now.getTime()) {
        return candidate;
      }
    }
    return null;
  }

  if (alarm.date) {
    const [y, m, d] = alarm.date.split('-').map(Number);
    if (!y || !m || !d) return null;
    const candidate = new Date(y, m - 1, d, hh, mm, 0, 0);
    return candidate.getTime() >= now.getTime() - 60_000 ? candidate : null;
  }

  const candidate = new Date(now);
  candidate.setHours(hh, mm, 0, 0);
  if (candidate.getTime() <= now.getTime()) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate;
}

export function formatAlarmScheduleLabel(alarm: AlarmItem): string {
  if (alarm.repeatDays.length === 7) return 'Todos os dias';
  if (
    alarm.repeatDays.length === 5 &&
    [1, 2, 3, 4, 5].every((d) => alarm.repeatDays.includes(d))
  ) {
    return 'Dias úteis';
  }
  if (
    alarm.repeatDays.length === 2 &&
    alarm.repeatDays.includes(0) &&
    alarm.repeatDays.includes(6)
  ) {
    return 'Fins de semana';
  }
  if (alarm.repeatDays.length > 0) {
    return alarm.repeatDays
      .slice()
      .sort((a, b) => a - b)
      .map((d) => WEEKDAY_SHORT_PT[d])
      .join(', ');
  }
  if (alarm.date) {
    const [y, m, d] = alarm.date.split('-').map(Number);
    if (y && m && d) {
      const todayYmd = toLocalDateYmd(new Date());
      if (alarm.date === todayYmd) {
        return alarm.offsetMinutes ? `Hoje (${alarm.offsetMinutes} min antes)` : 'Hoje';
      }
      const formatted = new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: 'short',
      })
        .format(new Date(y, m - 1, d))
        .replace(/\./g, '');
      return alarm.offsetMinutes
        ? `${formatted} (${alarm.offsetMinutes} min antes)`
        : formatted;
    }
  }
  return 'Uma vez';
}

export function formatCountdownLabel(target: Date, now = new Date()): string {
  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) return 'agora';
  const totalMins = Math.ceil(diffMs / 60_000);
  const days = Math.floor(totalMins / (24 * 60));
  const hours = Math.floor((totalMins % (24 * 60)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `em ${days}d ${hours}h`;
  if (hours > 0) return `em ${hours}h ${mins}min`;
  return `em ${mins} min`;
}

// Web Audio API synthesizer for Apple-style alarm tones
const activeToneTimers = new Set<number>();
const activeAudioCtxs = new Set<AudioContext>();
let playbackGen = 0;

export function stopAlarmTone(): void {
  playbackGen += 1;
  for (const timerId of activeToneTimers) {
    window.clearInterval(timerId);
    window.clearTimeout(timerId);
  }
  activeToneTimers.clear();

  for (const ctx of activeAudioCtxs) {
    try {
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => undefined);
      }
    } catch {
      // ignore
    }
  }
  activeAudioCtxs.clear();
}

export function playAlarmTone(sound: AlarmSound = 'radar', loop = true, volume?: number): void {
  stopAlarmTone();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  const myGen = playbackGen;
  const ctx = new AudioCtx();
  activeAudioCtxs.add(ctx);
  const effectiveVol = Math.max(0.05, Math.min(1, volume ?? loadAlarmVolume()));
  const peakGain = effectiveVol * 0.95;

  const playBurst = () => {
    if (myGen !== playbackGen || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const freqs =
      sound === 'chime'
        ? [523.25, 659.25, 783.99, 1046.5]
        : sound === 'beacon'
          ? [880, 880]
          : [987.77, 1318.51, 987.77, 1318.51];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = sound === 'chime' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + idx * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.16);
    });
  };

  playBurst();
  if (loop) {
    const id = window.setInterval(playBurst, 1800);
    activeToneTimers.add(id);
  } else {
    const id = window.setTimeout(() => {
      if (myGen === playbackGen) stopAlarmTone();
    }, 1000);
    activeToneTimers.add(id);
  }
}
