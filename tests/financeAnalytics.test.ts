import { describe, expect, it } from 'vitest';
import {
  buildCardBillsModel,
  buildUnifiedMovements,
  evaluateMonthlyCusteios,
  extractLocalIsoDate,
  formatDateBRSafe,
  FUTURE_BILL_ID,
  getAvailablePlanningYears,
  inferExpenseClassification,
  pickDefaultPlanningYear,
  translatePluggyCategory,
  UNBILLED_BILL_ID,
} from '../src/domain/finance/financeAnalytics';
import {
  DEFAULT_COST_CENTERS,
  EMPTY_FINANCE_LEDGER_STATE,
  type CusteioTemplate,
  type ExpenseEntry,
  type FinanceLedgerState,
} from '../src/lib/financeLedger';
import type { PluggyAccount, PluggyBill, PluggyTransaction } from '../src/lib/pluggy';

describe('Finance Domain Analytics (compras do dia, cartões, custeios e anos)', () => {
  it('avoids UTC midnight previous-day drift in calendar dates', () => {
    expect(extractLocalIsoDate('2026-12-09')).toBe('2026-12-09');
    expect(extractLocalIsoDate('2026-12-09T00:00:00.000Z')).toBe('2026-12-09');
    expect(formatDateBRSafe('2026-12-09')).toBe('09/12/2026');
    expect(formatDateBRSafe('2026-12-09T00:00:00.000Z')).toBe('09/12/2026');
  });

  it('creates virtual open bill for today/unbilled card purchases when latest Pluggy bill is past due', () => {
    const now = new Date(2026, 11, 25, 18, 0, 0); // 25/12/2026 local
    const card: PluggyAccount = {
      id: 'card-nu',
      itemId: 'item-1',
      type: 'CREDIT',
      name: 'gold',
      balance: 7003.45,
      currencyCode: 'BRL',
      creditData: { creditLimit: 9950, availableCreditLimit: 2946.55 },
    };
    const bills: PluggyBill[] = [
      {
        id: 'bill-dec',
        dueDate: '2026-12-09T00:00:00.000Z',
        totalAmount: 4791.61,
        state: 'OPEN', // Pluggy sometimes leaves past-due bill tagged OPEN
      },
    ];
    const txs: PluggyTransaction[] = [
      {
        id: 'tx-today',
        accountId: 'card-nu',
        description: 'Supermercado Hoje',
        amount: 120.5,
        date: '2026-12-25T14:00:00.000Z',
        type: 'DEBIT',
        status: 'PENDING',
        currencyCode: 'BRL',
        creditCardMetadata: { billId: null },
      },
      {
        id: 'tx-future-2027',
        accountId: 'card-nu',
        description: 'Parcela Futura 11/11',
        amount: 128.25,
        date: '2027-10-13T12:00:00.000Z',
        type: 'DEBIT',
        status: 'PENDING',
        currencyCode: 'BRL',
        creditCardMetadata: { billId: null, installmentNumber: 11, totalInstallments: 11 },
      },
      {
        id: 'tx-prev-payment',
        accountId: 'card-nu',
        description: 'Pagamento recebido',
        amount: -4791.61,
        date: '2026-12-08T12:00:00.000Z',
        type: 'CREDIT',
        status: 'POSTED',
        currencyCode: 'BRL',
        creditCardMetadata: { billId: null },
      },
      {
        id: 'tx-old',
        accountId: 'card-nu',
        description: 'Compra Novembro',
        amount: 4791.61,
        date: '2026-11-20T12:00:00.000Z',
        type: 'DEBIT',
        status: 'POSTED',
        currencyCode: 'BRL',
        creditCardMetadata: { billId: 'bill-dec' },
      },
    ];

    const model = buildCardBillsModel(card, bills, txs, now);
    expect(model.bills[0].id).toBe(UNBILLED_BILL_ID);
    expect(model.bills[0].stateLabel).toBe('Em aberto');
    expect(model.bills[0].totalAmount).toBeCloseTo(120.5, 2);
    expect(model.bills[1].id).toBe(FUTURE_BILL_ID);
    expect(model.bills[1].stateLabel).toBe('Futura');
    expect(model.bills[1].totalAmount).toBeCloseTo(128.25, 2);
    expect(model.bills[2].id).toBe('bill-dec');
    expect(model.bills[2].stateLabel).toBe('Fechada');
    expect(model.unbilledTransactions.map((t) => t.id)).toEqual(['tx-today', 'tx-prev-payment']);
    expect(model.futureTransactions.map((t) => t.id)).toEqual(['tx-future-2027']);
    expect(model.currentOpenAmount).toBeCloseTo(120.5, 2);
    expect(model.totalCommittedBalance).toBe(7003.45);
  });

  it('creates virtual open bill even when /bills returns empty array (e.g. Mercado Pago)', () => {
    const now = new Date(2026, 11, 25, 18, 0, 0);
    const card: PluggyAccount = {
      id: 'card-mp',
      itemId: 'item-mp',
      type: 'CREDIT',
      name: 'Mercado Pago',
      balance: 350,
      currencyCode: 'BRL',
    };
    const txs: PluggyTransaction[] = [
      {
        id: 'mp-1',
        accountId: 'card-mp',
        description: 'Farmácia Central',
        amount: 89.9,
        date: '2026-12-25T15:00:00.000Z',
        type: 'DEBIT',
        status: 'POSTED',
        currencyCode: 'BRL',
        creditCardMetadata: { billId: null },
      },
    ];

    const model = buildCardBillsModel(card, [], txs, now);
    expect(model.bills).toHaveLength(1);
    expect(model.bills[0].id).toBe(UNBILLED_BILL_ID);
    expect(model.bills[0].totalAmount).toBeCloseTo(89.9, 2);
    expect(model.currentOpenAmount).toBeCloseTo(89.9, 2);
    expect(model.totalCommittedBalance).toBe(350);
  });

  it('translates Pluggy English categories into clear pt-BR', () => {
    expect(translatePluggyCategory('Groceries')).toBe('Supermercado');
    expect(translatePluggyCategory('Food delivery')).toBe('Delivery');
    expect(translatePluggyCategory('Eating out')).toBe('Restaurantes');
    expect(translatePluggyCategory('Accomodation')).toBe('Viagem & Hospedagem');
    expect(translatePluggyCategory('Electronics')).toBe('Eletrônicos');
    expect(translatePluggyCategory('Houseware')).toBe('Casa & Utilidades');
  });

  it('classifies transactions smartly and never falls back blindly to Alimentação', () => {
    const unknown = inferExpenseClassification(
      { description: 'PIX LOJA GENERICA XYZ', category: 'Services' },
      [],
      DEFAULT_COST_CENTERS
    );
    expect(unknown.costCenterId).toBe('cc-pessoal');
    expect(unknown.expenseType).toBe('Variados');

    const uber = inferExpenseClassification(
      { description: 'UBER TRIP', category: 'Transportation' },
      [],
      DEFAULT_COST_CENTERS
    );
    expect(uber.costCenterId).toBe('cc-transporte');
    expect(uber.expenseType).toBe('Transporte');

    const market = inferExpenseClassification(
      { description: 'SUPERMERCADO CENTRAL', category: 'Groceries' },
      [],
      DEFAULT_COST_CENTERS
    );
    expect(market.costCenterId).toBe('cc-alimentacao');
    expect(market.expenseType).toBe('Alimentação');
  });

  it('builds unified recent movements combining bank and card with today/pending flags', () => {
    const now = new Date(2026, 11, 25, 19, 0, 0);
    const labelMap = new Map([
      ['acc-bank', 'Nu Pagamentos'],
      ['acc-card', 'C6 BANK'],
    ]);
    const list = buildUnifiedMovements({
      bankTransactions: [
        {
          id: 'b1',
          accountId: 'acc-bank',
          description: 'Pix Recebido',
          amount: 500,
          date: '2026-12-24T12:00:00.000Z',
          type: 'CREDIT',
          currencyCode: 'BRL',
        },
      ],
      creditTransactions: [
        {
          id: 'c1',
          accountId: 'acc-card',
          description: 'Padaria Bairro',
          amount: 28.5,
          date: '2026-12-25T15:30:00.000Z',
          type: 'DEBIT',
          status: 'PENDING',
          category: 'Eating out',
          currencyCode: 'BRL',
          creditCardMetadata: { billId: null, installmentNumber: 1, totalInstallments: 2 },
        },
      ],
      accounts: [],
      accountLabelById: labelMap,
      internalTransferIds: new Set(),
      ignoredTxSet: new Set(),
      now,
    });

    expect(list).toHaveLength(2);
    expect(list[0].id).toBe('c1');
    expect(list[0].source).toBe('credit');
    expect(list[0].isToday).toBe(true);
    expect(list[0].isFuture).toBe(false);
    expect(list[0].isPending).toBe(true);
    expect(list[0].isUnbilled).toBe(true);
    expect(list[0].categoryPtBr).toBe('Restaurantes');
    expect(list[0].installmentLabel).toBe('1/2');
  });

  it('evaluates monthly Custeios checklist (paid, detected in bank, and pending)', () => {
    const custeios: CusteioTemplate[] = [
      {
        id: 'cu-net',
        destination: 'Internet Fibra',
        referenceAmount: 100,
        planningYear: 2026,
        recurring: true,
        status: 'Ativo',
        kind: 'Recorrente',
        matchKeywords: ['fibra'],
        updatedAt: 1,
      },
      {
        id: 'cu-gym',
        destination: 'Academia',
        referenceAmount: 170,
        planningYear: 2026,
        recurring: true,
        status: 'Ativo',
        kind: 'Recorrente',
        matchKeywords: ['totalpass'],
        updatedAt: 1,
      },
      {
        id: 'cu-water',
        destination: 'Água',
        referenceAmount: 80,
        planningYear: 2026,
        recurring: true,
        status: 'Ativo',
        kind: 'Recorrente',
        updatedAt: 1,
      },
    ];

    const expenses: ExpenseEntry[] = [
      {
        id: 'e1',
        description: 'Internet Fibra',
        amount: 99.9,
        date: '2026-12-10',
        expenseType: 'Utilidades',
        fixedOrVariable: 'Fixed',
        situation: 'Quitado',
        costCenterId: 'cc-casa',
        custeioId: 'cu-net',
        updatedAt: 1,
      },
    ];

    const movements = buildUnifiedMovements({
      bankTransactions: [],
      creditTransactions: [
        {
          id: 'tx-gym',
          accountId: 'card-1',
          description: 'TOTALPASS MENSAL',
          amount: 169.9,
          date: '2026-12-18T12:00:00.000Z',
          type: 'DEBIT',
          currencyCode: 'BRL',
        },
      ],
      accounts: [],
      accountLabelById: new Map([['card-1', 'Cartão']]),
      internalTransferIds: new Set(),
      ignoredTxSet: new Set(),
    });

    const summary = evaluateMonthlyCusteios({
      custeios,
      expenses,
      movements,
      monthKey: '2026-12',
    });

    expect(summary.paidCount).toBe(1);
    expect(summary.detectedCount).toBe(1);
    expect(summary.pendingCount).toBe(1);
    expect(summary.totalPending).toBe(80);
    expect(summary.items.find((i) => i.custeio.id === 'cu-gym')?.status).toBe('detected');
  });

  it('includes previous planning year and selects latest year with data on Dec 22-31 transition', () => {
    const ledger: FinanceLedgerState = {
      ...EMPTY_FINANCE_LEDGER_STATE,
      incomes: [
        {
          id: 'i1',
          description: 'Salário',
          amount: 3500,
          date: '2026-12-05',
          incomeType: 'Salary',
          planningYear: 2026,
          cycleId: '2026-c4',
          updatedAt: 1,
        },
      ],
    };

    const years = getAvailablePlanningYears(ledger, 2027);
    expect(years).toContain(2026);
    expect(years).toContain(2027);
    expect(years).toContain(2028);
    expect(pickDefaultPlanningYear(ledger, 2027)).toBe(2026);
  });
});
