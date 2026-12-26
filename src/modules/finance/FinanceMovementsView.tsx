import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Chip } from '@heroui/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  formatBRL,
  type OpenFinanceConnection,
  type PluggyAccount,
  type PluggyTransaction,
} from '../../lib/pluggy';
import {
  extractLocalIsoDate,
  formatDateBRSafe,
  formatMonthKeyLabel,
  formatShortAccountName,
  FUTURE_BILL_ID,
  getLocalMonthKey,
  getTxMonthKeySafe,
  isPixTransaction,
  isTransferTransaction,
  isYieldTransaction,
  toLocalIsoDate,
  translatePluggyCategory,
  UNBILLED_BILL_ID,
  type CardBillsModel,
  type EnhancedCardBill,
  type UnifiedMovement,
} from '../../domain/finance/financeAnalytics';
import { cn } from '../../lib/utils';

type MovementsSubView = 'cards' | 'bank';
type BankFilterType = 'all' | 'DEBIT' | 'CREDIT' | 'TRANSFERS' | 'YIELDS' | 'IGNORED';

interface FinanceMovementsViewProps {
  initialSubView?: MovementsSubView;
  connections: OpenFinanceConnection[];
  bankAccounts: PluggyAccount[];
  creditAccounts: PluggyAccount[];
  bankTransactions: PluggyTransaction[];
  creditTransactions: PluggyTransaction[];
  cardModelsByAccountId: Record<string, CardBillsModel>;
  billTransactionsByBillId: Record<string, PluggyTransaction[]>;
  loadingBillTx: boolean;
  selectedCreditAccountId: string;
  onSelectCreditAccountId: (id: string) => void;
  selectedBillId: string;
  onSelectBillId: (id: string) => void;
  daysWindow: 30 | 60 | 90;
  onChangeDaysWindow: (days: 30 | 60 | 90) => void;
  selectedMonth: string;
  onChangeSelectedMonth: (month: string) => void;
  internalTransferIds: Set<string>;
  ignoredTxSet: Set<string>;
  onToggleIgnoreTx: (txId: string) => void;
  importedTxIds: Set<string>;
  onQuickRecordMovement?: (movement: UnifiedMovement) => void;
  getConnectionDisplayName: (conn: OpenFinanceConnection) => string;
  loading: boolean;
}

export function FinanceMovementsView({
  initialSubView = 'cards',
  connections,
  bankAccounts,
  creditAccounts,
  bankTransactions,
  creditTransactions,
  cardModelsByAccountId,
  billTransactionsByBillId,
  loadingBillTx,
  selectedCreditAccountId,
  onSelectCreditAccountId,
  selectedBillId,
  onSelectBillId,
  daysWindow,
  onChangeDaysWindow,
  selectedMonth,
  onChangeSelectedMonth,
  internalTransferIds,
  ignoredTxSet,
  onToggleIgnoreTx,
  importedTxIds,
  onQuickRecordMovement,
  getConnectionDisplayName,
  loading,
}: FinanceMovementsViewProps) {
  const [subView, setSubView] = useState<MovementsSubView>(initialSubView);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('all');
  const [bankFilter, setBankFilter] = useState<BankFilterType>('all');
  const [ignoreInternalTransfers, setIgnoreInternalTransfers] = useState(true);
  const [bankSearch, setBankSearch] = useState('');

  const [billSearch, setBillSearch] = useState('');
  const [selectedBillCategory, setSelectedBillCategory] = useState<string>('all');

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);

  useEffect(() => {
    setSelectedBillCategory('all');
  }, [selectedBillId, selectedCreditAccountId]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of [...bankAccounts, ...creditAccounts]) {
      map.set(a.id, formatShortAccountName(a.name) || a.name);
    }
    return map;
  }, [bankAccounts, creditAccounts]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([getLocalMonthKey()]);
    for (const t of bankTransactions) {
      const m = getTxMonthKeySafe(t.date);
      if (m) set.add(m);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [bankTransactions]);

  const filteredBankTxs = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    return bankTransactions.filter((t) => {
      if (selectedMonth !== 'all' && getTxMonthKeySafe(t.date) !== selectedMonth) {
        return false;
      }
      if (selectedBankAccountId !== 'all' && t.accountId !== selectedBankAccountId) {
        return false;
      }
      const isIgnored = ignoredTxSet.has(t.id);
      const isInternal = internalTransferIds.has(t.id);
      const isYield = isYieldTransaction(t);

      if (bankFilter === 'IGNORED') {
        if (!isIgnored) return false;
      } else {
        if (isIgnored) return false;
        if (bankFilter === 'YIELDS') {
          if (!isYield) return false;
        } else if (bankFilter === 'TRANSFERS') {
          if (!isTransferTransaction(t, isInternal)) return false;
        } else {
          if (ignoreInternalTransfers && isInternal) return false;
          if (bankFilter === 'CREDIT' && t.type !== 'CREDIT') return false;
          if (bankFilter === 'DEBIT' && t.type !== 'DEBIT') return false;
        }
      }

      if (q) {
        const hay = `${t.description} ${translatePluggyCategory(t.category)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    bankTransactions,
    selectedMonth,
    selectedBankAccountId,
    bankFilter,
    ignoreInternalTransfers,
    ignoredTxSet,
    internalTransferIds,
    bankSearch,
  ]);

  // Credit cards section
  const activeCard = useMemo(
    () => creditAccounts.find((c) => c.id === selectedCreditAccountId) ?? creditAccounts[0] ?? null,
    [creditAccounts, selectedCreditAccountId]
  );

  const activeCardModel = useMemo(
    () => (activeCard ? cardModelsByAccountId[activeCard.id] : undefined),
    [activeCard, cardModelsByAccountId]
  );

  const activeBills: EnhancedCardBill[] = activeCardModel?.bills ?? [];

  const activeBill = useMemo(
    () => activeBills.find((b) => b.id === selectedBillId) ?? activeBills[0] ?? null,
    [activeBills, selectedBillId]
  );

  // Merge immediate overview creditTransactions with on-demand billTransactions, keeping future installments isolated
  const activeBillTransactions = useMemo(() => {
    if (!activeCard || !activeBill) return [];
    const todayIso = toLocalIsoDate(new Date());
    const cardAllFromOverview = creditTransactions.filter((t) => t.accountId === activeCard.id);

    if (activeBill.id === FUTURE_BILL_ID) {
      const fromBillFetch = billTransactionsByBillId[`${activeCard.id}:${UNBILLED_BILL_ID}`] ?? [];
      const merged = new Map<string, PluggyTransaction>();
      for (const tx of [...fromBillFetch, ...cardAllFromOverview]) {
        if ((!tx.creditCardMetadata?.billId || tx.status === 'PENDING') && extractLocalIsoDate(tx.date) > todayIso) {
          merged.set(tx.id, tx);
        }
      }
      return Array.from(merged.values()).sort((a, b) =>
        extractLocalIsoDate(a.date).localeCompare(extractLocalIsoDate(b.date))
      );
    }

    if (activeBill.id === UNBILLED_BILL_ID) {
      const fromBillFetch = billTransactionsByBillId[`${activeCard.id}:${UNBILLED_BILL_ID}`] ?? [];
      const merged = new Map<string, PluggyTransaction>();
      for (const tx of [...fromBillFetch, ...cardAllFromOverview]) {
        if ((!tx.creditCardMetadata?.billId || tx.status === 'PENDING') && extractLocalIsoDate(tx.date) <= todayIso) {
          merged.set(tx.id, tx);
        }
      }
      return Array.from(merged.values()).sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );
    }

    const fetched = billTransactionsByBillId[activeBill.id] ?? [];
    const fromOverview = cardAllFromOverview.filter(
      (t) =>
        t.creditCardMetadata?.billId === activeBill.id ||
        (activeBill.tone === 'open' &&
          (!t.creditCardMetadata?.billId || t.status === 'PENDING') &&
          extractLocalIsoDate(t.date) <= todayIso)
    );
    const merged = new Map<string, PluggyTransaction>();
    for (const tx of [...fetched, ...fromOverview]) {
      merged.set(tx.id, tx);
    }
    return Array.from(merged.values()).sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [activeCard, activeBill, creditTransactions, billTransactionsByBillId]);

  const billCategoryBreakdown = useMemo(() => {
    const map = new Map<string, { category: string; total: number; count: number }>();
    let grandTotal = 0;
    for (const tx of activeBillTransactions) {
      const isRefund = tx.type === 'CREDIT' || tx.amount < 0;
      if (isRefund) continue;
      const val = Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0);
      if (val <= 0) continue;
      const category = translatePluggyCategory(tx.category);
      const cur = map.get(category) ?? { category, total: 0, count: 0 };
      cur.total += val;
      cur.count += 1;
      map.set(category, cur);
      grandTotal += val;
    }
    const items = Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .map((item) => ({
        ...item,
        pct: grandTotal > 0 ? Math.round((item.total / grandTotal) * 100) : 0,
      }));
    return { items, grandTotal };
  }, [activeBillTransactions]);

  const filteredBillTransactions = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return activeBillTransactions.filter((tx) => {
      const cat = translatePluggyCategory(tx.category);
      if (selectedBillCategory !== 'all' && cat !== selectedBillCategory) return false;
      if (q && !`${tx.description} ${cat}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activeBillTransactions, selectedBillCategory, billSearch]);

  const makeQuickMovement = (tx: PluggyTransaction, source: 'bank' | 'credit'): UnifiedMovement => {
    const isoDate = extractLocalIsoDate(tx.date);
    const isRefund = source === 'credit' && (tx.type === 'CREDIT' || tx.amount < 0);
    return {
      id: tx.id,
      source,
      accountId: tx.accountId,
      accountLabel: accountNameById.get(tx.accountId) || (source === 'credit' ? 'Cartão' : 'Conta'),
      description: (tx.description || tx.descriptionRaw || 'Lançamento').trim(),
      categoryPtBr: translatePluggyCategory(tx.category),
      isoDate,
      rawDate: tx.date,
      amount: Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0),
      direction: source === 'credit' ? (isRefund ? 'in' : 'out') : tx.type === 'CREDIT' ? 'in' : 'out',
      currencyCode: tx.currencyCode || 'BRL',
      isPending: tx.status === 'PENDING',
      isUnbilled: source === 'credit' && !tx.creditCardMetadata?.billId,
      isToday: isoDate === toLocalIsoDate(new Date()),
      isFuture: isoDate > toLocalIsoDate(new Date()),
      isInternalTransfer: source === 'bank' && internalTransferIds.has(tx.id),
      isYield: source === 'bank' && isYieldTransaction(tx),
      isPix: source === 'bank' && isPixTransaction(tx),
      isIgnored: ignoredTxSet.has(tx.id),
      installmentLabel: null,
      rawTx: tx,
    };
  };

  return (
    <div className="space-y-4">
      {/* Sub-view switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Tipo de movimentação"
          className="inline-flex gap-1 rounded-lg bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'cards'}
            onClick={() => setSubView('cards')}
            className={cn(
              'flex min-h-[38px] items-center gap-2 rounded-md px-3 text-xs font-medium transition-colors',
              subView === 'cards'
                ? 'bg-surface-secondary font-semibold text-foreground'
                : 'text-muted hover:text-foreground'
            )}
          >
            <CreditCard size={14} className={subView === 'cards' ? 'text-accent' : undefined} />
            <span>Cartões e Faturas ({creditAccounts.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'bank'}
            onClick={() => setSubView('bank')}
            className={cn(
              'flex min-h-[38px] items-center gap-2 rounded-md px-3 text-xs font-medium transition-colors',
              subView === 'bank'
                ? 'bg-surface-secondary font-semibold text-foreground'
                : 'text-muted hover:text-foreground'
            )}
          >
            <Landmark size={14} className={subView === 'bank' ? 'text-accent' : undefined} />
            <span>Extrato Bancário ({bankAccounts.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="finance-days-window" className="text-xs text-muted">
            Janela:
          </label>
          <select
            id="finance-days-window"
            name="daysWindow"
            value={daysWindow}
            onChange={(e) => onChangeDaysWindow(Number(e.target.value) as 30 | 60 | 90)}
            className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
          >
            <option value={30}>Últimos 30 dias</option>
            <option value={60}>Últimos 60 dias</option>
            <option value={90}>Últimos 90 dias</option>
          </select>
        </div>
      </div>

      {/* SUBVIEW A: CARTÕES E FATURAS */}
      {subView === 'cards' && (
        <div className="space-y-4">
          {creditAccounts.length === 0 ? (
            <Card className="rounded-xl bg-surface p-5">
              <p className="text-xs text-muted">
                {loading
                  ? 'Carregando cartões e faturas…'
                  : 'Nenhum cartão de crédito encontrado nas conexões Open Finance.'}
              </p>
            </Card>
          ) : (
            <>
              {/* Card Selector */}
              <div
                role="group"
                aria-label="Selecionar cartão de crédito"
                className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
              >
                {creditAccounts.map((card) => {
                  const isSelected = activeCard?.id === card.id;
                  const conn = connections.find((c) => c.itemId === card.itemId);
                  const bankLabel = conn
                    ? getConnectionDisplayName(conn)
                    : formatShortAccountName(card.name) || 'Cartão';
                  const model = cardModelsByAccountId[card.id];
                  const openAmt = model?.currentOpenAmount ?? Math.max(0, card.balance || 0);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        onSelectCreditAccountId(card.id);
                        onSelectBillId(model?.bills[0]?.id ?? '');
                      }}
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-xl p-4 text-left transition-colors',
                        isSelected
                          ? 'bg-surface ring-2 ring-accent'
                          : 'bg-surface hover:bg-surface-secondary'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <CreditCard
                            size={15}
                            className={isSelected ? 'text-accent' : 'text-muted'}
                            aria-hidden="true"
                          />
                          <span className="truncate text-sm font-semibold text-foreground">
                            {bankLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          {card.creditData?.brand || 'Cartão'}
                          {card.creditData?.availableCreditLimit != null
                            ? ` · Disp. ${formatBRL(card.creditData.availableCreditLimit, card.currencyCode)}`
                            : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-bold text-foreground tabular-nums">
                          {formatBRL(openAmt, card.currencyCode)}
                        </p>
                        <span className="text-[11px] text-muted">em aberto</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Bills Horizontal Strip (starting with Fatura atual / unbilled!) */}
              {activeBills.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Faturas do cartão"
                  className="flex gap-3 overflow-x-auto pb-1"
                >
                  {activeBills.map((bill) => {
                    const isSelected = activeBill?.id === bill.id;
                    const badgeClasses =
                      bill.tone === 'open'
                        ? 'bg-accent/20 text-foreground'
                        : bill.tone === 'paid'
                          ? 'bg-success/15 text-success'
                          : bill.tone === 'overdue'
                            ? 'bg-danger/15 text-danger'
                            : 'bg-surface-secondary text-muted';
                    return (
                      <button
                        key={bill.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => onSelectBillId(bill.id)}
                        className={cn(
                          'flex min-w-[185px] shrink-0 flex-col gap-1.5 rounded-xl p-3.5 text-left transition-colors',
                          isSelected
                            ? 'bg-surface ring-2 ring-accent'
                            : 'bg-surface hover:bg-surface-secondary'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            {bill.label}
                          </span>
                          <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', badgeClasses)}>
                            {bill.stateLabel}
                          </span>
                        </div>
                        <strong className="text-base font-bold text-foreground tabular-nums">
                          {formatBRL(bill.totalAmount, bill.currencyCode)}
                        </strong>
                        <span className="text-[11px] text-muted">
                          {bill.isVirtualOpen
                            ? 'Compras até hoje sem fechamento'
                            : bill.isVirtualFuture
                              ? `${bill.transactionCount} parcela(s) dos próximos meses`
                              : bill.dueDate
                                ? `Venc. ${formatDateBRSafe(bill.dueDate)}`
                                : 'Sem vencimento'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Selected Bill Details & Transactions */}
              <Card className="rounded-xl bg-surface p-4 md:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      {activeBill ? `Lançamentos — ${activeBill.label}` : 'Lançamentos do Cartão'}
                    </h3>
                    {activeBill && (
                      <p className="mt-0.5 text-xs text-muted">
                        {activeBill.isVirtualOpen
                          ? 'Compras recentes e pendentes até hoje ainda não vinculadas a uma fatura fechada.'
                          : activeBill.isVirtualFuture
                            ? 'Parcelas já lançadas pelo banco com vencimento nos próximos meses.'
                            : `Vencimento: ${formatDateBRSafe(activeBill.dueDate)} · Total: ${formatBRL(activeBill.totalAmount, activeBill.currencyCode)}`}
                      </p>
                    )}
                  </div>
                  <search className="relative w-full sm:w-64">
                    <label htmlFor="finance-bill-search" className="sr-only">
                      Buscar compra na fatura
                    </label>
                    <Search
                      size={14}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                    />
                    <input
                      id="finance-bill-search"
                      name="billSearch"
                      type="search"
                      placeholder="Buscar compra ou categoria…"
                      value={billSearch}
                      onChange={(e) => setBillSearch(e.target.value)}
                      className="h-9 w-full rounded-lg border border-field-border bg-field pl-8 pr-3 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </search>
                </div>

                {/* Category Breakdown (translated pt-BR) */}
                {billCategoryBreakdown.items.length > 0 && (
                  <div className="mt-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-muted">Gastos por categoria</span>
                      {selectedBillCategory !== 'all' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onPress={() => setSelectedBillCategory('all')}
                          className="h-7 rounded-lg text-xs"
                        >
                          Limpar filtro ({selectedBillCategory})
                        </Button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {billCategoryBreakdown.items.slice(0, 6).map((cat) => {
                        const isActive = selectedBillCategory === cat.category;
                        return (
                          <button
                            key={cat.category}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() =>
                              setSelectedBillCategory((prev) =>
                                prev === cat.category ? 'all' : cat.category
                              )
                            }
                            className={cn(
                              'space-y-1.5 rounded-lg p-2.5 text-left transition-colors',
                              isActive
                                ? 'bg-accent/15 ring-1 ring-accent'
                                : 'bg-surface-secondary hover:bg-surface-secondary/80'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="truncate font-medium text-foreground">
                                {cat.category}{' '}
                                <span className="text-muted">({cat.count})</span>
                              </span>
                              <span className="shrink-0 font-semibold text-foreground tabular-nums">
                                {formatBRL(cat.total, activeCard?.currencyCode)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                              <div
                                className="h-full rounded-full bg-accent"
                                style={{ width: `${Math.max(cat.pct, 4)}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="mt-4">
                  {loadingBillTx && filteredBillTransactions.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted">
                      Carregando compras da fatura…
                    </p>
                  ) : filteredBillTransactions.length === 0 ? (
                    <div className="rounded-xl bg-surface-secondary p-4 text-center text-xs text-muted">
                      Nenhuma compra listada nesta fatura ainda. Se você fez compras hoje, clique em{' '}
                      <strong className="text-foreground">Atualizar bancos</strong> no topo.
                    </div>
                  ) : (
                    <ul className="divide-y divide-separator">
                      {filteredBillTransactions.map((tx) => {
                        const inst = tx.creditCardMetadata;
                        const instBadge =
                          inst?.installmentNumber && inst?.totalInstallments
                            ? `Parcela ${inst.installmentNumber}/${inst.totalInstallments}`
                            : null;
                        const isRefund = tx.type === 'CREDIT' || tx.amount < 0;
                        const absVal = Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0);
                        const catPt = translatePluggyCategory(tx.category);
                        const recorded = importedTxIds.has(tx.id);
                        return (
                          <li
                            key={tx.id}
                            className="flex min-h-[46px] items-center justify-between gap-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-semibold text-foreground">
                                  {tx.description}
                                </span>
                                {tx.status === 'PENDING' && (
                                  <Chip size="sm" variant="soft" className="h-5 rounded-full text-[11px]">
                                    Pendente
                                  </Chip>
                                )}
                                {instBadge && (
                                  <Chip size="sm" variant="soft" className="h-5 rounded-full text-[11px]">
                                    {instBadge}
                                  </Chip>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-muted">
                                {formatDateBRSafe(tx.date)} · {catPt}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span
                                className={cn(
                                  'font-semibold tabular-nums',
                                  isRefund ? 'text-success' : 'text-foreground'
                                )}
                              >
                                {isRefund ? '+' : '-'}
                                {formatBRL(absVal, tx.currencyCode)}
                              </span>
                              {onQuickRecordMovement && !isRefund && (
                                recorded ? (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-success/15 px-2 py-1 text-[11px] text-success">
                                    <Check size={12} /> Salvo
                                  </span>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onPress={() => onQuickRecordMovement(makeQuickMovement(tx, 'credit'))}
                                    className="min-h-[30px] rounded-lg px-2 text-[11px]"
                                  >
                                    <Sparkles size={12} /> Registrar
                                  </Button>
                                )
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {/* SUBVIEW B: EXTRATO BANCÁRIO */}
      {subView === 'bank' && (
        <div className="space-y-4">
          {bankAccounts.length > 0 && (
            <div
              role="group"
              aria-label="Filtrar por conta bancária"
              className="flex flex-wrap gap-2"
            >
              <button
                type="button"
                aria-pressed={selectedBankAccountId === 'all'}
                onClick={() => setSelectedBankAccountId('all')}
                className={cn(
                  'min-h-[40px] rounded-xl px-3.5 py-2 text-left text-xs transition-colors',
                  selectedBankAccountId === 'all'
                    ? 'bg-surface font-semibold text-foreground ring-2 ring-accent'
                    : 'bg-surface text-muted hover:text-foreground'
                )}
              >
                <div>Todas as contas</div>
                <div className="text-[11px] font-semibold text-foreground tabular-nums">
                  {formatBRL(bankAccounts.reduce((s, a) => s + (a.balance || 0), 0))}
                </div>
              </button>
              {bankAccounts.map((acc) => {
                const selected = selectedBankAccountId === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedBankAccountId(acc.id)}
                    className={cn(
                      'min-h-[40px] rounded-xl px-3.5 py-2 text-left text-xs transition-colors',
                      selected
                        ? 'bg-surface font-semibold text-foreground ring-2 ring-accent'
                        : 'bg-surface text-muted hover:text-foreground'
                    )}
                  >
                    <div>{formatShortAccountName(acc.name) || acc.name}</div>
                    <div className="text-[11px] font-semibold text-foreground tabular-nums">
                      {formatBRL(acc.balance, acc.currencyCode)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <Card className="rounded-xl bg-surface p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Extrato Bancário ({filteredBankTxs.length})
              </h3>
              <search className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <label htmlFor="finance-bank-search" className="sr-only">
                    Buscar lançamento no extrato
                  </label>
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                  />
                  <input
                    id="finance-bank-search"
                    name="bankSearch"
                    type="search"
                    placeholder="Buscar lançamento…"
                    value={bankSearch}
                    onChange={(e) => setBankSearch(e.target.value)}
                    className="h-9 w-44 rounded-lg border border-field-border bg-field pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <select
                  id="finance-bank-month"
                  name="bankMonth"
                  aria-label="Filtrar mês do extrato"
                  value={selectedMonth}
                  onChange={(e) => onChangeSelectedMonth(e.target.value)}
                  className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthKeyLabel(m)}
                    </option>
                  ))}
                  <option value="all">Todo o período ({daysWindow}d)</option>
                </select>

                <select
                  id="finance-bank-type"
                  name="bankType"
                  aria-label="Filtrar tipo de lançamento"
                  value={bankFilter}
                  onChange={(e) => setBankFilter(e.target.value as BankFilterType)}
                  className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
                >
                  <option value="all">Todos</option>
                  <option value="DEBIT">Saídas</option>
                  <option value="CREDIT">Entradas</option>
                  <option value="TRANSFERS">Transferências / PIX</option>
                  <option value="YIELDS">Rendimentos</option>
                  <option value="IGNORED">Ignoradas ({ignoredTxSet.size})</option>
                </select>

                <label
                  htmlFor="finance-ignore-internal"
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted select-none"
                >
                  <input
                    id="finance-ignore-internal"
                    name="ignoreInternalTransfers"
                    type="checkbox"
                    checked={ignoreInternalTransfers}
                    onChange={(e) => setIgnoreInternalTransfers(e.target.checked)}
                  />
                  <span>Ocultar entre minhas contas</span>
                </label>
              </search>
            </div>

            <div className="mt-3">
              {filteredBankTxs.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted">
                  {loading
                    ? 'Buscando lançamentos…'
                    : 'Nenhum lançamento encontrado para os filtros atuais.'}
                </p>
              ) : (
                <ul className="divide-y divide-separator">
                  {filteredBankTxs.map((tx) => {
                    const isCredit = tx.type === 'CREDIT';
                    const isInternal = internalTransferIds.has(tx.id);
                    const isPix = isPixTransaction(tx);
                    const isIgnored = ignoredTxSet.has(tx.id);
                    const absVal = Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0);
                    const recorded = importedTxIds.has(tx.id);

                    return (
                      <li
                        key={tx.id}
                        className={cn(
                          'flex min-h-[46px] items-center justify-between gap-3 py-2.5 text-xs',
                          isIgnored && 'opacity-60'
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-hidden="true"
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                              isCredit
                                ? 'bg-success/15 text-success'
                                : 'bg-danger/15 text-danger'
                            )}
                          >
                            {isCredit ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate font-semibold text-foreground">
                                {tx.description}
                              </span>
                              {isPix && (
                                <Chip size="sm" variant="soft" className="h-5 rounded-full text-[10px]">
                                  PIX
                                </Chip>
                              )}
                              {tx.status === 'PENDING' && (
                                <Chip size="sm" variant="soft" className="h-5 rounded-full text-[10px]">
                                  Pendente
                                </Chip>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-muted">
                              {formatDateBRSafe(tx.date)} ·{' '}
                              {accountNameById.get(tx.accountId) || 'Conta'} ·{' '}
                              {isYieldTransaction(tx)
                                ? 'Rendimentos'
                                : translatePluggyCategory(tx.category)}
                              {isInternal ? ' · Entre minhas contas' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <strong
                            className={cn(
                              'font-semibold tabular-nums',
                              isCredit ? 'text-success' : 'text-danger'
                            )}
                          >
                            {isCredit ? '+' : '-'}
                            {formatBRL(absVal, tx.currencyCode)}
                          </strong>

                          {onQuickRecordMovement && !isInternal && !isYieldTransaction(tx) && !isIgnored && (
                            recorded ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-success/15 px-2 py-1 text-[11px] text-success">
                                <Check size={12} /> Salvo
                              </span>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onPress={() => onQuickRecordMovement(makeQuickMovement(tx, 'bank'))}
                                className="min-h-[30px] rounded-lg px-2 text-[11px]"
                              >
                                <Sparkles size={12} /> Registrar
                              </Button>
                            )
                          )}

                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            isIconOnly
                            aria-label={isIgnored ? 'Restaurar lançamento' : 'Ignorar lançamento'}
                            onPress={() => onToggleIgnoreTx(tx.id)}
                            className="min-h-[34px] min-w-[34px] rounded-lg text-muted"
                          >
                            {isIgnored ? <Eye size={14} /> : <EyeOff size={14} />}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
