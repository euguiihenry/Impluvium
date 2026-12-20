export type CycleOrdinal = 1 | 2 | 3 | 4;

export type CycleZodiac = 'Capricórnio' | 'Áries' | 'Câncer' | 'Libra';
export type CycleSeason = 'Verão' | 'Outono' | 'Inverno' | 'Primavera';

export interface PlanningCycle {
  id: string;
  planningYear: number;
  ordinal: CycleOrdinal;
  /** Ex.: "1º de 2027" */
  title: string;
  zodiac: CycleZodiac;
  season: CycleSeason;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  endDate: string;
  /** YYYY-MM-DD (14th of closing transition month) */
  retrospectiveStart: string;
  /** YYYY-MM-DD (21st of closing transition month) */
  retrospectiveEnd: string;
}

export interface PlanningYear {
  year: number;
  label: string;
  startDate: string;
  endDate: string;
  civilYearRange: string;
  cycles: PlanningCycle[];
}

export interface CycleImportantDate {
  id: string;
  date: string;
  label: string;
}

export interface CycleRetrospective {
  cycleId: string;
  /** Pure Markdown retrospective notes */
  markdown: string;
  importantDates?: CycleImportantDate[];
  updatedAt: number;
}

export type CycleRetrospectivesMap = Record<string, CycleRetrospective>;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseIsoDateLocal(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/**
 * Operational rule:
 * Planning year `Y` runs from Dec 22 of `Y - 1` to Dec 21 of `Y`.
 */
export function getPlanningYearForDate(date: Date): number {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if (m === 12 && d >= 22) return y + 1;
  return y;
}

/**
 * Builds the 4 seasonal cycles for a given planning year `Y`:
 * 1º de Y — Capricórnio / Verão:     (Y-1)-12-22 to Y-03-21 (retro: Y-03-14..21)
 * 2º de Y — Áries / Outono:          Y-03-22     to Y-06-21 (retro: Y-06-14..21)
 * 3º de Y — Câncer / Inverno:        Y-06-22     to Y-09-21 (retro: Y-09-14..21)
 * 4º de Y — Libra / Primavera:       Y-09-22     to Y-12-21 (retro: Y-12-14..21)
 */
export function getCyclesForPlanningYear(planningYear: number): PlanningCycle[] {
  const prev = planningYear - 1;
  return [
    {
      id: `${planningYear}-c1`,
      planningYear,
      ordinal: 1,
      title: `1º de ${planningYear}`,
      zodiac: 'Capricórnio',
      season: 'Verão',
      startDate: `${prev}-12-22`,
      endDate: `${planningYear}-03-21`,
      retrospectiveStart: `${planningYear}-03-14`,
      retrospectiveEnd: `${planningYear}-03-21`,
    },
    {
      id: `${planningYear}-c2`,
      planningYear,
      ordinal: 2,
      title: `2º de ${planningYear}`,
      zodiac: 'Áries',
      season: 'Outono',
      startDate: `${planningYear}-03-22`,
      endDate: `${planningYear}-06-21`,
      retrospectiveStart: `${planningYear}-06-14`,
      retrospectiveEnd: `${planningYear}-06-21`,
    },
    {
      id: `${planningYear}-c3`,
      planningYear,
      ordinal: 3,
      title: `3º de ${planningYear}`,
      zodiac: 'Câncer',
      season: 'Inverno',
      startDate: `${planningYear}-06-22`,
      endDate: `${planningYear}-09-21`,
      retrospectiveStart: `${planningYear}-09-14`,
      retrospectiveEnd: `${planningYear}-09-21`,
    },
    {
      id: `${planningYear}-c4`,
      planningYear,
      ordinal: 4,
      title: `4º de ${planningYear}`,
      zodiac: 'Libra',
      season: 'Primavera',
      startDate: `${planningYear}-09-22`,
      endDate: `${planningYear}-12-21`,
      retrospectiveStart: `${planningYear}-12-14`,
      retrospectiveEnd: `${planningYear}-12-21`,
    },
  ];
}

export function getPlanningYear(planningYear: number): PlanningYear {
  const cycles = getCyclesForPlanningYear(planningYear);
  return {
    year: planningYear,
    label: `Ano ${planningYear}`,
    startDate: `${planningYear - 1}-12-22`,
    endDate: `${planningYear}-12-21`,
    civilYearRange: `${planningYear - 1}/${planningYear}`,
    cycles,
  };
}

export function getCycleForDate(date: Date): PlanningCycle {
  const planningYear = getPlanningYearForDate(date);
  const iso = toIsoDate(date);
  const cycles = getCyclesForPlanningYear(planningYear);
  return (
    cycles.find((c) => iso >= c.startDate && iso <= c.endDate) ??
    cycles[0]
  );
}

/**
 * Retrospective week: days 14 to 21 of transition months (March, June, September, December).
 */
export function isInRetrospectiveWeek(date: Date): boolean {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return (m === 3 || m === 6 || m === 9 || m === 12) && d >= 14 && d <= 21;
}

export function getCycleProgress(
  cycle: PlanningCycle,
  now = new Date(),
): {
  elapsedDays: number;
  totalDays: number;
  percent: number;
  status: 'past' | 'current' | 'upcoming';
} {
  const start = parseIsoDateLocal(cycle.startDate).getTime();
  const end = parseIsoDateLocal(cycle.endDate).getTime();
  const today = parseIsoDateLocal(toIsoDate(now)).getTime();
  const DAY = 24 * 60 * 60 * 1000;
  const totalDays = Math.max(1, Math.round((end - start) / DAY) + 1);

  if (today < start) {
    return { elapsedDays: 0, totalDays, percent: 0, status: 'upcoming' };
  }
  if (today > end) {
    return { elapsedDays: totalDays, totalDays, percent: 100, status: 'past' };
  }
  const elapsedDays = Math.min(totalDays, Math.round((today - start) / DAY) + 1);
  const percent = Math.round((elapsedDays / totalDays) * 100);
  return { elapsedDays, totalDays, percent, status: 'current' };
}

export function formatCycleDatePtBr(iso: string): string {
  const d = parseIsoDateLocal(iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function buildDefaultRetrospectiveMarkdown(cycle: PlanningCycle): string {
  return [
    `# Retrospectiva — ${cycle.title} (${cycle.zodiac} / ${cycle.season})`,
    '',
    '## O que funcionou bem',
    '- ',
    '',
    '## O que ficou pendente e por quê',
    '- ',
    '',
    '## Aprendizados e acontecimentos marcantes',
    '- ',
    '',
    '## Prioridades para o próximo ciclo',
    '- ',
  ].join('\n');
}

export function mergeCycleRetrospectives(
  local: CycleRetrospectivesMap,
  remote: CycleRetrospectivesMap,
): CycleRetrospectivesMap {
  const merged: CycleRetrospectivesMap = { ...remote };
  for (const [id, item] of Object.entries(local)) {
    const existing = merged[id];
    if (!existing || item.updatedAt >= existing.updatedAt) {
      merged[id] = item;
    }
  }
  return merged;
}
