import { getCycleForDate, getCyclesForPlanningYear, parseIsoDateLocal } from './cycles';
import type { PluggyTransaction } from './pluggy';
import {
  extractLocalIsoDate,
  inferExpenseClassification,
} from '../domain/finance/financeAnalytics';

export type IncomeType = 'Salary' | 'Freelance' | 'Transferência' | 'Férias';
export const INCOME_TYPES: IncomeType[] = ['Salary', 'Freelance', 'Transferência', 'Férias'];

export type ExpenseType =
  | 'Alimentação'
  | 'Assinatura'
  | 'Básico'
  | 'Digitais'
  | 'Educação'
  | 'Eletros & Móveis ou Casa'
  | 'Farmácia'
  | 'Imposto'
  | 'Lazer'
  | 'Perfumaria'
  | 'Pessoal'
  | 'Pet'
  | 'Previdência Social'
  | 'Saúde'
  | 'Transporte'
  | 'Utilidades'
  | 'Variados'
  | 'Vestuário'
  | 'Viagem';

export const EXPENSE_TYPES: ExpenseType[] = [
  'Alimentação',
  'Assinatura',
  'Básico',
  'Digitais',
  'Educação',
  'Eletros & Móveis ou Casa',
  'Farmácia',
  'Imposto',
  'Lazer',
  'Perfumaria',
  'Pessoal',
  'Pet',
  'Previdência Social',
  'Saúde',
  'Transporte',
  'Utilidades',
  'Variados',
  'Vestuário',
  'Viagem',
];

export type ExpenseSituation = 'Quitado' | 'Planejado' | 'Em débito';
export const EXPENSE_SITUATIONS: ExpenseSituation[] = ['Quitado', 'Planejado', 'Em débito'];

export type CusteioKind = 'Recorrente' | 'Gastos Não Previstos' | 'Gastos Supérfluos';
export const CUSTEIO_KINDS: CusteioKind[] = [
  'Recorrente',
  'Gastos Não Previstos',
  'Gastos Supérfluos',
];

export interface IncomeEntry {
  id: string;
  description: string;
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  incomeType: IncomeType;
  planningYear: number;
  cycleId: string;
  /** Optional Pluggy tx id to prevent duplicate assisted imports */
  sourceTxId?: string;
  updatedAt: number;
}

export interface ExpenseEntry {
  id: string;
  description: string;
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  expenseType: ExpenseType;
  fixedOrVariable: 'Fixed' | 'Variable';
  situation: ExpenseSituation;
  costCenterId: string;
  /** Optional link to a Meta (GoalItem.id) */
  goalId?: string;
  /** Optional link to CusteioTemplate.id */
  custeioId?: string;
  sourceTxId?: string;
  updatedAt: number;
}

export interface CusteioTemplate {
  id: string;
  destination: string;
  referenceAmount: number;
  planningYear: number;
  recurring: boolean;
  status: 'Ativo' | 'Inativo';
  kind: CusteioKind;
  defaultExpenseType?: ExpenseType;
  defaultCostCenterId?: string;
  matchKeywords?: string[];
  updatedAt: number;
}

export interface CostCenter {
  id: string;
  /** Tipo / nome da categoria */
  name: string;
  updatedAt: number;
}

export interface InvestmentEntry {
  id: string;
  name: string;
  updatedAt: number;
}

export interface FinanceLedgerState {
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  custeios: CusteioTemplate[];
  costCenters: CostCenter[];
  investments: InvestmentEntry[];
}

export const DEFAULT_COST_CENTERS: CostCenter[] = [
  { id: 'cc-alimentacao', name: 'Alimentação', updatedAt: 1 },
  { id: 'cc-transporte', name: 'Transporte', updatedAt: 1 },
  { id: 'cc-saude', name: 'Saúde', updatedAt: 1 },
  { id: 'cc-educacao', name: 'Educação', updatedAt: 1 },
  { id: 'cc-lazer', name: 'Lazer', updatedAt: 1 },
  { id: 'cc-casa', name: 'Casa & Utilidades', updatedAt: 1 },
  { id: 'cc-assinaturas', name: 'Assinaturas', updatedAt: 1 },
  { id: 'cc-pessoal', name: 'Pessoal & Variados', updatedAt: 1 },
];

export const EMPTY_FINANCE_LEDGER_STATE: FinanceLedgerState = {
  incomes: [],
  expenses: [],
  custeios: [],
  costCenters: DEFAULT_COST_CENTERS,
  investments: [],
};

/** Computes planningYear and cycleId strictly from a YYYY-MM-DD date (22nd–21st rule). */
export function resolveTemporalForIsoDate(isoDate: string): {
  planningYear: number;
  cycleId: string;
} {
  const cycle = getCycleForDate(parseIsoDateLocal(isoDate));
  return { planningYear: cycle.planningYear, cycleId: cycle.id };
}

/** Section 12.1: Consolidate Income by Cycle within a Planning Year (22nd–21st). */
export function consolidateIncomeByCycle(
  incomes: IncomeEntry[],
  planningYear: number,
): Array<{ cycleId: string; title: string; season: string; total: number; count: number }> {
  const cycles = getCyclesForPlanningYear(planningYear);
  return cycles.map((c) => {
    const matching = incomes.filter((inc) => inc.cycleId === c.id);
    const total = matching.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
    return {
      cycleId: c.id,
      title: c.title,
      season: `${c.zodiac} / ${c.season}`,
      total,
      count: matching.length,
    };
  });
}

/** Section 12.1: Consolidate Income by Planning Year (Dec 22 – Dec 21). */
export function consolidateIncomeByYear(
  incomes: IncomeEntry[],
): Array<{ planningYear: number; total: number; count: number }> {
  const map = new Map<number, { total: number; count: number }>();
  for (const inc of incomes) {
    const cur = map.get(inc.planningYear) ?? { total: 0, count: 0 };
    cur.total += Number(inc.amount) || 0;
    cur.count += 1;
    map.set(inc.planningYear, cur);
  }
  return Array.from(map.entries())
    .map(([planningYear, v]) => ({ planningYear, ...v }))
    .sort((a, b) => b.planningYear - a.planningYear);
}

/** Section 12.2: Consolidate Expenses by Cost Center (Centro de Custo). */
export function consolidateExpensesByCostCenter(
  expenses: ExpenseEntry[],
  costCenters: CostCenter[],
): Array<{ costCenterId: string; name: string; count: number; total: number }> {
  return costCenters.map((cc) => {
    const matching = expenses.filter((e) => e.costCenterId === cc.id);
    const total = matching.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    return {
      costCenterId: cc.id,
      name: cc.name,
      count: matching.length,
      total,
    };
  });
}

/** Consolidate Expenses linked to a Meta (Goal). */
export function consolidateExpensesByGoal(
  expenses: ExpenseEntry[],
): Record<string, { total: number; count: number }> {
  const out: Record<string, { total: number; count: number }> = {};
  for (const e of expenses) {
    if (!e.goalId) continue;
    const cur = out[e.goalId] ?? { total: 0, count: 0 };
    cur.total += Number(e.amount) || 0;
    cur.count += 1;
    out[e.goalId] = cur;
  }
  return out;
}

/**
 * Assisted Pluggy Import: inspects a PluggyTransaction (bank or credit card) and suggests
 * whether it's Income or Expense, its temporal Cycle/Year, and matching Custeio/CostCenter.
 */
export function suggestFromPluggyTransaction(
  tx: PluggyTransaction,
  custeios: CusteioTemplate[],
  costCenters: CostCenter[],
  source: 'bank' | 'credit' = 'bank',
): {
  kind: 'income' | 'expense';
  description: string;
  amount: number;
  date: string;
  planningYear: number;
  cycleId: string;
  matchedCusteio?: CusteioTemplate;
  suggestedExpenseType: ExpenseType;
  suggestedFixedOrVariable: 'Fixed' | 'Variable';
  suggestedCostCenterId: string;
  suggestedIncomeType: IncomeType;
} {
  const isoDate = extractLocalIsoDate(tx.date) || new Date().toISOString().slice(0, 10);
  const { planningYear, cycleId } = resolveTemporalForIsoDate(isoDate);
  const desc = (tx.description || tx.descriptionRaw || 'Lançamento').trim();
  const norm = desc.toLowerCase();
  const isCredit =
    source === 'credit'
      ? tx.type === 'CREDIT' || tx.amount < 0
      : tx.type === 'CREDIT' || tx.amount > 0;
  const absAmount = Math.abs(Number(tx.amountInAccountCurrency ?? tx.amount) || 0);

  const classified = inferExpenseClassification(tx, custeios, costCenters);

  return {
    kind: source === 'credit' ? 'expense' : isCredit ? 'income' : 'expense',
    description: desc,
    amount: absAmount,
    date: isoDate,
    planningYear,
    cycleId,
    matchedCusteio: classified.matchedCusteio,
    suggestedExpenseType: classified.expenseType,
    suggestedFixedOrVariable: classified.fixedOrVariable,
    suggestedCostCenterId: classified.costCenterId,
    suggestedIncomeType: /sal[aá]rio|pagamento|folha/.test(norm)
      ? 'Salary'
      : /f[eé]rias/.test(norm)
        ? 'Férias'
        : /pix|ted|doc|transf/.test(norm)
          ? 'Transferência'
          : 'Freelance',
  };
}

function mergeByUpdatedAt<T extends { id: string; updatedAt: number }>(
  local: T[],
  remote: T[],
): T[] {
  const map = new Map<string, T>();
  for (const item of remote) map.set(item.id, item);
  for (const item of local) {
    const existing = map.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

export function mergeFinanceLedgerState(
  local: FinanceLedgerState,
  remote: FinanceLedgerState,
): FinanceLedgerState {
  const costCenters = mergeByUpdatedAt(
    local?.costCenters ?? [],
    remote?.costCenters ?? [],
  );
  return {
    incomes: mergeByUpdatedAt(local?.incomes ?? [], remote?.incomes ?? []),
    expenses: mergeByUpdatedAt(local?.expenses ?? [], remote?.expenses ?? []),
    custeios: mergeByUpdatedAt(local?.custeios ?? [], remote?.custeios ?? []),
    costCenters: costCenters.length > 0 ? costCenters : DEFAULT_COST_CENTERS,
    investments: mergeByUpdatedAt(local?.investments ?? [], remote?.investments ?? []),
  };
}
