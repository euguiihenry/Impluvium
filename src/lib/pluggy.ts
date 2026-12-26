import { supabase } from './supabase';

export interface OpenFinanceConnection {
  id: string;
  itemId: string;
  connectorName: string;
  connectorImageUrl?: string;
  status?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PluggyConnector {
  id: number;
  name: string;
  imageUrl?: string;
  primaryColor?: string;
}

export interface PluggyItem {
  id: string;
  connector: PluggyConnector;
  status: string;
  executionStatus?: string;
  lastUpdatedAt?: string | null;
}

export interface PluggyCreditData {
  level?: string;
  brand?: string;
  balanceCloseDate?: string;
  balanceDueDate?: string;
  availableCreditLimit?: number;
  creditLimit?: number;
  minimumPayment?: number;
}

export interface PluggyReservedAvailableAmount {
  amount?: number | null;
  currencyCode?: string | null;
  remuneration?: {
    indexer?: string | null;
    rate?: number | null;
    rateType?: string | null;
  } | null;
}

export interface PluggyReservedBalanceItem {
  id?: string;
  name?: string | null;
  type?: string | null;
  balance?: number | null;
  amount?: number | null;
  reservedAmount?: number | null;
  value?: number | null;
  currencyCode?: string | null;
  rate?: number | null;
  rateType?: string | null;
  availableAmounts?: PluggyReservedAvailableAmount[] | null;
}

export interface PluggyBankData {
  transferNumber?: string | null;
  closingBalance?: number | null;
  automaticallyInvestedBalance?: number | null;
  hasReservedBalance?: boolean | null;
  reservedBalances?: PluggyReservedBalanceItem[] | null;
}

export interface PluggyAccount {
  id: string;
  itemId: string;
  type: 'BANK' | 'CREDIT';
  subtype?: string;
  number?: string;
  name: string;
  marketingName?: string;
  balance: number;
  currencyCode: string;
  bankData?: PluggyBankData | null;
  creditData?: PluggyCreditData | null;
}

export interface PluggyTransaction {
  id: string;
  accountId: string;
  description: string;
  descriptionRaw?: string | null;
  currencyCode: string;
  amount: number;
  amountInAccountCurrency?: number | null;
  date: string;
  category?: string | null;
  type: 'DEBIT' | 'CREDIT';
  status?: 'PENDING' | 'POSTED';
  creditCardMetadata?: {
    billId?: string | null;
    billPostDate?: string | null;
    billForecastDate?: string | null;
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    payeeMCC?: string | null;
    cardNumber?: string | null;
  } | null;
  paymentData?: {
    payer?: {
      name?: string | null;
      documentNumber?: { value?: string | null } | null;
    } | null;
    receiver?: {
      name?: string | null;
      documentNumber?: { value?: string | null } | null;
    } | null;
  } | null;
}

export interface PluggyBill {
  id: string;
  dueDate: string;
  totalAmount: number;
  totalAmountCurrencyCode?: string;
  minimumPaymentAmount?: number | null;
  allowsInstallments?: boolean;
  financeCharges?: unknown[];
  state?: 'OPEN' | 'CLOSED' | 'FUTURE' | 'OVERDUE' | 'PAID' | string;
}

export interface PluggyInvestment {
  id: string;
  itemId: string;
  type: string;
  subtype?: string;
  number?: string;
  balance: number;
  name: string;
  code?: string | null;
  isin?: string | null;
  currencyCode: string;
  amount?: number | null;
  amountOriginal?: number | null;
  amountProfit?: number | null;
  amountWithdrawal?: number | null;
  rate?: number | null;
  rateType?: string | null;
  annualRate?: number | null;
  dueDate?: string | null;
  institution?: {
    name?: string;
    number?: string;
  } | null;
}

export const PLUGGY_REQUESTED_PRODUCTS = [
  'ACCOUNTS',
  'CREDIT_CARDS',
  'INVESTMENTS',
] as const;

interface PluggyPaginated<T> {
  total: number;
  totalPages: number;
  page: number;
  results: T[];
}

const PLUGGY_BASE = '/api/pluggy';
const PLUGGY_CONNECT_CDN =
  'https://cdn.pluggy.ai/pluggy-connect/v2.8.0/pluggy-connect.js';
const PLUGGY_CONNECT_SRI =
  'sha384-aQSYduyVWYaqPztH1PQ94RBBOh2s6ccDcJ8HevSnwdLib0MPESxqTcE9Sh1Gy6F8';

const apiKeyCache = new Map<string, { apiKey: string; expiresAt: number }>();

function hashCacheKey(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function clearPluggyMemoryCache(): void {
  apiKeyCache.clear();
}

async function pluggyFetch<T>(
  path: string,
  init: RequestInit = {},
  apiKey?: string
): Promise<T> {
  const res = await fetch(`${PLUGGY_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { 'X-API-KEY': apiKey } : {}),
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        'Credenciais Pluggy inválidas ou sem permissão. Verifique Client ID e Client Secret.'
      );
    }
    throw new Error(`Erro Pluggy (${res.status}): ${errText || res.statusText}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function authenticatePluggy(
  clientId: string,
  clientSecret: string,
  forceRefresh = false
): Promise<string> {
  const cleanId = clientId.trim();
  const cleanSecret = clientSecret.trim();
  if (!cleanId || !cleanSecret) {
    throw new Error(
      'Informe seu Client ID e Client Secret da Pluggy em Configurações.'
    );
  }

  const cacheKey = hashCacheKey(`${cleanId}:${cleanSecret}`);
  const cached = apiKeyCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.apiKey;
  }

  const data = await pluggyFetch<{ apiKey: string }>('/auth', {
    method: 'POST',
    body: JSON.stringify({ clientId: cleanId, clientSecret: cleanSecret }),
  });

  if (!data?.apiKey) {
    throw new Error('Pluggy não retornou uma apiKey válida.');
  }

  // Pluggy apiKey lasts 2 hours; cache for 1h50m
  apiKeyCache.set(cacheKey, {
    apiKey: data.apiKey,
    expiresAt: Date.now() + 110 * 60 * 1000,
  });

  return data.apiKey;
}

export async function createPluggyConnectToken(
  clientId: string,
  clientSecret: string,
  itemId?: string
): Promise<string> {
  const apiKey = await authenticatePluggy(clientId, clientSecret);
  const data = await pluggyFetch<{ accessToken: string }>(
    '/connect_token',
    {
      method: 'POST',
      body: JSON.stringify({
        products: PLUGGY_REQUESTED_PRODUCTS,
        ...(itemId ? { itemId } : {}),
      }),
    },
    apiKey
  );
  if (!data?.accessToken) {
    throw new Error('Não foi possível gerar o connectToken da Pluggy.');
  }
  return data.accessToken;
}

export async function getPluggyItem(
  apiKey: string,
  itemId: string
): Promise<PluggyItem> {
  return pluggyFetch<PluggyItem>(
    `/items/${encodeURIComponent(itemId.trim())}`,
    { method: 'GET' },
    apiKey
  );
}

export async function listPluggyAccounts(
  apiKey: string,
  itemId: string
): Promise<PluggyAccount[]> {
  const qs = new URLSearchParams({ itemId: itemId.trim() });
  const data = await pluggyFetch<PluggyPaginated<PluggyAccount> | PluggyAccount[]>(
    `/accounts?${qs.toString()}`,
    { method: 'GET' },
    apiKey
  );
  return Array.isArray(data) ? data : data.results ?? [];
}

export async function listPluggyTransactions(
  apiKey: string,
  accountId: string,
  opts: {
    dateFrom?: string;
    maxPages?: number;
  } = {}
): Promise<PluggyTransaction[]> {
  const maxPages = opts.maxPages ?? 5;
  const all: PluggyTransaction[] = [];

  const qs = new URLSearchParams({ accountId });
  if (opts.dateFrom) qs.set('dateFrom', opts.dateFrom);

  let nextPath: string | null = `/v2/transactions?${qs.toString()}`;
  let pageCount = 0;

  while (nextPath && pageCount < maxPages) {
    const currentPath: string = nextPath;
    const data = await pluggyFetch<
      { next?: string | null; results?: PluggyTransaction[] } | PluggyTransaction[]
    >(currentPath, { method: 'GET' }, apiKey);

    if (Array.isArray(data)) {
      all.push(...data);
      break;
    }

    all.push(...(data.results ?? []));
    pageCount += 1;

    if (!data.next) {
      nextPath = null;
    } else if (data.next.startsWith('http')) {
      const url = new URL(data.next);
      if (url.origin !== 'https://api.pluggy.ai' || !url.pathname.startsWith('/v2/transactions')) {
        nextPath = null;
      } else {
        nextPath = `${url.pathname}${url.search}`;
      }
    } else if (data.next.startsWith('/')) {
      nextPath = data.next.startsWith('/v2/transactions') ? data.next : null;
    } else {
      nextPath = `/v2/transactions${data.next.startsWith('?') ? data.next : `?${data.next}`}`;
    }
  }

  return all;
}

export async function listPluggyBills(
  apiKey: string,
  accountId: string
): Promise<PluggyBill[]> {
  const qs = new URLSearchParams({ accountId });
  const data = await pluggyFetch<PluggyPaginated<PluggyBill> | PluggyBill[]>(
    `/bills?${qs.toString()}`,
    { method: 'GET' },
    apiKey
  );
  const bills = Array.isArray(data) ? data : data.results ?? [];
  return [...bills].sort(
    (a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime()
  );
}

export async function listPluggyInvestments(
  apiKey: string,
  itemId: string
): Promise<PluggyInvestment[]> {
  const qs = new URLSearchParams({ itemId: itemId.trim(), pageSize: '100' });
  const data = await pluggyFetch<PluggyPaginated<PluggyInvestment> | PluggyInvestment[]>(
    `/investments?${qs.toString()}`,
    { method: 'GET' },
    apiKey
  ).catch(() => []);
  return Array.isArray(data) ? data : data.results ?? [];
}

interface PluggyConnectInstance {
  init: () => Promise<void> | void;
  destroy?: () => void;
}

interface PluggyConnectConstructor {
  new (options: {
    connectToken: string;
    includeSandbox?: boolean;
    onSuccess?: (payload: { item: PluggyItem }) => void;
    onError?: (error: { message?: string }) => void;
    onClose?: () => void;
  }): PluggyConnectInstance;
}

declare global {
  interface Window {
    PluggyConnect?: PluggyConnectConstructor;
  }
}

let pluggyScriptPromise: Promise<PluggyConnectConstructor> | null = null;

export function loadPluggyConnectWidget(): Promise<PluggyConnectConstructor> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Pluggy Connect disponível apenas no navegador.'));
  }
  if (window.PluggyConnect) {
    return Promise.resolve(window.PluggyConnect);
  }
  if (pluggyScriptPromise) return pluggyScriptPromise;

  pluggyScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PLUGGY_CONNECT_CDN;
    script.integrity = PLUGGY_CONNECT_SRI;
    script.crossOrigin = 'anonymous';
    script.async = true;
    script.onload = () => {
      if (window.PluggyConnect) {
        resolve(window.PluggyConnect);
      } else {
        pluggyScriptPromise = null;
        reject(new Error('Pluggy Connect script carregou sem inicializar window.PluggyConnect.'));
      }
    };
    script.onerror = () => {
      pluggyScriptPromise = null;
      reject(new Error('Falha ao carregar o widget Pluggy Connect.'));
    };
    document.head.appendChild(script);
  });

  return pluggyScriptPromise;
}

export function formatBRL(value: number, currency = 'BRL'): string {
  try {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency || 'BRL',
    }).format(value);
  } catch {
    return `R$ ${value.toFixed(2)}`;
  }
}

async function callFinanceApi<T>(payload: Record<string, unknown>): Promise<T | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const jwt = data.session?.access_token;
  if (!jwt) return null;

  const res = await fetch('/api/finance', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${jwt}`,
    },
    body: JSON.stringify(payload),
  });

  // In plain `vite dev`, /api/finance does not exist (404) -> allow local Vite proxy fallback
  if (res.status === 404) {
    return null;
  }

  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as T & { error?: string }) : ({} as T & { error?: string });
  if (!res.ok) {
    throw new Error(parsed.error || `Erro no servidor Finance (${res.status})`);
  }
  return parsed;
}

export async function checkFinanceServerConfig(
  clientId: string,
  clientSecret: string
): Promise<{ configured: boolean; source: 'user' | 'env' | 'none' }> {
  try {
    const serverRes = await callFinanceApi<{
      configured: boolean;
      source: 'user' | 'env' | 'none';
    }>({ action: 'has-config' });
    if (serverRes) return serverRes;
  } catch {
    // Fall back to local check below if server call fails
  }
  const hasLocal = Boolean(clientId.trim() && clientSecret.trim());
  return { configured: hasLocal, source: hasLocal ? 'user' : 'none' };
}

export async function testPluggyCredentials(
  clientId: string,
  clientSecret: string
): Promise<{ ok: boolean; source: string }> {
  const serverRes = await callFinanceApi<{ ok: boolean; source: string }>({
    action: 'test',
    clientId: clientId.trim(),
    clientSecret: clientSecret.trim(),
  });
  if (serverRes) return serverRes;

  await authenticatePluggy(clientId, clientSecret, true);
  return { ok: true, source: 'local' };
}

/**
 * Validates and persists Pluggy credentials write-only on the server (AES-256-GCM encrypted).
 * The secret is never returned by the server.
 */
export async function savePluggyCredentialsSecure(
  clientId: string,
  clientSecret: string
): Promise<{ ok: boolean; hasPluggySecret: boolean }> {
  const serverRes = await callFinanceApi<{ ok: boolean; hasPluggySecret: boolean }>({
    action: 'save-credentials',
    clientId: clientId.trim(),
    clientSecret: clientSecret.trim(),
  });
  if (!serverRes) {
    throw new Error(
      'Endpoint /api/finance indisponível neste ambiente. Use o app em produção ou com vercel dev.'
    );
  }
  return serverRes;
}

/**
 * Deletes the user's saved Pluggy credentials from the database and clears server-side API key cache.
 */
export async function revokePluggyCredentialsSecure(): Promise<{
  ok: boolean;
  hasPluggySecret: boolean;
}> {
  const serverRes = await callFinanceApi<{ ok: boolean; hasPluggySecret: boolean }>({
    action: 'revoke-credentials',
  });
  if (!serverRes) {
    throw new Error(
      'Endpoint /api/finance indisponível neste ambiente. Use o app em produção ou com vercel dev.'
    );
  }
  return serverRes;
}

export async function fetchConnectTokenSecure(
  clientId: string,
  clientSecret: string,
  itemId?: string
): Promise<string> {
  const serverRes = await callFinanceApi<{ accessToken: string }>({
    action: 'connect-token',
    itemId,
  });
  if (serverRes?.accessToken) return serverRes.accessToken;

  return createPluggyConnectToken(clientId, clientSecret, itemId);
}

export async function fetchPluggyItemSecure(
  clientId: string,
  clientSecret: string,
  itemId: string
): Promise<PluggyItem> {
  const serverRes = await callFinanceApi<{ item: PluggyItem }>({
    action: 'item',
    itemId,
  });
  if (serverRes?.item) return serverRes.item;

  const apiKey = await authenticatePluggy(clientId, clientSecret);
  return getPluggyItem(apiKey, itemId);
}

export interface PluggyRefreshItemResult {
  itemId: string;
  status: 'UPDATING' | 'RATE_LIMITED' | 'ERROR';
  lastUpdatedAt?: string | null;
  message?: string;
}

export async function refreshPluggyItemsSecure(
  clientId: string,
  clientSecret: string,
  itemIds: string[]
): Promise<PluggyRefreshItemResult[]> {
  if (itemIds.length === 0) return [];
  const serverRes = await callFinanceApi<{ results: PluggyRefreshItemResult[] }>({
    action: 'refresh-items',
    itemIds,
  });
  if (serverRes) return serverRes.results ?? [];

  // Local `vite dev` fallback via /api/pluggy proxy
  const apiKey = await authenticatePluggy(clientId, clientSecret);
  return Promise.all(
    itemIds.map(async (itemId): Promise<PluggyRefreshItemResult> => {
      const res = await fetch(`${PLUGGY_BASE}/items/${encodeURIComponent(itemId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': apiKey,
        },
        body: JSON.stringify({}),
      });
      if (res.status === 409) {
        return {
          itemId,
          status: 'RATE_LIMITED',
          message: 'A Pluggy limita atualizações manuais consecutivas.',
        };
      }
      if (!res.ok) {
        return {
          itemId,
          status: 'ERROR',
          message: `Falha ao atualizar (${res.status}).`,
        };
      }
      const data = (await res.json().catch(() => ({}))) as { lastUpdatedAt?: string | null };
      return {
        itemId,
        status: 'UPDATING',
        lastUpdatedAt: data.lastUpdatedAt ?? null,
      };
    })
  );
}

export async function fetchFinanceOverviewSecure(
  clientId: string,
  clientSecret: string,
  itemIds: string[],
  daysWindow: number
): Promise<{
  items: PluggyItem[];
  accounts: PluggyAccount[];
  bankTransactions: PluggyTransaction[];
  creditTransactions: PluggyTransaction[];
  billsByAccount: Record<string, PluggyBill[]>;
  investments: PluggyInvestment[];
}> {
  const serverRes = await callFinanceApi<{
    items: PluggyItem[];
    accounts: PluggyAccount[];
    bankTransactions: PluggyTransaction[];
    creditTransactions?: PluggyTransaction[];
    billsByAccount: Record<string, PluggyBill[]>;
    investments: PluggyInvestment[];
  }>({
    action: 'overview',
    itemIds,
    daysWindow,
  });

  if (serverRes) {
    const billsByAccount: Record<string, PluggyBill[]> = {};
    for (const [accId, bills] of Object.entries(serverRes.billsByAccount ?? {})) {
      billsByAccount[accId] = [...bills].sort(
        (a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime()
      );
    }
    const bankTransactions = [...(serverRes.bankTransactions ?? [])].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    const creditTransactions = [...(serverRes.creditTransactions ?? [])].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    const investments = [...(serverRes.investments ?? [])].sort(
      (a, b) => (b.balance || 0) - (a.balance || 0)
    );
    return {
      items: serverRes.items ?? [],
      accounts: serverRes.accounts ?? [],
      bankTransactions,
      creditTransactions,
      billsByAccount,
      investments,
    };
  }

  // Local `vite dev` fallback
  const apiKey = await authenticatePluggy(clientId, clientSecret);
  const fromDate = new Date();
  fromDate.setDate(fromDate.getDate() - (daysWindow + 1));
  const fromIso = fromDate.toISOString().slice(0, 10);

  const items: PluggyItem[] = [];
  const accounts: PluggyAccount[] = [];
  const bankTransactions: PluggyTransaction[] = [];
  const creditTransactions: PluggyTransaction[] = [];
  const billsByAccount: Record<string, PluggyBill[]> = {};
  const investments: PluggyInvestment[] = [];

  await Promise.all(
    itemIds.map(async (itemId) => {
      try {
        items.push(await getPluggyItem(apiKey, itemId));
      } catch {
        // Ignore single item metadata failure
      }
      const [accs, invs] = await Promise.all([
        listPluggyAccounts(apiKey, itemId),
        listPluggyInvestments(apiKey, itemId),
      ]);
      accounts.push(...accs);
      investments.push(...invs);

      await Promise.all(
        accs.map(async (acc) => {
          if (acc.type === 'BANK') {
            const txs = await listPluggyTransactions(apiKey, acc.id, {
              dateFrom: fromIso,
              maxPages: 6,
            });
            bankTransactions.push(...txs);
          } else if (acc.type === 'CREDIT') {
            const [bills, cardTxs] = await Promise.all([
              listPluggyBills(apiKey, acc.id).catch(() => []),
              listPluggyTransactions(apiKey, acc.id, {
                dateFrom: fromIso,
                maxPages: 6,
              }).catch(() => []),
            ]);
            billsByAccount[acc.id] = bills;
            creditTransactions.push(...cardTxs);
          }
        })
      );
    })
  );

  bankTransactions.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  creditTransactions.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  investments.sort((a, b) => (b.balance || 0) - (a.balance || 0));

  return {
    items,
    accounts,
    bankTransactions,
    creditTransactions,
    billsByAccount,
    investments,
  };
}

export async function fetchBillTransactionsSecure(
  clientId: string,
  clientSecret: string,
  accountId: string,
  billId: string,
  billState?: string
): Promise<PluggyTransaction[]> {
  const serverRes = await callFinanceApi<{ transactions: PluggyTransaction[] }>({
    action: 'bill-transactions',
    accountId,
    billId,
    billState,
  });
  if (serverRes) {
    return [...(serverRes.transactions ?? [])].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }

  const apiKey = await authenticatePluggy(clientId, clientSecret);
  const allCardTxs = await listPluggyTransactions(apiKey, accountId, {
    maxPages: 10,
  });
  let txs: PluggyTransaction[];
  if (billId === '__UNBILLED__') {
    txs = allCardTxs.filter(
      (t) => !t.creditCardMetadata?.billId || t.status === 'PENDING'
    );
  } else {
    const byBill = allCardTxs.filter((t) => t.creditCardMetadata?.billId === billId);
    if ((billState || '').toUpperCase() === 'OPEN') {
      const seen = new Set(byBill.map((t) => t.id));
      const unbilled = allCardTxs.filter(
        (t) =>
          (!t.creditCardMetadata?.billId || t.status === 'PENDING') && !seen.has(t.id)
      );
      txs = [...unbilled, ...byBill];
    } else {
      txs = byBill;
    }
  }
  txs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return txs;
}
