import { useMemo, useState } from 'react';
import { Button, Card, Chip } from '@heroui/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  CreditCard,
  Landmark,
  Plus,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { formatBRL, type PluggyAccount } from '../../lib/pluggy';
import type { FinanceLedgerState } from '../../lib/financeLedger';
import {
  formatMonthKeyLabel,
  formatShortDatePtBr,
  type CardBillsModel,
  type MonthlyCusteioSummary,
  type UnifiedMovement,
} from '../../domain/finance/financeAnalytics';
import { cn } from '../../lib/utils';

type RecentFilter = 'all' | 'today' | 'credit' | 'bank';

interface FinanceOverviewViewProps {
  monthKey: string;
  bankAccounts: PluggyAccount[];
  creditAccounts: PluggyAccount[];
  accountLabelById: Map<string, string>;
  cardModelsByAccountId: Record<string, CardBillsModel>;
  unifiedMovements: UnifiedMovement[];
  importedTxIds: Set<string>;
  custeioSummary: MonthlyCusteioSummary;
  ledger?: FinanceLedgerState;
  totalBankBalance: number;
  totalOpenCards: number;
  totalInvestments: number;
  monthBankInflow: number;
  monthBankOutflow: number;
  monthLedgerInflow: number;
  monthLedgerOutflow: number;
  loading: boolean;
  onQuickRecordMovement: (movement: UnifiedMovement) => void;
  onOpenMovements: (focus: 'bank' | 'cards') => void;
  onOpenPlanning: (subTab: 'summary' | 'income' | 'expenses' | 'custeios' | 'cost-centers' | 'pluggy') => void;
  onOpenInvestments: () => void;
}

export function FinanceOverviewView({
  monthKey,
  bankAccounts,
  creditAccounts,
  accountLabelById,
  cardModelsByAccountId,
  unifiedMovements,
  importedTxIds,
  custeioSummary,
  ledger,
  totalBankBalance,
  totalOpenCards,
  totalInvestments,
  monthBankInflow,
  monthBankOutflow,
  monthLedgerInflow,
  monthLedgerOutflow,
  loading,
  onQuickRecordMovement,
  onOpenMovements,
  onOpenPlanning,
  onOpenInvestments,
}: FinanceOverviewViewProps) {
  const [recentFilter, setRecentFilter] = useState<RecentFilter>('all');
  const [hideSmallYields, setHideSmallYields] = useState(true);

  const monthLabel = useMemo(() => formatMonthKeyLabel(monthKey, false), [monthKey]);
  const hasLedgerMonthData = monthLedgerInflow > 0 || monthLedgerOutflow > 0;

  // Monthly financial north: what's available now vs. open commitments
  const commitmentsRemaining = totalOpenCards + custeioSummary.totalPending;
  const liquidAfterCommitments = totalBankBalance - commitmentsRemaining;
  const monthNetCashflow = (hasLedgerMonthData ? monthLedgerInflow : monthBankInflow) -
    (hasLedgerMonthData ? monthLedgerOutflow : monthBankOutflow);

  const recentMovements = useMemo(() => {
    return unifiedMovements
      .filter((m) => {
        if (m.isIgnored || m.isFuture) return false;
        if (hideSmallYields && m.isYield && m.amount < 1) return false;
        if (m.isInternalTransfer && recentFilter !== 'bank') return false;
        if (recentFilter === 'today') return m.isToday;
        if (recentFilter === 'credit') return m.source === 'credit';
        if (recentFilter === 'bank') return m.source === 'bank';
        return true;
      })
      .slice(0, 18);
  }, [unifiedMovements, recentFilter, hideSmallYields]);

  const todayCount = useMemo(
    () =>
      unifiedMovements.filter(
        (m) =>
          !m.isIgnored &&
          !m.isFuture &&
          !m.isInternalTransfer &&
          !(m.isYield && m.amount < 1) &&
          m.isToday
      ).length,
    [unifiedMovements]
  );

  const todaySpent = useMemo(
    () =>
      unifiedMovements
        .filter(
          (m) =>
            !m.isIgnored &&
            !m.isFuture &&
            !m.isInternalTransfer &&
            m.direction === 'out' &&
            m.isToday
        )
        .reduce((sum, m) => sum + m.amount, 0),
    [unifiedMovements]
  );

  const unimportedRecentCount = useMemo(
    () =>
      recentMovements.filter(
        (m) => !importedTxIds.has(m.id) && !m.isInternalTransfer && !m.isYield
      ).length,
    [recentMovements, importedTxIds]
  );

  return (
    <div className="space-y-4">
      {/* 1. Primary 4 KPI cards (flat surface, zero nested borders) */}
      <section
        aria-label="Indicadores principais"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 md:gap-4"
      >
        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="font-medium">Saldo em Conta</span>
            <Landmark size={15} aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {formatBRL(totalBankBalance)}
          </p>
          <p className="mt-1 text-xs text-muted">
            {bankAccounts.length} conta(s) conectada(s)
          </p>
        </Card>

        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="font-medium">Cartões em Aberto</span>
            <CreditCard size={15} aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {formatBRL(totalOpenCards)}
          </p>
          <p className="mt-1 text-xs text-muted">
            {creditAccounts.length} cartão(ões) · inclui compras sem fechamento
          </p>
        </Card>

        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="font-medium">Fluxo ({monthLabel})</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </div>
          <p
            className={cn(
              'mt-2 text-2xl font-bold tracking-tight tabular-nums',
              monthNetCashflow >= 0 ? 'text-success' : 'text-danger'
            )}
          >
            {monthNetCashflow >= 0 ? '+' : ''}
            {formatBRL(monthNetCashflow)}
          </p>
          <p className="mt-1 text-xs text-muted tabular-nums">
            +{formatBRL(hasLedgerMonthData ? monthLedgerInflow : monthBankInflow)} · -
            {formatBRL(hasLedgerMonthData ? monthLedgerOutflow : monthBankOutflow)}
            {hasLedgerMonthData ? ' (Planejado)' : ' (Extrato)'}
          </p>
        </Card>

        <Card className="rounded-xl bg-surface p-4 md:p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="font-medium">Investimentos & Reservas</span>
            <TrendingUp size={15} aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={onOpenInvestments}
            className="mt-2 block text-left text-2xl font-bold tracking-tight text-success tabular-nums hover:underline"
          >
            {formatBRL(totalInvestments)}
          </button>
          <p className="mt-1 text-xs text-muted">Patrimônio + cofrinhos</p>
        </Card>
      </section>

      {/* 2. Single accent surface: "Norte do Mês" */}
      <section aria-label="Norte financeiro do mês">
        <div className="rounded-xl bg-accent/10 p-4 md:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Compass size={16} className="text-accent" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-foreground">
                  Norte de {monthLabel}
                </h2>
              </div>
              <p className="text-xs text-muted">
                Resumo direto: o que está em conta frente às faturas atuais e gastos fixos que ainda faltam pagar.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onPress={() => onOpenMovements('cards')}
                className="min-h-[38px] rounded-lg text-xs font-medium"
              >
                <CreditCard size={14} /> Ver cartões
              </Button>
              {ledger && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onPress={() => onOpenPlanning('expenses')}
                  className="min-h-[38px] rounded-lg text-xs font-semibold"
                >
                  <Plus size={14} /> Lançar gasto
                </Button>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-surface/80 p-3">
              <span className="text-xs text-muted">Gasto hoje (conta + cartão)</span>
              <p className="mt-1 text-base font-bold text-foreground tabular-nums">
                {formatBRL(todaySpent)}
              </p>
              <span className="text-xs text-muted">
                {todayCount === 0
                  ? 'Nenhuma compra registrada hoje'
                  : `${todayCount} movimentação(ões) hoje`}
              </span>
            </div>

            <div className="rounded-lg bg-surface/80 p-3">
              <span className="text-xs text-muted">Compromissos em aberto</span>
              <p className="mt-1 text-base font-bold text-foreground tabular-nums">
                {formatBRL(commitmentsRemaining)}
              </p>
              <span className="text-xs text-muted">
                Cartões ({formatBRL(totalOpenCards)}) + Fixos pendentes ({formatBRL(custeioSummary.totalPending)})
              </span>
            </div>

            <div className="rounded-lg bg-surface/80 p-3">
              <span className="text-xs text-muted">Saldo livre em conta após compromissos</span>
              <p
                className={cn(
                  'mt-1 text-base font-bold tabular-nums',
                  liquidAfterCommitments >= 0 ? 'text-success' : 'text-danger'
                )}
              >
                {liquidAfterCommitments >= 0 ? '+' : ''}
                {formatBRL(liquidAfterCommitments)}
              </p>
              <span className="text-xs text-muted">
                {liquidAfterCommitments < 0
                  ? 'Precisa cobrir com próximas entradas ou reserva'
                  : 'Saldo em conta cobre compromissos atuais'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Main 2-column grid: Today & Recent Purchases (left) + Monthly Custeios Checklist & Cards snapshot (right) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Compras de Hoje & Recentes (Bank + Credit Card unified) */}
        <Card className="rounded-xl bg-surface p-4 md:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Compras de Hoje e Recentes
              </h2>
              <p className="text-xs text-muted">
                Conta e cartões unificados — inclui compras pendentes assim que o Pluggy atualiza
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unimportedRecentCount > 0 && ledger && (
                <Chip size="sm" variant="soft" className="rounded-full text-xs">
                  {unimportedRecentCount} por classificar
                </Chip>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onPress={() => onOpenMovements('bank')}
                className="min-h-[36px] rounded-lg text-xs"
              >
                Ver tudo
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Filtrar compras recentes"
              className="inline-flex flex-wrap gap-1 rounded-lg bg-surface-secondary p-1"
            >
              {(
                [
                  ['all', 'Tudo'],
                  ['today', `Hoje (${todayCount})`],
                  ['credit', 'Cartões'],
                  ['bank', 'Conta'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={recentFilter === id}
                  onClick={() => setRecentFilter(id)}
                  className={cn(
                    'min-h-[34px] rounded-md px-2.5 text-xs font-medium transition-colors',
                    recentFilter === id
                      ? 'bg-surface text-foreground shadow-xs'
                      : 'text-muted hover:text-foreground'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <label
              htmlFor="finance-hide-small-yields"
              className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted select-none"
            >
              <input
                id="finance-hide-small-yields"
                name="hideSmallYields"
                type="checkbox"
                checked={hideSmallYields}
                onChange={(e) => setHideSmallYields(e.target.checked)}
              />
              <span>Ocultar rendimentos &lt; R$ 1</span>
            </label>
          </div>

          <div className="mt-3">
            {loading && recentMovements.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">
                Carregando compras recentes dos bancos…
              </p>
            ) : recentMovements.length === 0 ? (
              <div className="rounded-xl bg-surface-secondary p-4 text-center">
                <p className="text-xs font-medium text-foreground">
                  {recentFilter === 'today'
                    ? 'Nenhuma compra de hoje retornada pelo Open Finance ainda.'
                    : 'Nenhuma movimentação encontrada neste filtro.'}
                </p>
                <p className="mt-1 text-xs text-muted">
                  Clique em <strong>Atualizar bancos</strong> no topo para pedir uma nova sincronização ao Pluggy.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-separator">
                {recentMovements.map((m) => {
                  const alreadyRecorded = importedTxIds.has(m.id);
                  return (
                    <li
                      key={`${m.source}-${m.id}`}
                      className="flex min-h-[48px] items-center justify-between gap-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                            m.source === 'credit'
                              ? 'bg-surface-secondary text-foreground'
                              : m.direction === 'in'
                                ? 'bg-success/15 text-success'
                                : 'bg-danger/15 text-danger'
                          )}
                        >
                          {m.source === 'credit' ? (
                            <CreditCard size={15} />
                          ) : m.direction === 'in' ? (
                            <ArrowDownLeft size={15} />
                          ) : (
                            <ArrowUpRight size={15} />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-foreground">
                              {m.description}
                            </span>
                            {m.isPending && (
                              <Chip size="sm" variant="soft" className="h-5 rounded-full text-[11px]">
                                Pendente
                              </Chip>
                            )}
                            {!m.isPending && m.isUnbilled && (
                              <Chip size="sm" variant="soft" className="h-5 rounded-full text-[11px]">
                                Fatura aberta
                              </Chip>
                            )}
                            {m.installmentLabel && (
                              <Chip size="sm" variant="soft" className="h-5 rounded-full text-[11px]">
                                {m.installmentLabel}
                              </Chip>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-muted">
                            {formatShortDatePtBr(m.isoDate)} · {m.accountLabel} · {m.categoryPtBr}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={cn(
                            'text-xs font-semibold tabular-nums',
                            m.direction === 'in' ? 'text-success' : 'text-foreground'
                          )}
                        >
                          {m.direction === 'in' ? '+' : '-'}
                          {formatBRL(m.amount, m.currencyCode)}
                        </span>

                        {ledger && !m.isInternalTransfer && !m.isYield && (
                          alreadyRecorded ? (
                            <span
                              className="inline-flex items-center gap-1 rounded-md bg-success/15 px-2 py-1 text-[11px] font-medium text-success"
                              title="Já registrado no Planejamento"
                            >
                              <Check size={12} /> Salvo
                            </span>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onPress={() => onQuickRecordMovement(m)}
                              className="min-h-[32px] rounded-lg px-2 text-[11px] font-medium"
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

        {/* Right column: Checklist de Custeios + Resumo dos Cartões */}
        <div className="space-y-4 lg:col-span-5">
          {/* Fixos & Orçamentos do Mês */}
          <Card className="rounded-xl bg-surface p-4 md:p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Fixos e Orçamentos de {monthLabel}
                </h2>
                <p className="text-xs text-muted">
                  Seus compromissos mensais e limites recorrentes
                </p>
              </div>
              {ledger && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onPress={() => onOpenPlanning('custeios')}
                  className="min-h-[36px] rounded-lg text-xs"
                >
                  Gerenciar
                </Button>
              )}
            </div>

            {custeioSummary.items.length === 0 ? (
              <div className="mt-3 rounded-xl bg-surface-secondary p-4">
                <p className="text-xs font-medium text-foreground">
                  Nenhum gasto fixo ou orçamento cadastrado ainda.
                </p>
                <p className="mt-1 text-xs text-muted">
                  Cadastre seus compromissos mensais (ex.: internet, energia, academia, assinaturas, lazer) para o Impluvium marcar automaticamente o que já foi pago no banco e o que falta pagar.
                </p>
                {ledger && (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onPress={() => onOpenPlanning('custeios')}
                    className="mt-3 min-h-[36px] rounded-lg text-xs font-semibold"
                  >
                    <Plus size={14} /> Cadastrar fixos
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-surface-secondary p-3 text-xs">
                  <div>
                    <span className="text-muted">Previsto</span>
                    <p className="mt-0.5 font-semibold text-foreground tabular-nums">
                      {formatBRL(custeioSummary.totalPlanned)}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted">Pago / Detect.</span>
                    <p className="mt-0.5 font-semibold text-success tabular-nums">
                      {formatBRL(custeioSummary.totalPaid)}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted">Falta pagar</span>
                    <p className="mt-0.5 font-semibold text-danger tabular-nums">
                      {formatBRL(custeioSummary.totalPending)}
                    </p>
                  </div>
                </div>

                <ul className="mt-3 divide-y divide-separator">
                  {custeioSummary.items.map((item) => (
                    <li
                      key={item.custeio.id}
                      className="flex min-h-[42px] items-center justify-between gap-2 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {item.status === 'paid' ? (
                          <CheckCircle2 size={15} className="shrink-0 text-success" aria-hidden="true" />
                        ) : item.status === 'detected' ? (
                          <Clock size={15} className="shrink-0 text-accent" aria-hidden="true" />
                        ) : (
                          <Circle size={15} className="shrink-0 text-muted" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          <span className="block truncate font-medium text-foreground">
                            {item.custeio.destination}
                          </span>
                          <span className="text-[11px] text-muted">
                            {item.status === 'paid'
                              ? 'Quitado no Planejamento'
                              : item.status === 'detected'
                                ? 'Detectado no banco — falta confirmar'
                                : 'Pendente neste mês'}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatBRL(item.status === 'pending' ? item.plannedAmount : item.paidAmount)}
                        </span>
                        {item.status === 'detected' && item.detectedMovement && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onPress={() => onQuickRecordMovement(item.detectedMovement!)}
                            className="min-h-[30px] rounded-lg px-2 text-[11px]"
                          >
                            Confirmar
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          {/* Resumo dos Cartões Conectados */}
          {creditAccounts.length > 0 && (
            <Card className="rounded-xl bg-surface p-4 md:p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">Cartões de Crédito</h2>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onPress={() => onOpenMovements('cards')}
                  className="min-h-[36px] rounded-lg text-xs"
                >
                  Abrir faturas
                </Button>
              </div>
              <ul className="mt-2 divide-y divide-separator">
                {creditAccounts.map((card) => {
                  const model = cardModelsByAccountId[card.id];
                  const openAmt = model?.currentOpenAmount ?? 0;
                  const committedAmt = model?.totalCommittedBalance ?? Math.max(0, card.balance || 0);
                  const unbilledCount = model?.unbilledTransactions.length ?? 0;
                  const limit = card.creditData?.creditLimit ?? 0;
                  const usedPct =
                    limit > 0 ? Math.min(100, Math.round((committedAmt / limit) * 100)) : 0;
                  return (
                    <li key={card.id} className="space-y-1.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-foreground">
                            {accountLabelById.get(card.id) || card.name}
                          </span>
                          {unbilledCount > 0 && (
                            <span className="ml-2 text-[11px] text-muted">
                              {unbilledCount} compra(s) no ciclo atual
                            </span>
                          )}
                        </div>
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatBRL(openAmt, card.currencyCode)}
                        </span>
                      </div>
                      {limit > 0 && (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                            <div
                              className="h-full rounded-full bg-accent transition-all"
                              style={{ width: `${usedPct}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[11px] text-muted tabular-nums">
                            <span>
                              Limite usado: {usedPct}% ({formatBRL(committedAmt, card.currencyCode)})
                            </span>
                            <span>
                              Disponível:{' '}
                              {formatBRL(
                                card.creditData?.availableCreditLimit ??
                                  Math.max(0, limit - committedAmt),
                                card.currencyCode
                              )}
                            </span>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
