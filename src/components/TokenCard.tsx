import React from 'react';
import { Flame, Sparkles } from 'lucide-react';
import { MintToken } from '../types/mintos';

interface TokenCardProps {
  token: MintToken;
  featured?: boolean;
  onTrade: (token: MintToken) => void;
  onViewChart: (token: MintToken) => void;
}

export const TokenCard: React.FC<TokenCardProps> = ({
  token,
  featured = false,
  onTrade,
  onViewChart,
}) => {
  const barFill =
    token.accent === 'emerald'
      ? 'from-cyan-400 via-sky-300 to-emerald-400'
      : 'from-sky-400 via-cyan-200 to-white';

  const renderBadge = () => {
    switch (token.status) {
      case 'TRENDY':
        return (
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
            <Flame className="h-3 w-3 text-amber-400" />
            TRENDY
          </span>
        );
      case 'LIVE':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300 uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            LIVE
          </span>
        );
      case 'NEW':
        return (
          <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-sky-200 uppercase">
            <Sparkles className="h-3 w-3 text-sky-300" />
            NEW
          </span>
        );
      default:
        return null;
    }
  };

  if (featured) {
    return (
      <div className="mintos-card rounded-2xl p-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-sky-300/40 bg-gradient-to-br from-rose-500/40 via-amber-500/30 to-sky-500/30 shadow-[0_0_16px_rgba(251,113,133,0.28)]">
            <div className="h-6 w-6 rounded-full bg-gradient-to-tr from-orange-400 to-rose-300" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5 truncate">
              <span className="text-[15px] font-bold text-white">{token.symbol}</span>
              <span className="truncate text-[13px] text-slate-300">({token.name})</span>
            </div>
            <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-300">
              <span>
                Bonding Curve:{' '}
                <strong className="text-white">{token.bondingCurvePct}% Filled</strong>
              </span>
              <span className="text-slate-400">→ {token.migrationTarget}</span>
            </div>
          </div>
        </div>

        <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-900/90 border border-sky-300/20 p-[1px]">
          <div
            className={`h-full rounded-full bg-gradient-to-r ${barFill} shadow-[0_0_12px_rgba(56,189,248,0.65)]`}
            style={{ width: `${Math.min(100, Math.max(4, token.bondingCurvePct))}%` }}
          />
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2 text-left">
          <div>
            <div className="text-[10px] text-slate-400">Price</div>
            <div className="mt-0.5 text-[11px] font-semibold text-white leading-tight">
              {token.priceLabel}
              {token.changePctLabel && (
                <span className="block text-emerald-400">({token.changePctLabel})</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">Market Cap</div>
            <div className="mt-0.5 text-[12px] font-semibold text-white tabular-nums">
              {token.marketCapLabel}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">Volume (24h)</div>
            <div className="mt-0.5 text-[12px] font-semibold text-white tabular-nums">
              {token.volumeLabel}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-slate-400">Holders</div>
            <div className="mt-0.5 text-[12px] font-semibold text-white tabular-nums">
              {token.holdersLabel ?? '—'}
            </div>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onTrade(token)}
            className="rounded-xl bg-gradient-to-b from-white via-sky-100 to-sky-200 py-2.5 text-[12px] font-bold tracking-wider text-slate-950 shadow-[0_0_18px_rgba(186,230,253,0.45)] active:scale-[0.98] transition"
          >
            TRADE
          </button>
          <button
            type="button"
            onClick={() => onViewChart(token)}
            className="rounded-xl border border-sky-300/40 bg-[#0A1426]/90 py-2.5 text-[12px] font-bold tracking-wider text-sky-100 hover:bg-sky-500/15 active:scale-[0.98] transition"
          >
            VIEW CHART
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => onTrade(token)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onTrade(token)}
      className="mintos-card rounded-2xl p-3 active:scale-[0.99] transition cursor-pointer"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-300/35 bg-sky-950/80 text-xs font-bold text-sky-200">
            {token.symbol.replace('$', '').slice(0, 2)}
          </div>
          <span className="truncate text-[14px] font-bold text-white">{token.symbol}</span>
        </div>
        {renderBadge()}
      </div>

      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-900/90 border border-sky-300/15 p-[1px]">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${barFill}`}
          style={{ width: `${Math.min(100, Math.max(4, token.bondingCurvePct))}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
        <div className="text-slate-300">
          <span className="text-slate-400">Price: </span>
          <span className="font-semibold text-white">{token.priceLabel}</span>
          {token.changePctLabel && (
            <span className="ml-1 font-semibold text-emerald-400">
              ({token.changePctLabel})
            </span>
          )}
        </div>
        <div className="text-slate-300 tabular-nums">
          <span className="text-slate-400">Market Cap: </span>
          <span className="font-semibold text-white">{token.marketCapLabel}</span>
        </div>
        <div className="text-slate-300 tabular-nums">
          {token.createdAgo ? (
            <>
              <span className="text-slate-400">Created: </span>
              <span className="font-semibold text-white">{token.createdAgo}</span>
            </>
          ) : (
            <>
              <span className="text-slate-400">5m Vol: </span>
              <span className="font-semibold text-white">{token.volumeLabel}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
