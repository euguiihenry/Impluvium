import { describe, expect, it } from 'vitest';
import {
  COMPLETED_EVENT_COLOR_ID,
  computeTaskMirrorHash,
  isRatioCalendar,
  isRatioMirrorEvent,
  mapSimpleRecurrenceToRRule,
  taskToCalendarEvent,
} from '../src/lib/ratioCalendarMirror';
import type { PriorityTask } from '../src/lib/priority';

const baseTask: PriorityTask = {
  id: 'task-abc',
  title: 'Revisar entrega do trimestre',
  notes: 'Conferir métricas e slides',
  code: 'OCR010',
  category: 'ocr',
  taskCount: 1,
  labels: ['gestao'],
  completed: false,
  createdAt: '2026-12-19T08:00:00.000Z',
};

describe('taskToCalendarEvent (RA - Ratio mirror)', () => {
  it('returns null when task has no scheduledAt', () => {
    expect(taskToCalendarEvent(baseTask, { timeZone: 'America/Sao_Paulo' })).toBeNull();
  });

  it('creates timed event with default 60m duration when scheduledAt has time', () => {
    const ev = taskToCalendarEvent(
      { ...baseTask, scheduledAt: '2026-12-20T14:30' },
      { timeZone: 'America/Sao_Paulo' },
    );
    expect(ev).not.toBeNull();
    expect(ev?.start).toEqual({
      dateTime: '2026-12-20T14:30:00',
      timeZone: 'America/Sao_Paulo',
    });
    expect(ev?.end).toEqual({
      dateTime: '2026-12-20T15:30:00',
      timeZone: 'America/Sao_Paulo',
    });
    expect(ev?.reminders).toEqual({ useDefault: false, overrides: [] });
    expect(ev?.extendedProperties.private).toEqual({
      impluviumRid: 'task-abc',
      impluviumKind: 'ratio-task',
    });
    expect(ev?.description).toContain('Conferir métricas e slides');
    expect(ev?.description).toContain('Prioridade P');
  });

  it('uses explicit durationMinutes when provided', () => {
    const ev = taskToCalendarEvent(
      { ...baseTask, scheduledAt: '2026-12-20T09:00', durationMinutes: 90 },
      { timeZone: 'UTC' },
    );
    expect(ev?.end.dateTime).toBe('2026-12-20T10:30:00');
  });

  it('creates all-day event when scheduledAt is date-only', () => {
    const ev = taskToCalendarEvent({ ...baseTask, scheduledAt: '2026-12-22' });
    expect(ev?.start).toEqual({ date: '2026-12-22' });
    expect(ev?.end).toEqual({ date: '2026-12-23' });
  });

  it('prefixes completed tasks with checkmark and graphite colorId', () => {
    const completed = taskToCalendarEvent({
      ...baseTask,
      scheduledAt: '2026-12-22',
      completed: true,
    });
    expect(completed?.summary).toBe('✅ Revisar entrega do trimestre');
    expect(completed?.colorId).toBe(COMPLETED_EVENT_COLOR_ID);

    const reopened = taskToCalendarEvent({
      ...baseTask,
      scheduledAt: '2026-12-22',
      completed: false,
    });
    expect(reopened?.summary).toBe('Revisar entrega do trimestre');
    expect(reopened?.colorId).toBeUndefined();
  });

  it('maps simple recurrence strings to RRULE and skips complex ones', () => {
    expect(mapSimpleRecurrenceToRRule('todo dia', true)).toEqual(['RRULE:FREQ=DAILY']);
    expect(mapSimpleRecurrenceToRRule('semanal', true)).toEqual(['RRULE:FREQ=WEEKLY']);
    expect(mapSimpleRecurrenceToRRule('todo mês', true)).toEqual(['RRULE:FREQ=MONTHLY']);
    expect(mapSimpleRecurrenceToRRule('toda terça e quinta', true)).toBeUndefined();
    expect(mapSimpleRecurrenceToRRule('todo dia', false)).toBeUndefined();
  });

  it('produces stable hash for identical payloads and changes on mutation', () => {
    const p1 = taskToCalendarEvent(
      { ...baseTask, scheduledAt: '2026-12-20T10:00' },
      { timeZone: 'UTC' },
    );
    const p2 = taskToCalendarEvent(
      { ...baseTask, scheduledAt: '2026-12-20T10:00' },
      { timeZone: 'UTC' },
    );
    const p3 = taskToCalendarEvent(
      { ...baseTask, scheduledAt: '2026-12-20T11:00' },
      { timeZone: 'UTC' },
    );
    expect(computeTaskMirrorHash(p1)).toBe(computeTaskMirrorHash(p2));
    expect(computeTaskMirrorHash(p1)).not.toBe(computeTaskMirrorHash(p3));
    expect(computeTaskMirrorHash(null)).toBe('none');
  });

  it('identifies RA - Ratio mirror events and calendar', () => {
    expect(
      isRatioMirrorEvent({
        calendarId: 'other',
        extendedProperties: { private: { impluviumKind: 'ratio-task' } },
      }),
    ).toBe(true);
    expect(
      isRatioMirrorEvent({ calendarId: 'cal-ra', extendedProperties: undefined }, 'cal-ra'),
    ).toBe(true);
    expect(
      isRatioMirrorEvent({ calendarId: 'primary', extendedProperties: undefined }, 'cal-ra'),
    ).toBe(false);
    expect(isRatioCalendar({ id: 'x', summary: 'RA - Ratio' })).toBe(true);
    expect(isRatioCalendar({ id: 'y', summary: 'Pessoal' })).toBe(false);
  });
});
