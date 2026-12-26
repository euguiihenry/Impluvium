import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { Button, Card, Chip } from '@heroui/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Layers,
  PieChart,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getPlanningYearForDate } from '../../lib/cycles';
import {
  consolidateExpensesByCostCenter,
  consolidateExpensesByGoal,
  consolidateIncomeByCycle,
  consolidateIncomeByYear,
  CUSTEIO_KINDS,
  EXPENSE_SITUATIONS,
  INCOME_TYPES,
  resolveTemporalForIsoDate,
  suggestFromPluggyTransaction,
  type CusteioKind,
  type CusteioTemplate,
  type ExpenseEntry,
  type ExpenseSituation,
  type ExpenseType,
  type FinanceLedgerState,
  type IncomeEntry,
  type IncomeType,
} from '../../lib/financeLedger';
import { formatBRL } from '../../lib/pluggy';
import type { GoalItem } from '../../lib/projectsGoals';
import {
  formatDateBRSafe,
  getAvailablePlanningYears,
  pickDefaultPlanningYear,
  toLocalIsoDate,
  type UnifiedMovement,
} from '../../domain/finance/financeAnalytics';
import { cn } from '../../lib/utils';

export type LedgerSubTab =
  | 'summary'
  | 'income'
  | 'expenses'
  | 'custeios'
  | 'cost-centers'
  | 'pluggy';

function mapCategoryNameToExpenseType(name: string): ExpenseType {
  const n = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/alimenta|mercado|restaur|lanche/.test(n)) return 'Alimentação';
  if (/transporte|deslocamento|mobilidade/.test(n)) return 'Transporte';
  if (/farmac/.test(n)) return 'Farmácia';
  if (/saude|terapia|medic/.test(n)) return 'Saúde';
  if (/educa|estudo/.test(n)) return 'Educação';
  if (/lazer|viagem|entreten/.test(n)) return 'Lazer';
  if (/assinatura|stream/.test(n)) return 'Assinatura';
  if (/casa|utilidad|moradia|essencia/.test(n)) return 'Utilidades';
  if (/imposto|previd/.test(n)) return 'Imposto';
  if (/pet/.test(n)) return 'Pet';
  if (/vestu|roupa/.test(n)) return 'Vestuário';
  return 'Variados';
}

interface FinanceLedgerViewProps {
  ledger: FinanceLedgerState;
  setLedger: Dispatch<SetStateAction<FinanceLedgerState>>;
  goals: GoalItem[];
  unifiedMovements: UnifiedMovement[];
  activeSubTab?: LedgerSubTab;
  onChangeSubTab?: (tab: LedgerSubTab) => void;
  onShowToast?: (text: string, isError?: boolean) => void;
}

export function FinanceLedgerView({
  ledger,
  setLedger,
  goals,
  unifiedMovements,
  activeSubTab,
  onChangeSubTab,
  onShowToast,
}: FinanceLedgerViewProps) {
  const now = useMemo(() => new Date(), []);
  const currentPlanningYear = useMemo(() => getPlanningYearForDate(now), [now]);
  const todayIso = useMemo(() => toLocalIsoDate(now), [now]);

  const availableYears = useMemo(
    () => getAvailablePlanningYears(ledger, currentPlanningYear),
    [ledger, currentPlanningYear]
  );

  const defaultYear = useMemo(
    () => pickDefaultPlanningYear(ledger, currentPlanningYear),
    [ledger, currentPlanningYear]
  );

  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [userPickedYear, setUserPickedYear] = useState(false);

  // Sync default year once remote Drive ledger hydrates (only if user hasn't manually changed it)
  useEffect(() => {
    if (!userPickedYear) {
      setSelectedYear(defaultYear);
    }
  }, [defaultYear, userPickedYear]);

  const [internalSubTab, setInternalSubTab] = useState<LedgerSubTab>('summary');
  const subTab = activeSubTab ?? internalSubTab;
  const setSubTab = (next: LedgerSubTab) => {
    setInternalSubTab(next);
    onChangeSubTab?.(next);
  };

  // Quick Income form
  const [incDesc, setIncDesc] = useState('');
  const [incAmount, setIncAmount] = useState('');
  const [incDate, setIncDate] = useState(todayIso);
  const [incType, setIncType] = useState<IncomeType>('Salary');

  // Quick Expense form (unified single Category field backed by ledger.costCenters)
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(todayIso);
  const [expFixed, setExpFixed] = useState<'Fixed' | 'Variable'>('Variable');
  const [expSituation, setExpSituation] = useState<ExpenseSituation>('Quitado');
  const [expCostCenterId, setExpCostCenterId] = useState(
    () =>
      ledger.costCenters.find((c) => c.id === 'cc-pessoal')?.id ??
      ledger.costCenters[0]?.id ??
      'cc-pessoal'
  );
  const [expGoalId, setExpGoalId] = useState('');

  // Quick Fixos & Orçamentos form (backed by ledger.custeios)
  const [cuDest, setCuDest] = useState('');
  const [cuAmount, setCuAmount] = useState('');
  const [cuKind, setCuKind] = useState<CusteioKind>('Recorrente');
  const [cuCcId, setCuCcId] = useState(
    () =>
      ledger.costCenters.find((c) => c.id === 'cc-casa')?.id ??
      ledger.costCenters[0]?.id ??
      'cc-casa'
  );
  const [cuKeywords, setCuKeywords] = useState('');

  // Quick Category form
  const [newCcName, setNewCcName] = useState('');

  // Pluggy import filter
  const [hideSmallYields, setHideSmallYields] = useState(true);

  const incomeByCycle = useMemo(
    () => consolidateIncomeByCycle(ledger.incomes, selectedYear),
    [ledger.incomes, selectedYear]
  );
  const incomeByYear = useMemo(() => consolidateIncomeByYear(ledger.incomes), [ledger.incomes]);
  const expensesByCc = useMemo(
    () => consolidateExpensesByCostCenter(ledger.expenses, ledger.costCenters),
    [ledger.expenses, ledger.costCenters]
  );
  const expensesByGoal = useMemo(
    () => consolidateExpensesByGoal(ledger.expenses),
    [ledger.expenses]
  );

  const goalById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const ccById = useMemo(
    () => new Map(ledger.costCenters.map((c) => [c.id, c])),
    [ledger.costCenters]
  );

  const importedTxIds = useMemo(() => {
    const s = new Set<string>();
    for (const i of ledger.incomes) if (i.sourceTxId) s.add(i.sourceTxId);
    for (const e of ledger.expenses) if (e.sourceTxId) s.add(e.sourceTxId);
    return s;
  }, [ledger.incomes, ledger.expenses]);

  const pendingPluggySuggestions = useMemo(
    () =>
      unifiedMovements
        .filter((m) => {
          if (!m.id || importedTxIds.has(m.id)) return false;
          if (m.isIgnored || m.isFuture || m.isInternalTransfer) return false;
          if (hideSmallYields && m.isYield && m.amount < 1) return false;
          return true;
        })
        .slice(0, 40)
        .map((m) => ({
          movement: m,
          sug: suggestFromPluggyTransaction(
            m.rawTx,
            ledger.custeios,
            ledger.costCenters,
            m.source
          ),
        })),
    [unifiedMovements, importedTxIds, hideSmallYields, ledger.custeios, ledger.costCenters]
  );

  const handleAddIncome = (e?: React.FormEvent) => {
    e?.preventDefault();
    const amount = Number(incAmount.replace(',', '.'));
    if (!incDesc.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const { planningYear, cycleId } = resolveTemporalForIsoDate(incDate);
    const entry: IncomeEntry = {
      id: `inc-${Date.now()}`,
      description: incDesc.trim(),
      amount,
      date: incDate,
      incomeType: incType,
      planningYear,
      cycleId,
      updatedAt: Date.now(),
    };
    setLedger((prev) => ({ ...prev, incomes: [entry, ...prev.incomes] }));
    setIncDesc('');
    setIncAmount('');
    onShowToast?.('Receita registrada!');
  };

  const handleAddExpense = (e?: React.FormEvent) => {
    e?.preventDefault();
    const amount = Number(expAmount.replace(',', '.'));
    if (!expDesc.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const resolvedCcId = expCostCenterId || ledger.costCenters[0]?.id || 'cc-pessoal';
    const ccName = ccById.get(resolvedCcId)?.name ?? 'Variados';
    const entry: ExpenseEntry = {
      id: `exp-${Date.now()}`,
      description: expDesc.trim(),
      amount,
      date: expDate,
      expenseType: mapCategoryNameToExpenseType(ccName),
      fixedOrVariable: expFixed,
      situation: expSituation,
      costCenterId: resolvedCcId,
      goalId: expGoalId || undefined,
      updatedAt: Date.now(),
    };
    setLedger((prev) => ({ ...prev, expenses: [entry, ...prev.expenses] }));
    setExpDesc('');
    setExpAmount('');
    setExpGoalId('');
    onShowToast?.('Despesa registrada!');
  };

  const handleAddCusteio = (e?: React.FormEvent) => {
    e?.preventDefault();
    const refAmount = Number(cuAmount.replace(',', '.')) || 0;
    if (!cuDest.trim()) return;
    const extraKeywords = cuKeywords
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const keywords = Array.from(new Set([cuDest.trim().toLowerCase(), ...extraKeywords]));
    const ccName = ccById.get(cuCcId)?.name ?? 'Utilidades';
    const tpl: CusteioTemplate = {
      id: `cu-${Date.now()}`,
      destination: cuDest.trim(),
      referenceAmount: refAmount,
      planningYear: currentPlanningYear,
      recurring: cuKind === 'Recorrente',
      status: 'Ativo',
      kind: cuKind,
      defaultExpenseType: mapCategoryNameToExpenseType(ccName),
      defaultCostCenterId: cuCcId,
      matchKeywords: keywords,
      updatedAt: Date.now(),
    };
    setLedger((prev) => ({ ...prev, custeios: [tpl, ...prev.custeios] }));
    setCuDest('');
    setCuAmount('');
    setCuKeywords('');
    onShowToast?.('Gasto fixo / orçamento salvo!');
  };

  const handleUseCusteio = (c: CusteioTemplate) => {
    setExpDesc(c.destination);
    setExpAmount(c.referenceAmount > 0 ? String(c.referenceAmount) : '');
    if (c.defaultCostCenterId) setExpCostCenterId(c.defaultCostCenterId);
    setExpFixed(c.recurring ? 'Fixed' : 'Variable');
    setSubTab('expenses');
  };

  const handleUpdateExpenseCategory = (expenseId: string, nextCostCenterId: string) => {
    const ccName = ccById.get(nextCostCenterId)?.name ?? 'Variados';
    const nextType = mapCategoryNameToExpenseType(ccName);
    setLedger((prev) => ({
      ...prev,
      expenses: prev.expenses.map((x) =>
        x.id === expenseId
          ? {
              ...x,
              costCenterId: nextCostCenterId,
              expenseType: nextType,
              updatedAt: Date.now(),
            }
          : x
      ),
    }));
  };

  const handleUpdateExpenseField = <K extends keyof ExpenseEntry>(
    expenseId: string,
    field: K,
    value: ExpenseEntry[K]
  ) => {
    setLedger((prev) => ({
      ...prev,
      expenses: prev.expenses.map((x) =>
        x.id === expenseId ? { ...x, [field]: value, updatedAt: Date.now() } : x
      ),
    }));
  };

  const handleConfirmPluggyImport = (movement: UnifiedMovement) => {
    const sug = suggestFromPluggyTransaction(
      movement.rawTx,
      ledger.custeios,
      ledger.costCenters,
      movement.source
    );
    if (sug.kind === 'income') {
      const entry: IncomeEntry = {
        id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        description: sug.description,
        amount: sug.amount,
        date: sug.date,
        incomeType: sug.suggestedIncomeType,
        planningYear: sug.planningYear,
        cycleId: sug.cycleId,
        sourceTxId: movement.id,
        updatedAt: Date.now(),
      };
      setLedger((prev) => ({ ...prev, incomes: [entry, ...prev.incomes] }));
      onShowToast?.(`Receita "${sug.description}" importada!`);
    } else {
      const entry: ExpenseEntry = {
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        description: sug.description,
        amount: sug.amount,
        date: sug.date,
        expenseType: sug.suggestedExpenseType,
        fixedOrVariable: sug.suggestedFixedOrVariable,
        situation: 'Quitado',
        costCenterId: sug.suggestedCostCenterId,
        custeioId: sug.matchedCusteio?.id,
        sourceTxId: movement.id,
        updatedAt: Date.now(),
      };
      setLedger((prev) => ({ ...prev, expenses: [entry, ...prev.expenses] }));
      onShowToast?.(`Despesa "${sug.description}" importada!`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation pills inside Planejamento */}
      <div
        role="tablist"
        aria-label="Seções do Planejamento Financeiro"
        className="flex flex-wrap gap-1 rounded-xl bg-surface p-1.5"
      >
        {(
          [
            ['summary', 'Ciclo & Ano', PieChart],
            ['custeios', `Fixos & Orçamentos (${ledger.custeios.length})`, Repeat],
            ['expenses', `Despesas (${ledger.expenses.length})`, ArrowUpRight],
            ['income', `Receitas (${ledger.incomes.length})`, ArrowDownLeft],
            ['cost-centers', `Categorias (${ledger.costCenters.length})`, Layers],
            [
              'pluggy',
              `Importar Bancos${pendingPluggySuggestions.length > 0 ? ` (${pendingPluggySuggestions.length})` : ''}`,
              Sparkles,
            ],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            onClick={() => setSubTab(id)}
            className={cn(
              'flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors',
              subTab === id
                ? 'bg-surface-secondary font-semibold text-foreground'
                : 'text-muted hover:text-foreground'
            )}
          >
            <Icon size={14} className={subTab === id ? 'text-accent' : undefined} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* 1) SUMMARY: Entradas vs Saídas por Ciclo & Ano + Centros de Custo */}
      {subTab === 'summary' && (
        <div className="space-y-4">
          <Card className="rounded-xl bg-surface p-4 md:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Entradas vs. Saídas por Ciclo ({selectedYear})
                </h3>
                <p className="text-xs text-muted">
                  Ano de planejamento sazonal (22/12 a 21/12) — baseado nos lançamentos confirmados
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="finance-planning-year" className="text-xs text-muted">
                  Ano:
                </label>
                <select
                  id="finance-planning-year"
                  name="planningYear"
                  value={selectedYear}
                  onChange={(e) => {
                    setUserPickedYear(true);
                    setSelectedYear(Number(e.target.value));
                  }}
                  className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      Ano {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(() => {
              const rows = incomeByCycle.map((row) => {
                const expTotal = ledger.expenses
                  .filter((e) => resolveTemporalForIsoDate(e.date).cycleId === row.cycleId)
                  .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
                return { ...row, expTotal, balance: row.total - expTotal };
              });
              const maxVal = Math.max(1, ...rows.flatMap((r) => [r.total, r.expTotal]));
              return (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {rows.map((r) => {
                    const inPct = Math.round((r.total / maxVal) * 100);
                    const outPct = Math.round((r.expTotal / maxVal) * 100);
                    return (
                      <div key={r.cycleId} className="space-y-2 rounded-xl bg-surface-secondary p-3.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-foreground">{r.title}</span>
                          <span
                            className={cn(
                              'font-semibold tabular-nums',
                              r.balance >= 0 ? 'text-success' : 'text-danger'
                            )}
                          >
                            {r.balance >= 0 ? '+' : ''}
                            {formatBRL(r.balance)}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          <div className="space-y-0.5">
                            <div className="flex justify-between text-[11px] text-muted tabular-nums">
                              <span>Entradas</span>
                              <span className="text-success">{formatBRL(r.total)}</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                              <div
                                className="h-full rounded-full bg-success transition-all"
                                style={{ width: `${inPct}%` }}
                              />
                            </div>
                          </div>
                          <div className="space-y-0.5">
                            <div className="flex justify-between text-[11px] text-muted tabular-nums">
                              <span>Saídas</span>
                              <span className="text-danger">{formatBRL(r.expTotal)}</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                              <div
                                className="h-full rounded-full bg-danger transition-all"
                                style={{ width: `${outPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Card className="rounded-xl bg-surface p-4 md:p-5 lg:col-span-6">
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-foreground">
                  Receitas por Ciclo ({selectedYear})
                </h3>
                <p className="text-xs text-muted">Intervalo sazonal de 22 a 21</p>
              </div>
              <ul className="divide-y divide-separator">
                {incomeByCycle.map((row) => (
                  <li
                    key={row.cycleId}
                    className="flex min-h-[42px] items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-foreground">{row.title}</span>
                      <span className="ml-2 text-muted">{row.season}</span>
                    </div>
                    <span className="font-semibold text-success tabular-nums">
                      {formatBRL(row.total)}
                    </span>
                  </li>
                ))}
              </ul>
              {incomeByYear.length > 0 && (
                <div className="mt-3 border-t border-separator pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Total por Ano de Planejamento (22/12 – 21/12)
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {incomeByYear.map((yr) => (
                      <Chip
                        key={yr.planningYear}
                        size="sm"
                        variant="soft"
                        className="bg-surface-secondary text-xs"
                      >
                        Ano {yr.planningYear}: <strong>{formatBRL(yr.total)}</strong>
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            <Card className="rounded-xl bg-surface p-4 md:p-5 lg:col-span-6">
              <h3 className="text-sm font-semibold text-foreground">
                Despesas por Categoria
              </h3>
              <p className="mb-3 text-xs text-muted">Para onde está indo o seu dinheiro</p>
              <ul className="divide-y divide-separator">
                {expensesByCc.map((cc) => (
                  <li
                    key={cc.costCenterId}
                    className="flex min-h-[40px] items-center justify-between gap-2 py-1.5 text-xs"
                  >
                    <div>
                      <span className="font-medium text-foreground">{cc.name}</span>
                      <span className="ml-2 text-muted">({cc.count})</span>
                    </div>
                    <span className="font-semibold text-foreground tabular-nums">
                      {formatBRL(cc.total)}
                    </span>
                  </li>
                ))}
              </ul>

              {Object.keys(expensesByGoal).length > 0 && (
                <div className="mt-4 border-t border-separator pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Gastos vinculados a Metas
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {Object.entries(expensesByGoal).map(([gId, stats]) => (
                      <li key={gId} className="flex justify-between text-xs">
                        <span className="text-foreground">
                          {goalById.get(gId)?.name ?? 'Meta removida'} ({stats.count})
                        </span>
                        <span className="font-semibold tabular-nums">{formatBRL(stats.total)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* 2) INCOME */}
      {subTab === 'income' && (
        <div className="space-y-4">
          <Card className="rounded-xl bg-surface p-4 md:p-5">
            <form
              onSubmit={handleAddIncome}
              aria-label="Registrar nova receita"
              className="grid grid-cols-1 items-end gap-2.5 sm:grid-cols-12"
            >
              <div className="space-y-1 sm:col-span-4">
                <label htmlFor="finance-inc-desc" className="block text-[11px] font-medium text-muted">
                  Descrição
                </label>
                <input
                  id="finance-inc-desc"
                  name="incomeDescription"
                  type="text"
                  value={incDesc}
                  onChange={(e) => setIncDesc(e.target.value)}
                  placeholder="Ex.: Salário, reembolso…"
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="finance-inc-amount" className="block text-[11px] font-medium text-muted">
                  Valor (R$)
                </label>
                <input
                  id="finance-inc-amount"
                  name="incomeAmount"
                  type="number"
                  step="0.01"
                  value={incAmount}
                  onChange={(e) => setIncAmount(e.target.value)}
                  placeholder="0,00"
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="finance-inc-date" className="block text-[11px] font-medium text-muted">
                  Data
                </label>
                <input
                  id="finance-inc-date"
                  name="incomeDate"
                  type="date"
                  value={incDate}
                  onChange={(e) => setIncDate(e.target.value)}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="finance-inc-type" className="block text-[11px] font-medium text-muted">
                  Tipo
                </label>
                <select
                  id="finance-inc-type"
                  name="incomeType"
                  value={incType}
                  onChange={(e) => setIncType(e.target.value as IncomeType)}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
                >
                  {INCOME_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                className="h-9 rounded-lg font-semibold sm:col-span-2"
              >
                <Plus size={14} /> Adicionar
              </Button>
            </form>
          </Card>

          <Card className="rounded-xl bg-surface p-4 md:p-5">
            {ledger.incomes.length === 0 ? (
              <p className="text-xs text-muted">Nenhuma receita registrada ainda.</p>
            ) : (
              <ul className="divide-y divide-separator">
                {ledger.incomes.map((inc) => (
                  <li
                    key={inc.id}
                    className="flex min-h-[44px] items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{inc.description}</p>
                      <p className="text-[11px] text-muted">
                        {formatDateBRSafe(inc.date)} · {inc.incomeType} · Ciclo {inc.cycleId}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-semibold text-success tabular-nums">
                        {formatBRL(inc.amount)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        isIconOnly
                        aria-label={`Excluir receita ${inc.description}`}
                        onPress={() =>
                          setLedger((p) => ({
                            ...p,
                            incomes: p.incomes.filter((x) => x.id !== inc.id),
                          }))
                        }
                        className="min-h-[32px] min-w-[32px] rounded-lg text-muted hover:text-danger"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* 3) EXPENSES (with inline Situation & Cost Center editing!) */}
      {subTab === 'expenses' && (
        <div className="space-y-4">
          <Card className="rounded-xl bg-surface p-4 md:p-5">
            <form
              onSubmit={handleAddExpense}
              aria-label="Registrar nova despesa"
              className="grid grid-cols-1 items-end gap-2.5 sm:grid-cols-12"
            >
              <div className="space-y-1 sm:col-span-4">
                <label htmlFor="finance-exp-desc" className="block text-[11px] font-medium text-muted">
                  Descrição
                </label>
                <input
                  id="finance-exp-desc"
                  name="expenseDescription"
                  type="text"
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Ex.: Supermercado, farmácia…"
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="finance-exp-amount" className="block text-[11px] font-medium text-muted">
                  Valor (R$)
                </label>
                <input
                  id="finance-exp-amount"
                  name="expenseAmount"
                  type="number"
                  step="0.01"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="0,00"
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="finance-exp-date" className="block text-[11px] font-medium text-muted">
                  Data
                </label>
                <input
                  id="finance-exp-date"
                  name="expenseDate"
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
              <div className="space-y-1 sm:col-span-4">
                <label htmlFor="finance-exp-cc" className="block text-[11px] font-medium text-muted">
                  Categoria
                </label>
                <select
                  id="finance-exp-cc"
                  name="expenseCategory"
                  value={expCostCenterId}
                  onChange={(e) => setExpCostCenterId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
                >
                  {ledger.costCenters.map((cc) => (
                    <option key={cc.id} value={cc.id}>
                      {cc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 sm:col-span-3">
                <label htmlFor="finance-exp-situation" className="block text-[11px] font-medium text-muted">
                  Situação
                </label>
                <select
                  id="finance-exp-situation"
                  name="expenseSituation"
                  value={expSituation}
                  onChange={(e) => setExpSituation(e.target.value as ExpenseSituation)}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
                >
                  {EXPENSE_SITUATIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 sm:col-span-3">
                <label htmlFor="finance-exp-fixed" className="block text-[11px] font-medium text-muted">
                  Natureza
                </label>
                <select
                  id="finance-exp-fixed"
                  name="expenseFixedOrVariable"
                  value={expFixed}
                  onChange={(e) => setExpFixed(e.target.value as 'Fixed' | 'Variable')}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
                >
                  <option value="Variable">Variável</option>
                  <option value="Fixed">Fixa</option>
                </select>
              </div>
              <div className="space-y-1 sm:col-span-4">
                <label htmlFor="finance-exp-goal" className="block text-[11px] font-medium text-muted">
                  Meta vinculada (opcional)
                </label>
                <select
                  id="finance-exp-goal"
                  name="expenseGoal"
                  value={expGoalId}
                  onChange={(e) => setExpGoalId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
                >
                  <option value="">Nenhuma</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                className="h-9 rounded-lg font-semibold sm:col-span-2"
              >
                <Plus size={14} /> Registrar
              </Button>
            </form>
          </Card>

          <Card className="rounded-xl bg-surface p-4 md:p-5">
            {ledger.expenses.length === 0 ? (
              <p className="text-xs text-muted">Nenhuma despesa registrada ainda.</p>
            ) : (
              <ul className="divide-y divide-separator">
                {ledger.expenses.map((exp) => (
                  <li
                    key={exp.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-foreground">{exp.description}</p>
                      <p className="text-[11px] text-muted">
                        {formatDateBRSafe(exp.date)} ·{' '}
                        {exp.fixedOrVariable === 'Fixed' ? 'Fixa' : 'Variável'}
                        {exp.goalId && goalById.get(exp.goalId)
                          ? ` · Meta: ${goalById.get(exp.goalId)?.name}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        id={`exp-cc-${exp.id}`}
                        name={`expCc-${exp.id}`}
                        aria-label={`Categoria de ${exp.description}`}
                        value={exp.costCenterId}
                        onChange={(e) => handleUpdateExpenseCategory(exp.id, e.target.value)}
                        className="h-8 rounded-lg border border-field-border bg-field px-2 text-[11px] text-foreground"
                      >
                        {ledger.costCenters.map((cc) => (
                          <option key={cc.id} value={cc.id}>
                            {cc.name}
                          </option>
                        ))}
                      </select>
                      <select
                        id={`exp-sit-${exp.id}`}
                        name={`expSit-${exp.id}`}
                        aria-label={`Situação de ${exp.description}`}
                        value={exp.situation}
                        onChange={(e) =>
                          handleUpdateExpenseField(
                            exp.id,
                            'situation',
                            e.target.value as ExpenseSituation
                          )
                        }
                        className="h-8 rounded-lg border border-field-border bg-field px-2 text-[11px] text-foreground"
                      >
                        {EXPENSE_SITUATIONS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <span className="min-w-[82px] text-right font-semibold text-foreground tabular-nums">
                        {formatBRL(exp.amount)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        isIconOnly
                        aria-label={`Excluir despesa ${exp.description}`}
                        onPress={() =>
                          setLedger((p) => ({
                            ...p,
                            expenses: p.expenses.filter((x) => x.id !== exp.id),
                          }))
                        }
                        className="min-h-[32px] min-w-[32px] rounded-lg text-muted hover:text-danger"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* 4) FIXOS & ORÇAMENTOS (Recurring budget templates) */}
      {subTab === 'custeios' && (
        <div className="space-y-4">
          <Card className="rounded-xl bg-surface p-4 md:p-5 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Fixos e Orçamentos Mensais
              </h3>
              <p className="text-xs text-muted">
                Cadastre seus compromissos e limites mensais (ex.: internet, energia, academia, lazer mensal). Eles viram seu checklist na Visão Geral e classificam transações automaticamente.
              </p>
            </div>
            <form
              onSubmit={handleAddCusteio}
              aria-label="Novo gasto fixo ou orçamento mensal"
              className="grid grid-cols-1 items-end gap-2.5 sm:grid-cols-12"
            >
              <div className="space-y-1 sm:col-span-4">
                <label htmlFor="finance-cu-dest" className="block text-[11px] font-medium text-muted">
                  Nome
                </label>
                <input
                  id="finance-cu-dest"
                  name="custeioDestination"
                  type="text"
                  value={cuDest}
                  onChange={(e) => setCuDest(e.target.value)}
                  placeholder="Ex.: Internet, Energia, Academia…"
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="finance-cu-amount" className="block text-[11px] font-medium text-muted">
                  Valor mensal (R$)
                </label>
                <input
                  id="finance-cu-amount"
                  name="custeioAmount"
                  type="number"
                  step="0.01"
                  value={cuAmount}
                  onChange={(e) => setCuAmount(e.target.value)}
                  placeholder="0,00"
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
              <div className="space-y-1 sm:col-span-3">
                <label htmlFor="finance-cu-kind" className="block text-[11px] font-medium text-muted">
                  Tipo
                </label>
                <select
                  id="finance-cu-kind"
                  name="custeioKind"
                  value={cuKind}
                  onChange={(e) => setCuKind(e.target.value as CusteioKind)}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
                >
                  {CUSTEIO_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 sm:col-span-3">
                <label htmlFor="finance-cu-cc" className="block text-[11px] font-medium text-muted">
                  Categoria
                </label>
                <select
                  id="finance-cu-cc"
                  name="custeioCategory"
                  value={cuCcId}
                  onChange={(e) => setCuCcId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
                >
                  {ledger.costCenters.map((cc) => (
                    <option key={cc.id} value={cc.id}>
                      {cc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 sm:col-span-10">
                <label htmlFor="finance-cu-keywords" className="block text-[11px] font-medium text-muted">
                  Palavras-chave no extrato (opcional)
                </label>
                <input
                  id="finance-cu-keywords"
                  name="custeioKeywords"
                  type="text"
                  value={cuKeywords}
                  onChange={(e) => setCuKeywords(e.target.value)}
                  placeholder="Separadas por vírgula para detectar automaticamente no banco/cartão"
                  className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                className="h-9 rounded-lg font-semibold sm:col-span-2"
              >
                <Plus size={14} /> Salvar
              </Button>
            </form>
          </Card>

          <Card className="rounded-xl bg-surface p-4 md:p-5">
            {ledger.custeios.length === 0 ? (
              <p className="text-xs text-muted">Nenhum gasto fixo ou orçamento cadastrado ainda.</p>
            ) : (
              <ul className="divide-y divide-separator">
                {ledger.custeios.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-foreground">{c.destination}</span>
                      <span className="ml-2 text-muted">
                        {c.kind} · {formatBRL(c.referenceAmount)} ·{' '}
                        {ccById.get(c.defaultCostCenterId ?? '')?.name ?? 'Geral'} · {c.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onPress={() => handleUseCusteio(c)}
                        className="h-8 rounded-lg text-[11px]"
                      >
                        Lançar despesa
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onPress={() =>
                          setLedger((p) => ({
                            ...p,
                            custeios: p.custeios.map((x) =>
                              x.id === c.id
                                ? {
                                    ...x,
                                    status: x.status === 'Ativo' ? 'Inativo' : 'Ativo',
                                    updatedAt: Date.now(),
                                  }
                                : x
                            ),
                          }))
                        }
                        className="h-8 rounded-lg text-[11px]"
                      >
                        {c.status === 'Ativo' ? 'Desativar' : 'Ativar'}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* 5) CATEGORIES (customizable, unified with Cost Centers) */}
      {subTab === 'cost-centers' && (
        <Card className="rounded-xl bg-surface p-4 md:p-5 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Categorias de Gastos</h3>
            <p className="text-xs text-muted">
              Personalize as áreas da sua vida financeira (ex.: Alimentação, Saúde Mental, Casa, Transporte).
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCcName.trim()) return;
              setLedger((prev) => ({
                ...prev,
                costCenters: [
                  ...prev.costCenters,
                  { id: `cc-${Date.now()}`, name: newCcName.trim(), updatedAt: Date.now() },
                ],
              }));
              setNewCcName('');
            }}
            className="flex gap-2"
          >
            <input
              id="finance-new-cc"
              name="newCategory"
              aria-label="Nome da nova categoria"
              type="text"
              value={newCcName}
              onChange={(e) => setNewCcName(e.target.value)}
              placeholder="Nova categoria (ex.: Saúde Mental, Pets…)"
              className="h-9 flex-1 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
            />
            <Button
              type="submit"
              size="sm"
              variant="primary"
              isDisabled={!newCcName.trim()}
              className="h-9 rounded-lg font-semibold"
            >
              <Plus size={14} /> Adicionar
            </Button>
          </form>
          <ul className="divide-y divide-separator">
            {expensesByCc.map((cc) => (
              <li
                key={cc.costCenterId}
                className="flex min-h-[40px] items-center justify-between py-2 text-xs"
              >
                <span>
                  <strong className="text-foreground">{cc.name}</strong>{' '}
                  <span className="text-muted">({cc.count} itens)</span>
                </span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatBRL(cc.total)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* 6) PLUGGY ASSISTED IMPORT (Bank + Credit Card unified!) */}
      {subTab === 'pluggy' && (
        <Card className="rounded-xl bg-surface p-4 md:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Importar do Open Finance (Conta + Cartões)
              </h3>
              <p className="text-xs text-muted">
                Confirme em 1 clique — Ciclo e Categoria são sugeridos automaticamente.
              </p>
            </div>
            <label
              htmlFor="finance-import-hide-yields"
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted select-none"
            >
              <input
                id="finance-import-hide-yields"
                name="importHideSmallYields"
                type="checkbox"
                checked={hideSmallYields}
                onChange={(e) => setHideSmallYields(e.target.checked)}
              />
              <span>Ocultar rendimentos &lt; R$ 1</span>
            </label>
          </div>
          {pendingPluggySuggestions.length === 0 ? (
            <p className="text-xs text-muted">
              Nenhuma movimentação pendente para importar nesta sessão.
            </p>
          ) : (
            <ul className="divide-y divide-separator">
              {pendingPluggySuggestions.map(({ movement, sug }) => (
                <li
                  key={`${movement.source}-${movement.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate font-semibold text-foreground">{sug.description}</p>
                      <Chip size="sm" variant="soft" className="h-5 rounded-full text-[10px]">
                        {movement.source === 'credit' ? 'Cartão' : 'Conta'} · {movement.accountLabel}
                      </Chip>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {formatDateBRSafe(sug.date)} ·{' '}
                      {sug.kind === 'income'
                        ? `Receita (${sug.suggestedIncomeType})`
                        : ccById.get(sug.suggestedCostCenterId)?.name ?? 'Geral'}{' '}
                      · Ciclo {sug.cycleId}
                      {sug.matchedCusteio ? ` · Fixo: ${sug.matchedCusteio.destination}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'font-semibold tabular-nums',
                        sug.kind === 'income' ? 'text-success' : 'text-foreground'
                      )}
                    >
                      {formatBRL(sug.amount, movement.currencyCode)}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onPress={() => handleConfirmPluggyImport(movement)}
                      className="h-8 gap-1 rounded-lg text-[11px] font-semibold"
                    >
                      <Check size={12} /> Confirmar
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
