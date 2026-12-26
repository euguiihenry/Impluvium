import { useMemo, useState } from 'react';
import { Card } from '@heroui/react';
import { Search, TrendingUp } from 'lucide-react';
import { formatBRL, type PluggyInvestment } from '../../lib/pluggy';
import {
  formatDateBRSafe,
  getInvestmentGroup,
  getInvestmentTypeLabel,
  INVESTMENT_GROUPS,
  type InvestmentGroupKey,
} from '../../domain/finance/financeAnalytics';
import { cn } from '../../lib/utils';

interface FinanceInvestmentsViewProps {
  investments: PluggyInvestment[];
  totalBalance: number;
  loading: boolean;
}

export function FinanceInvestmentsView({
  investments,
  totalBalance,
  loading,
}: FinanceInvestmentsViewProps) {
  const [groupFilter, setGroupFilter] = useState<'all' | InvestmentGroupKey>('all');
  const [search, setSearch] = useState('');
  const [hideZeroBalance, setHideZeroBalance] = useState(true);

  const visibleInvestments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return investments.filter((inv) => {
      if (hideZeroBalance && (inv.balance || 0) <= 0.009) return false;
      if (groupFilter !== 'all' && getInvestmentGroup(inv) !== groupFilter) return false;
      if (q) {
        const hay = `${inv.name} ${inv.code || ''} ${inv.subtype || ''} ${inv.institution?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [investments, groupFilter, search, hideZeroBalance]);

  const counts = useMemo(() => {
    const map: Record<InvestmentGroupKey, number> = {
      FIXED_INCOME: 0,
      COFRINHO: 0,
      FUNDS_TREASURY: 0,
      VARIABLE_INCOME: 0,
      CRYPTO: 0,
    };
    for (const inv of investments) {
      if (hideZeroBalance && (inv.balance || 0) <= 0.009) continue;
      map[getInvestmentGroup(inv)] += 1;
    }
    return map;
  }, [investments, hideZeroBalance]);

  const grouped = useMemo(() => {
    return INVESTMENT_GROUPS.map((g) => {
      const items = visibleInvestments.filter((inv) => getInvestmentGroup(inv) === g.key);
      const total = items.reduce((s, inv) => s + (inv.balance || 0), 0);
      return { ...g, items, total };
    }).filter((g) => g.items.length > 0);
  }, [visibleInvestments]);

  const zeroCount = useMemo(
    () => investments.filter((inv) => (inv.balance || 0) <= 0.009).length,
    [investments]
  );

  return (
    <Card className="rounded-xl bg-surface p-4 md:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Carteira de Investimentos</h2>
          <p className="text-xs text-muted">
            Patrimônio consolidado:{' '}
            <strong className="text-success tabular-nums">{formatBRL(totalBalance)}</strong>
          </p>
        </div>
        <search className="flex flex-wrap items-center gap-3">
          {zeroCount > 0 && (
            <label
              htmlFor="finance-inv-hide-zero"
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted select-none"
            >
              <input
                id="finance-inv-hide-zero"
                name="hideZeroBalance"
                type="checkbox"
                checked={hideZeroBalance}
                onChange={(e) => setHideZeroBalance(e.target.checked)}
              />
              <span>Ocultar zerados ({zeroCount})</span>
            </label>
          )}
          <div className="relative">
            <label htmlFor="finance-inv-search" className="sr-only">
              Buscar ativo ou cofrinho
            </label>
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              id="finance-inv-search"
              name="investmentSearch"
              type="search"
              placeholder="Buscar ativo ou código…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-48 rounded-lg border border-field-border bg-field pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
        </search>
      </div>

      <div
        role="group"
        aria-label="Filtrar por classe de investimento"
        className="flex flex-wrap gap-1.5"
      >
        <button
          type="button"
          aria-pressed={groupFilter === 'all'}
          onClick={() => setGroupFilter('all')}
          className={cn(
            'min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors',
            groupFilter === 'all'
              ? 'bg-accent/15 font-semibold text-foreground'
              : 'bg-surface-secondary text-muted hover:text-foreground'
          )}
        >
          Todos ({visibleInvestments.length})
        </button>
        {INVESTMENT_GROUPS.map((g) => (
          <button
            key={g.key}
            type="button"
            aria-pressed={groupFilter === g.key}
            onClick={() => setGroupFilter(g.key)}
            className={cn(
              'min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors',
              groupFilter === g.key
                ? 'bg-accent/15 font-semibold text-foreground'
                : 'bg-surface-secondary text-muted hover:text-foreground'
            )}
          >
            {g.label} ({counts[g.key]})
          </button>
        ))}
      </div>

      {grouped.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted">
          {loading
            ? 'Carregando investimentos…'
            : 'Nenhum investimento encontrado para os filtros atuais.'}
        </p>
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => (
            <div key={group.key} className="space-y-2 rounded-xl bg-surface-secondary p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  {group.label}{' '}
                  <span className="font-normal text-muted">({group.items.length})</span>
                </span>
                <strong className="font-semibold text-foreground tabular-nums">
                  {formatBRL(group.total)}
                </strong>
              </div>
              <ul className="divide-y divide-separator rounded-lg bg-surface px-3">
                {group.items.map((inv) => {
                  const profit = inv.amountProfit;
                  const rateInfo =
                    inv.rate != null
                      ? `${inv.rate}%${inv.rateType ? ` ${inv.rateType}` : ''}`
                      : null;
                  return (
                    <li
                      key={inv.id}
                      className="flex min-h-[46px] items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success/15 text-success"
                        >
                          <TrendingUp size={14} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {inv.name}
                            {inv.code ? ` (${inv.code})` : ''}
                          </p>
                          <p className="truncate text-xs text-muted">
                            {getInvestmentTypeLabel(inv.type)}
                            {inv.subtype ? ` · ${inv.subtype}` : ''}
                            {inv.institution?.name && inv.institution.name !== inv.subtype
                              ? ` · ${inv.institution.name}`
                              : ''}
                            {rateInfo ? ` · ${rateInfo}` : ''}
                            {inv.dueDate ? ` · Venc. ${formatDateBRSafe(inv.dueDate)}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-semibold text-foreground tabular-nums">
                          {formatBRL(inv.balance, inv.currencyCode)}
                        </p>
                        {profit != null && profit !== 0 && (
                          <p
                            className={cn(
                              'text-[11px] font-medium tabular-nums',
                              profit >= 0 ? 'text-success' : 'text-danger'
                            )}
                          >
                            {profit >= 0 ? '+' : ''}
                            {formatBRL(profit, inv.currencyCode)}
                          </p>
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
    </Card>
  );
}
