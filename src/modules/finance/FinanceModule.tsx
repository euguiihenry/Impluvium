import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  Layers,
  PieChart,
  Plus,
  Repeat,
  Search,
  Settings,
  Sparkles,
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

import { memoryStore } from '../../lib/memoryStore';
import type { FinanceLedgerState } from '../../lib/financeLedger';
import type { GoalItem } from '../../lib/projectsGoals';
import { FinanceLedgerView, type LedgerSubTab } from './FinanceLedgerView';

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

type FinanceTab = 'accounts' | 'bills' | 'investments' | 'planning';
type AccountsSubmenu = 'all' | 'transfers' | 'yields' | 'fixed';
type BillsSubmenu = 'all' | 'open' | 'closed' | 'future';
function formatCompactBRL(value: number): string {
  if (!Number.isFinite(value) || value === 0) return 'R$0';
  const abs = Math.abs(value);
  if (abs >= 1000) {
    const k = abs / 1000;
    const formatted = k >= 10 || Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, '');
    return `R$${formatted}K`;
  }
  return `R$${Math.round(abs)}`;
}

const NOTION_CHART_COLORS = [
  '#e8c468', // Warm yellow
  '#529cca', // Notion blue
  '#6bc48d', // Notion green
  '#a78bfa', // Notion purple
  '#e89b5a', // Notion orange
  '#b48b79', // Notion brown
];

interface StackedSeriesData {
  months: Array<{
    month: string;
    total: number;
    segments: Array<{ category: string; value: number; color: string }>;
  }>;
  categories: Array<{ category: string; color: string }>;
  yMax: number;
  yTicks: number[];
  average: number;
}

function getFixedAccountLabel(tx: PluggyTransaction): string | null {
  const raw = [
    tx.description,
    tx.descriptionRaw,
    tx.paymentData?.receiver?.name,
    tx.paymentData?.payer?.name,
  ]
    .filter(Boolean)
    .join(' ');
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/\bcopasa\b/.test(normalized)) return 'Copasa';
  if (/\bcemig\b/.test(normalized)) return 'Cemig';
  if (/\b(gps|inss)\b/.test(normalized)) return 'GPS / INSS';
  if (normalized.includes('otavio andrade lopes')) return 'Spotify';
  if (normalized.includes('joao gabriel nunes sarachu')) return 'Psicólogo';
  if (normalized.includes('samuel rocha monteiro')) return 'Personal Trainer';
  return null;
}

function normalizeFinanceCategory(tx: PluggyTransaction): string {
  if (getFixedAccountLabel(tx)) return 'Contas Fixas';
  if (isYieldTransaction(tx)) return 'Rendimentos';
  const raw = (tx.category || '').trim();
  const lower = raw.toLowerCase();
  if (
    /^(transfer|transfers|transfer[êe]ncia|transfer[êe]ncias|pix|transfer[êe]ncia\s+pix|same\s+person\s+transfer|internal\s+transfer)\b/i.test(
      lower
    ) ||
    (lower.includes('transfer') && !lower.includes('credit card'))
  ) {
    return 'Transferências';
  }
  return raw || 'Outros';
}

function buildStackedSeries(
  transactions: PluggyTransaction[],
  txType: 'CREDIT' | 'DEBIT',
  selectedBankAccountId: string,
  ignoreInternalTransfers: boolean,
  internalTransferIds: Set<string>,
  ignoredTxSet: Set<string>
): StackedSeriesData {
  const catTotals = new Map<string, number>();
  const monthCatMap = new Map<string, Map<string, number>>();

  for (const t of transactions) {
    if (t.type !== txType) continue;
    if (selectedBankAccountId !== 'all' && t.accountId !== selectedBankAccountId) continue;
    if (ignoredTxSet.has(t.id)) continue;
    if (ignoreInternalTransfers && internalTransferIds.has(t.id)) continue;

    const month = getTxMonthKey(t.date);
    if (!month) continue;

    const val = Math.abs(t.amountInAccountCurrency ?? t.amount ?? 0);
    if (val <= 0) continue;

    const rawCat = normalizeFinanceCategory(t);

    catTotals.set(rawCat, (catTotals.get(rawCat) ?? 0) + val);
    const mMap = monthCatMap.get(month) ?? new Map<string, number>();
    mMap.set(rawCat, (mMap.get(rawCat) ?? 0) + val);
    monthCatMap.set(month, mMap);
  }

  // Keep top 5 categories; group the rest into "Outros"
  const sortedCats = Array.from(catTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => c);
  const topCats = sortedCats.slice(0, 5);
  const hasRest = sortedCats.length > 5;
  const finalCats = hasRest && !topCats.includes('Outros') ? [...topCats, 'Outros'] : topCats;

  const categories = finalCats.map((category, idx) => ({
    category,
    color: NOTION_CHART_COLORS[idx % NOTION_CHART_COLORS.length],
  }));
  const colorByCat = new Map(categories.map((c) => [c.category, c.color]));

  const monthKeys = Array.from(monthCatMap.keys()).sort((a, b) => a.localeCompare(b)).slice(-8);
  const months = monthKeys.map((month) => {
    const rawMap = monthCatMap.get(month)!;
    const grouped = new Map<string, number>();
    for (const [cat, val] of rawMap.entries()) {
      const target = topCats.includes(cat) ? cat : 'Outros';
      grouped.set(target, (grouped.get(target) ?? 0) + val);
    }
    let total = 0;
    const segments: Array<{ category: string; value: number; color: string }> = [];
    for (const c of categories) {
      const v = grouped.get(c.category) ?? 0;
      if (v > 0) {
        total += v;
        segments.push({ category: c.category, value: v, color: colorByCat.get(c.category)! });
      }
    }
    return { month, total, segments };
  });

  const rawMax = months.reduce((m, item) => Math.max(m, item.total), 0);
  const stepBase = rawMax <= 1000 ? 250 : rawMax <= 5000 ? 1000 : rawMax <= 10000 ? 2500 : 5000;
  const yMax = Math.max(stepBase * 4, Math.ceil((rawMax * 1.15) / stepBase) * stepBase);
  const yTicks = [yMax, yMax * 0.75, yMax * 0.5, yMax * 0.25, 0];
  const average =
    months.length > 0 ? months.reduce((s, m) => s + m.total, 0) / months.length : 0;

  return { months, categories, yMax, yTicks, average };
}

function NotionStackedChart({
  title,
  data,
  selectedMonth,
  onSelectMonth,
}: {
  title: string;
  data: StackedSeriesData;
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
}) {
  const avgPct = data.yMax > 0 ? Math.min(100, Math.round((data.average / data.yMax) * 100)) : 0;

  return (
    <section className="finance-panel finance-notion-chart-card" aria-label={title}>
      <div className="finance-notion-chart-head">
        <span className="finance-notion-title-pill">
          <PieChart size={14} />
          <span>{title}</span>
        </span>
      </div>

      <div className="finance-notion-canvas">
        <div className="finance-notion-yaxis" aria-hidden="true">
          {data.yTicks.map((tick) => (
            <span key={tick}>{formatCompactBRL(tick)}</span>
          ))}
        </div>

        <div className="finance-notion-plot">
          <div className="finance-notion-gridlines" aria-hidden="true">
            {data.yTicks.map((tick) => (
              <span key={tick} />
            ))}
          </div>

          {data.average > 0 && (
            <div
              className="finance-notion-avg-line"
              style={{ bottom: `${avgPct}%` }}
              title={`Média mensal: ${formatBRL(data.average)}`}
            />
          )}

          <div className="finance-notion-bars">
            {data.months.map((item) => {
              const isSelected = selectedMonth === item.month;
              const barPct = data.yMax > 0 ? Math.max(3, (item.total / data.yMax) * 100) : 0;
              return (
                <button
                  key={item.month}
                  type="button"
                  className={`finance-notion-col ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => onSelectMonth(item.month)}
                  title={`${formatMonthKeyLabel(item.month)}: ${formatBRL(item.total)}`}
                >
                  <div className="finance-notion-bar-area">
                    <div className="finance-notion-stack-wrap" style={{ height: `${barPct}%` }}>
                      <span className="finance-notion-top-val">
                        {formatCompactBRL(item.total)}
                      </span>
                      <div className="finance-notion-stack">
                        {item.segments.map((seg) => {
                          const segPct = item.total > 0 ? (seg.value / item.total) * 100 : 0;
                          return (
                            <span
                              key={seg.category}
                              className="finance-notion-seg"
                              style={{
                                height: `${segPct}%`,
                                backgroundColor: seg.color,
                              }}
                              title={`${seg.category}: ${formatBRL(seg.value)}`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  <span className="finance-notion-label">
                    {formatMonthKeyLabel(item.month, true)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {data.categories.length > 0 && (
        <div className="finance-notion-legend">
          {data.categories.map((cat) => (
            <span key={cat.category} className="finance-legend-item">
              <span
                className="finance-legend-square"
                style={{ backgroundColor: cat.color }}
              />
              <span>{cat.category}</span>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

type TxTypeFilter = 'all' | 'CREDIT' | 'DEBIT' | 'INTERNAL' | 'IGNORED';

function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getTxMonthKey(rawDate?: string): string {
  if (!rawDate) return '';
  return rawDate.slice(0, 7);
}

function formatMonthKeyLabel(monthKey: string, short = false): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('pt-BR', {
    month: short ? 'short' : 'long',
    year: short ? '2-digit' : 'numeric',
  }).format(d);
}

function isPixTransaction(tx: PluggyTransaction): boolean {
  const text = `${tx.description ?? ''} ${tx.descriptionRaw ?? ''} ${tx.category ?? ''}`.toLowerCase();
  return /\bpix\b/.test(text);
}

function isYieldTransaction(tx: PluggyTransaction): boolean {
  if (tx.type !== 'CREDIT') return false;
  const cat = (tx.category || '').toLowerCase();
  const desc = `${tx.description ?? ''} ${tx.descriptionRaw ?? ''}`.toLowerCase();
  return (
    /\b(rendimento|rendimentos|juros|dividendo|dividendos|jcp|provento|proventos|remuneracao|remuneração|cashback)\b/.test(
      `${cat} ${desc}`
    ) ||
    /\b(interest|dividend|yield|investment income|savings)\b/.test(cat) ||
    (/\b(cdi|poupanca|poupança|lci|lca|cdb|tesouro)\b/.test(desc) &&
      !/\b(resgate|transfer|pix|aplicacao|aplicação)\b/.test(desc))
  );
}

function isTransferTransaction(tx: PluggyTransaction, isInternal: boolean): boolean {
  if (isInternal) return true;
  const text = `${tx.description ?? ''} ${tx.descriptionRaw ?? ''} ${tx.category ?? ''}`.toLowerCase();
  return /\b(pix|ted|doc|transferencia|transferência|transfer|envio|recebimento)\b/.test(text);
}

type InvestmentGroupKey =
  | 'FIXED_INCOME'
  | 'COFRINHO'
  | 'FUNDS_TREASURY'
  | 'VARIABLE_INCOME'
  | 'CRYPTO';

const INVESTMENT_GROUPS: Array<{ key: InvestmentGroupKey; label: string }> = [
  { key: 'FIXED_INCOME', label: 'Renda Fixa' },
  { key: 'COFRINHO', label: 'Cofrinhos' },
  { key: 'FUNDS_TREASURY', label: 'Fundos e Tesouro Direto' },
  { key: 'VARIABLE_INCOME', label: 'Renda Variável' },
  { key: 'CRYPTO', label: 'Cripto' },
];

function getInvestmentGroup(inv: Pick<PluggyInvestment, 'type' | 'subtype' | 'name' | 'code'>): InvestmentGroupKey {
  const upperType = (inv.type || '').toUpperCase();
  const hay = `${inv.type || ''} ${inv.subtype || ''} ${inv.name || ''} ${inv.code || ''}`.toLowerCase();

  if (upperType === 'COFRINHO') return 'COFRINHO';
  if (
    upperType === 'CRYPTO' ||
    /\b(cripto|crypto|bitcoin|btc|ethereum|eth|solana|sol|usdt|usdc|cardano|xrp)\b/.test(hay)
  ) {
    return 'CRYPTO';
  }
  if (
    upperType === 'MUTUAL_FUND' ||
    upperType === 'SECURITY' ||
    /\b(tesouro|selic|ipca\+|prefixado|ltn|ntn|fundo|fic|fia|fim|multimercado)\b/.test(hay)
  ) {
    return 'FUNDS_TREASURY';
  }
  if (upperType === 'FIXED_INCOME') return 'FIXED_INCOME';
  return 'VARIABLE_INCOME';
}

function detectInternalTransferIds(transactions: PluggyTransaction[]): Set<string> {
  const internalIds = new Set<string>();

  const normalizePersonName = (raw?: string | null) =>
    (raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  // 1. Explicit Pluggy category or matching payer/receiver document or identical normalized name
  for (const tx of transactions) {
    if (isYieldTransaction(tx)) continue;
    const cat = (tx.category || '').toLowerCase();
    const desc = `${tx.description ?? ''} ${tx.descriptionRaw ?? ''}`.toLowerCase();
    if (
      cat.includes('same person') ||
      cat.includes('mesma titularidade') ||
      cat.includes('internal transfer') ||
      cat.includes('transferência entre contas') ||
      desc.includes('mesma titularidade') ||
      desc.includes('entre minhas contas')
    ) {
      internalIds.add(tx.id);
      continue;
    }

    const payerDoc = (tx.paymentData?.payer?.documentNumber?.value || '').replace(/\D/g, '');
    const receiverDoc = (tx.paymentData?.receiver?.documentNumber?.value || '').replace(/\D/g, '');
    if (payerDoc && receiverDoc && payerDoc === receiverDoc) {
      internalIds.add(tx.id);
      continue;
    }

    const payerName = normalizePersonName(tx.paymentData?.payer?.name);
    const receiverName = normalizePersonName(tx.paymentData?.receiver?.name);
    if (payerName && receiverName && payerName.length >= 5 && payerName === receiverName) {
      internalIds.add(tx.id);
    }
  }

  // 2. Pair DEBIT and CREDIT of identical amount across different own accounts within 72h
  const creditsByCents = new Map<number, PluggyTransaction[]>();
  for (const tx of transactions) {
    if (tx.type !== 'CREDIT' || internalIds.has(tx.id) || isYieldTransaction(tx)) continue;
    const cents = Math.round(
      Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0) * 100
    );
    if (cents <= 0) continue;
    const list = creditsByCents.get(cents) ?? [];
    list.push(tx);
    creditsByCents.set(cents, list);
  }

  const MAX_DIFF_MS = 72 * 60 * 60 * 1000;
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
      return 'Tesouro / Títulos';
    case 'CRYPTO':
      return 'Cripto';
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

  const [activeTab, setActiveTab] = useState<FinanceTab>('planning');
  const [ledgerSubTab, setLedgerSubTab] = useState<LedgerSubTab>('summary');
  const [accountsSubmenu, setAccountsSubmenu] = useState<AccountsSubmenu>('all');
  const [billsSubmenu, setBillsSubmenu] = useState<BillsSubmenu>('all');
  const [selectedBillCategory, setSelectedBillCategory] = useState<string>('all');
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
  const [daysWindow, setDaysWindow] = useState<30 | 60 | 90>(90);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());
  const structuredTotals = useMemo(() => {
    if (!ledger) return null;
    const matchMonth = (iso: string) =>
      selectedMonth === 'all' || (iso || '').slice(0, 7) === selectedMonth;
    const inflow = ledger.incomes
      .filter((i) => matchMonth(i.date))
      .reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
    const outflow = ledger.expenses
      .filter((e) => matchMonth(e.date))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    return { inflow, outflow };
  }, [ledger, selectedMonth]);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('all');
  const [txTypeFilter, setTxTypeFilter] = useState<TxTypeFilter>('all');
  const [ignoreInternalTransfers, setIgnoreInternalTransfers] = useState(false);
  const [ignoredTxIds, setIgnoredTxIds] = useState<string[]>(() => {
    try {
      const raw = memoryStore.getItem('impluvium-finance-ignored-tx-v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  });
  const [txSearch, setTxSearch] = useState('');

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
        // ignore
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

  const availableMonths = useMemo(() => {
    const set = new Set<string>([getCurrentMonthKey()]);
    for (const t of bankTransactions) {
      const m = getTxMonthKey(t.date);
      if (m) set.add(m);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [bankTransactions]);

  const filteredBankTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return bankTransactions.filter((t) => {
      if (selectedMonth !== 'all' && getTxMonthKey(t.date) !== selectedMonth) {
        return false;
      }
      const isInternal = internalTransferIds.has(t.id);
      const isYield = isYieldTransaction(t);
      const isManuallyIgnored = ignoredTxSet.has(t.id);
      const fixedLabel = getFixedAccountLabel(t);

      if (txTypeFilter === 'IGNORED' && accountsSubmenu === 'all') {
        if (!isManuallyIgnored) return false;
      } else {
        if (isManuallyIgnored) return false;
        if (accountsSubmenu === 'fixed') {
          if (!fixedLabel) return false;
        } else {
          if (fixedLabel) return false;
          if (accountsSubmenu === 'transfers') {
            if (!isTransferTransaction(t, isInternal)) return false;
          } else if (accountsSubmenu === 'yields') {
            if (!isYield) return false;
          } else {
            if (isYield) return false;
            if (txTypeFilter === 'INTERNAL') {
              if (!isInternal) return false;
            } else {
              if (ignoreInternalTransfers && isInternal) return false;
              if (txTypeFilter !== 'all' && t.type !== txTypeFilter) return false;
            }
          }
        }
      }

      if (selectedBankAccountId !== 'all' && t.accountId !== selectedBankAccountId) {
        return false;
      }
      if (q) {
        const displayCat = fixedLabel ? `Contas Fixas ${fixedLabel}` : normalizeFinanceCategory(t);
        const hay = `${t.description} ${displayCat}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    bankTransactions,
    internalTransferIds,
    ignoredTxSet,
    selectedMonth,
    accountsSubmenu,
    selectedBankAccountId,
    txTypeFilter,
    ignoreInternalTransfers,
    txSearch,
  ]);

  const cashflowTotals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    let yieldsTotal = 0;
    let yieldsCount = 0;
    let ignoredCount = 0;
    for (const t of bankTransactions) {
      if (selectedMonth !== 'all' && getTxMonthKey(t.date) !== selectedMonth) {
        continue;
      }
      if (selectedBankAccountId !== 'all' && t.accountId !== selectedBankAccountId) {
        continue;
      }
      if (ignoredTxSet.has(t.id)) {
        ignoredCount += 1;
        continue;
      }
      if (internalTransferIds.has(t.id)) {
        if (ignoreInternalTransfers) {
          ignoredCount += 1;
          continue;
        }
      }
      const val = Math.abs(t.amountInAccountCurrency ?? t.amount ?? 0);
      if (isYieldTransaction(t)) {
        yieldsTotal += val;
        yieldsCount += 1;
        continue;
      }
      if (t.type === 'CREDIT') inflow += val;
      else outflow += val;
    }
    return { inflow, outflow, yieldsTotal, yieldsCount, ignoredCount };
  }, [
    bankTransactions,
    selectedMonth,
    selectedBankAccountId,
    internalTransferIds,
    ignoredTxSet,
    ignoreInternalTransfers,
  ]);

  const monthlyInflowSeries = useMemo(
    () =>
      buildStackedSeries(
        bankTransactions,
        'CREDIT',
        selectedBankAccountId,
        ignoreInternalTransfers,
        internalTransferIds,
        ignoredTxSet
      ),
    [bankTransactions, selectedBankAccountId, ignoreInternalTransfers, internalTransferIds, ignoredTxSet]
  );

  const monthlyOutflowSeries = useMemo(
    () =>
      buildStackedSeries(
        bankTransactions,
        'DEBIT',
        selectedBankAccountId,
        ignoreInternalTransfers,
        internalTransferIds,
        ignoredTxSet
      ),
    [bankTransactions, selectedBankAccountId, ignoreInternalTransfers, internalTransferIds, ignoredTxSet]
  );

  const yieldsByAccount = useMemo(() => {
    const totals = new Map<string, { total: number; count: number }>();
    for (const t of bankTransactions) {
      if (selectedMonth !== 'all' && getTxMonthKey(t.date) !== selectedMonth) {
        continue;
      }
      if (!isYieldTransaction(t)) continue;
      const val = Math.abs(t.amountInAccountCurrency ?? t.amount ?? 0);
      const cur = totals.get(t.accountId) ?? { total: 0, count: 0 };
      cur.total += val;
      cur.count += 1;
      totals.set(t.accountId, cur);
    }
    return totals;
  }, [bankTransactions, selectedMonth]);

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
      if (invTypeFilter !== 'all' && getInvestmentGroup(inv) !== invTypeFilter) {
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
      COFRINHO: 0,
      FUNDS_TREASURY: 0,
      VARIABLE_INCOME: 0,
      CRYPTO: 0,
    };
    for (const inv of allInvestments) {
      counts[getInvestmentGroup(inv)] += 1;
    }
    return counts;
  }, [allInvestments]);

  const groupedInvestments = useMemo(() => {
    return INVESTMENT_GROUPS.map((group) => {
      const items = filteredInvestments.filter(
        (inv) => getInvestmentGroup(inv) === group.key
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

  const filteredBills = useMemo(() => {
    if (billsSubmenu === 'all') return activeBills;
    return activeBills.filter((bill) => {
      const stateInfo = getBillStateLabel(
        bill,
        activeCreditAccount,
        billTransactions[bill.id]
      );
      if (billsSubmenu === 'open') {
        return stateInfo.tone === 'is-open' || stateInfo.tone === 'is-overdue';
      }
      if (billsSubmenu === 'future') {
        return stateInfo.tone === 'is-future';
      }
      return stateInfo.tone === 'is-closed' || stateInfo.tone === 'is-paid';
    });
  }, [activeBills, billsSubmenu, activeCreditAccount, billTransactions]);

  const activeBill = useMemo(
    () =>
      filteredBills.find((b) => b.id === selectedBillId) ??
      activeBills.find((b) => b.id === selectedBillId) ??
      null,
    [filteredBills, activeBills, selectedBillId]
  );

  const activeBillTransactions = useMemo(
    () => (selectedBillId ? billTransactions[selectedBillId] ?? [] : []),
    [billTransactions, selectedBillId]
  );

  useEffect(() => {
    setSelectedBillCategory('all');
  }, [selectedBillId]);

  const billCategoryBreakdown = useMemo(() => {
    const map = new Map<string, { category: string; total: number; count: number }>();
    let grandTotal = 0;
    for (const tx of activeBillTransactions) {
      const isRefund = tx.type === 'CREDIT' || tx.amount < 0;
      if (isRefund) continue;
      const val = Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0);
      if (val <= 0) continue;
      const category = (tx.category || '').trim() || 'Sem categoria';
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
    if (selectedBillCategory === 'all') return activeBillTransactions;
    return activeBillTransactions.filter((tx) => {
      const cat = (tx.category || '').trim() || 'Sem categoria';
      return cat === selectedBillCategory;
    });
  }, [activeBillTransactions, selectedBillCategory]);

  const futureBillsPreview = useMemo(() => {
    const nativeFuture = activeBills
      .filter((b) => {
        const st = getBillStateLabel(b, activeCreditAccount, billTransactions[b.id]);
        return st.tone === 'is-future';
      })
      .map((b) => ({
        key: b.id,
        label: formatMonthYearBR(b.dueDate),
        dueDateLabel: formatDateBR(b.dueDate),
        amount: b.totalAmount || 0,
        source: 'Pluggy' as const,
      }));

    if (nativeFuture.length > 0) {
      return nativeFuture;
    }

    // Fallback: project upcoming installments from the current/latest bill transactions
    const baseBill =
      activeBills.find((b) => b.state === 'OPEN') ?? activeBills[0] ?? null;
    const baseTxs = baseBill ? billTransactions[baseBill.id] ?? [] : [];
    if (!baseBill || baseTxs.length === 0) return [];

    const baseDate = new Date(baseBill.dueDate);
    if (Number.isNaN(baseDate.getTime())) return [];

    const futureMap = new Map<number, number>();
    for (const tx of baseTxs) {
      const inst = tx.creditCardMetadata;
      if (!inst?.installmentNumber || !inst?.totalInstallments) continue;
      const remaining = inst.totalInstallments - inst.installmentNumber;
      if (remaining <= 0) continue;
      const val = Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0);
      for (let offset = 1; offset <= Math.min(remaining, 6); offset++) {
        futureMap.set(offset, (futureMap.get(offset) ?? 0) + val);
      }
    }

    return Array.from(futureMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([offset, amount]) => {
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + offset, baseDate.getDate());
        const iso = d.toISOString();
        return {
          key: `proj-${offset}`,
          label: formatMonthYearBR(iso),
          dueDateLabel: formatDateBR(iso),
          amount,
          source: 'Parcelas' as const,
        };
      });
  }, [activeBills, activeCreditAccount, billTransactions]);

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
              <span className="finance-kpi-label">
                Entradas ({selectedMonth === 'all' ? `${daysWindow}d` : formatMonthKeyLabel(selectedMonth, true)})
              </span>
              <strong className="finance-kpi-value is-in">
                +{formatBRL(structuredTotals ? structuredTotals.inflow : cashflowTotals.inflow)}
              </strong>
              <span className="hint-text">
                {structuredTotals
                  ? 'Receitas no Estruturado'
                  : cashflowTotals.ignoredCount > 0
                    ? `${cashflowTotals.ignoredCount} lançamento(s) ignorado(s)`
                    : 'Créditos em conta no período'}
              </span>
            </div>

            <div className="finance-kpi-card">
              <span className="finance-kpi-label">
                Rendimentos ({selectedMonth === 'all' ? `${daysWindow}d` : formatMonthKeyLabel(selectedMonth, true)})
              </span>
              <strong className="finance-kpi-value is-in">
                +{formatBRL(cashflowTotals.yieldsTotal)}
              </strong>
              <span className="hint-text">
                {cashflowTotals.yieldsCount > 0
                  ? `${cashflowTotals.yieldsCount} lançamento(s) nas contas`
                  : 'Nenhum rendimento no período'}
              </span>
            </div>

            <div className="finance-kpi-card">
              <span className="finance-kpi-label">
                Saídas ({selectedMonth === 'all' ? `${daysWindow}d` : formatMonthKeyLabel(selectedMonth, true)})
              </span>
              <strong className="finance-kpi-value is-out">
                -{formatBRL(structuredTotals ? structuredTotals.outflow : cashflowTotals.outflow)}
              </strong>
              <span className="hint-text">
                {structuredTotals
                  ? 'Despesas no Estruturado'
                  : ignoreInternalTransfers && cashflowTotals.ignoredCount > 0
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

          {/* Clean 2-column layout with semantic <aside> navigation */}
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
            <aside
              aria-label="Navegação de Finanças"
              className="w-full shrink-0 rounded-xl bg-surface p-3 lg:sticky lg:top-4 lg:w-60"
            >
              {ledger && setLedger && (
                <div className="mb-3">
                  <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Estruturado
                  </p>
                  <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
                    {(
                      [
                        ['summary', 'Resumo (Ciclo & Ano)', PieChart, null],
                        ['income', 'Receitas', ArrowDownLeft, ledger.incomes.length],
                        ['expenses', 'Despesas', ArrowUpRight, ledger.expenses.length],
                        ['custeios', 'Custeios', Repeat, ledger.custeios.length],
                        ['cost-centers', 'Centros de Custo', Layers, ledger.costCenters.length],
                        ['pluggy', 'Importar Pluggy', Sparkles, null],
                      ] as const
                    ).map(([id, label, Icon, count]) => {
                      const isActive = activeTab === 'planning' && ledgerSubTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setActiveTab('planning');
                            setLedgerSubTab(id);
                          }}
                          className={`flex min-h-[38px] shrink-0 items-center justify-between gap-2 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                            isActive
                              ? 'bg-accent/15 font-semibold text-foreground'
                              : 'text-muted hover:bg-surface-secondary hover:text-foreground'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Icon size={14} className={isActive ? 'text-accent' : undefined} />
                            <span>{label}</span>
                          </span>
                          {count !== null && (
                            <span className="text-[11px] opacity-70 tabular-nums">{count}</span>
                          )}
                        </button>
                      );
                    })}
                  </nav>
                </div>
              )}

              <div>
                <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Open Finance (Pluggy)
                </p>
                <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
                  {(
                    [
                      ['accounts', 'Contas & Extrato', Landmark],
                      ['bills', 'Faturas do Cartão', CreditCard],
                      ['investments', 'Investimentos', TrendingUp],
                    ] as const
                  ).map(([id, label, Icon]) => {
                    const isActive = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveTab(id)}
                        className={`flex min-h-[38px] shrink-0 items-center gap-2 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                          isActive
                            ? 'bg-accent/15 font-semibold text-foreground'
                            : 'text-muted hover:bg-surface-secondary hover:text-foreground'
                        }`}
                      >
                        <Icon size={14} className={isActive ? 'text-accent' : undefined} />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            </aside>

            <div className="min-w-0 flex-1 space-y-4">

          {/* TAB 1: Accounts & Cashflow */}
          {activeTab === 'accounts' && (
            <div className="finance-bills-section">
              {/* Submenu: Contas & Extrato */}
              <div className="finance-submenu" role="tablist" aria-label="Submenu Contas e Extrato">
                <button
                  type="button"
                  role="tab"
                  aria-selected={accountsSubmenu === 'all'}
                  className={`finance-submenu-btn ${accountsSubmenu === 'all' ? 'is-active' : ''}`}
                  onClick={() => setAccountsSubmenu('all')}
                >
                  Extrato Geral
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={accountsSubmenu === 'transfers'}
                  className={`finance-submenu-btn ${accountsSubmenu === 'transfers' ? 'is-active' : ''}`}
                  onClick={() => setAccountsSubmenu('transfers')}
                >
                  Transferências
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={accountsSubmenu === 'yields'}
                  className={`finance-submenu-btn ${accountsSubmenu === 'yields' ? 'is-active' : ''}`}
                  onClick={() => setAccountsSubmenu('yields')}
                >
                  Rendimentos
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={accountsSubmenu === 'fixed'}
                  className={`finance-submenu-btn ${accountsSubmenu === 'fixed' ? 'is-active' : ''}`}
                  onClick={() => setAccountsSubmenu('fixed')}
                >
                  Contas Fixas
                </button>
              </div>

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

              {/* Notion-style Stacked Monthly Charts (Entrada Mensal & Gastos Mensais) */}
              {accountsSubmenu === 'all' &&
                (monthlyInflowSeries.months.length > 0 || monthlyOutflowSeries.months.length > 0) && (
                  <div className="finance-notion-charts-grid">
                    {monthlyInflowSeries.months.length > 0 && (
                      <NotionStackedChart
                        title="Entrada Mensal"
                        data={monthlyInflowSeries}
                        selectedMonth={selectedMonth}
                        onSelectMonth={(m) =>
                          setSelectedMonth((prev) => (prev === m ? 'all' : m))
                        }
                      />
                    )}
                    {monthlyOutflowSeries.months.length > 0 && (
                      <NotionStackedChart
                        title="Gastos Mensais"
                        data={monthlyOutflowSeries}
                        selectedMonth={selectedMonth}
                        onSelectMonth={(m) =>
                          setSelectedMonth((prev) => (prev === m ? 'all' : m))
                        }
                      />
                    )}
                  </div>
                )}

              {/* Per-account Yields Breakdown when Rendimentos submenu is active */}
              {accountsSubmenu === 'yields' && bankAccounts.length > 0 && (
                <section className="finance-panel" aria-label="Rendimentos por conta">
                  <div className="finance-panel-head" style={{ borderBottom: 0, paddingBottom: '0.2rem' }}>
                    <strong>Rendimentos por Conta</strong>
                    <span className="hint-text">
                      {selectedMonth === 'all'
                        ? `Últimos ${daysWindow} dias`
                        : formatMonthKeyLabel(selectedMonth)}
                    </span>
                  </div>
                  <div className="finance-yields-grid">
                    {bankAccounts.map((acc) => {
                      const info = yieldsByAccount.get(acc.id) ?? { total: 0, count: 0 };
                      const isSelected = selectedBankAccountId === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          className={`finance-yield-card ${isSelected ? 'is-selected' : ''}`}
                          onClick={() =>
                            setSelectedBankAccountId((prev) => (prev === acc.id ? 'all' : acc.id))
                          }
                        >
                          <span className="hint-text" style={{ fontWeight: 600 }}>
                            {formatShortAccountName(acc.name) || acc.name}
                          </span>
                          <strong className="finance-kpi-value is-in" style={{ fontSize: '1.05rem' }}>
                            +{formatBRL(info.total, acc.currencyCode)}
                          </strong>
                          <span className="hint-text">
                            {info.count} lançamento(s)
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="finance-panel">
                <div className="finance-panel-head" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <strong>
                    {accountsSubmenu === 'transfers'
                      ? 'Transferências'
                      : accountsSubmenu === 'yields'
                        ? 'Lançamentos de Rendimentos'
                        : accountsSubmenu === 'fixed'
                          ? 'Contas Fixas'
                          : 'Histórico de Entradas e Saídas'}
                  </strong>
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
                      style={{ width: 'auto', padding: '0.3rem 1.8rem 0.3rem 0.65rem', textTransform: 'capitalize' }}
                      aria-label="Filtrar mês"
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                    >
                      {availableMonths.map((m) => (
                        <option key={m} value={m}>
                          {formatMonthKeyLabel(m)}
                        </option>
                      ))}
                      <option value="all">Todo o período ({daysWindow}d)</option>
                    </select>
                    {accountsSubmenu === 'all' && (
                      <>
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
                          <option value="IGNORED">
                            Ignoradas ({ignoredTxIds.length})
                          </option>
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
                      </>
                    )}
                    <select
                      className="task-detail-select"
                      style={{ width: 'auto', padding: '0.3rem 1.8rem 0.3rem 0.65rem' }}
                      aria-label="Período de busca"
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
                      const isPix = isPixTransaction(tx);
                      const isIgnored = ignoredTxSet.has(tx.id);
                      const fixedLabel = getFixedAccountLabel(tx);
                      const absVal = Math.abs(
                        tx.amountInAccountCurrency ?? tx.amount ?? 0
                      );
                      return (
                        <li
                          key={tx.id}
                          className="finance-tx-row"
                          style={isIgnored ? { opacity: 0.6 } : undefined}
                        >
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
                            <span className="finance-tx-desc">
                              {fixedLabel ? `${fixedLabel} — ${tx.description}` : tx.description}
                              {isPix && (
                                <span className="finance-pix-badge">PIX</span>
                              )}
                            </span>
                            <span className="hint-text">
                              {formatDateBR(tx.date)} •{' '}
                              {accountNameById.get(tx.accountId) || 'Conta'}
                              {fixedLabel || isYieldTransaction(tx) || tx.category
                                ? ` • ${normalizeFinanceCategory(tx)}`
                                : ''}
                              {isInternal ? ' • Entre minhas contas' : ''}
                              {isIgnored ? ' • Ignorada' : ''}
                            </span>
                          </div>
                          <strong
                            className={`finance-tx-amount ${isCredit ? 'is-in' : 'is-out'}`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatBRL(absVal, tx.currencyCode)}
                          </strong>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => toggleIgnoreTx(tx.id)}
                            title={
                              isIgnored
                                ? 'Restaurar lançamento nos cálculos'
                                : 'Ignorar este lançamento nos cálculos'
                            }
                            aria-label={
                              isIgnored ? 'Restaurar lançamento' : 'Ignorar lançamento'
                            }
                          >
                            {isIgnored ? <Eye size={14} /> : <EyeOff size={14} />}
                          </button>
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
              {/* Submenu: Faturas do Cartão */}
              <div className="finance-submenu" role="tablist" aria-label="Submenu Faturas do Cartão">
                {(
                  [
                    { key: 'all', label: 'Todas' },
                    { key: 'open', label: 'Abertas' },
                    { key: 'closed', label: 'Fechadas' },
                    { key: 'future', label: 'Futuras' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.key}
                    type="button"
                    role="tab"
                    aria-selected={billsSubmenu === sub.key}
                    className={`finance-submenu-btn ${billsSubmenu === sub.key ? 'is-active' : ''}`}
                    onClick={() => setBillsSubmenu(sub.key)}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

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

                  {/* Future Bills Preview */}
                  {billsSubmenu === 'future' && (
                    <section className="finance-panel" aria-label="Prévia de faturas futuras">
                      <div className="finance-panel-head" style={{ borderBottom: 0, paddingBottom: '0.2rem' }}>
                        <div>
                          <strong>Prévia de Faturas Futuras</strong>
                          <div className="hint-text">
                            Faturas futuras do Pluggy e projeção de compras parceladas
                          </div>
                        </div>
                      </div>
                      {futureBillsPreview.length === 0 ? (
                        <p className="hint-text">
                          Nenhuma fatura futura ou parcela pendente encontrada para este cartão.
                        </p>
                      ) : (
                        <div className="finance-future-grid">
                          {futureBillsPreview.map((item) => (
                            <div key={item.key} className="finance-future-card">
                              <div className="finance-bill-card-top">
                                <span
                                  className="finance-bill-month"
                                  style={{ textTransform: 'capitalize' }}
                                >
                                  {item.label}
                                </span>
                                <span className="finance-bill-badge is-future">
                                  {item.source === 'Pluggy' ? 'Futura' : 'Parcelas'}
                                </span>
                              </div>
                              <strong className="finance-bill-amount">
                                {formatBRL(item.amount, activeCreditAccount?.currencyCode)}
                              </strong>
                              <span className="hint-text" style={{ fontSize: '0.72rem' }}>
                                Prev. {item.dueDateLabel}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Horizontal Auto-Centering Bills Strip */}
                  {filteredBills.length === 0 ? (
                    billsSubmenu !== 'future' ? (
                      <section className="finance-panel">
                        <p className="hint-text">
                          Nenhuma fatura encontrada neste filtro para este cartão.
                        </p>
                      </section>
                    ) : null
                  ) : (
                    <div
                      ref={billsStripRef}
                      className="finance-bills-carousel"
                      role="listbox"
                      aria-label="Faturas mês a mês"
                    >
                      {filteredBills.map((bill) => {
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
                          {filteredBillTransactions.length} item(ns)
                        </span>
                      </div>

                      {/* Native Pluggy Category Breakdown */}
                      {billCategoryBreakdown.items.length > 0 && (
                        <div className="finance-cat-breakdown" aria-label="Gastos por categoria">
                          <div className="finance-cat-head">
                            <span className="finance-section-label">Gastos por Categoria (Pluggy)</span>
                            {selectedBillCategory !== 'all' && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setSelectedBillCategory('all')}
                              >
                                Limpar filtro ({selectedBillCategory})
                              </button>
                            )}
                          </div>
                          <div className="finance-cat-list">
                            {billCategoryBreakdown.items.slice(0, 8).map((cat) => {
                              const isCatActive = selectedBillCategory === cat.category;
                              return (
                                <button
                                  key={cat.category}
                                  type="button"
                                  className={`finance-cat-row ${isCatActive ? 'is-active' : ''}`}
                                  onClick={() =>
                                    setSelectedBillCategory((prev) =>
                                      prev === cat.category ? 'all' : cat.category
                                    )
                                  }
                                >
                                  <div className="finance-cat-top">
                                    <span className="finance-cat-name">
                                      {cat.category}
                                      <span className="hint-text"> ({cat.count})</span>
                                    </span>
                                    <span className="finance-cat-val">
                                      {formatBRL(cat.total, activeCreditAccount?.currencyCode)}{' '}
                                      <span className="hint-text">({cat.pct}%)</span>
                                    </span>
                                  </div>
                                  <div className="finance-cat-bar-track">
                                    <div
                                      className="finance-cat-bar-fill"
                                      style={{ width: `${Math.max(cat.pct, 3)}%` }}
                                    />
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {loadingBillTx ? (
                        <p className="hint-text">Carregando lançamentos da fatura...</p>
                      ) : filteredBillTransactions.length === 0 ? (
                        <p className="hint-text">
                          Nenhum lançamento encontrado nesta fatura.
                        </p>
                      ) : (
                        <ul className="finance-tx-list">
                          {filteredBillTransactions.map((tx) => {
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
          {/* TAB 4: Estruturado (Income, Expenses, Custeios, Centros de Custo + Pluggy) */}
          {activeTab === 'planning' && ledger && setLedger && (
            <FinanceLedgerView
              ledger={ledger}
              setLedger={setLedger}
              goals={goals ?? []}
              pluggyTransactions={bankTransactions}
              activeSubTab={ledgerSubTab}
              onChangeSubTab={setLedgerSubTab}
              onShowToast={onShowToast}
            />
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
            </div>
          </div>
        </>
      )}
    </div>
  );
}
