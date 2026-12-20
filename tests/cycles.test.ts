import { describe, it, expect } from 'vitest';
import {
  getCycleForDate,
  getCycleProgress,
  getPlanningYear,
  getPlanningYearForDate,
  isInRetrospectiveWeek,
  mergeCycleRetrospectives,
} from '../src/lib/cycles';

describe('Years & Cycles temporal engine', () => {
  it('computes planning year starting Dec 22 and ending Dec 21', () => {
    expect(getPlanningYearForDate(new Date(2026, 11, 21, 12))).toBe(2026);
    expect(getPlanningYearForDate(new Date(2026, 11, 22, 12))).toBe(2027);
    expect(getPlanningYearForDate(new Date(2027, 0, 10, 12))).toBe(2027);
    expect(getPlanningYearForDate(new Date(2027, 11, 21, 12))).toBe(2027);
  });

  it('resolves exact seasonal cycles with {ordinal}º de {year} naming', () => {
    const c4_2026 = getCycleForDate(new Date(2026, 11, 21, 12));
    expect(c4_2026.title).toBe('4º de 2026');
    expect(c4_2026.zodiac).toBe('Libra');
    expect(c4_2026.season).toBe('Primavera');

    const c1_2027 = getCycleForDate(new Date(2026, 11, 22, 12));
    expect(c1_2027.title).toBe('1º de 2027');
    expect(c1_2027.zodiac).toBe('Capricórnio');
    expect(c1_2027.season).toBe('Verão');
    expect(c1_2027.startDate).toBe('2026-12-22');
    expect(c1_2027.endDate).toBe('2027-03-21');

    const c2_2027 = getCycleForDate(new Date(2027, 2, 22, 12));
    expect(c2_2027.title).toBe('2º de 2027');
    expect(c2_2027.zodiac).toBe('Áries');
    expect(c2_2027.season).toBe('Outono');

    const c3_2027 = getCycleForDate(new Date(2027, 5, 22, 12));
    expect(c3_2027.title).toBe('3º de 2027');
    expect(c3_2027.zodiac).toBe('Câncer');
    expect(c3_2027.season).toBe('Inverno');
  });

  it('detects retrospective week (14th to 21st of Mar, Jun, Sep, Dec)', () => {
    expect(isInRetrospectiveWeek(new Date(2026, 11, 13, 12))).toBe(false);
    expect(isInRetrospectiveWeek(new Date(2026, 11, 14, 12))).toBe(true);
    expect(isInRetrospectiveWeek(new Date(2026, 11, 20, 12))).toBe(true);
    expect(isInRetrospectiveWeek(new Date(2026, 11, 21, 12))).toBe(true);
    expect(isInRetrospectiveWeek(new Date(2026, 11, 22, 12))).toBe(false);
    expect(isInRetrospectiveWeek(new Date(2027, 2, 15, 12))).toBe(true);
    expect(isInRetrospectiveWeek(new Date(2027, 3, 15, 12))).toBe(false);
  });

  it('calculates cycle progress and merges retrospectives by updatedAt', () => {
    const yr = getPlanningYear(2027);
    expect(yr.cycles).toHaveLength(4);
    const prog = getCycleProgress(yr.cycles[0], new Date(2026, 11, 22, 12));
    expect(prog.status).toBe('current');
    expect(prog.elapsedDays).toBe(1);

    const merged = mergeCycleRetrospectives(
      { '2027-c1': { cycleId: '2027-c1', markdown: 'local newer', updatedAt: 200 } },
      {
        '2027-c1': { cycleId: '2027-c1', markdown: 'remote older', updatedAt: 100 },
        '2027-c2': { cycleId: '2027-c2', markdown: 'remote only', updatedAt: 150 },
      },
    );
    expect(merged['2027-c1'].markdown).toBe('local newer');
    expect(merged['2027-c2'].markdown).toBe('remote only');
  });
});
