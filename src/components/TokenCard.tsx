import React, { useState } from 'react';
import { Flame } from 'lucide-react';
import { MintToken } from '../types/mintos';

type TokenCardProps = {
  token: MintToken;
  featured?: boolean;
  onTrade: (token: MintToken) => void;
  onViewChart: (token: MintToken) => void;
};

type FlexibleToken = MintToken & {
  image_url?: string | null;
  bonding_curve_pct?: number | null;
  migration_target?: string | null;
  price_sol?: number | string | null;
  price_change_pct?: number | string | null;
  market_cap_label?: string | null;
  volume_label?: string | null;
  created_at?: string | null;
  createdLabel?: string;
};

function formatPriceSol(value: unknown): string {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return '—';
  if (num < 0.001) return num.toFixed(5).replace(/0+$/, '').replace(/\.$/, '');
  if (num < 1) return num.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return num.toFixed(2);
}

function formatChange(value: unknown): { text: string; positive: boolean } | null {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num === 0) return null;
  const positive = num > 0;
  return {
    text: `${positive ? '+' : ''}${Math.round(num)}%`,
    positive,
  };
}

function getBadgeStyle(status: string): {
  label: string;
  className: string;
  showFlame?: boolean;
} {
  switch (status.toUpperCase()) {
    case 'TRENDY':
      return {
        label: 'TRENDY',
        className: 'border-amber-400/35 bg-amber-500/10 text-amber-200/90',
        showFlame: true,
      };
    case 'LIVE':
      return {
        label: 'LIVE',
        className: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200/90',
      };
    case 'NEW':
      return {
        label: 'NEW',
        className: 'border-sky-400/35 bg-sky-500/10 text-sky-200/90',
      };
    case 'UPCOMING':
      return {
        label: 'UPCOMING',
        className: 'border-indigo-400/35 bg-indigo-500/10 text-indigo-200/90',
      };
    default:
      return {
        label: 'CURVE',
        className: 'border-slate-600/50 bg-slate-800/50 text-slate-300',
      };
  }
}

export const TokenCard: React.FC<TokenCardProps> = ({
  token,
  featured = false,
  onTrade,
  onViewChart,
}) => {
  const raw = token as FlexibleToken;
  const [imgFailed, setImgFailed] = useState(false);

  const symbol = raw.symbol?.startsWith('$') ? raw.symbol : `$${raw.symbol ?? 'TOKEN'}`;
  const name = raw.name ?? 'MintOS Token';
  const imageUrl = (raw.imageUrl ?? raw.image_url ?? '').trim();
  const showImage = Boolean(imageUrl) && !imgFailed;

  const curvePct = Math.max(
    0,
    Math.min(100, Number(raw.bondingCurvePct ?? raw.bonding_curve_pct ?? 0))
  );
  const migration = raw.migrationTarget ?? raw.migration_target ?? 'Raydium Pool Migration';
  const priceText = formatPriceSol(raw.priceSol ?? raw.price_sol);
  const change = formatChange(raw.priceChangePct ?? raw.price_change_pct);
  const marketCap = raw.marketCapLabel ?? raw.market_cap_label ?? '$0';
  const volume = raw.volumeLabel ?? raw.volume_label ?? '$0';
  const holders =
    typeof raw.holders === 'number' && raw.holders > 0
      ? raw.holders.toLocaleString()
      : '—';

  const initials = symbol.replace('$', '').slice(0, 2).toUpperCase() || 'MK';
  const badge = getBadgeStyle(String(raw.status ?? 'NEW'));

  if (featured) {
    return (
      <div className="rounded-2xl border border-sky-300/20 bg-[#071120]/85 p-3.5 shadow-[0_8px_24px_rgba(2,8,20,0.45)] space-y-3">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 shrink-0 rounded-full bg-gradient-to-br from-rose-400/75 via-amber-300/70 to-sky-400/65 p-[1.5px]">
            {showImage ? (
              <img
                src={imageUrl}
                alt={`${name} artwork`}
                onError={() => setImgFailed(true)}
                className="h-full w-full rounded-full bg-[#0B1322] object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-full bg-[#0B1322] text-[12px] font-bold text-white/90">
                {initials}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5 truncate">
              <span className="text-[15px] font-bold text-white/95">{symbol}</span>
              <span className="truncate text-[12px] text-slate-400">({name})</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 text-[11px] text-slate-300/85">
              <span>
                Bonding Curve:{' '}
                <strong className="font-semibold text-white/90">{curvePct}%</strong> Filled
              </span>
              <span className="text-slate-400">→ {migration}</span>
            </div>
          </div>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400/75 via-sky-300/80 to-emerald-300/75"
            style={{ width: `${curvePct}%` }}
          />
        </div>

        <div className="grid grid-cols-4 gap-2 pt-0.5 text-[11px]">
          <div>
            <div className="text-[10px] text-slate-400">Price</div>
            <div className="mt-0.5 font-semibold text-white/90 tabular-nums leading-tight">
              {priceText === '—' ? '—' : `${priceText} SOL`}
            </div>
            {change && (
              <div
                className={`text-[10px] font-medium tabular-nums ${
                  change.positive ? 'text-emerald-300/85' : 'text-rose-300/85'
                }`}
              >
                ({change.text})
              </div>
            )}
          </div>

          <div>
            <div className="text-[10px] text-slate-400">Market Cap</div>
            <div className="mt-0.5 font-semibold text-white/90 tabular-nums">{marketCap}</div>
          </div>

          <div>
            <div className="text-[10px] text-slate-400">Volume (24h)</div>
            <div className="mt-0.5 font-semibold text-white/90 tabular-nums">{volume}</div>
          </div>

          <div className="text-right">
            <div className="text-[10px] text-slate-400">Holders</div>
            <div className="mt-0.5 font-semibold text-white/90 tabular-nums">{holders}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-0.5">
          <button
            type="button"
            onClick={() => onTrade(token)}
            className="rounded-xl bg-gradient-to-b from-slate-100/95 via-sky-100/85 to-sky-200/80 py-2 text-[11px] font-bold tracking-wider text-slate-900 shadow-[0_2px_10px_rgba(125,211,252,0.16)] transition hover:brightness-105"
          >
            TRADE
          </button>
          <button
            type="button"
            onClick={() => onViewChart(token)}
            className="rounded-xl border border-sky-300/20 bg-[#0A1628]/85 py-2 text-[11px] font-semibold tracking-wider text-slate-200 transition hover:border-sky-300/40"
          >
            VIEW CHART
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-700/55 bg-[#081222]/80 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {showImage ? (
            <img
              src={imageUrl}
              alt={`${name} artwork`}
              onError={() => setImgFailed(true)}
              className="h-8 w-8 shrink-0 rounded-full border border-sky-300/20 bg-[#0E1B30] object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sky-300/20 bg-[#0E1B30] text-[10px] font-bold text-sky-200/90">
              {initials}
            </div>
          )}
          <span className="truncate text-[13px] font-bold text-white/90">{symbol}</span>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wide ${badge.className}`}
        >
          {badge.showFlame && <Flame className="h-3 w-3" />}
          {badge.label}
        </span>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-400/70 to-emerald-300/70"
          style={{ width: `${curvePct}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300/85 tabular-nums">
        <div className="truncate">
          <span className="text-slate-400">Price:</span>{' '}
          <span className="font-medium text-white/90">
            {priceText === '—' ? '—' : `$${priceText} SOL`}
          </span>
          {change && (
            <span
              className={`ml-1 text-[10px] ${
                change.positive ? 'text-emerald-300/85' : 'text-rose-300/85'
              }`}
            >
              ({change.text})
            </span>
          )}
        </div>

        <div className="shrink-0">
          <span className="text-slate-400">Market Cap:</span>{' '}
          <span className="font-medium text-white/90">{marketCap}</span>
        </div>

        <div className="shrink-0">
          <span className="text-slate-400">5m Vol:</span>{' '}
          <span className="font-medium text-white/90">{volume}</span>
        </div>
      </div>
    </div>
  );
};

export default TokenCard;
