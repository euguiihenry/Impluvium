import { describe, expect, it } from 'vitest';
import {
  archiveOldCronosEntries,
  archiveOldFinanceLedger,
  partitionNotesIntoShards,
} from '../src/domain/cloud/sharding';
import type { QuickNote } from '../src/hooks/usePriorityStore';
import type { CronosTimeEntry } from '../src/lib/cronos';
import { EMPTY_FINANCE_LEDGER_STATE, type FinanceLedgerState } from '../src/lib/financeLedger';

const NOW = Date.parse('2026-12-24T12:00:00.000Z');

describe('cloud sharding & yearly archiving (Fase 4)', () => {
  it('partitions notes deterministically across shards with zero data loss', () => {
    const notes: QuickNote[] = Array.from({ length: 40 }, (_, i) => ({
      id: `note-${i}`,
      title: `Nota ${i}`,
      body: `Corpo ${i}`,
      updatedAt: '2026-12-24T10:00:00.000Z',
    }));

    const shardsA = partitionNotesIntoShards(notes);
    const shardsB = partitionNotesIntoShards(notes);
    expect(shardsA).toEqual(shardsB);

    const totalNotes = Object.values(shardsA).reduce(
      (sum, bucket) => sum + Object.keys(bucket).length,
      0
    );
    expect(totalNotes).toBe(40);
    for (const shardName of Object.keys(shardsA)) {
      expect(shardName).toMatch(/^gravitus-shard-\d{2}\.json$/);
    }
  });

  it('archives Cronos entries older than 180 days by year and preserves recent ones', () => {
    const entries: CronosTimeEntry[] = [
      {
        id: 'old-2025',
        title: 'Antiga 2025',
        sourceKind: 'manual',
        startedAt: Date.parse('2025-11-10T09:00:00.000Z'),
        endedAt: Date.parse('2025-11-10T10:00:00.000Z'),
        durationSec: 3600,
        updatedAt: 1,
      },
      {
        id: 'recent-2026',
        title: 'Recente 2026',
        sourceKind: 'manual',
        startedAt: Date.parse('2026-12-20T09:00:00.000Z'),
        endedAt: Date.parse('2026-12-20T10:00:00.000Z'),
        durationSec: 3600,
        updatedAt: 2,
      },
    ];

    const res = archiveOldCronosEntries(entries, NOW, 180);
    expect(res.activeEntries.map((e) => e.id)).toEqual(['recent-2026']);
    expect(res.archivedByYear['2025'].map((e) => e.id)).toEqual(['old-2025']);
    expect(res.archivedByYear['2026']).toBeUndefined();
  });

  it('archives Finance Ledger transactions older than 365 days by year while keeping metadata', () => {
    const ledger: FinanceLedgerState = {
      ...EMPTY_FINANCE_LEDGER_STATE,
      incomes: [
        {
          id: 'inc-old',
          description: 'Salário 2025',
          amount: 5000,
          date: '2025-05-01',
          incomeType: 'Salary',
          planningYear: 2025,
          cycleId: '2025-05',
          updatedAt: 1,
        },
        {
          id: 'inc-new',
          description: 'Salário 2026',
          amount: 5500,
          date: '2026-12-01',
          incomeType: 'Salary',
          planningYear: 2026,
          cycleId: '2026-12',
          updatedAt: 2,
        },
      ],
      expenses: [
        {
          id: 'exp-old',
          description: 'Aluguel 2025',
          amount: 1500,
          date: '2025-05-05',
          expenseType: 'Básico',
          fixedOrVariable: 'Fixed',
          situation: 'Quitado',
          costCenterId: 'cc-1',
          updatedAt: 1,
        },
      ],
    };

    const res = archiveOldFinanceLedger(ledger, NOW, 365);
    expect(res.activeLedger.incomes.map((i) => i.id)).toEqual(['inc-new']);
    expect(res.activeLedger.expenses).toHaveLength(0);
    expect(res.archivedByYear['2025'].incomes.map((i) => i.id)).toEqual(['inc-old']);
    expect(res.archivedByYear['2025'].expenses.map((e) => e.id)).toEqual(['exp-old']);
  });
});
