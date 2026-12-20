import { describe, it, expect } from 'vitest';
import {
  consolidateExpensesByCostCenter,
  consolidateExpensesByGoal,
  consolidateIncomeByCycle,
  consolidateIncomeByYear,
  DEFAULT_COST_CENTERS,
  resolveTemporalForIsoDate,
  suggestFromPluggyTransaction,
  type CusteioTemplate,
  type ExpenseEntry,
  type IncomeEntry,
} from '../src/lib/financeLedger';
import type { PluggyTransaction } from '../src/lib/pluggy';

describe('Finance Ledger (Notion Architecture + Pluggy Assistant)', () => {
  it('consolidates Income by Cycle (22nd-21st) and by Planning Year', () => {
    const t1 = resolveTemporalForIsoDate('2026-12-22'); // 1º de 2027
    const t2 = resolveTemporalForIsoDate('2027-01-15'); // 1º de 2027
    const t3 = resolveTemporalForIsoDate('2027-04-05'); // 2º de 2027

    const incomes: IncomeEntry[] = [
      { id: 'i1', description: 'Salário Dez', amount: 5000, date: '2026-12-22', incomeType: 'Salary', ...t1, updatedAt: 1 },
      { id: 'i2', description: 'Freela Jan', amount: 1500, date: '2027-01-15', incomeType: 'Freelance', ...t2, updatedAt: 1 },
      { id: 'i3', description: 'Salário Abr', amount: 5000, date: '2027-04-05', incomeType: 'Salary', ...t3, updatedAt: 1 },
    ];

    const byCycle = consolidateIncomeByCycle(incomes, 2027);
    expect(byCycle[0].title).toBe('1º de 2027');
    expect(byCycle[0].total).toBe(6500);
    expect(byCycle[1].title).toBe('2º de 2027');
    expect(byCycle[1].total).toBe(5000);

    const byYear = consolidateIncomeByYear(incomes);
    expect(byYear).toEqual([{ planningYear: 2027, total: 11500, count: 3 }]);
  });

  it('consolidates Expenses by Cost Center and by Goal', () => {
    const expenses: ExpenseEntry[] = [
      {
        id: 'e1',
        description: 'Supermercado',
        amount: 450,
        date: '2027-01-10',
        expenseType: 'Alimentação',
        fixedOrVariable: 'Variable',
        situation: 'Quitado',
        costCenterId: 'cc-alimentacao',
        updatedAt: 1,
      },
      {
        id: 'e2',
        description: 'Mini PC Homelab',
        amount: 1200,
        date: '2027-01-12',
        expenseType: 'Digitais',
        fixedOrVariable: 'Variable',
        situation: 'Quitado',
        costCenterId: 'cc-pessoal',
        goalId: 'goal-homelab',
        updatedAt: 1,
      },
    ];

    const byCc = consolidateExpensesByCostCenter(expenses, DEFAULT_COST_CENTERS);
    expect(byCc.find((c) => c.costCenterId === 'cc-alimentacao')?.total).toBe(450);
    expect(byCc.find((c) => c.costCenterId === 'cc-pessoal')?.total).toBe(1200);

    const byGoal = consolidateExpensesByGoal(expenses);
    expect(byGoal['goal-homelab']).toEqual({ total: 1200, count: 1 });
  });

  it('suggests Custeio template and Cycle from Pluggy transaction', () => {
    const custeios: CusteioTemplate[] = [
      {
        id: 'cu-cemig',
        destination: 'CEMIG',
        referenceAmount: 210,
        planningYear: 2027,
        recurring: true,
        status: 'Ativo',
        kind: 'Recorrente',
        defaultExpenseType: 'Utilidades',
        defaultCostCenterId: 'cc-casa',
        matchKeywords: ['cemig'],
        updatedAt: 1,
      },
    ];
    const tx: PluggyTransaction = {
      id: 'tx-1',
      accountId: 'acc-1',
      description: 'PAGAMENTO CEMIG DISTRIBUICAO',
      amount: -198.5,
      date: '2026-12-23T10:00:00Z',
      type: 'DEBIT',
      currencyCode: 'BRL',
    };
    const sug = suggestFromPluggyTransaction(tx, custeios, DEFAULT_COST_CENTERS);
    expect(sug.kind).toBe('expense');
    expect(sug.amount).toBe(198.5);
    expect(sug.planningYear).toBe(2027);
    expect(sug.cycleId).toBe('2027-c1');
    expect(sug.matchedCusteio?.id).toBe('cu-cemig');
    expect(sug.suggestedCostCenterId).toBe('cc-casa');
    expect(sug.suggestedFixedOrVariable).toBe('Fixed');
  });
});
