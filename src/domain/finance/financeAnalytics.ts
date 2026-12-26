/**
 * Pure Finance domain analytics (Clean Architecture, SoC, zero React/DOM dependencies).
 * Handles timezone-safe calendar dates, Pluggy category translation, open/unbilled credit
 * card aggregation, unified recent purchases (bank + card), monthly Custeio checklist,
 * and the "Financial North" monthly summary.
 */

import type {
  PluggyAccount,
  PluggyBill,
  PluggyInvestment,
  PluggyTransaction,
} from '../../lib/pluggy';
import type {
  CostCenter,
  CusteioTemplate,
  ExpenseEntry,
  ExpenseType,
  FinanceLedgerState,
} from '../../lib/financeLedger';

export const UNBILLED_BILL_ID = '__UNBILLED__';
export const FUTURE_BILL_ID = '__FUTURE__';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLocalIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getLocalMonthKey(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

/**
 * Extracts a timezone-safe YYYY-MM-DD local calendar date.
 * Pure date strings ("YYYY-MM-DD") are returned verbatim to avoid UTC midnight -> previous day drift in GMT-3.
 * Full ISO timestamps with time/offset are converted to the viewer's local calendar day.
 */
export function extractLocalIsoDate(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // Pluggy often returns midnight UTC ("2026-12-09T00:00:00.000Z") for pure calendar dates like bill dueDate
  if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.0+)?Z$/.test(s)) {
    return s.slice(0, 10);
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  return toLocalIsoDate(d);
}

export function getTxMonthKeySafe(rawDate?: string | null): string {
  const iso = extractLocalIsoDate(rawDate);
  return iso.length >= 7 ? iso.slice(0, 7) : '';
}

export function formatDateBRSafe(raw?: string | null): string {
  const iso = extractLocalIsoDate(raw);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatShortDatePtBr(raw?: string | null, now = new Date()): string {
  const iso = extractLocalIsoDate(raw);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const todayIso = toLocalIsoDate(now);
  if (iso === todayIso) return 'Hoje';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (iso === toLocalIsoDate(yesterday)) return 'Ontem';
  const [y, m, d] = iso.split('-');
  if (Number(y) === now.getFullYear()) return `${d}/${m}`;
  return `${d}/${m}/${y}`;
}

export function formatMonthKeyLabel(monthKey: string, short = false): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 1, 15, 12, 0, 0);
  return new Intl.DateTimeFormat('pt-BR', {
    month: short ? 'short' : 'long',
    year: short ? '2-digit' : 'numeric',
  }).format(d);
}

export function formatMonthYearSafe(raw?: string | null): string {
  const iso = extractLocalIsoDate(raw);
  if (!iso || iso.length < 7) return 'Fatura';
  return formatMonthKeyLabel(iso.slice(0, 7), false);
}

export function formatShortAccountName(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return trimmed.split(/\s+/).slice(0, 2).join(' ');
}

const PLUGGY_CATEGORY_PT_MAP: Array<[RegExp, string]> = [
  [/same\s*person|internal\s*transfer|mesma\s*titularidade/i, 'Entre minhas contas'],
  [/credit\s*card\s*payment|pagamento\s*de\s*fatura/i, 'Pagamento de fatura'],
  [/transfer|pix|ted|doc/i, 'Transferências'],
  [/grocer|supermarket|supermercado/i, 'Supermercado'],
  [/food\s*delivery|delivery/i, 'Delivery'],
  [/eating\s*out|restaurant|fast\s*food|cafe|bar\b/i, 'Restaurantes'],
  [/food|alimenta/i, 'Alimentação'],
  [/electronic|eletr[ôo]nic/i, 'Eletrônicos'],
  [/digital\s*service|software|subscription|streaming|assinatura/i, 'Assinaturas'],
  [/telecommunication|internet|phone|celular/i, 'Internet & Telefonia'],
  [/rent|aluguel|housing|moradia/i, 'Moradia'],
  [/houseware|home|furniture|casa|utilit|water|electricity|energy|gas/i, 'Casa & Utilidades'],
  [/accomm?odation|hotel|travel|flight|airline|viagem/i, 'Viagem & Hospedagem'],
  [/pharmacy|drugstore|farm[aá]cia/i, 'Farmácia'],
  [/health|medical|hospital|dental|sa[úu]de/i, 'Saúde'],
  [/taxi|ride|transport|fuel|parking|uber|99|posto|combust/i, 'Transporte'],
  [/education|school|university|book|educa/i, 'Educação'],
  [/entertainment|leisure|cinema|gaming|music|lazer/i, 'Lazer'],
  [/clothing|apparel|fashion|vestu[aá]rio/i, 'Vestuário'],
  [/beauty|personal\s*care|perfum|beleza/i, 'Cuidados Pessoais'],
  [/pet|veterinar/i, 'Pet'],
  [/tax|imposto|fee|tarifa/i, 'Impostos & Tarifas'],
  [/service|servi[çc]o/i, 'Serviços'],
  [/shopping|retail|varejo|compras/i, 'Compras'],
  [/proceeds|interest|dividend|yield|rendimento|investment\s*income/i, 'Rendimentos'],
  [/investment|investimento/i, 'Investimentos'],
  [/salary|payroll|sal[aá]rio|income/i, 'Salário / Renda'],
];

export function translatePluggyCategory(raw?: string | null): string {
  const clean = (raw || '').trim();
  if (!clean) return 'Outros';
  for (const [pattern, label] of PLUGGY_CATEGORY_PT_MAP) {
    if (pattern.test(clean)) return label;
  }
  return clean;
}

export function isPixTransaction(tx: PluggyTransaction): boolean {
  const text = `${tx.description ?? ''} ${tx.descriptionRaw ?? ''} ${tx.category ?? ''}`.toLowerCase();
  return /\bpix\b/.test(text);
}

export function isYieldTransaction(tx: PluggyTransaction): boolean {
  if (tx.type !== 'CREDIT') return false;
  const cat = (tx.category || '').toLowerCase();
  const desc = `${tx.description ?? ''} ${tx.descriptionRaw ?? ''}`.toLowerCase();
  return (
    /\b(rendimento|rendimentos|juros|dividendo|dividendos|jcp|provento|proventos|remuneracao|remuneração|cashback)\b/.test(
      `${cat} ${desc}`
    ) ||
    /\b(interest|dividend|yield|investment income|proceeds|savings)\b/.test(cat) ||
    (/\b(cdi|poupanca|poupança|lci|lca|cdb|tesouro)\b/.test(desc) &&
      !/\b(resgate|transfer|pix|aplicacao|aplicação)\b/.test(desc))
  );
}

export function isTransferTransaction(tx: PluggyTransaction, isInternal: boolean): boolean {
  if (isInternal) return true;
  const text = `${tx.description ?? ''} ${tx.descriptionRaw ?? ''} ${tx.category ?? ''}`.toLowerCase();
  return /\b(pix|ted|doc|transferencia|transferência|transfer|envio|recebimento)\b/.test(text);
}

export function detectInternalTransferIds(transactions: PluggyTransaction[]): Set<string> {
  const internalIds = new Set<string>();

  const normalizePersonName = (raw?: string | null) =>
    (raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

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

  const creditsByCents = new Map<number, PluggyTransaction[]>();
  for (const tx of transactions) {
    if (tx.type !== 'CREDIT' || internalIds.has(tx.id) || isYieldTransaction(tx)) continue;
    const cents = Math.round(Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0) * 100);
    if (cents <= 0) continue;
    const list = creditsByCents.get(cents) ?? [];
    list.push(tx);
    creditsByCents.set(cents, list);
  }

  const MAX_DIFF_MS = 72 * 60 * 60 * 1000;
  for (const debit of transactions) {
    if (debit.type !== 'DEBIT' || internalIds.has(debit.id)) continue;
    const cents = Math.round(Math.abs(debit.amountInAccountCurrency ?? debit.amount ?? 0) * 100);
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

function findCostCenterByKeywords(
  costCenters: CostCenter[],
  patterns: RegExp[],
  fallbackId: string
): string {
  for (const pat of patterns) {
    const found = costCenters.find((c) => pat.test(c.name));
    if (found) return found.id;
  }
  return fallbackId;
}

/**
 * Infers ExpenseType and CostCenter from a Pluggy transaction (bank or card) using:
 * 1) Active user Custeio templates (matchKeywords / destination)
 * 2) Pluggy category + generic merchant patterns
 * 3) Safe fallback to "Pessoal & Variados" (never blindly defaulting to "Alimentação")
 */
export function inferExpenseClassification(
  tx: Pick<PluggyTransaction, 'description' | 'descriptionRaw' | 'category'>,
  custeios: CusteioTemplate[],
  costCenters: CostCenter[]
): {
  matchedCusteio?: CusteioTemplate;
  expenseType: ExpenseType;
  costCenterId: string;
  fixedOrVariable: 'Fixed' | 'Variable';
} {
  const fallbackCc =
    costCenters.find((c) => c.id === 'cc-pessoal' || /pessoal|variad|outro/i.test(c.name))?.id ??
    costCenters[costCenters.length - 1]?.id ??
    'cc-pessoal';

  const desc = `${tx.description || ''} ${tx.descriptionRaw || ''}`.trim();
  const norm = desc
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const catNorm = (tx.category || '').toLowerCase();
  const hay = `${norm} ${catNorm}`;

  const matchedCusteio = custeios.find((c) => {
    if (c.status !== 'Ativo') return false;
    const keys = [c.destination, ...(c.matchKeywords ?? [])]
      .map((k) =>
        k
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toLowerCase()
      )
      .filter((k) => k.length >= 2);
    return keys.some((k) => norm.includes(k));
  });

  if (matchedCusteio) {
    return {
      matchedCusteio,
      expenseType: matchedCusteio.defaultExpenseType ?? 'Variados',
      costCenterId: matchedCusteio.defaultCostCenterId ?? fallbackCc,
      fixedOrVariable: matchedCusteio.recurring ? 'Fixed' : 'Variable',
    };
  }

  if (/\b(supermercado|mercado|grocer|sacolao|padaria|ifood|ifd|restaurante|lanch|acai|pizz|hamburg|food|eating out|cafe)\b/.test(hay)) {
    return {
      expenseType: 'Alimentação',
      costCenterId: findCostCenterByKeywords(costCenters, [/alimenta/i], fallbackCc),
      fixedOrVariable: 'Variable',
    };
  }
  if (/\b(uber|99app|99\b|taxi|transporte|transport|bhbus|onibus|metro|posto|gasolina|combust|estacionamento)\b/.test(hay)) {
    return {
      expenseType: 'Transporte',
      costCenterId: findCostCenterByKeywords(costCenters, [/transporte|deslocamento/i], fallbackCc),
      fixedOrVariable: 'Variable',
    };
  }
  if (/\b(drogaria|farmacia|pharmacy|araujo|pacheco|raia|drogasil)\b/.test(hay)) {
    return {
      expenseType: 'Farmácia',
      costCenterId: findCostCenterByKeywords(costCenters, [/sa[úu]de|farm/i], fallbackCc),
      fixedOrVariable: 'Variable',
    };
  }
  if (/\b(clinica|hospital|medic|psicolog|psiquiatr|terapia|dentist|odonto|health|exame|academia|totalpass|gympass)\b/.test(hay)) {
    return {
      expenseType: 'Saúde',
      costCenterId: findCostCenterByKeywords(costCenters, [/sa[úu]de/i], fallbackCc),
      fixedOrVariable: 'Variable',
    };
  }
  if (/\b(spotify|netflix|amazon prime|prime video|hbo|max\b|disney|youtube|google one|icloud|meli\+|assinatura|subscription|streaming)\b/.test(hay)) {
    return {
      expenseType: 'Assinatura',
      costCenterId: findCostCenterByKeywords(costCenters, [/assinatura/i], fallbackCc),
      fixedOrVariable: 'Fixed',
    };
  }
  if (/\b(energia|eletric|agua|saneamento|internet|fibra|claro|vivo|tim|oi\b|aluguel|rent|condominio|gas\b|houseware|casa|moveis|eletro)\b/.test(hay)) {
    return {
      expenseType: 'Utilidades',
      costCenterId: findCostCenterByKeywords(costCenters, [/casa|utilidad|essencia/i], fallbackCc),
      fixedOrVariable: 'Fixed',
    };
  }
  if (/\b(educa|curso|faculdade|universidade|escola|livraria|gran\b|udemy|alura)\b/.test(hay)) {
    return {
      expenseType: 'Educação',
      costCenterId: findCostCenterByKeywords(costCenters, [/educa/i], fallbackCc),
      fixedOrVariable: 'Variable',
    };
  }
  if (/\b(cinema|teatro|show|steam|ingresso|lazer|entertainment|bar\b|cervej)\b/.test(hay)) {
    return {
      expenseType: 'Lazer',
      costCenterId: findCostCenterByKeywords(costCenters, [/lazer/i], fallbackCc),
      fixedOrVariable: 'Variable',
    };
  }
  if (/\b(imposto|ipva|iptu|darf|taxa|tax|inss|gps)\b/.test(hay)) {
    return {
      expenseType: 'Imposto',
      costCenterId: findCostCenterByKeywords(costCenters, [/imposto|previd|casa/i], fallbackCc),
      fixedOrVariable: 'Fixed',
    };
  }
  if (/\b(hotel|airbnb|passagem|viagem|accomm?odation|travel|airline)\b/.test(hay)) {
    return {
      expenseType: 'Viagem',
      costCenterId: findCostCenterByKeywords(costCenters, [/lazer|viagem/i], fallbackCc),
      fixedOrVariable: 'Variable',
    };
  }
  if (/\b(pet|vet|racao)\b/.test(hay)) {
    return {
      expenseType: 'Pet',
      costCenterId: findCostCenterByKeywords(costCenters, [/pet|pessoal/i], fallbackCc),
      fixedOrVariable: 'Variable',
    };
  }
  if (/\b(roupa|calcado|vestuario|shein|renner|riachuelo|zara|clothing)\b/.test(hay)) {
    return {
      expenseType: 'Vestuário',
      costCenterId: findCostCenterByKeywords(costCenters, [/pessoal|vestu/i], fallbackCc),
      fixedOrVariable: 'Variable',
    };
  }

  return {
    expenseType: 'Variados',
    costCenterId: fallbackCc,
    fixedOrVariable: 'Variable',
  };
}

export interface EnhancedCardBill {
  id: string;
  isVirtualOpen: boolean;
  isVirtualFuture?: boolean;
  label: string;
  dueDate: string | null;
  totalAmount: number;
  currencyCode: string;
  stateLabel: 'Em aberto' | 'Paga' | 'Fechada' | 'Vencida' | 'Futura';
  tone: 'open' | 'paid' | 'closed' | 'overdue' | 'future';
  pendingCount: number;
  transactionCount: number;
  rawBill?: PluggyBill;
}

export interface CardBillsModel {
  bills: EnhancedCardBill[];
  /** Current open cycle amount (this month, excluding future-dated 2027+ installments) */
  currentOpenAmount: number;
  /** Full card balance reported by bank (includes future installments / committed credit limit) */
  totalCommittedBalance: number;
  unbilledTransactions: PluggyTransaction[];
  futureTransactions: PluggyTransaction[];
}

function isCardBillPayment(tx: PluggyTransaction): boolean {
  return /pagamento\s+recebido|pagamento\s+de\s+fatura|fatura\s+paga/i.test(
    tx.description || ''
  );
}

function isCardPaymentOrRefund(tx: PluggyTransaction): boolean {
  return tx.type === 'CREDIT' || tx.amount < 0 || isCardBillPayment(tx);
}

/**
 * Builds a reliable credit card bills model that ALWAYS surfaces today's/unbilled purchases
 * while isolating future-dated projected installments (e.g. 2027) into a separate Future view.
 */
export function buildCardBillsModel(
  card: PluggyAccount,
  rawBills: PluggyBill[],
  allCardTransactions: PluggyTransaction[],
  now = new Date()
): CardBillsModel {
  const todayIso = toLocalIsoDate(now);
  const currency = card.currencyCode || 'BRL';

  const cardTxs = allCardTransactions
    .filter((t) => t.accountId === card.id)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // Split unbilled/PENDING charges into current-cycle (<= today) vs future installments (> today)
  const rawUnbilled = cardTxs.filter(
    (t) => !t.creditCardMetadata?.billId || t.status === 'PENDING'
  );
  const futureTransactions = rawUnbilled
    .filter((t) => extractLocalIsoDate(t.date) > todayIso)
    .sort((a, b) => extractLocalIsoDate(a.date).localeCompare(extractLocalIsoDate(b.date)));

  const unbilledTransactions = rawUnbilled.filter(
    (t) => extractLocalIsoDate(t.date) <= todayIso
  );

  const sortedRawBills = [...rawBills].sort(
    (a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime()
  );

  const mappedRealBills: EnhancedCardBill[] = sortedRawBills.map((bill) => {
    const dueIso = extractLocalIsoDate(bill.dueDate);
    const txsForBill = cardTxs.filter((t) => t.creditCardMetadata?.billId === bill.id);
    const paidSum = txsForBill.reduce(
      (sum, t) =>
        isCardPaymentOrRefund(t)
          ? sum + Math.abs(t.amountInAccountCurrency ?? t.amount ?? 0)
          : sum,
      0
    );
    const isPaidByTx =
      txsForBill.length > 0 && bill.totalAmount > 0 && paidSum >= bill.totalAmount - 0.05;

    const rawState = (bill.state || '').toUpperCase();
    const isPastDue = Boolean(dueIso && dueIso < todayIso);

    let stateLabel: EnhancedCardBill['stateLabel'] = 'Fechada';
    let tone: EnhancedCardBill['tone'] = 'closed';

    if (rawState === 'PAID' || isPaidByTx) {
      stateLabel = 'Paga';
      tone = 'paid';
    } else if (rawState === 'OVERDUE') {
      stateLabel = 'Vencida';
      tone = 'overdue';
    } else if (rawState === 'FUTURE') {
      stateLabel = 'Futura';
      tone = 'future';
    } else if (rawState === 'OPEN' && !isPastDue) {
      stateLabel = 'Em aberto';
      tone = 'open';
    } else if (isPastDue) {
      stateLabel = bill.totalAmount === 0 ? 'Paga' : 'Fechada';
      tone = bill.totalAmount === 0 ? 'paid' : 'closed';
    } else {
      stateLabel = 'Em aberto';
      tone = 'open';
    }

    return {
      id: bill.id,
      isVirtualOpen: false,
      label: formatMonthYearSafe(bill.dueDate),
      dueDate: dueIso || null,
      totalAmount: bill.totalAmount || 0,
      currencyCode: bill.totalAmountCurrencyCode || currency,
      stateLabel,
      tone,
      pendingCount: txsForBill.filter((t) => t.status === 'PENDING').length,
      transactionCount: txsForBill.length,
      rawBill: bill,
    };
  });

  const existingOpenRealBill = mappedRealBills.find((b) => b.tone === 'open');

  // Exclude bill-payment credits (from paying the previous closed bill) when summing current-cycle spending
  const currentUnbilledSpending = unbilledTransactions.reduce((sum, t) => {
    if (isCardBillPayment(t)) return sum;
    const val = Math.abs(t.amountInAccountCurrency ?? t.amount ?? 0);
    return isCardPaymentOrRefund(t) ? sum - val : sum + val;
  }, 0);

  const futureInstallmentsTotal = futureTransactions.reduce((sum, t) => {
    if (isCardPaymentOrRefund(t)) return sum;
    return sum + Math.abs(t.amountInAccountCurrency ?? t.amount ?? 0);
  }, 0);

  const liveBalance = Math.max(0, Number(card.balance) || 0);
  const unbilledPositive = Math.max(0, currentUnbilledSpending);

  const needsVirtualOpenBill =
    !existingOpenRealBill &&
    (unbilledTransactions.length > 0 || sortedRawBills.length === 0 || liveBalance > 0);

  const bills: EnhancedCardBill[] = [];
  let currentOpenAmount = 0;

  if (needsVirtualOpenBill) {
    // If we have actual current-cycle unbilled transactions, use their sum (not future 2027 installments!)
    const estimatedOpenFromBalance = Math.max(0, liveBalance - futureInstallmentsTotal);
    const virtualTotal =
      unbilledPositive > 0
        ? unbilledPositive
        : estimatedOpenFromBalance > 0
          ? estimatedOpenFromBalance
          : liveBalance;

    bills.push({
      id: UNBILLED_BILL_ID,
      isVirtualOpen: true,
      label: 'Fatura atual',
      dueDate: null,
      totalAmount: virtualTotal,
      currencyCode: currency,
      stateLabel: 'Em aberto',
      tone: 'open',
      pendingCount: unbilledTransactions.filter((t) => t.status === 'PENDING').length,
      transactionCount: unbilledTransactions.length,
    });
    currentOpenAmount = virtualTotal;
  } else if (existingOpenRealBill) {
    currentOpenAmount = existingOpenRealBill.totalAmount || unbilledPositive;
  } else {
    currentOpenAmount = Math.max(0, liveBalance - futureInstallmentsTotal);
  }

  if (futureTransactions.length > 0) {
    bills.push({
      id: FUTURE_BILL_ID,
      isVirtualOpen: false,
      isVirtualFuture: true,
      label: 'Parcelas futuras',
      dueDate: null,
      totalAmount: futureInstallmentsTotal,
      currencyCode: currency,
      stateLabel: 'Futura',
      tone: 'future',
      pendingCount: futureTransactions.length,
      transactionCount: futureTransactions.length,
    });
  }

  bills.push(...mappedRealBills);

  return {
    bills,
    currentOpenAmount,
    totalCommittedBalance: liveBalance,
    unbilledTransactions,
    futureTransactions,
  };
}

export interface UnifiedMovement {
  id: string;
  source: 'bank' | 'credit';
  accountId: string;
  accountLabel: string;
  description: string;
  categoryPtBr: string;
  isoDate: string;
  rawDate: string;
  amount: number;
  direction: 'in' | 'out';
  currencyCode: string;
  isPending: boolean;
  isUnbilled: boolean;
  isToday: boolean;
  isFuture: boolean;
  isInternalTransfer: boolean;
  isYield: boolean;
  isPix: boolean;
  isIgnored: boolean;
  installmentLabel: string | null;
  rawTx: PluggyTransaction;
}

export function buildUnifiedMovements(opts: {
  bankTransactions: PluggyTransaction[];
  creditTransactions: PluggyTransaction[];
  accounts: PluggyAccount[];
  accountLabelById: Map<string, string>;
  internalTransferIds: Set<string>;
  ignoredTxSet: Set<string>;
  now?: Date;
}): UnifiedMovement[] {
  const now = opts.now ?? new Date();
  const todayIso = toLocalIsoDate(now);
  const out: UnifiedMovement[] = [];

  const seen = new Set<string>();

  for (const tx of opts.bankTransactions) {
    if (!tx.id || seen.has(`bank:${tx.id}`)) continue;
    seen.add(`bank:${tx.id}`);
    const isoDate = extractLocalIsoDate(tx.date);
    const absAmount = Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0);
    const isYield = isYieldTransaction(tx);
    const isInternal = opts.internalTransferIds.has(tx.id);
    out.push({
      id: tx.id,
      source: 'bank',
      accountId: tx.accountId,
      accountLabel: opts.accountLabelById.get(tx.accountId) || 'Conta',
      description: (tx.description || tx.descriptionRaw || 'Lançamento').trim(),
      categoryPtBr: isYield
        ? 'Rendimentos'
        : isInternal
          ? 'Entre minhas contas'
          : translatePluggyCategory(tx.category),
      isoDate,
      rawDate: tx.date,
      amount: absAmount,
      direction: tx.type === 'CREDIT' ? 'in' : 'out',
      currencyCode: tx.currencyCode || 'BRL',
      isPending: tx.status === 'PENDING',
      isUnbilled: false,
      isToday: isoDate === todayIso,
      isFuture: isoDate > todayIso,
      isInternalTransfer: isInternal,
      isYield,
      isPix: isPixTransaction(tx),
      isIgnored: opts.ignoredTxSet.has(tx.id),
      installmentLabel: null,
      rawTx: tx,
    });
  }

  for (const tx of opts.creditTransactions) {
    if (!tx.id || seen.has(`credit:${tx.id}`)) continue;
    seen.add(`credit:${tx.id}`);
    const isoDate = extractLocalIsoDate(tx.date);
    const absAmount = Math.abs(tx.amountInAccountCurrency ?? tx.amount ?? 0);
    const isRefund = isCardPaymentOrRefund(tx);
    const inst = tx.creditCardMetadata;
    const installmentLabel =
      inst?.installmentNumber && inst?.totalInstallments
        ? `${inst.installmentNumber}/${inst.totalInstallments}`
        : null;

    out.push({
      id: tx.id,
      source: 'credit',
      accountId: tx.accountId,
      accountLabel: opts.accountLabelById.get(tx.accountId) || 'Cartão',
      description: (tx.description || tx.descriptionRaw || 'Compra no cartão').trim(),
      categoryPtBr: translatePluggyCategory(tx.category),
      isoDate,
      rawDate: tx.date,
      amount: absAmount,
      direction: isRefund ? 'in' : 'out',
      currencyCode: tx.currencyCode || 'BRL',
      isPending: tx.status === 'PENDING',
      isUnbilled: !tx.creditCardMetadata?.billId,
      isToday: isoDate === todayIso,
      isFuture: isoDate > todayIso,
      isInternalTransfer: false,
      isYield: false,
      isPix: false,
      isIgnored: opts.ignoredTxSet.has(tx.id),
      installmentLabel,
      rawTx: tx,
    });
  }

  out.sort((a, b) => {
    if (a.isoDate !== b.isoDate) return b.isoDate.localeCompare(a.isoDate);
    return new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime();
  });

  return out;
}

export interface MonthlyCusteioCheckItem {
  custeio: CusteioTemplate;
  status: 'paid' | 'detected' | 'pending';
  paidAmount: number;
  plannedAmount: number;
  matchedExpense?: ExpenseEntry;
  detectedMovement?: UnifiedMovement;
}

export interface MonthlyCusteioSummary {
  items: MonthlyCusteioCheckItem[];
  totalPlanned: number;
  totalPaid: number;
  totalPending: number;
  paidCount: number;
  detectedCount: number;
  pendingCount: number;
}

export function evaluateMonthlyCusteios(opts: {
  custeios: CusteioTemplate[];
  expenses: ExpenseEntry[];
  movements: UnifiedMovement[];
  monthKey: string;
}): MonthlyCusteioSummary {
  const active = opts.custeios.filter((c) => c.status === 'Ativo');
  const monthExpenses = opts.expenses.filter(
    (e) => extractLocalIsoDate(e.date).slice(0, 7) === opts.monthKey
  );
  const monthOutMovements = opts.movements.filter(
    (m) =>
      m.direction === 'out' &&
      !m.isIgnored &&
      !m.isInternalTransfer &&
      m.isoDate.slice(0, 7) === opts.monthKey
  );

  const normalize = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const items: MonthlyCusteioCheckItem[] = active.map((custeio) => {
    const keys = [custeio.destination, ...(custeio.matchKeywords ?? [])]
      .map(normalize)
      .filter((k) => k.length >= 2);

    const matchedExpense = monthExpenses.find(
      (e) =>
        e.custeioId === custeio.id ||
        keys.some((k) => normalize(e.description).includes(k))
    );

    if (matchedExpense && matchedExpense.situation === 'Quitado') {
      return {
        custeio,
        status: 'paid',
        paidAmount: matchedExpense.amount,
        plannedAmount: custeio.referenceAmount || matchedExpense.amount,
        matchedExpense,
      };
    }

    const detectedMovement = monthOutMovements.find((m) =>
      keys.some((k) => normalize(m.description).includes(k))
    );

    if (detectedMovement) {
      return {
        custeio,
        status: 'detected',
        paidAmount: detectedMovement.amount,
        plannedAmount: custeio.referenceAmount || detectedMovement.amount,
        matchedExpense,
        detectedMovement,
      };
    }

    return {
      custeio,
      status: 'pending',
      paidAmount: 0,
      plannedAmount: custeio.referenceAmount || 0,
      matchedExpense,
    };
  });

  let totalPlanned = 0;
  let totalPaid = 0;
  let totalPending = 0;
  let paidCount = 0;
  let detectedCount = 0;
  let pendingCount = 0;

  for (const item of items) {
    totalPlanned += item.plannedAmount;
    if (item.status === 'paid') {
      totalPaid += item.paidAmount;
      paidCount += 1;
    } else if (item.status === 'detected') {
      totalPaid += item.paidAmount;
      detectedCount += 1;
    } else {
      totalPending += item.plannedAmount;
      pendingCount += 1;
    }
  }

  return {
    items,
    totalPlanned,
    totalPaid,
    totalPending,
    paidCount,
    detectedCount,
    pendingCount,
  };
}

export function getAvailablePlanningYears(
  ledger: FinanceLedgerState,
  currentPlanningYear: number
): number[] {
  const years = new Set<number>([
    currentPlanningYear - 1,
    currentPlanningYear,
    currentPlanningYear + 1,
  ]);
  for (const inc of ledger.incomes) {
    if (inc.planningYear) years.add(inc.planningYear);
  }
  for (const exp of ledger.expenses) {
    const y = Number(extractLocalIsoDate(exp.date).slice(0, 4));
    if (y >= 2020 && y <= 2100) years.add(y);
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Picks the most useful default planning year: prefers currentPlanningYear if it has
 * any data, otherwise falls back to the latest year that actually contains entries
 * (fixes the Dec 22–31 boundary where the new planning year starts empty).
 */
export function pickDefaultPlanningYear(
  ledger: FinanceLedgerState,
  currentPlanningYear: number
): number {
  const hasCurrent =
    ledger.incomes.some((i) => i.planningYear === currentPlanningYear) ||
    ledger.expenses.some((e) => Number(extractLocalIsoDate(e.date).slice(0, 4)) === currentPlanningYear);
  if (hasCurrent) return currentPlanningYear;

  const yearsWithData = new Set<number>();
  for (const i of ledger.incomes) if (i.planningYear) yearsWithData.add(i.planningYear);
  for (const e of ledger.expenses) {
    const y = Number(extractLocalIsoDate(e.date).slice(0, 4));
    if (y >= 2020) yearsWithData.add(y);
  }
  if (yearsWithData.size === 0) return currentPlanningYear;
  return Math.max(...Array.from(yearsWithData));
}

export type InvestmentGroupKey =
  | 'FIXED_INCOME'
  | 'COFRINHO'
  | 'FUNDS_TREASURY'
  | 'VARIABLE_INCOME'
  | 'CRYPTO';

export const INVESTMENT_GROUPS: Array<{ key: InvestmentGroupKey; label: string }> = [
  { key: 'FIXED_INCOME', label: 'Renda Fixa' },
  { key: 'COFRINHO', label: 'Cofrinhos' },
  { key: 'FUNDS_TREASURY', label: 'Fundos e Tesouro Direto' },
  { key: 'VARIABLE_INCOME', label: 'Renda Variável' },
  { key: 'CRYPTO', label: 'Cripto' },
];

export function getInvestmentGroup(
  inv: Pick<PluggyInvestment, 'type' | 'subtype' | 'name' | 'code'>
): InvestmentGroupKey {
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

export function getInvestmentTypeLabel(type: string): string {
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

export function mergeInvestmentsWithCofrinhos(
  investments: PluggyInvestment[],
  bankAccounts: PluggyAccount[]
): PluggyInvestment[] {
  const cofrinhos: PluggyInvestment[] = [];
  for (const acc of bankAccounts) {
    const reserved = acc.bankData?.reservedBalances ?? [];
    reserved.forEach((rb, idx) => {
      const availableList = Array.isArray(rb.availableAmounts) ? rb.availableAmounts : [];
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
        institution: { name: shortAccName },
      });
    });
  }
  return [...investments, ...cofrinhos].sort((a, b) => (b.balance || 0) - (a.balance || 0));
}
