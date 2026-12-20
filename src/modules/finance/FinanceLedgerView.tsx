import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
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
  EXPENSE_TYPES,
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
import { formatBRL, type PluggyTransaction } from '../../lib/pluggy';
import type { GoalItem } from '../../lib/projectsGoals';
import { cn } from '../../lib/utils';

export type LedgerSubTab = 'summary' | 'income' | 'expenses' | 'custeios' | 'cost-centers' | 'pluggy';

interface FinanceLedgerViewProps {
  ledger: FinanceLedgerState;
  setLedger: Dispatch<SetStateAction<FinanceLedgerState>>;
  goals: GoalItem[];
  pluggyTransactions: PluggyTransaction[];
  activeSubTab?: LedgerSubTab;
  onChangeSubTab?: (tab: LedgerSubTab) => void;
  onShowToast?: (text: string, isError?: boolean) => void;
}

export function FinanceLedgerView({
  ledger,
  setLedger,
  goals,
  pluggyTransactions,
  activeSubTab,
  onChangeSubTab,
  onShowToast,
}: FinanceLedgerViewProps) {
  const now = useMemo(() => new Date(), []);
  const currentPlanningYear = useMemo(() => getPlanningYearForDate(now), [now]);
  const todayIso = useMemo(
    () =>
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    [now],
  );

  const [internalSubTab, setInternalSubTab] = useState<LedgerSubTab>('summary');
  const subTab = activeSubTab ?? internalSubTab;
  const setSubTab = (next: LedgerSubTab) => {
    setInternalSubTab(next);
    onChangeSubTab?.(next);
  };
  const [selectedYear, setSelectedYear] = useState<number>(currentPlanningYear);

  // Quick Income form
  const [incDesc, setIncDesc] = useState('');
  const [incAmount, setIncAmount] = useState('');
  const [incDate, setIncDate] = useState(todayIso);
  const [incType, setIncType] = useState<IncomeType>('Salary');

  // Quick Expense form
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(todayIso);
  const [expType, setExpType] = useState<ExpenseType>('Alimentação');
  const [expFixed, setExpFixed] = useState<'Fixed' | 'Variable'>('Variable');
  const [expSituation, setExpSituation] = useState<ExpenseSituation>('Quitado');
  const [expCostCenterId, setExpCostCenterId] = useState(
    () => ledger.costCenters[0]?.id ?? 'cc-alimentacao',
  );
  const [expGoalId, setExpGoalId] = useState('');

  // Quick Custeio form
  const [cuDest, setCuDest] = useState('');
  const [cuAmount, setCuAmount] = useState('');
  const [cuKind, setCuKind] = useState<CusteioKind>('Recorrente');
  const [cuExpType, setCuExpType] = useState<ExpenseType>('Utilidades');
  const [cuCcId] = useState(() => ledger.costCenters[0]?.id ?? 'cc-casa');

  // Quick Cost Center form
  const [newCcName, setNewCcName] = useState('');

  const incomeByCycle = useMemo(
    () => consolidateIncomeByCycle(ledger.incomes, selectedYear),
    [ledger.incomes, selectedYear],
  );
  const incomeByYear = useMemo(() => consolidateIncomeByYear(ledger.incomes), [ledger.incomes]);
  const expensesByCc = useMemo(
    () => consolidateExpensesByCostCenter(ledger.expenses, ledger.costCenters),
    [ledger.expenses, ledger.costCenters],
  );
  const expensesByGoal = useMemo(
    () => consolidateExpensesByGoal(ledger.expenses),
    [ledger.expenses],
  );

  const goalById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const ccById = useMemo(
    () => new Map(ledger.costCenters.map((c) => [c.id, c])),
    [ledger.costCenters],
  );

  const importedTxIds = useMemo(() => {
    const s = new Set<string>();
    for (const i of ledger.incomes) if (i.sourceTxId) s.add(i.sourceTxId);
    for (const e of ledger.expenses) if (e.sourceTxId) s.add(e.sourceTxId);
    return s;
  }, [ledger.incomes, ledger.expenses]);

  const pendingPluggySuggestions = useMemo(
    () =>
      pluggyTransactions
        .filter((tx) => tx.id && !importedTxIds.has(tx.id))
        .slice(0, 30)
        .map((tx) => ({
          tx,
          sug: suggestFromPluggyTransaction(tx, ledger.custeios, ledger.costCenters),
        })),
    [pluggyTransactions, importedTxIds, ledger.custeios, ledger.costCenters],
  );

  const handleAddIncome = () => {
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

  const handleAddExpense = () => {
    const amount = Number(expAmount.replace(',', '.'));
    if (!expDesc.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const entry: ExpenseEntry = {
      id: `exp-${Date.now()}`,
      description: expDesc.trim(),
      amount,
      date: expDate,
      expenseType: expType,
      fixedOrVariable: expFixed,
      situation: expSituation,
      costCenterId: expCostCenterId || ledger.costCenters[0]?.id || 'cc-pessoal',
      goalId: expGoalId || undefined,
      updatedAt: Date.now(),
    };
    setLedger((prev) => ({ ...prev, expenses: [entry, ...prev.expenses] }));
    setExpDesc('');
    setExpAmount('');
    setExpGoalId('');
    onShowToast?.('Despesa registrada!');
  };

  const handleAddCusteio = () => {
    const refAmount = Number(cuAmount.replace(',', '.')) || 0;
    if (!cuDest.trim()) return;
    const tpl: CusteioTemplate = {
      id: `cu-${Date.now()}`,
      destination: cuDest.trim(),
      referenceAmount: refAmount,
      planningYear: currentPlanningYear,
      recurring: cuKind === 'Recorrente',
      status: 'Ativo',
      kind: cuKind,
      defaultExpenseType: cuExpType,
      defaultCostCenterId: cuCcId,
      matchKeywords: [cuDest.trim().toLowerCase()],
      updatedAt: Date.now(),
    };
    setLedger((prev) => ({ ...prev, custeios: [tpl, ...prev.custeios] }));
    setCuDest('');
    setCuAmount('');
    onShowToast?.('Custeio adicionado!');
  };

  const handleUseCusteio = (c: CusteioTemplate) => {
    setExpDesc(c.destination);
    setExpAmount(c.referenceAmount > 0 ? String(c.referenceAmount) : '');
    if (c.defaultExpenseType) setExpType(c.defaultExpenseType);
    if (c.defaultCostCenterId) setExpCostCenterId(c.defaultCostCenterId);
    setExpFixed(c.recurring ? 'Fixed' : 'Variable');
    setSubTab('expenses');
  };

  const handleConfirmPluggyImport = (tx: PluggyTransaction) => {
    const sug = suggestFromPluggyTransaction(tx, ledger.custeios, ledger.costCenters);
    if (sug.kind === 'income') {
      const entry: IncomeEntry = {
        id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        description: sug.description,
        amount: sug.amount,
        date: sug.date,
        incomeType: sug.suggestedIncomeType,
        planningYear: sug.planningYear,
        cycleId: sug.cycleId,
        sourceTxId: tx.id,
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
        sourceTxId: tx.id,
        updatedAt: Date.now(),
      };
      setLedger((prev) => ({ ...prev, expenses: [entry, ...prev.expenses] }));
      onShowToast?.(`Despesa "${sug.description}" importada!`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation (only shown when not controlled by external <aside>) */}
      {!activeSubTab && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap gap-1 rounded-lg bg-surface p-1">
            {(
              [
                ['summary', 'Resumo (Ciclo & Ano)', PieChart],
                ['income', `Receitas (${ledger.incomes.length})`, ArrowDownLeft],
                ['expenses', `Despesas (${ledger.expenses.length})`, ArrowUpRight],
                ['custeios', `Custeios (${ledger.custeios.length})`, Repeat],
                ['cost-centers', 'Centros de Custo', Layers],
                [
                  'pluggy',
                  `Importar Pluggy${pendingPluggySuggestions.length > 0 ? ` (${pendingPluggySuggestions.length})` : ''}`,
                  Sparkles,
                ],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={cn(
                  'flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors',
                  subTab === id
                    ? 'bg-surface-secondary text-foreground shadow-xs'
                    : 'text-muted hover:text-foreground',
                )}
              >
                <Icon size={13} className={subTab === id ? 'text-accent' : undefined} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 1) SUMMARY: Entradas vs Saídas Chart + Income by Cycle & Year + Expenses by Cost Center */}
      {subTab === 'summary' && (
        <div className="space-y-4">
          {/* Entradas vs Saídas por Ciclo (gráfico comparativo do Estruturado) */}
          <Card className="rounded-xl bg-surface p-4 md:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Entradas vs. Saídas por Ciclo ({selectedYear})
                </h3>
                <p className="text-xs text-muted">
                  Baseado exclusivamente nos lançamentos confirmados no Estruturado (22 a 21)
                </p>
              </div>
              <select
                aria-label="Ano de planejamento no gráfico"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="h-8 rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
              >
                {[currentPlanningYear, currentPlanningYear + 1].map((y) => (
                  <option key={y} value={y}>
                    Ano {y}
                  </option>
                ))}
              </select>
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
                      <div key={r.cycleId} className="space-y-2 rounded-xl bg-surface-secondary p-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-foreground">{r.title}</span>
                          <span
                            className={cn(
                              'font-semibold tabular-nums',
                              r.balance >= 0 ? 'text-success' : 'text-danger',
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
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Receitas por Ciclo ({selectedYear})
                </h3>
                <p className="text-xs text-muted">Intervalo sazonal de 22 a 21</p>
              </div>
              <select
                aria-label="Ano de planejamento"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="h-8 rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
              >
                {[currentPlanningYear, currentPlanningYear + 1].map((y) => (
                  <option key={y} value={y}>
                    Ano {y}
                  </option>
                ))}
              </select>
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
                    <Chip key={yr.planningYear} size="sm" variant="soft" className="bg-surface-secondary text-xs">
                      Ano {yr.planningYear}: <strong>{formatBRL(yr.total)}</strong>
                    </Chip>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card className="rounded-xl bg-surface p-4 md:p-5 lg:col-span-6">
            <h3 className="text-sm font-semibold text-foreground">
              Despesas por Centro de Custo
            </h3>
            <p className="mb-3 text-xs text-muted">Soma automática dos itens de gasto</p>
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
          <Card className="rounded-xl bg-surface p-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={incDesc}
                onChange={(e) => setIncDesc(e.target.value)}
                placeholder="Descrição da receita…"
                className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs sm:col-span-4"
              />
              <input
                type="number"
                step="0.01"
                value={incAmount}
                onChange={(e) => setIncAmount(e.target.value)}
                placeholder="Valor (R$)"
                className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs sm:col-span-2"
              />
              <input
                type="date"
                value={incDate}
                onChange={(e) => setIncDate(e.target.value)}
                className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs sm:col-span-2"
              />
              <select
                value={incType}
                onChange={(e) => setIncType(e.target.value as IncomeType)}
                className="h-9 rounded-lg border border-field-border bg-field px-2 text-xs sm:col-span-2"
              >
                {INCOME_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="primary"
                onPress={handleAddIncome}
                className="h-9 rounded-lg font-semibold sm:col-span-2"
              >
                <Plus size={14} /> Adicionar
              </Button>
            </div>
          </Card>

          <Card className="rounded-xl bg-surface p-4">
            {ledger.incomes.length === 0 ? (
              <p className="text-xs text-muted">Nenhuma receita registrada ainda.</p>
            ) : (
              <ul className="divide-y divide-separator">
                {ledger.incomes.map((inc) => (
                  <li key={inc.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{inc.description}</p>
                      <p className="text-[11px] text-muted">
                        {inc.date} · {inc.incomeType} · Ciclo {inc.cycleId}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-success tabular-nums">
                        {formatBRL(inc.amount)}
                      </span>
                      <button
                        type="button"
                        aria-label="Excluir receita"
                        onClick={() =>
                          setLedger((p) => ({
                            ...p,
                            incomes: p.incomes.filter((x) => x.id !== inc.id),
                          }))
                        }
                        className="text-muted hover:text-danger"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* 3) EXPENSES */}
      {subTab === 'expenses' && (
        <div className="space-y-4">
          <Card className="rounded-xl bg-surface p-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                placeholder="Descrição da despesa…"
                className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs sm:col-span-4"
              />
              <input
                type="number"
                step="0.01"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="Valor (R$)"
                className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs sm:col-span-2"
              />
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs sm:col-span-2"
              />
              <select
                value={expType}
                onChange={(e) => setExpType(e.target.value as ExpenseType)}
                className="h-9 rounded-lg border border-field-border bg-field px-2 text-xs sm:col-span-2"
              >
                {EXPENSE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={expSituation}
                onChange={(e) => setExpSituation(e.target.value as ExpenseSituation)}
                className="h-9 rounded-lg border border-field-border bg-field px-2 text-xs sm:col-span-2"
              >
                {EXPENSE_SITUATIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={expFixed}
                onChange={(e) => setExpFixed(e.target.value as 'Fixed' | 'Variable')}
                className="h-9 rounded-lg border border-field-border bg-field px-2 text-xs sm:col-span-2"
              >
                <option value="Variable">Variável</option>
                <option value="Fixed">Fixa</option>
              </select>
              <select
                value={expCostCenterId}
                onChange={(e) => setExpCostCenterId(e.target.value)}
                className="h-9 rounded-lg border border-field-border bg-field px-2 text-xs sm:col-span-4"
              >
                {ledger.costCenters.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    Centro: {cc.name}
                  </option>
                ))}
              </select>
              <select
                value={expGoalId}
                onChange={(e) => setExpGoalId(e.target.value)}
                className="h-9 rounded-lg border border-field-border bg-field px-2 text-xs sm:col-span-4"
              >
                <option value="">Sem Meta vinculada (opcional)</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    Meta: {g.name}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="primary"
                onPress={handleAddExpense}
                className="h-9 rounded-lg font-semibold sm:col-span-2"
              >
                <Plus size={14} /> Registrar
              </Button>
            </div>
          </Card>

          <Card className="rounded-xl bg-surface p-4">
            {ledger.expenses.length === 0 ? (
              <p className="text-xs text-muted">Nenhuma despesa registrada ainda.</p>
            ) : (
              <ul className="divide-y divide-separator">
                {ledger.expenses.map((exp) => (
                  <li key={exp.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{exp.description}</p>
                      <p className="text-[11px] text-muted">
                        {exp.date} · {exp.expenseType} · {exp.situation} ·{' '}
                        {ccById.get(exp.costCenterId)?.name ?? 'Sem centro'}
                        {exp.goalId && goalById.get(exp.goalId)
                          ? ` · Meta: ${goalById.get(exp.goalId)?.name}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground tabular-nums">
                        {formatBRL(exp.amount)}
                      </span>
                      <button
                        type="button"
                        aria-label="Excluir despesa"
                        onClick={() =>
                          setLedger((p) => ({
                            ...p,
                            expenses: p.expenses.filter((x) => x.id !== exp.id),
                          }))
                        }
                        className="text-muted hover:text-danger"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* 4) CUSTEIOS (Templates) */}
      {subTab === 'custeios' && (
        <div className="space-y-4">
          <Card className="rounded-xl bg-surface p-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={cuDest}
                onChange={(e) => setCuDest(e.target.value)}
                placeholder="Destino / Template (ex.: CEMIG, COPASA, Spotify…)"
                className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs sm:col-span-4"
              />
              <input
                type="number"
                step="0.01"
                value={cuAmount}
                onChange={(e) => setCuAmount(e.target.value)}
                placeholder="Valor ref."
                className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs sm:col-span-2"
              />
              <select
                value={cuKind}
                onChange={(e) => setCuKind(e.target.value as CusteioKind)}
                className="h-9 rounded-lg border border-field-border bg-field px-2 text-xs sm:col-span-2"
              >
                {CUSTEIO_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              <select
                value={cuExpType}
                onChange={(e) => setCuExpType(e.target.value as ExpenseType)}
                className="h-9 rounded-lg border border-field-border bg-field px-2 text-xs sm:col-span-2"
              >
                {EXPENSE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="primary"
                onPress={handleAddCusteio}
                className="h-9 rounded-lg font-semibold sm:col-span-2"
              >
                <Plus size={14} /> Salvar
              </Button>
            </div>
          </Card>

          <Card className="rounded-xl bg-surface p-4">
            {ledger.custeios.length === 0 ? (
              <p className="text-xs text-muted">Nenhum custeio cadastrado.</p>
            ) : (
              <ul className="divide-y divide-separator">
                {ledger.custeios.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div>
                      <span className="font-semibold text-foreground">{c.destination}</span>
                      <span className="ml-2 text-muted">
                        {c.kind} · {formatBRL(c.referenceAmount)} · {c.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => handleUseCusteio(c)}
                        className="h-7 rounded-lg text-[11px]"
                      >
                        Lançar despesa
                      </Button>
                      <button
                        type="button"
                        onClick={() =>
                          setLedger((p) => ({
                            ...p,
                            custeios: p.custeios.map((x) =>
                              x.id === c.id
                                ? {
                                    ...x,
                                    status: x.status === 'Ativo' ? 'Inativo' : 'Ativo',
                                    updatedAt: Date.now(),
                                  }
                                : x,
                            ),
                          }))
                        }
                        className="rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-surface-secondary"
                      >
                        {c.status === 'Ativo' ? 'Desativar' : 'Ativar'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* 5) COST CENTERS */}
      {subTab === 'cost-centers' && (
        <Card className="rounded-xl bg-surface p-4 space-y-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={newCcName}
              onChange={(e) => setNewCcName(e.target.value)}
              placeholder="Novo Centro de Custo…"
              className="h-9 flex-1 rounded-lg border border-field-border bg-field px-2.5 text-xs"
            />
            <Button
              size="sm"
              variant="primary"
              isDisabled={!newCcName.trim()}
              onPress={() => {
                setLedger((prev) => ({
                  ...prev,
                  costCenters: [
                    ...prev.costCenters,
                    { id: `cc-${Date.now()}`, name: newCcName.trim(), updatedAt: Date.now() },
                  ],
                }));
                setNewCcName('');
              }}
              className="h-9 rounded-lg font-semibold"
            >
              <Plus size={14} /> Adicionar
            </Button>
          </div>
          <ul className="divide-y divide-separator">
            {expensesByCc.map((cc) => (
              <li key={cc.costCenterId} className="flex items-center justify-between py-2 text-xs">
                <span>
                  <strong className="text-foreground">{cc.name}</strong>{' '}
                  <span className="text-muted">({cc.count} itens)</span>
                </span>
                <span className="font-semibold tabular-nums">{formatBRL(cc.total)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* 6) PLUGGY ASSISTED IMPORT */}
      {subTab === 'pluggy' && (
        <Card className="rounded-xl bg-surface p-4 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Importação assistida do Meu Pluggy
            </h3>
            <p className="text-xs text-muted">
              Confirme em 1 clique para converter transações do Open Finance em Receitas ou Despesas (já com Ciclo e Custeio sugeridos).
            </p>
          </div>
          {pendingPluggySuggestions.length === 0 ? (
            <p className="text-xs text-muted">
              Nenhuma transação pendente do Pluggy carregada nesta sessão.
            </p>
          ) : (
            <ul className="divide-y divide-separator">
              {pendingPluggySuggestions.map(({ tx, sug }) => (
                <li
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{sug.description}</p>
                    <p className="text-[11px] text-muted">
                      {sug.date} · {sug.kind === 'income' ? 'Receita' : 'Despesa'} · Ciclo{' '}
                      {sug.cycleId}
                      {sug.matchedCusteio ? ` · Custeio: ${sug.matchedCusteio.destination}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'font-semibold tabular-nums',
                        sug.kind === 'income' ? 'text-success' : 'text-foreground',
                      )}
                    >
                      {formatBRL(sug.amount)}
                    </span>
                    <Button
                      size="sm"
                      variant="primary"
                      onPress={() => handleConfirmPluggyImport(tx)}
                      className="h-7 gap-1 rounded-lg text-[11px] font-semibold"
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
