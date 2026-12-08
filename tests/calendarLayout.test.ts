import { describe, expect, it } from 'vitest';
import { layoutOverlappingEvents } from '../src/lib/calendarLayout';
import { formatRruleLabel } from '../src/lib/googleCalendar';
import {
  mergeBlockedEvents,
  sortCalendarsAlphabetically,
} from '../src/lib/calendarBlocking';

describe('layoutOverlappingEvents (Notion Calendar cascade)', () => {
  it('indents nested events inside a longer earlier container', () => {
    const layout = layoutOverlappingEvents([
      { id: 'work', startMinutes: 480, endMinutes: 1020 },      // 08:00–17:00
      { id: 'breakfast', startMinutes: 540, endMinutes: 600 },  // 09:00–10:00
      { id: 'subwork', startMinutes: 630, endMinutes: 990 },    // 10:30–16:30
      { id: 'lunch', startMinutes: 720, endMinutes: 780 },      // 12:00–13:00
    ]);

    const work = layout.get('work')!;
    const breakfast = layout.get('breakfast')!;
    const subwork = layout.get('subwork')!;
    const lunch = layout.get('lunch')!;

    expect(work.leftPercent).toBe(0);
    expect(work.widthPercent).toBe(100);
    expect(breakfast.leftPercent).toBeGreaterThan(work.leftPercent);
    expect(breakfast.zIndex).toBeGreaterThan(work.zIndex);
    expect(subwork.leftPercent).toBeGreaterThan(work.leftPercent);
    expect(lunch.leftPercent).toBeGreaterThan(subwork.leftPercent);
    expect(lunch.zIndex).toBeGreaterThan(subwork.zIndex);
  });

  it('splits width side-by-side for events starting at the same time', () => {
    const layout = layoutOverlappingEvents([
      { id: 'a', startMinutes: 600, endMinutes: 660 },
      { id: 'b', startMinutes: 600, endMinutes: 660 },
    ]);

    expect(layout.get('a')!.widthPercent).toBe(50);
    expect(layout.get('b')!.widthPercent).toBe(50);
    expect(layout.get('b')!.leftPercent).toBe(50);
  });

  it('formats Google Calendar RRULE strings into readable labels', () => {
    expect(formatRruleLabel('RRULE:FREQ=DAILY')).toBe('Todos os dias');
    expect(formatRruleLabel('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')).toBe(
      'Dias úteis (Seg–Sex)'
    );
    expect(formatRruleLabel('RRULE:FREQ=WEEKLY;BYDAY=FR')).toBe('Toda semana (Sex)');
  });

  it('sorts calendars alphabetically and merges Busy blocks onto source events', () => {
    const sorted = sortCalendarsAlphabetically([
      { summary: 'WO - Work' },
      { summary: 'AO - All in One' },
      { summary: 'lt - life tasks' },
    ]);
    expect(sorted.map((c) => c.summary)).toEqual([
      'AO - All in One',
      'lt - life tasks',
      'WO - Work',
    ]);

    const merged = mergeBlockedEvents([
      {
        id: 'lunch-1',
        calendarId: 'cal-life',
        accountId: 'acc-1',
        accountEmail: 'a@test.com',
        calendarColor: '#33b679',
        summary: 'Horário de Almoço',
        start: { dateTime: '2026-12-07T15:00:00Z' },
        end: { dateTime: '2026-12-07T16:00:00Z' },
      },
      {
        id: 'busy-1',
        calendarId: 'cal-work',
        accountId: 'acc-2',
        accountEmail: 'b@test.com',
        calendarColor: '#616161',
        summary: 'Busy',
        start: { dateTime: '2026-12-07T15:00:00Z' },
        end: { dateTime: '2026-12-07T16:00:00Z' },
      },
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('lunch-1');
    expect(merged[0].blockedShadows).toHaveLength(1);
    expect(merged[0].blockedShadows[0].id).toBe('busy-1');
  });
});
