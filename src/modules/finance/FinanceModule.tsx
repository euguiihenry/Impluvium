import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Landmark,
  Plus,
  Search,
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
  formatBRL,
  loadPluggyConnectWidget,
  type OpenFinanceConnection,
  type PluggyAccount,
  type PluggyBill,
  type PluggyInvestment,
  type PluggyTransaction,
} from '../../lib/pluggy';

interface FinanceModuleProps {
  pluggyClientId: string;
  pluggyClientSecret: string;
  connections: OpenFinanceConnection[];
  onAddConnection: (conn: OpenFinanceConnection) => void;
  onUpdateConnection: (conn: OpenFinanceConnection) => void;
  onRemoveConnection: (id: string) => void;
  onOpenSettings: () => void;
}

type FinanceTab = 'accounts' | 'bills' | 'investments';
type TxTypeFilter = 'all' | 'CREDIT' | 'DEBIT' | 'INTERNAL';
type InvestmentGroupKey = 'FIXED_INCOME' | 'VARIABLE_INCOME' | 'COFRINHO';

const INVESTMENT_GROUPS: Array<{ key: InvestmentGroupKey; label: string }> = [
  { key: 'FIXED_INCOME', label: 'Renda Fixa' },
  { key: 'VARIABLE_INCOME', label: 'Renda Variável' },
  { key: 'COFRINHO', label: 'Cofrinhos' },
];

function getInvestmentGroup(type: string): InvestmentGroupKey {
  const upper = (type || '').toUpperCase();
  if (upper === 'COFRINHO') return 'COFRINHO';
  if (upper === 'FIXED_INCOME' || upper === 'SECURITY') return 'FIXED_INCOME';
  return 'VARIABLE_INCOME';
}

function detectInternalTransferIds(transactions: PluggyTransaction[]): Set<string> {
  const internalIds = new Set<string>();

  // 1. Explicit Pluggy category or matching payer/receiver document
  for (const tx of transactions) {
    const cat = (tx.category || '').toLowerCase();
    if (
      cat.includes('same person') ||
      cat.includes('mesma titularidade') ||
      cat.includes('internal transfer')
    ) {
      internalIds.add(tx.id);
      continue;
    }

    const payerDoc = (tx.paymentData?.payer?.documentNumber?.value || '').replace(/\D/g, '');
    const receiverDoc = (tx.paymentData?.receiver?.documentNumber?.value || '').replace(/\D/g, '');
    if (payerDoc && receiverDoc && payerDoc === receiverDoc) {
      internalIds.add(tx.id);
    }
  }

  // 2. Pair DEBIT and CREDIT of identical amount across different own accounts within 36h
  const creditsByCents = new Map<number, PluggyTransaction[]>();
  for (const tx of transactions) {
    if (tx.type !== 'CREDIT' || internalIds.has(tx.id)) continue;
    const cents = Math.round(
      Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0) * 100
    );
    if (cents <= 0) continue;
    const list = creditsByCents.get(cents) ?? [];
    list.push(tx);
    creditsByCents.set(cents, list);
  }

  const MAX_DIFF_MS = 36 * 60 * 60 * 1000;
  for (const debit of transactions) {
    if (debit.type !== 'DEBIT' || internalIds.has(debit.id)) continue;
    const cents = Math.round(
      Math.abs(debit.amountInAccountCurrency ?? debit.amount ?? 0) * 100
    );
    const candidates = creditsByCents.get(cents);
    if (!candidates || candidates.length === 0) continue;

    const debitTime = new Date(debit.date).getTime();
    const matchIdx = candidates.findIndex(
      (credit) =>
        !internalIds.has(credit.id) &&
        credit.accountId !== debit.accountId &&
        Math.abs(new Date(credit.date).getTime() - debitTime) <= MAX_DIFF_MS
    );

    if (matchIdx >= 0) {
      internalIds.add(debit.id);
      internalIds.add(candidates[matchIdx].id);
    }
  }

  return internalIds;
}

const OVERVIEW_CACHE_TTL_MS = 5 * 60 * 1000;
const financeOverviewCache = new Map<
  string,
  {
    fetchedAt: number;
    pluggyUpdatedAt: string | null;
    accounts: PluggyAccount[];
    bankTransactions: PluggyTransaction[];
    billsByAccount: Record<string, PluggyBill[]>;
    investments: PluggyInvestment[];
  }
>();

function getInvestmentTypeLabel(type: string): string {
  switch ((type || '').toUpperCase()) {
    case 'COFRINHO':
      return 'Cofrinhos';
    case 'FIXED_INCOME':
      return 'Renda Fixa';
    case 'EQUITY':
      return 'Renda Variável';
    case 'MUTUAL_FUND':
      return 'Fundos';
    case 'SECURITY':
      return 'Títulos';
    case 'ETF':
      return 'ETF';
    case 'COE':
      return 'COE';
    default:
      return type || 'Investimento';
  }
}

function getBillStateLabel(
  bill: PluggyBill,
  card?: PluggyAccount | null,
  billTxs?: PluggyTransaction[]
): { label: string; tone: string } {
  const paidSum = (billTxs ?? []).reduce((sum, t) => {
    const isPayment =
      t.type === 'CREDIT' ||
      t.amount < 0 ||
      /pagamento\s+recebido/i.test(t.description || '');
    return isPayment
      ? sum + Math.abs(t.amountInAccountCurrency ?? t.amount ?? 0)
      : sum;
  }, 0);
  const isPaidByTx =
    Boolean(billTxs && billTxs.length > 0) &&
    bill.totalAmount > 0 &&
    paidSum >= bill.totalAmount - 0.05;

  const state = (bill.state || '').toUpperCase();
  if (state === 'OPEN') return { label: 'Em aberto', tone: 'is-open' };
  if (state === 'PAID') return { label: 'Paga', tone: 'is-paid' };
  if (state === 'OVERDUE') return { label: 'Vencida', tone: 'is-overdue' };
  if (state === 'FUTURE') return { label: 'Futura', tone: 'is-future' };
  if (state === 'CLOSED') {
    return isPaidByTx
      ? { label: 'Paga', tone: 'is-paid' }
      : { label: 'Fechada', tone: 'is-closed' };
  }

  if (isPaidByTx) {
    return { label: 'Paga', tone: 'is-paid' };
  }

  const billDay = (bill.dueDate || '').slice(0, 10);
  const cardOpenDay = (card?.creditData?.balanceDueDate || '').slice(0, 10);
  if (cardOpenDay && billDay && cardOpenDay === billDay) {
    return { label: 'Em aberto', tone: 'is-open' };
  }

  const dueTime = new Date(bill.dueDate).getTime();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  if (!Number.isNaN(dueTime) && dueTime >= todayStart.getTime()) {
    return { label: 'Em aberto', tone: 'is-open' };
  }

  return { label: 'Fechada', tone: 'is-closed' };
}

function formatDateBR(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

function formatMonthYearBR(raw?: string): string {
  if (!raw) return 'Fatura';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(d);
}

function formatShortAccountName(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return trimmed.split(/\s+/).slice(0, 2).join(' ');
}

export function FinanceModule({
  pluggyClientId,
  pluggyClientSecret,
  connections,
  onAddConnection,
  onUpdateConnection,
  onRemoveConnection,
  onOpenSettings,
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

  const [activeTab, setActiveTab] = useState<FinanceTab>('accounts');
  const [loading, setLoading] = useState(false);
  const [connectingWidget, setConnectingWidget] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pluggyUpdatedAt, setPluggyUpdatedAt] = useState<string | null>(null);

  // Loaded financial data
  const [accounts, setAccounts] = useState<PluggyAccount[]>([]);
  const [bankTransactions, setBankTransactions] = useState<PluggyTransaction[]>([]);
  const [billsByAccount, setBillsByAccount] = useState<Record<string, PluggyBill[]>>({});
  const [investments, setInvestments] = useState<PluggyInvestment[]>([]);
  const [invTypeFilter, setInvTypeFilter] = useState<string>('all');
  const [invSearch, setInvSearch] = useState('');
  const [billTransactions, setBillTransactions] = useState<
    Record<string, PluggyTransaction[]>
  >({});
  const [loadingBillTx, setLoadingBillTx] = useState(false);

  // Filters
  const [daysWindow, setDaysWindow] = useState<30 | 60 | 90>(30);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('all');
  const [txTypeFilter, setTxTypeFilter] = useState<TxTypeFilter>('all');
  const [ignoreInternalTransfers, setIgnoreInternalTransfers] = useState(true);
  const [txSearch, setTxSearch] = useState('');

  // Credit card bill selection
  const [selectedCreditAccountId, setSelectedCreditAccountId] = useState<string>('');
  const [selectedBillId, setSelectedBillId] = useState<string>('');

  const bankAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'BANK'),
    [accounts]
  );
  const creditAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'CREDIT'),
    [accounts]
  );

  const connectionsRef = useRef(connections);
  connectionsRef.current = connections;
  const onUpdateConnectionRef = useRef(onUpdateConnection);
  onUpdateConnectionRef.current = onUpdateConnection;
  const inFlightKeyRef = useRef<string | null>(null);
  const billsStripRef = useRef<HTMLDivElement>(null);
  const billCardRefs = useRef<Record<string, HTMLButtonElement | null>>({});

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
        setBillsByAccount(cached.billsByAccount);
        setInvestments(cached.investments);
        setPluggyUpdatedAt(cached.pluggyUpdatedAt);
        return;
      }

      if (inFlightKeyRef.current === cacheKey) return;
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
              new Date(item.lastUpdatedAt).getTime() >
                new Date(latestPluggyUpdate).getTime()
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
            overview.accounts.find((a) => a.itemId === item.id && a.name?.trim())
              ?.name
          );
          const itemInstName = formatShortAccountName(
            overview.investments.find(
              (inv) => inv.itemId === item.id && inv.institution?.name
            )?.institution?.name
          );
          const rawConnectorName = (item.connector?.name || '').trim();
          const isGenericConnector =
            !rawConnectorName || /^meu\s*pluggy$/i.test(rawConnectorName);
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
              connectorImageUrl:
                item.connector?.imageUrl || conn.connectorImageUrl,
              status: item.status,
              updatedAt: new Date().toISOString(),
            });
          }
        }

        const fetchedAt = Date.now();
        financeOverviewCache.set(cacheKey, {
          fetchedAt,
          pluggyUpdatedAt: latestPluggyUpdate,
          accounts: overview.accounts,
          bankTransactions: overview.bankTransactions,
          billsByAccount: overview.billsByAccount,
          investments: overview.investments,
        });

        setAccounts(overview.accounts);
        setBankTransactions(overview.bankTransactions);
        setBillsByAccount(overview.billsByAccount);
        setInvestments(overview.investments);
        setPluggyUpdatedAt(latestPluggyUpdate);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Erro ao consultar dados do Open Finance.'
        );
      } finally {
        inFlightKeyRef.current = null;
        setLoading(false);
      }
    },
    [hasCredentials, connectionsKey, pluggyClientId, pluggyClientSecret, daysWindow]
  );

  // Load only when module mounts, connections list (itemIds) changes, or period changes
  useEffect(() => {
    void loadAllFinanceData(false);
  }, [loadAllFinanceData]);

  // Keep selected credit card & bill in sync when accounts/bills load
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
    const bills = billsByAccount[validAcc] ?? [];
    if (bills.length > 0 && !bills.some((b) => b.id === selectedBillId)) {
      const openOrFirst =
        bills.find((b) => b.state === 'OPEN') ?? bills[0];
      setSelectedBillId(openOrFirst.id);
    } else if (bills.length === 0) {
      setSelectedBillId('');
    }
  }, [creditAccounts, billsByAccount, selectedCreditAccountId, selectedBillId]);

  // Auto-center selected bill card inside the horizontal carousel
  useEffect(() => {
    if (activeTab !== 'bills' || !selectedBillId) return;
    const raf = window.requestAnimationFrame(() => {
      const strip = billsStripRef.current;
      const cardEl = billCardRefs.current[selectedBillId];
      if (!strip || !cardEl) return;
      const targetLeft =
        cardEl.offsetLeft - strip.clientWidth / 2 + cardEl.clientWidth / 2;
      strip.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeTab, selectedBillId, selectedCreditAccountId]);

  // Load transactions for the selected credit card bill
  useEffect(() => {
    if (!hasCredentials || !selectedCreditAccountId || !selectedBillId) return;
    if (billTransactions[selectedBillId]) return;

    let cancelled = false;
    setLoadingBillTx(true);

    (async () => {
      try {
        const selectedBill = (billsByAccount[selectedCreditAccountId] ?? []).find(
          (b) => b.id === selectedBillId
        );
        const txs = await fetchBillTransactionsSecure(
          pluggyClientId,
          pluggyClientSecret,
          selectedCreditAccountId,
          selectedBillId,
          selectedBill?.state
        );

        if (!cancelled) {
          setBillTransactions((prev) => ({ ...prev, [selectedBillId]: txs }));
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Erro ao carregar lançamentos da fatura.'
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
    billTransactions,
    billsByAccount,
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
          const now = new Date().toISOString();
          const existing = connections.find((c) => c.itemId === item.id);
          const nextConn: OpenFinanceConnection = {
            id: existing?.id ?? `of-${item.id}`,
            itemId: item.id,
            connectorName: item.connector?.name || existing?.connectorName || 'Banco',
            connectorImageUrl:
              item.connector?.imageUrl || existing?.connectorImageUrl,
            status: item.status,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
          };
          if (existing) onUpdateConnection(nextConn);
          else onAddConnection(nextConn);
          setBillTransactions({});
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
        err instanceof Error
          ? err.message
          : 'Não foi possível abrir o Pluggy Connect.'
      );
      setConnectingWidget(false);
    }
  };

  // KPI calculations
  const totalBankBalance = useMemo(
    () => bankAccounts.reduce((acc, a) => acc + (a.balance || 0), 0),
    [bankAccounts]
  );

  const internalTransferIds = useMemo(
    () => detectInternalTransferIds(bankTransactions),
    [bankTransactions]
  );

  const filteredBankTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return bankTransactions.filter((t) => {
      const isInternal = internalTransferIds.has(t.id);
      if (txTypeFilter === 'INTERNAL') {
        if (!isInternal) return false;
      } else {
        if (ignoreInternalTransfers && isInternal) return false;
        if (txTypeFilter !== 'all' && t.type !== txTypeFilter) return false;
      }
      if (selectedBankAccountId !== 'all' && t.accountId !== selectedBankAccountId) {
        return false;
      }
      if (q) {
        const hay = `${t.description} ${t.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    bankTransactions,
    internalTransferIds,
    selectedBankAccountId,
    txTypeFilter,
    ignoreInternalTransfers,
    txSearch,
  ]);

  const cashflowTotals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    let ignoredCount = 0;
    for (const t of bankTransactions) {
      if (selectedBankAccountId !== 'all' && t.accountId !== selectedBankAccountId) {
        continue;
      }
      if (internalTransferIds.has(t.id)) {
        ignoredCount += 1;
        if (ignoreInternalTransfers) continue;
      }
      const val = Math.abs(t.amountInAccountCurrency ?? t.amount ?? 0);
      if (t.type === 'CREDIT') inflow += val;
      else outflow += val;
    }
    return { inflow, outflow, ignoredCount };
  }, [
    bankTransactions,
    selectedBankAccountId,
    internalTransferIds,
    ignoreInternalTransfers,
  ]);

  const currentBillsTotal = useMemo(() => {
    let total = 0;
    for (const acc of creditAccounts) {
      const bills = billsByAccount[acc.id] ?? [];
      const openBill = bills.find((b) => b.state === 'OPEN') ?? bills[0];
      if (openBill) {
        total += openBill.totalAmount || 0;
      } else if (acc.balance) {
        total += acc.balance;
      }
    }
    return total;
  }, [creditAccounts, billsByAccount]);

  const allInvestments = useMemo<PluggyInvestment[]>(() => {
    const cofrinhos: PluggyInvestment[] = [];
    for (const acc of bankAccounts) {
      const reserved = acc.bankData?.reservedBalances ?? [];
      reserved.forEach((rb, idx) => {
        const availableList = Array.isArray(rb.availableAmounts)
          ? rb.availableAmounts
          : [];
        const availableSum = availableList.reduce(
          (sum, item) => sum + Number(item?.amount ?? 0),
          0
        );
        const directValue = Number(
          rb.balance ?? rb.amount ?? rb.reservedAmount ?? rb.value ?? 0
        );
        const value = availableList.length > 0 ? availableSum : directValue;
        const firstRemuneration = availableList.find((a) => a?.remuneration)?.remuneration;
        const currency =
          availableList.find((a) => a?.currencyCode)?.currencyCode ||
          rb.currencyCode ||
          acc.currencyCode ||
          'BRL';

        const shortAccName = formatShortAccountName(acc.name) || 'Conta';
        if (!value && !rb.name) return;
        cofrinhos.push({
          id: rb.id ? `cofrinho-${acc.id}-${rb.id}` : `cofrinho-${acc.id}-${idx}`,
          itemId: acc.itemId,
          type: 'COFRINHO',
          subtype: rb.type || shortAccName,
          balance: value,
          name: (rb.name || '').trim() || `Cofrinho (${shortAccName})`,
          currencyCode: currency,
          rate: rb.rate ?? firstRemuneration?.rate ?? null,
          rateType:
            rb.rateType ??
            firstRemuneration?.rateType ??
            firstRemuneration?.indexer ??
            null,
          institution: {
            name: shortAccName,
          },
        });
      });
    }
    return [...investments, ...cofrinhos].sort(
      (a, b) => (b.balance || 0) - (a.balance || 0)
    );
  }, [investments, bankAccounts]);

  const totalInvestmentsBalance = useMemo(
    () => allInvestments.reduce((acc, inv) => acc + (inv.balance || 0), 0),
    [allInvestments]
  );

  const filteredInvestments = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return allInvestments.filter((inv) => {
      if (invTypeFilter !== 'all' && getInvestmentGroup(inv.type) !== invTypeFilter) {
        return false;
      }
      if (q) {
        const hay = `${inv.name} ${inv.code || ''} ${inv.subtype || ''} ${inv.institution?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allInvestments, invTypeFilter, invSearch]);

  const investmentGroupCounts = useMemo(() => {
    const counts: Record<InvestmentGroupKey, number> = {
      FIXED_INCOME: 0,
      VARIABLE_INCOME: 0,
      COFRINHO: 0,
    };
    for (const inv of allInvestments) {
      counts[getInvestmentGroup(inv.type)] += 1;
    }
    return counts;
  }, [allInvestments]);

  const groupedInvestments = useMemo(() => {
    return INVESTMENT_GROUPS.map((group) => {
      const items = filteredInvestments.filter(
        (inv) => getInvestmentGroup(inv.type) === group.key
      );
      const total = items.reduce((sum, inv) => sum + (inv.balance || 0), 0);
      return { ...group, items, total };
    }).filter((g) => g.items.length > 0);
  }, [filteredInvestments]);

  const activeCreditAccount = useMemo(
    () => creditAccounts.find((c) => c.id === selectedCreditAccountId) ?? null,
    [creditAccounts, selectedCreditAccountId]
  );

  const activeBills = useMemo(
    () => (selectedCreditAccountId ? billsByAccount[selectedCreditAccountId] ?? [] : []),
    [billsByAccount, selectedCreditAccountId]
  );

  const activeBill = useMemo(
    () => activeBills.find((b) => b.id === selectedBillId) ?? null,
    [activeBills, selectedBillId]
  );

  const activeBillTransactions = useMemo(
    () => (selectedBillId ? billTransactions[selectedBillId] ?? [] : []),
    [billTransactions, selectedBillId]
  );

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of accounts) {
      map.set(a.id, formatShortAccountName(a.name) || a.name);
    }
    return map;
  }, [accounts]);

  const getConnectionDisplayName = useCallback(
    (conn: OpenFinanceConnection) => {
      const bankAccName = formatShortAccountName(
        accounts.find(
          (a) => a.itemId === conn.itemId && a.type === 'BANK' && a.name?.trim()
        )?.name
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
      if (instName) return instName;
      return formatShortAccountName(conn.connectorName) || conn.connectorName;
    },
    [accounts, investments]
  );

  const pluggyUpdatedLabel = useMemo(() => {
    if (!pluggyUpdatedAt) return null;
    const d = new Date(pluggyUpdatedAt);
    if (Number.isNaN(d.getTime())) return null;
    const time = d.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const isSameDay = d.toDateString() === new Date().toDateString();
    if (isSameDay) return `Última atualização do Pluggy às ${time}`;
    const day = d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
    });
    return `Última atualização do Pluggy em ${day} às ${time}`;
  }, [pluggyUpdatedAt]);

  return (
    <div className="finance-shell">
      {/* Header */}
      <header className="finance-header">
        <div>
          <h1 className="finance-title">
            <Wallet size={20} style={{ color: 'var(--brand)' }} /> Finanças (Open Finance)
          </h1>
          <p className="hint-text" style={{ margin: '0.15rem 0 0' }}>
            O Pluggy sincroniza seus dados automaticamente 1x ao dia.
            {pluggyUpdatedLabel && ` • ${pluggyUpdatedLabel}`}
          </p>
        </div>

        <div className="finance-header-actions">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={connectingWidget}
            onClick={() => void handleOpenPluggyWidget()}
          >
            <Plus size={14} />{' '}
            {connectingWidget ? 'Abrindo Pluggy...' : 'Conectar Banco'}
          </button>
        </div>
      </header>

      {/* Setup Banner if Pluggy credentials are missing */}
      {!hasCredentials && (
        <section className="finance-empty-card">
          <Landmark size={28} style={{ color: 'var(--brand)' }} />
          <div>
            <h2>Configure suas credenciais do Meu Pluggy</h2>
            <p className="hint-text" style={{ margin: '0.35rem 0 0.75rem' }}>
              Cada usuário utiliza seu próprio <strong>Client ID</strong> e{' '}
              <strong>Client Secret</strong> do Meu Pluggy. As chaves e os links das suas
              conexões Open Finance ficam salvos na sua conta Supabase.
            </p>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={onOpenSettings}
            >
              <Settings size={14} /> Abrir Configurações
            </button>
          </div>
        </section>
      )}

      {/* Error banner */}
      {error && (
        <div className="finance-error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setError(null)}
          >
            Fechar
          </button>
        </div>
      )}

      {/* Saved Connections Bar */}
      {connections.length > 0 && (
        <section className="finance-connections-section" aria-label="Bancos conectados">
          <span className="finance-section-label">Bancos conectados</span>
          <div className="finance-connections-row">
            {connections.map((conn) => {
              const displayName = getConnectionDisplayName(conn);
              return (
                <div key={conn.id} className="finance-conn-chip">
                  {conn.connectorImageUrl ? (
                    <img
                      src={conn.connectorImageUrl}
                      alt={displayName}
                      className="finance-conn-logo"
                    />
                  ) : (
                    <Landmark size={14} />
                  )}
                  <span className="finance-conn-name">{displayName}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Remover conexão salva"
                    aria-label="Remover conexão"
                    onClick={() => onRemoveConnection(conn.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {hasCredentials && connections.length === 0 && (
        <section className="finance-empty-card">
          <Wallet size={26} style={{ color: 'var(--brand)' }} />
          <div>
            <h2>Nenhuma conta Open Finance vinculada ainda</h2>
            <p className="hint-text" style={{ margin: '0.3rem 0 0.75rem' }}>
              Clique em <strong>Conectar Banco</strong> para autenticar via Pluggy Connect.
              O vínculo ficará salvo no banco para consultas automáticas.
            </p>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void handleOpenPluggyWidget()}
            >
              <Plus size={14} /> Conectar Banco
            </button>
          </div>
        </section>
      )}

      {/* KPI Summary Cards */}
      {connections.length > 0 && (
        <>
          <section className="finance-kpis" aria-label="Resumo financeiro">
            <div className="finance-kpi-card">
              <span className="finance-kpi-label">Saldo em Conta</span>
              <strong className="finance-kpi-value">{formatBRL(totalBankBalance)}</strong>
              <span className="hint-text">
                {bankAccounts.length} conta(s) bancária(s)
              </span>
            </div>

            <div className="finance-kpi-card">
              <span className="finance-kpi-label">Entradas ({daysWindow}d)</span>
              <strong className="finance-kpi-value is-in">
                +{formatBRL(cashflowTotals.inflow)}
              </strong>
              <span className="hint-text">
                {ignoreInternalTransfers && cashflowTotals.ignoredCount > 0
                  ? `${cashflowTotals.ignoredCount} transf. entre contas ignorada(s)`
                  : 'Créditos em conta no período'}
              </span>
            </div>

            <div className="finance-kpi-card">
              <span className="finance-kpi-label">Saídas ({daysWindow}d)</span>
              <strong className="finance-kpi-value is-out">
                -{formatBRL(cashflowTotals.outflow)}
              </strong>
              <span className="hint-text">
                {ignoreInternalTransfers && cashflowTotals.ignoredCount > 0
                  ? 'Excluindo transferências próprias'
                  : 'Débitos em conta no período'}
              </span>
            </div>

            <div className="finance-kpi-card">
              <span className="finance-kpi-label">Fatura Atual (Cartões)</span>
              <strong className="finance-kpi-value">
                {formatBRL(currentBillsTotal)}
              </strong>
              <span className="hint-text">
                {creditAccounts.length} cartão(ões) conectado(s)
              </span>
            </div>

            <div className="finance-kpi-card">
              <span className="finance-kpi-label">Investimentos</span>
              <strong className="finance-kpi-value is-in">
                {formatBRL(totalInvestmentsBalance)}
              </strong>
              <span className="hint-text">
                {allInvestments.length} ativo(s) encontrado(s)
              </span>
            </div>
          </section>

          {/* Module Tabs */}
          <div className="finance-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'accounts'}
              className={`finance-tab-btn ${activeTab === 'accounts' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('accounts')}
            >
              <Landmark size={15} /> Contas &amp; Extrato
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'bills'}
              className={`finance-tab-btn ${activeTab === 'bills' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('bills')}
            >
              <CreditCard size={15} /> Faturas do Cartão
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'investments'}
              className={`finance-tab-btn ${activeTab === 'investments' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('investments')}
            >
              <TrendingUp size={15} /> Investimentos
            </button>
          </div>

          {/* TAB 1: Accounts & Cashflow */}
          {activeTab === 'accounts' && (
            <div className="finance-bills-section">
              {bankAccounts.length === 0 ? (
                <section className="finance-panel">
                  <p className="hint-text">
                    {loading
                      ? 'Carregando contas...'
                      : 'Nenhuma conta corrente/poupança encontrada.'}
                  </p>
                </section>
              ) : (
                <div
                  className="finance-card-selector"
                  role="group"
                  aria-label="Contas Bancárias"
                >
                  <button
                    type="button"
                    className={`finance-credit-pill ${selectedBankAccountId === 'all' ? 'is-selected' : ''}`}
                    onClick={() => setSelectedBankAccountId('all')}
                  >
                    <Landmark size={15} />
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                        Todas as contas
                      </div>
                      <div className="hint-text">{formatBRL(totalBankBalance)}</div>
                    </div>
                  </button>

                  {bankAccounts.map((acc) => {
                    const isSelected = selectedBankAccountId === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        className={`finance-credit-pill ${isSelected ? 'is-selected' : ''}`}
                        onClick={() => setSelectedBankAccountId(acc.id)}
                      >
                        <Landmark size={15} />
                        <div style={{ textAlign: 'left' }}>
                          <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                            {formatShortAccountName(acc.name) || acc.name}
                          </div>
                          <div className="hint-text">
                            {formatBRL(acc.balance, acc.currencyCode)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <section className="finance-panel">
                <div className="finance-panel-head" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <strong>Histórico de Entradas e Saídas</strong>
                  <div className="finance-filters">
                    <div className="finance-search-wrap">
                      <Search size={13} />
                      <input
                        type="text"
                        placeholder="Buscar lançamento..."
                        value={txSearch}
                        onChange={(e) => setTxSearch(e.target.value)}
                      />
                    </div>
                    <select
                      className="task-detail-select"
                      style={{ width: 'auto', padding: '0.3rem 1.8rem 0.3rem 0.65rem' }}
                      aria-label="Filtrar tipo de lançamento"
                      value={txTypeFilter}
                      onChange={(e) => setTxTypeFilter(e.target.value as TxTypeFilter)}
                    >
                      <option value="all">Todas</option>
                      <option value="CREDIT">Entradas</option>
                      <option value="DEBIT">Saídas</option>
                      <option value="INTERNAL">Entre minhas contas</option>
                    </select>
                    <label
                      className="hint-text"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        cursor: 'pointer',
                        userSelect: 'none',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={ignoreInternalTransfers}
                        onChange={(e) => setIgnoreInternalTransfers(e.target.checked)}
                      />
                      Ignorar entre minhas contas
                    </label>
                    <select
                      className="task-detail-select"
                      style={{ width: 'auto', padding: '0.3rem 1.8rem 0.3rem 0.65rem' }}
                      aria-label="Período"
                      value={daysWindow}
                      onChange={(e) => setDaysWindow(Number(e.target.value) as 30 | 60 | 90)}
                    >
                      <option value={30}>30 dias</option>
                      <option value={60}>60 dias</option>
                      <option value={90}>90 dias</option>
                    </select>
                  </div>
                </div>

                {filteredBankTransactions.length === 0 ? (
                  <p className="hint-text">
                    {loading
                      ? 'Buscando lançamentos...'
                      : 'Nenhum lançamento encontrado para os filtros atuais.'}
                  </p>
                ) : (
                  <ul className="finance-tx-list">
                    {filteredBankTransactions.map((tx) => {
                      const isCredit = tx.type === 'CREDIT';
                      const isInternal = internalTransferIds.has(tx.id);
                      const absVal = Math.abs(
                        tx.amountInAccountCurrency ?? tx.amount ?? 0
                      );
                      return (
                        <li key={tx.id} className="finance-tx-row">
                          <span
                            className={`finance-tx-icon ${isCredit ? 'is-in' : 'is-out'}`}
                            aria-hidden="true"
                          >
                            {isCredit ? (
                              <ArrowDownLeft size={14} />
                            ) : (
                              <ArrowUpRight size={14} />
                            )}
                          </span>
                          <div className="finance-tx-main">
                            <span className="finance-tx-desc">{tx.description}</span>
                            <span className="hint-text">
                              {formatDateBR(tx.date)} •{' '}
                              {accountNameById.get(tx.accountId) || 'Conta'}
                              {tx.category ? ` • ${tx.category}` : ''}
                              {isInternal ? ' • Entre minhas contas' : ''}
                            </span>
                          </div>
                          <strong
                            className={`finance-tx-amount ${isCredit ? 'is-in' : 'is-out'}`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatBRL(absVal, tx.currencyCode)}
                          </strong>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: Credit Card Bills (Month-by-Month) & Bill Launches */}
          {activeTab === 'bills' && (
            <div className="finance-bills-section">
              {creditAccounts.length === 0 ? (
                <section className="finance-panel">
                  <p className="hint-text">
                    {loading
                      ? 'Carregando cartões e faturas...'
                      : 'Nenhum cartão de crédito encontrado nas conexões vinculadas.'}
                  </p>
                </section>
              ) : (
                <>
                  {/* Card Selector */}
                  <div className="finance-card-selector is-centered">
                    {creditAccounts.map((card) => {
                      const isSelected = card.id === selectedCreditAccountId;
                      const cardConn = connections.find((c) => c.itemId === card.itemId);
                      const bankDisplayName = cardConn
                        ? getConnectionDisplayName(cardConn)
                        : formatShortAccountName(card.name) || 'Cartão de Crédito';
                      const brandLabel = card.creditData?.brand?.trim();
                      return (
                        <button
                          key={card.id}
                          type="button"
                          className={`finance-credit-pill ${isSelected ? 'is-selected' : ''}`}
                          onClick={() => {
                            setSelectedCreditAccountId(card.id);
                            setSelectedBillId('');
                          }}
                        >
                          <CreditCard size={16} />
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                              {bankDisplayName}
                            </div>
                            <div className="hint-text" style={{ fontSize: '0.75rem' }}>
                              {brandLabel || 'Cartão de Crédito'}
                              {card.creditData?.availableCreditLimit != null &&
                                ` • Disponível: ${formatBRL(
                                  card.creditData.availableCreditLimit,
                                  card.currencyCode
                                )}`}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Horizontal Auto-Centering Bills Strip */}
                  {activeBills.length === 0 ? (
                    <section className="finance-panel">
                      <p className="hint-text">
                        Nenhuma fatura retornada para este cartão.
                      </p>
                    </section>
                  ) : (
                    <div
                      ref={billsStripRef}
                      className="finance-bills-carousel"
                      role="listbox"
                      aria-label="Faturas mês a mês"
                    >
                      {activeBills.map((bill) => {
                        const stateInfo = getBillStateLabel(
                          bill,
                          activeCreditAccount,
                          billTransactions[bill.id]
                        );
                        const isSelected = bill.id === selectedBillId;
                        return (
                          <button
                            key={bill.id}
                            ref={(el) => {
                              billCardRefs.current[bill.id] = el;
                            }}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className={`finance-bill-card ${isSelected ? 'is-selected' : ''}`}
                            onClick={() => setSelectedBillId(bill.id)}
                          >
                            <div className="finance-bill-card-top">
                              <span
                                className="finance-bill-month"
                                style={{ textTransform: 'capitalize' }}
                              >
                                {formatMonthYearBR(bill.dueDate)}
                              </span>
                              <span className={`finance-bill-badge ${stateInfo.tone}`}>
                                {stateInfo.label}
                              </span>
                            </div>
                            <strong className="finance-bill-amount">
                              {formatBRL(
                                bill.totalAmount,
                                bill.totalAmountCurrencyCode ||
                                  activeCreditAccount?.currencyCode
                              )}
                            </strong>
                            <span className="hint-text" style={{ fontSize: '0.72rem' }}>
                              Venc. {formatDateBR(bill.dueDate)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Launches inside selected Bill */}
                  <section className="finance-panel">
                      <div className="finance-panel-head">
                        <div>
                          <strong style={{ textTransform: 'capitalize' }}>
                            {activeBill
                              ? `Lançamentos — ${formatMonthYearBR(activeBill.dueDate)}`
                              : 'Lançamentos da Fatura'}
                          </strong>
                          {activeBill && (
                            <div
                              className="hint-text"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.45rem',
                                flexWrap: 'wrap',
                                marginTop: '0.15rem',
                              }}
                            >
                              {(() => {
                                const activeState = getBillStateLabel(
                                  activeBill,
                                  activeCreditAccount,
                                  activeBillTransactions
                                );
                                return (
                                  <span className={`finance-bill-badge ${activeState.tone}`}>
                                    {activeState.label}
                                  </span>
                                );
                              })()}
                              <span>
                                Vencimento: {formatDateBR(activeBill.dueDate)} • Total:{' '}
                                {formatBRL(
                                  activeBill.totalAmount,
                                  activeBill.totalAmountCurrencyCode ||
                                    activeCreditAccount?.currencyCode
                                )}
                              </span>
                            </div>
                          )}
                        </div>
                        <span className="hint-text">
                          {activeBillTransactions.length} item(ns)
                        </span>
                      </div>

                      {loadingBillTx ? (
                        <p className="hint-text">Carregando lançamentos da fatura...</p>
                      ) : activeBillTransactions.length === 0 ? (
                        <p className="hint-text">
                          Nenhum lançamento encontrado nesta fatura.
                        </p>
                      ) : (
                        <ul className="finance-tx-list">
                          {activeBillTransactions.map((tx) => {
                            const inst = tx.creditCardMetadata;
                            const instBadge =
                              inst?.installmentNumber && inst?.totalInstallments
                                ? `Parcela ${inst.installmentNumber}/${inst.totalInstallments}`
                                : null;
                            const isRefund = tx.type === 'CREDIT' || tx.amount < 0;
                            const absVal = Math.abs(
                              tx.amountInAccountCurrency ?? tx.amount ?? 0
                            );
                            return (
                              <li key={tx.id} className="finance-tx-row">
                                <span
                                  className={`finance-tx-icon ${isRefund ? 'is-in' : 'is-out'}`}
                                  aria-hidden="true"
                                >
                                  <CreditCard size={14} />
                                </span>
                                <div className="finance-tx-main">
                                  <span className="finance-tx-desc">{tx.description}</span>
                                  <span className="hint-text">
                                    {formatDateBR(tx.date)}
                                    {tx.category ? ` • ${tx.category}` : ''}
                                    {instBadge ? ` • ${instBadge}` : ''}
                                  </span>
                                </div>
                                <strong
                                  className={`finance-tx-amount ${isRefund ? 'is-in' : ''}`}
                                >
                                  {isRefund ? '-' : ''}
                                  {formatBRL(absVal, tx.currencyCode)}
                                </strong>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                </>
              )}
            </div>
          )}
          {/* TAB 3: Investments */}
          {activeTab === 'investments' && (
            <section className="finance-panel">
              <div
                className="finance-panel-head"
                style={{
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  borderBottom: 0,
                  paddingBottom: '0.15rem',
                }}
              >
                <div>
                  <strong>Carteira de Investimentos</strong>
                  <div className="hint-text">
                    Patrimônio consolidado: {formatBRL(totalInvestmentsBalance)}
                  </div>
                </div>
                <div className="finance-filters">
                  <div className="finance-search-wrap">
                    <Search size={13} />
                    <input
                      type="text"
                      placeholder="Buscar ativo ou código..."
                      value={invSearch}
                      onChange={(e) => setInvSearch(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div
                className="finance-inv-type-bar"
                role="group"
                aria-label="Filtrar por tipo de investimento"
              >
                <button
                  type="button"
                  className={`finance-inv-type-btn ${invTypeFilter === 'all' ? 'is-active' : ''}`}
                  onClick={() => setInvTypeFilter('all')}
                >
                  <span>Todos</span>
                  <span className="finance-inv-type-count">{allInvestments.length}</span>
                </button>
                {INVESTMENT_GROUPS.map((g) => (
                  <button
                    key={g.key}
                    type="button"
                    className={`finance-inv-type-btn ${invTypeFilter === g.key ? 'is-active' : ''}`}
                    onClick={() => setInvTypeFilter(g.key)}
                  >
                    <span>{g.label}</span>
                    <span className="finance-inv-type-count">
                      {investmentGroupCounts[g.key]}
                    </span>
                  </button>
                ))}
              </div>

              {groupedInvestments.length === 0 ? (
                <p className="hint-text">
                  {loading
                    ? 'Carregando investimentos...'
                    : 'Nenhum investimento encontrado para os filtros atuais.'}
                </p>
              ) : (
                <div className="finance-inv-groups">
                  {groupedInvestments.map((group) => (
                    <div key={group.key} className="finance-inv-group">
                      <div className="finance-inv-group-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span className="finance-section-label">{group.label}</span>
                          <span className="finance-conn-status">{group.items.length}</span>
                        </div>
                        <strong className="finance-inv-group-total">
                          {formatBRL(group.total)}
                        </strong>
                      </div>
                      <ul className="finance-tx-list">
                        {group.items.map((inv) => {
                          const profit = inv.amountProfit;
                          const rateInfo =
                            inv.rate != null
                              ? `${inv.rate}%${inv.rateType ? ` ${inv.rateType}` : ''}`
                              : null;
                          return (
                            <li key={inv.id} className="finance-tx-row">
                              <span className="finance-tx-icon is-in" aria-hidden="true">
                                <TrendingUp size={14} />
                              </span>
                              <div className="finance-tx-main">
                                <span className="finance-tx-desc">
                                  {inv.name}
                                  {inv.code ? ` (${inv.code})` : ''}
                                </span>
                                <span className="hint-text">
                                  {getInvestmentTypeLabel(inv.type)}
                                  {inv.subtype ? ` • ${inv.subtype}` : ''}
                                  {inv.institution?.name &&
                                  inv.institution.name !== inv.subtype
                                    ? ` • ${inv.institution.name}`
                                    : ''}
                                  {rateInfo ? ` • ${rateInfo}` : ''}
                                  {inv.dueDate ? ` • Venc. ${formatDateBR(inv.dueDate)}` : ''}
                                </span>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <strong className="finance-tx-amount">
                                  {formatBRL(inv.balance, inv.currencyCode)}
                                </strong>
                                {profit != null && profit !== 0 && (
                                  <div
                                    className="hint-text"
                                    style={{
                                      color: profit >= 0 ? '#34d399' : '#f87171',
                                      fontWeight: 600,
                                    }}
                                  >
                                    {profit >= 0 ? '+' : ''}
                                    {formatBRL(profit, inv.currencyCode)}
                                  </div>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
