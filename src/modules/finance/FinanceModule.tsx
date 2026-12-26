import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Button, Card } from '@heroui/react';
import {
  Compass,
  CreditCard,
  Landmark,
  PieChart,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  checkFinanceServerConfig,
  fetchBillTransactionsSecure,
  fetchConnectTokenSecure,
  fetchFinanceOverviewSecure,
  loadPluggyConnectWidget,
  refreshPluggyItemsSecure,
  type OpenFinanceConnection,
  type PluggyAccount,
  type PluggyBill,
  type PluggyInvestment,
  type PluggyTransaction,
} from '../../lib/pluggy';
import { memoryStore } from '../../lib/memoryStore';
import {
  suggestFromPluggyTransaction,
  type ExpenseEntry,
  type FinanceLedgerState,
  type IncomeEntry,
} from '../../lib/financeLedger';
import type { GoalItem } from '../../lib/projectsGoals';
import {
  buildCardBillsModel,
  buildUnifiedMovements,
  detectInternalTransferIds,
  evaluateMonthlyCusteios,
  extractLocalIsoDate,
  formatShortAccountName,
  FUTURE_BILL_ID,
  getLocalMonthKey,
  getTxMonthKeySafe,
  isYieldTransaction,
  mergeInvestmentsWithCofrinhos,
  UNBILLED_BILL_ID,
  type CardBillsModel,
  type UnifiedMovement,
} from '../../domain/finance/financeAnalytics';
import { FinanceOverviewView } from './FinanceOverviewView';
import { FinanceMovementsView } from './FinanceMovementsView';
import { FinanceLedgerView, type LedgerSubTab } from './FinanceLedgerView';
import { FinanceInvestmentsView } from './FinanceInvestmentsView';
import { cn } from '../../lib/utils';

interface FinanceModuleProps {
  pluggyClientId: string;
  pluggyClientSecret: string;
  connections: OpenFinanceConnection[];
  onAddConnection: (conn: OpenFinanceConnection) => void;
  onUpdateConnection: (conn: OpenFinanceConnection) => void;
  onRemoveConnection: (id: string) => void;
  onOpenSettings: () => void;
  ledger?: FinanceLedgerState;
  setLedger?: Dispatch<SetStateAction<FinanceLedgerState>>;
  goals?: GoalItem[];
  onShowToast?: (text: string, isError?: boolean) => void;
}

type FinanceMainTab = 'overview' | 'movements' | 'planning' | 'investments';

const OVERVIEW_CACHE_TTL_MS = 5 * 60 * 1000;
const financeOverviewCache = new Map<
  string,
  {
    fetchedAt: number;
    pluggyUpdatedAt: string | null;
    accounts: PluggyAccount[];
    bankTransactions: PluggyTransaction[];
    creditTransactions: PluggyTransaction[];
    billsByAccount: Record<string, PluggyBill[]>;
    investments: PluggyInvestment[];
  }
>();

export function FinanceModule({
  pluggyClientId,
  pluggyClientSecret,
  connections,
  onAddConnection,
  onUpdateConnection,
  onRemoveConnection,
  onOpenSettings,
  ledger,
  setLedger,
  goals,
  onShowToast,
}: FinanceModuleProps) {
  const [serverConfigured, setServerConfigured] = useState(false);
  const hasCredentials =
    serverConfigured || Boolean(pluggyClientId.trim() && pluggyClientSecret.trim());

  useEffect(() => {
    let cancelled = false;
    checkFinanceServerConfig(pluggyClientId, pluggyClientSecret).then((res) => {
      if (!cancelled) setServerConfigured(res.configured);
    });
    return () => {
      cancelled = true;
    };
  }, [pluggyClientId, pluggyClientSecret]);

  const [activeTab, setActiveTab] = useState<FinanceMainTab>('overview');
  const [movementsFocus, setMovementsFocus] = useState<'cards' | 'bank'>('cards');
  const [ledgerSubTab, setLedgerSubTab] = useState<LedgerSubTab>('summary');

  const [loading, setLoading] = useState(false);
  const [refreshingBanks, setRefreshingBanks] = useState(false);
  const [connectingWidget, setConnectingWidget] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pluggyUpdatedAt, setPluggyUpdatedAt] = useState<string | null>(null);

  // Loaded financial data
  const [accounts, setAccounts] = useState<PluggyAccount[]>([]);
  const [bankTransactions, setBankTransactions] = useState<PluggyTransaction[]>([]);
  const [creditTransactions, setCreditTransactions] = useState<PluggyTransaction[]>([]);
  const [billsByAccount, setBillsByAccount] = useState<Record<string, PluggyBill[]>>({});
  const [investments, setInvestments] = useState<PluggyInvestment[]>([]);
  const [billTransactionsByBillId, setBillTransactionsByBillId] = useState<
    Record<string, PluggyTransaction[]>
  >({});
  const [loadingBillTx, setLoadingBillTx] = useState(false);

  // Filters
  const [daysWindow, setDaysWindow] = useState<30 | 60 | 90>(90);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getLocalMonthKey());
  const [selectedCreditAccountId, setSelectedCreditAccountId] = useState<string>('');
  const [selectedBillId, setSelectedBillId] = useState<string>('');

  const [ignoredTxIds, setIgnoredTxIds] = useState<string[]>(() => {
    try {
      const raw = memoryStore.getItem('impluvium-finance-ignored-tx-v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  });

  const skipIgnoredTxEmitRef = useRef(true);
  useEffect(() => {
    try {
      memoryStore.setItem('impluvium-finance-ignored-tx-v1', JSON.stringify(ignoredTxIds));
      if (skipIgnoredTxEmitRef.current) {
        skipIgnoredTxEmitRef.current = false;
        return;
      }
      window.dispatchEvent(
        new CustomEvent('impluvium:local-data-changed', { detail: { domain: 'finance.json' } })
      );
    } catch {
      // Ignore storage errors
    }
  }, [ignoredTxIds]);

  useEffect(() => {
    const onRemote = (evt: Event) => {
      const domain = (evt as CustomEvent<{ domain?: string }>).detail?.domain;
      if (domain !== 'finance.json') return;
      try {
        const raw = memoryStore.getItem('impluvium-finance-ignored-tx-v1');
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          skipIgnoredTxEmitRef.current = true;
          setIgnoredTxIds(parsed as string[]);
        }
      } catch {
        // Ignore parse errors
      }
    };
    window.addEventListener('impluvium:remote-data-applied', onRemote);
    return () => window.removeEventListener('impluvium:remote-data-applied', onRemote);
  }, []);

  const ignoredTxSet = useMemo(() => new Set(ignoredTxIds), [ignoredTxIds]);
  const toggleIgnoreTx = useCallback((txId: string) => {
    setIgnoredTxIds((prev) =>
      prev.includes(txId) ? prev.filter((id) => id !== txId) : [...prev, txId]
    );
  }, []);

  const bankAccounts = useMemo(() => accounts.filter((a) => a.type === 'BANK'), [accounts]);
  const creditAccounts = useMemo(() => accounts.filter((a) => a.type === 'CREDIT'), [accounts]);

  const connectionsRef = useRef(connections);
  connectionsRef.current = connections;
  const onUpdateConnectionRef = useRef(onUpdateConnection);
  onUpdateConnectionRef.current = onUpdateConnection;
  const inFlightKeyRef = useRef<string | null>(null);

  const connectionsKey = useMemo(
    () => connections.map((c) => c.itemId).sort().join('|'),
    [connections]
  );

  const loadAllFinanceData = useCallback(
    async (forceRefresh = false) => {
      const currentConnections = connectionsRef.current;
      if (!hasCredentials || currentConnections.length === 0) {
        setAccounts([]);
        setBankTransactions([]);
        setCreditTransactions([]);
        setBillsByAccount({});
        setInvestments([]);
        return;
      }

      const cacheKey = `${connectionsKey}:${daysWindow}`;
      const cached = financeOverviewCache.get(cacheKey);
      if (
        !forceRefresh &&
        cached &&
        Date.now() - cached.fetchedAt < OVERVIEW_CACHE_TTL_MS
      ) {
        setAccounts(cached.accounts);
        setBankTransactions(cached.bankTransactions);
        setCreditTransactions(cached.creditTransactions);
        setBillsByAccount(cached.billsByAccount);
        setInvestments(cached.investments);
        setPluggyUpdatedAt(cached.pluggyUpdatedAt);
        return;
      }

      if (inFlightKeyRef.current === cacheKey && !forceRefresh) return;
      inFlightKeyRef.current = cacheKey;

      setLoading(true);
      setError(null);
      try {
        const overview = await fetchFinanceOverviewSecure(
          pluggyClientId,
          pluggyClientSecret,
          currentConnections.map((c) => c.itemId),
          daysWindow
        );

        let latestPluggyUpdate: string | null = null;
        for (const item of overview.items) {
          if (item.lastUpdatedAt) {
            if (
              !latestPluggyUpdate ||
              new Date(item.lastUpdatedAt).getTime() > new Date(latestPluggyUpdate).getTime()
            ) {
              latestPluggyUpdate = item.lastUpdatedAt;
            }
          }
          const conn = currentConnections.find((c) => c.itemId === item.id);
          if (!conn) continue;

          const itemBankName = formatShortAccountName(
            overview.accounts.find(
              (a) => a.itemId === item.id && a.type === 'BANK' && a.name?.trim()
            )?.name
          );
          const itemAnyAccName = formatShortAccountName(
            overview.accounts.find((a) => a.itemId === item.id && a.name?.trim())?.name
          );
          const itemInstName = formatShortAccountName(
            overview.investments.find(
              (inv) => inv.itemId === item.id && inv.institution?.name
            )?.institution?.name
          );
          const rawConnectorName = (item.connector?.name || '').trim();
          const isGenericConnector = !rawConnectorName || /^meu\s*pluggy$/i.test(rawConnectorName);
          const resolvedName =
            itemBankName ||
            itemAnyAccName ||
            (isGenericConnector ? itemInstName || conn.connectorName : rawConnectorName);

          if (
            item.status !== conn.status ||
            (resolvedName && resolvedName !== conn.connectorName)
          ) {
            onUpdateConnectionRef.current({
              ...conn,
              connectorName: resolvedName || conn.connectorName,
              connectorImageUrl: item.connector?.imageUrl || conn.connectorImageUrl,
              status: item.status,
              updatedAt: new Date().toISOString(),
            });
          }
        }

        financeOverviewCache.set(cacheKey, {
          fetchedAt: Date.now(),
          pluggyUpdatedAt: latestPluggyUpdate,
          accounts: overview.accounts,
          bankTransactions: overview.bankTransactions,
          creditTransactions: overview.creditTransactions,
          billsByAccount: overview.billsByAccount,
          investments: overview.investments,
        });

        setAccounts(overview.accounts);
        setBankTransactions(overview.bankTransactions);
        setCreditTransactions(overview.creditTransactions);
        setBillsByAccount(overview.billsByAccount);
        setInvestments(overview.investments);
        setPluggyUpdatedAt(latestPluggyUpdate);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Erro ao consultar dados do Open Finance.'
        );
      } finally {
        inFlightKeyRef.current = null;
        setLoading(false);
      }
    },
    [hasCredentials, connectionsKey, pluggyClientId, pluggyClientSecret, daysWindow]
  );

  useEffect(() => {
    void loadAllFinanceData(false);
  }, [loadAllFinanceData]);

  // Manual bank refresh: triggers PATCH /items/:id on Pluggy + clears caches + reloads fresh data
  const handleRefreshBanks = async () => {
    const itemIds = connections.map((c) => c.itemId);
    if (!hasCredentials || itemIds.length === 0 || refreshingBanks) return;

    setRefreshingBanks(true);
    setError(null);
    try {
      const results = await refreshPluggyItemsSecure(
        pluggyClientId,
        pluggyClientSecret,
        itemIds
      );
      const updatingCount = results.filter((r) => r.status === 'UPDATING').length;
      const rateLimitedCount = results.filter((r) => r.status === 'RATE_LIMITED').length;

      // Clear cached overview & bill transactions so newly synced charges appear immediately
      financeOverviewCache.clear();
      setBillTransactionsByBillId({});

      if (updatingCount > 0) {
        onShowToast?.(
          `Atualização solicitada para ${updatingCount} banco(s). Buscando compras recentes…`
        );
        // Short wait so fast Open Finance connectors finish writing recent transactions
        await new Promise((r) => window.setTimeout(r, 3000));
      } else if (rateLimitedCount > 0) {
        onShowToast?.(
          'Pluggy em intervalo mínimo entre sincronizações; recarregando os últimos dados disponíveis.'
        );
      }

      await loadAllFinanceData(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível atualizar os bancos.'
      );
    } finally {
      setRefreshingBanks(false);
    }
  };

  // Build enhanced credit card models (always surfacing unbilled / today's purchases)
  const cardModelsByAccountId = useMemo(() => {
    const map: Record<string, CardBillsModel> = {};
    for (const card of creditAccounts) {
      map[card.id] = buildCardBillsModel(
        card,
        billsByAccount[card.id] ?? [],
        creditTransactions
      );
    }
    return map;
  }, [creditAccounts, billsByAccount, creditTransactions]);

  // Keep selected credit card & bill in sync
  useEffect(() => {
    if (creditAccounts.length === 0) {
      setSelectedCreditAccountId('');
      setSelectedBillId('');
      return;
    }
    const validAcc = creditAccounts.some((c) => c.id === selectedCreditAccountId)
      ? selectedCreditAccountId
      : creditAccounts[0].id;
    if (validAcc !== selectedCreditAccountId) {
      setSelectedCreditAccountId(validAcc);
    }
    const modelBills = cardModelsByAccountId[validAcc]?.bills ?? [];
    if (modelBills.length > 0 && !modelBills.some((b) => b.id === selectedBillId)) {
      setSelectedBillId(modelBills[0].id);
    } else if (modelBills.length === 0) {
      setSelectedBillId('');
    }
  }, [creditAccounts, cardModelsByAccountId, selectedCreditAccountId, selectedBillId]);

  // Load full historical bill transactions on-demand when viewing a specific bill
  useEffect(() => {
    if (!hasCredentials || !selectedCreditAccountId || !selectedBillId) return;
    const isVirtualBill = selectedBillId === UNBILLED_BILL_ID || selectedBillId === FUTURE_BILL_ID;
    const cacheKey = isVirtualBill
      ? `${selectedCreditAccountId}:${UNBILLED_BILL_ID}`
      : selectedBillId;
    if (billTransactionsByBillId[cacheKey]) return;

    let cancelled = false;
    setLoadingBillTx(true);

    (async () => {
      try {
        const billObj = (cardModelsByAccountId[selectedCreditAccountId]?.bills ?? []).find(
          (b) => b.id === selectedBillId
        );
        const txs = await fetchBillTransactionsSecure(
          pluggyClientId,
          pluggyClientSecret,
          selectedCreditAccountId,
          isVirtualBill ? UNBILLED_BILL_ID : selectedBillId,
          billObj?.tone === 'open' ? 'OPEN' : billObj?.rawBill?.state
        );
        if (!cancelled) {
          setBillTransactionsByBillId((prev) => ({ ...prev, [cacheKey]: txs }));
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Erro ao carregar lançamentos da fatura.'
          );
        }
      } finally {
        if (!cancelled) setLoadingBillTx(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    hasCredentials,
    pluggyClientId,
    pluggyClientSecret,
    selectedCreditAccountId,
    selectedBillId,
    billTransactionsByBillId,
    cardModelsByAccountId,
  ]);

  const handleOpenPluggyWidget = async (reconnectItemId?: string) => {
    if (!hasCredentials) {
      onOpenSettings();
      return;
    }
    setConnectingWidget(true);
    setError(null);
    try {
      const [connectToken, PluggyConnect] = await Promise.all([
        fetchConnectTokenSecure(pluggyClientId, pluggyClientSecret, reconnectItemId),
        loadPluggyConnectWidget(),
      ]);

      const instance = new PluggyConnect({
        connectToken,
        includeSandbox: false,
        onSuccess: ({ item }) => {
          const nowIso = new Date().toISOString();
          const existing = connections.find((c) => c.itemId === item.id);
          const nextConn: OpenFinanceConnection = {
            id: existing?.id ?? `of-${item.id}`,
            itemId: item.id,
            connectorName: item.connector?.name || existing?.connectorName || 'Banco',
            connectorImageUrl: item.connector?.imageUrl || existing?.connectorImageUrl,
            status: item.status,
            createdAt: existing?.createdAt ?? nowIso,
            updatedAt: nowIso,
          };
          if (existing) onUpdateConnection(nextConn);
          else onAddConnection(nextConn);
          financeOverviewCache.clear();
          setBillTransactionsByBillId({});
          setConnectingWidget(false);
        },
        onError: (err) => {
          setError(err?.message || 'Erro ao conectar instituição via Pluggy.');
          setConnectingWidget(false);
        },
        onClose: () => {
          setConnectingWidget(false);
        },
      });

      await instance.init();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível abrir o Pluggy Connect.'
      );
      setConnectingWidget(false);
    }
  };

  // Derived analytics
  const getConnectionDisplayName = useCallback(
    (conn: OpenFinanceConnection) => {
      const bankAccName = formatShortAccountName(
        accounts.find((a) => a.itemId === conn.itemId && a.type === 'BANK' && a.name?.trim())
          ?.name
      );
      if (bankAccName) return bankAccName;
      const anyAccName = formatShortAccountName(
        accounts.find((a) => a.itemId === conn.itemId && a.name?.trim())?.name
      );
      if (anyAccName) return anyAccName;
      const instName = formatShortAccountName(
        investments.find((inv) => inv.itemId === conn.itemId && inv.institution?.name)
          ?.institution?.name
      );
      return instName || formatShortAccountName(conn.connectorName) || conn.connectorName;
    },
    [accounts, investments]
  );

  const accountLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) {
      const conn = connections.find((c) => c.itemId === acc.itemId);
      const label = conn
        ? getConnectionDisplayName(conn)
        : formatShortAccountName(acc.name) || acc.name;
      map.set(acc.id, label);
    }
    return map;
  }, [accounts, connections, getConnectionDisplayName]);

  const internalTransferIds = useMemo(
    () => detectInternalTransferIds(bankTransactions),
    [bankTransactions]
  );

  const unifiedMovements = useMemo(
    () =>
      buildUnifiedMovements({
        bankTransactions,
        creditTransactions,
        accounts,
        accountLabelById,
        internalTransferIds,
        ignoredTxSet,
      }),
    [
      bankTransactions,
      creditTransactions,
      accounts,
      accountLabelById,
      internalTransferIds,
      ignoredTxSet,
    ]
  );

  const importedTxIds = useMemo(() => {
    const s = new Set<string>();
    if (!ledger) return s;
    for (const i of ledger.incomes) if (i.sourceTxId) s.add(i.sourceTxId);
    for (const e of ledger.expenses) if (e.sourceTxId) s.add(e.sourceTxId);
    return s;
  }, [ledger]);

  const currentMonthKey = useMemo(() => getLocalMonthKey(), []);

  const custeioSummary = useMemo(
    () =>
      evaluateMonthlyCusteios({
        custeios: ledger?.custeios ?? [],
        expenses: ledger?.expenses ?? [],
        movements: unifiedMovements,
        monthKey: currentMonthKey,
      }),
    [ledger?.custeios, ledger?.expenses, unifiedMovements, currentMonthKey]
  );

  const totalBankBalance = useMemo(
    () => bankAccounts.reduce((acc, a) => acc + (a.balance || 0), 0),
    [bankAccounts]
  );

  const totalOpenCards = useMemo(
    () =>
      creditAccounts.reduce(
        (sum, card) => sum + (cardModelsByAccountId[card.id]?.currentOpenAmount ?? 0),
        0
      ),
    [creditAccounts, cardModelsByAccountId]
  );

  const allInvestments = useMemo(
    () => mergeInvestmentsWithCofrinhos(investments, bankAccounts),
    [investments, bankAccounts]
  );

  const totalInvestments = useMemo(
    () => allInvestments.reduce((sum, inv) => sum + (inv.balance || 0), 0),
    [allInvestments]
  );

  const { monthBankInflow, monthBankOutflow } = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const tx of bankTransactions) {
      if (getTxMonthKeySafe(tx.date) !== currentMonthKey) continue;
      if (ignoredTxSet.has(tx.id) || internalTransferIds.has(tx.id) || isYieldTransaction(tx)) {
        continue;
      }
      const val = Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0);
      if (tx.type === 'CREDIT') inflow += val;
      else outflow += val;
    }
    return { monthBankInflow: inflow, monthBankOutflow: outflow };
  }, [bankTransactions, currentMonthKey, ignoredTxSet, internalTransferIds]);

  const { monthLedgerInflow, monthLedgerOutflow } = useMemo(() => {
    if (!ledger) return { monthLedgerInflow: 0, monthLedgerOutflow: 0 };
    const inflow = ledger.incomes
      .filter((i) => extractLocalIsoDate(i.date).slice(0, 7) === currentMonthKey)
      .reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
    const outflow = ledger.expenses
      .filter((e) => extractLocalIsoDate(e.date).slice(0, 7) === currentMonthKey)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    return { monthLedgerInflow: inflow, monthLedgerOutflow: outflow };
  }, [ledger, currentMonthKey]);

  const handleQuickRecordMovement = useCallback(
    (movement: UnifiedMovement) => {
      if (!ledger || !setLedger) return;
      if (importedTxIds.has(movement.id)) {
        onShowToast?.('Esta movimentação já foi registrada no Planejamento.');
        return;
      }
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
        onShowToast?.(`Receita "${sug.description}" registrada!`);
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
        onShowToast?.(`Despesa "${sug.description}" registrada!`);
      }
    },
    [ledger, setLedger, importedTxIds, onShowToast]
  );

  const pluggyUpdatedLabel = useMemo(() => {
    if (!pluggyUpdatedAt) return null;
    const d = new Date(pluggyUpdatedAt);
    if (Number.isNaN(d.getTime())) return null;
    const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const isSameDay = d.toDateString() === new Date().toDateString();
    if (isSameDay) return `Sincronizado hoje às ${time}`;
    const day = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    return `Sincronizado em ${day} às ${time}`;
  }, [pluggyUpdatedAt]);

  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-5 px-4 py-4 sm:px-5 lg:px-6 xl:px-8">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Wallet size={20} className="text-accent" aria-hidden="true" />
            <h1 className="text-xl font-bold tracking-tight text-foreground">Finanças</h1>
          </div>
          <p className="text-xs text-muted">
            {pluggyUpdatedLabel
              ? `${pluggyUpdatedLabel} · Open Finance (Pluggy)`
              : 'Visão unificada de contas, cartões, fixos e investimentos'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasCredentials && connections.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              isPending={refreshingBanks}
              isDisabled={refreshingBanks || loading}
              onPress={() => void handleRefreshBanks()}
              className="min-h-[38px] rounded-lg text-xs font-medium"
            >
              <RefreshCw
                size={14}
                className={cn((refreshingBanks || loading) && 'animate-spin')}
              />
              <span>{refreshingBanks ? 'Atualizando…' : 'Atualizar bancos'}</span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="primary"
            isPending={connectingWidget}
            isDisabled={connectingWidget}
            onPress={() => void handleOpenPluggyWidget()}
            className="min-h-[38px] rounded-lg text-xs font-semibold"
          >
            <Plus size={14} />
            <span>{connectingWidget ? 'Abrindo Pluggy…' : 'Conectar banco'}</span>
          </Button>
        </div>
      </header>

      {/* Setup Banner if Pluggy credentials are missing */}
      {!hasCredentials && (
        <Card className="rounded-xl bg-surface p-5">
          <div className="flex flex-wrap items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
              <Landmark size={20} aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <h2 className="text-sm font-semibold text-foreground">
                Configure o Open Finance (Meu Pluggy)
              </h2>
              <p className="text-xs leading-relaxed text-muted">
                Informe seu <strong>Client ID</strong> e <strong>Client Secret</strong> do Meu Pluggy em Configurações para sincronizar contas, cartões e investimentos automaticamente. Você já pode usar o Planejamento abaixo mesmo sem conectar bancos.
              </p>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onPress={onOpenSettings}
                className="min-h-[38px] rounded-lg text-xs font-semibold"
              >
                <Settings size={14} /> Abrir Configurações
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-danger/10 px-4 py-3 text-xs text-danger"
        >
          <span>{error}</span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onPress={() => setError(null)}
            className="h-7 rounded-lg text-xs text-danger"
          >
            Fechar
          </Button>
        </div>
      )}

      {/* Connected banks strip (compact, flat) */}
      {connections.length > 0 && (
        <div aria-label="Bancos conectados" className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted">Bancos:</span>
          {connections.map((conn) => {
            const displayName = getConnectionDisplayName(conn);
            return (
              <div
                key={conn.id}
                className="inline-flex min-h-[34px] items-center gap-2 rounded-lg bg-surface px-2.5 py-1 text-xs text-foreground"
              >
                {conn.connectorImageUrl ? (
                  <img
                    src={conn.connectorImageUrl}
                    alt=""
                    className="h-4 w-4 rounded-full object-cover"
                  />
                ) : (
                  <Landmark size={13} className="text-muted" aria-hidden="true" />
                )}
                <span className="font-medium">{displayName}</span>
                <button
                  type="button"
                  aria-label={`Remover conexão ${displayName}`}
                  onClick={() => onRemoveConnection(conn.id)}
                  className="ml-0.5 rounded p-1 text-muted transition-colors hover:bg-surface-secondary hover:text-danger"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Clean 4-Tab Primary Navigation */}
      <nav aria-label="Visões de Finanças" className="flex gap-1 overflow-x-auto rounded-xl bg-surface p-1.5">
        {(
          [
            ['overview', 'Visão Geral', Compass],
            ['movements', 'Movimentações', CreditCard],
            ['planning', 'Planejamento', PieChart],
            ['investments', 'Investimentos', TrendingUp],
          ] as const
        ).map(([id, label, Icon]) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => setActiveTab(id)}
              className={cn(
                'flex min-h-[42px] shrink-0 items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors sm:min-h-[38px]',
                isActive
                  ? 'bg-surface-secondary font-semibold text-foreground'
                  : 'text-muted hover:text-foreground'
              )}
            >
              <Icon size={15} className={isActive ? 'text-accent' : undefined} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active View Content */}
      {activeTab === 'overview' && (
        <FinanceOverviewView
          monthKey={currentMonthKey}
          bankAccounts={bankAccounts}
          creditAccounts={creditAccounts}
          accountLabelById={accountLabelById}
          cardModelsByAccountId={cardModelsByAccountId}
          unifiedMovements={unifiedMovements}
          importedTxIds={importedTxIds}
          custeioSummary={custeioSummary}
          ledger={ledger}
          totalBankBalance={totalBankBalance}
          totalOpenCards={totalOpenCards}
          totalInvestments={totalInvestments}
          monthBankInflow={monthBankInflow}
          monthBankOutflow={monthBankOutflow}
          monthLedgerInflow={monthLedgerInflow}
          monthLedgerOutflow={monthLedgerOutflow}
          loading={loading}
          onQuickRecordMovement={handleQuickRecordMovement}
          onOpenMovements={(focus) => {
            setMovementsFocus(focus);
            setActiveTab('movements');
          }}
          onOpenPlanning={(sub) => {
            setLedgerSubTab(sub);
            setActiveTab('planning');
          }}
          onOpenInvestments={() => setActiveTab('investments')}
        />
      )}

      {activeTab === 'movements' && (
        <FinanceMovementsView
          initialSubView={movementsFocus}
          connections={connections}
          bankAccounts={bankAccounts}
          creditAccounts={creditAccounts}
          bankTransactions={bankTransactions}
          creditTransactions={creditTransactions}
          cardModelsByAccountId={cardModelsByAccountId}
          billTransactionsByBillId={billTransactionsByBillId}
          loadingBillTx={loadingBillTx}
          selectedCreditAccountId={selectedCreditAccountId}
          onSelectCreditAccountId={setSelectedCreditAccountId}
          selectedBillId={selectedBillId}
          onSelectBillId={setSelectedBillId}
          daysWindow={daysWindow}
          onChangeDaysWindow={setDaysWindow}
          selectedMonth={selectedMonth}
          onChangeSelectedMonth={setSelectedMonth}
          internalTransferIds={internalTransferIds}
          ignoredTxSet={ignoredTxSet}
          onToggleIgnoreTx={toggleIgnoreTx}
          importedTxIds={importedTxIds}
          onQuickRecordMovement={ledger && setLedger ? handleQuickRecordMovement : undefined}
          getConnectionDisplayName={getConnectionDisplayName}
          loading={loading}
        />
      )}

      {activeTab === 'planning' && ledger && setLedger && (
        <FinanceLedgerView
          ledger={ledger}
          setLedger={setLedger}
          goals={goals ?? []}
          unifiedMovements={unifiedMovements}
          activeSubTab={ledgerSubTab}
          onChangeSubTab={setLedgerSubTab}
          onShowToast={onShowToast}
        />
      )}

      {activeTab === 'investments' && (
        <FinanceInvestmentsView
          investments={allInvestments}
          totalBalance={totalInvestments}
          loading={loading}
        />
      )}
    </div>
  );
}
