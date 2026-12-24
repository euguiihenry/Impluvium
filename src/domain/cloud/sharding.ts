/**
 * Pure, idempotent Google Drive sharding & yearly archiving helpers (Clean Architecture).
 * Zero network/browser dependencies; injectable `now` clock for deterministic tests.
 */

import type { QuickNote } from '../../hooks/usePriorityStore';
import type { CronosTimeEntry } from '../../lib/cronos';
import type { ExpenseEntry, FinanceLedgerState, IncomeEntry } from '../../lib/financeLedger';
import { getShardNameForNote } from '../../lib/gravitus/store';
import type { CloudDomainName } from '../../lib/cloud/driveStore';

export interface NoteShardEntry {
  id: string;
  title: string;
  body: string;
  updatedAt: string;
}

/**
 * Deterministically distributes notes into fixed `gravitus-shard-XX.json` buckets.
 */
export function partitionNotesIntoShards(
  notes: QuickNote[]
): Record<string, Record<string, NoteShardEntry>> {
  const shards: Record<string, Record<string, NoteShardEntry>> = {};
  for (const n of notes) {
    if (!n?.id) continue;
    const shardName = getShardNameForNote(n.id) as CloudDomainName;
    if (!shards[shardName]) shards[shardName] = {};
    shards[shardName][n.id] = {
      id: n.id,
      title: n.title,
      body: n.body,
      updatedAt: n.updatedAt,
    };
  }
  return shards;
}

/**
 * Splits Cronos time entries older than `retentionDays` into yearly buckets (`YYYY`).
 * Active/recent entries remain in `activeEntries`.
 */
export function archiveOldCronosEntries(
  entries: CronosTimeEntry[],
  now = Date.now(),
  retentionDays = 180
): {
  activeEntries: CronosTimeEntry[];
  archivedByYear: Record<string, CronosTimeEntry[]>;
} {
  const cutoffMs = now - retentionDays * 24 * 60 * 60 * 1000;
  const activeEntries: CronosTimeEntry[] = [];
  const archivedByYear: Record<string, CronosTimeEntry[]> = {};

  for (const entry of entries) {
    const ts = entry.endedAt ?? entry.startedAt;
    if (!Number.isFinite(ts) || ts >= cutoffMs) {
      activeEntries.push(entry);
      continue;
    }
    const year = String(new Date(ts).getFullYear());
    if (!archivedByYear[year]) archivedByYear[year] = [];
    archivedByYear[year].push(entry);
  }

  return { activeEntries, archivedByYear };
}

export interface YearlyFinanceArchive {
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
}

/**
 * Splits Finance Ledger incomes/expenses older than `retentionDays` into yearly archives.
 * Keeps all accounts/categories/templates/budgets in the active ledger untouched.
 */
export function archiveOldFinanceLedger(
  ledger: FinanceLedgerState,
  now = Date.now(),
  retentionDays = 365
): {
  activeLedger: FinanceLedgerState;
  archivedByYear: Record<string, YearlyFinanceArchive>;
} {
  const cutoffMs = now - retentionDays * 24 * 60 * 60 * 1000;
  const activeIncomes: IncomeEntry[] = [];
  const activeExpenses: ExpenseEntry[] = [];
  const archivedByYear: Record<string, YearlyFinanceArchive> = {};

  const ensureYear = (year: string): YearlyFinanceArchive => {
    if (!archivedByYear[year]) {
      archivedByYear[year] = { incomes: [], expenses: [] };
    }
    return archivedByYear[year];
  };

  for (const inc of ledger.incomes) {
    const ts = Date.parse(inc.date || '');
    if (!Number.isFinite(ts) || ts >= cutoffMs) {
      activeIncomes.push(inc);
    } else {
      ensureYear(String(new Date(ts).getFullYear())).incomes.push(inc);
    }
  }

  for (const exp of ledger.expenses) {
    const ts = Date.parse(exp.date || '');
    if (!Number.isFinite(ts) || ts >= cutoffMs) {
      activeExpenses.push(exp);
    } else {
      ensureYear(String(new Date(ts).getFullYear())).expenses.push(exp);
    }
  }

  return {
    activeLedger: {
      ...ledger,
      incomes: activeIncomes,
      expenses: activeExpenses,
    },
    archivedByYear,
  };
}
