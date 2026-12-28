import React, { useMemo, useState } from 'react';

export type DexTradePoint = {
  id: string;
  side: string;
  amount_in: number | string;
  created_at: string;
};

type Timeframe = '1H' | '24H' | 'ALL';

type DexChartProps = {
  symbol: string;
  basePriceSol: number;
  bondingCurvePct: number;
  trades: DexTradePoint[];
};

function parsePriceSol(label?: string): number {
  if (!label) return 0.0001;
  const match = label.replace(/,/g, '').match(/[\d.]+/);
  const n = match ? Number(match[0]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 0.0001;
}

export function extractBasePriceSol(priceLabel?: string): number {
  return parsePriceSol(priceLabel);
}

export const DexChart: React.FC<DexChartProps> = ({
  symbol,
  basePriceSol,
  bondingCurvePct,
  trades,
}) => {
  const [timeframe, setTimeframe] = useState<Timeframe>('24H');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const points = useMemo(() => {
    const now = Date.now();
    const cutoff =
      timeframe === '1H'
        ? now - 60 * 60 * 1000
        : timeframe === '24H'
          ? now - 24 * 60 * 60 * 1000
          : 0;

    const filtered = trades
      .filter((tr) => {
        if (cutoff === 0) return true;
        const t = new Date(tr.created_at).getTime();
        return Number.isFinite(t) ? t >= cutoff : true;
      })
      .slice()
      .reverse();

    if (filtered.length >= 2) {
      let current = Math.max(basePriceSol, 0.00001);
      return filtered.map((tr, idx) => {
        const amt = Math.min(Number(tr.amount_in) || 0.01, 5);
        const factor =
          tr.side === 'sell'
            ? Math.max(0.75, 1 - amt * 0.06)
            : Math.min(1.4, 1 + amt * 0.08);
        current = current * factor;
        const timeLabel = new Date(tr.created_at).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        return {
          label: `#${idx + 1} · ${timeLabel}`,
          price: current,
          side: tr.side.toUpperCase(),
        };
      });
    }

    // منحنى استرشادي مبني على نسبة Bonding Curve عند قلة الصفقات
    const curveRatio = Math.max(0.05, Math.min(1, bondingCurvePct / 100));
    const steps = 12;
    return Array.from({ length: steps }, (_, i) => {
      const progress = i / (steps - 1);
      const wave = Math.sin(i * 1.15) * 0.04;
      const price = Math.max(
        0.00001,
        basePriceSol * (0.72 + progress * 0.35 * curveRatio + wave)
      );
      return {
        label: `T-${steps - i}`,
        price,
        side: i % 3 === 0 ? 'SELL' : 'BUY',
      };
    });
  }, [trades, timeframe, basePriceSol, bondingCurvePct]);

  const { pathD, areaD, isPositive, minPrice, maxPrice, coords, deltaPct } = useMemo(() => {
    const width = 360;
    const height = 132;
    const padX = 8;
    const padY = 14;

    const prices = points.map((p) => p.price);
    const minVal = Math.min(...prices);
    const maxVal = Math.max(...prices);
    const span = Math.max(maxVal - minVal, minVal * 0.02, 1e-7);

    const pts = points.map((p, i) => {
      const x =
        points.length === 1
          ? width / 2
          : padX + (i / (points.length - 1)) * (width - padX * 2);
      const norm = (p.price - minVal) / span;
      const y = height - padY - norm * (height - padY * 2);
      return { x, y, ...p };
    });

    const line = pts
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');

    const area =
      pts.length > 0
        ? `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${height - 2} L ${pts[0].x.toFixed(1)} ${height - 2} Z`
        : '';

    const first = prices[0] ?? basePriceSol;
    const last = prices[prices.length - 1] ?? basePriceSol;
    const pct = first > 0 ? ((last - first) / first) * 100 : 0;

    return {
      pathD: line,
      areaD: area,
      isPositive: pct >= 0,
      minPrice: minVal,
      maxPrice: maxVal,
      coords: pts,
      deltaPct: pct,
    };
  }, [points, basePriceSol]);

  const activePoint =
    hoverIndex !== null && coords[hoverIndex]
      ? coords[hoverIndex]
      : coords[coords.length - 1];

  const strokeColor = isPositive ? '#34d399' : '#fb7185';
  const gradId = `dex-grad-${symbol.replace(/[^a-zA-Z0-9]/g, '') || 'token'}`;

  return (
    <div className="rounded-xl border border-sky-300/15 bg-[#050A14] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold tracking-wider text-slate-200 uppercase">
              Price Chart
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                isPositive
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {deltaPct >= 0 ? '+' : ''}
              {deltaPct.toFixed(2)}%
            </span>
          </div>
          <div className="text-[10px] text-slate-400 tabular-nums">
            {activePoint
              ? `${activePoint.price.toFixed(5)} SOL · ${activePoint.label}`
              : 'No data'}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {(['1H', '24H', 'ALL'] as Timeframe[]).map((tf) => {
            const active = timeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => {
                  setTimeframe(tf);
                  setHoverIndex(null);
                }}
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                  active
                    ? 'border border-cyan-300/50 bg-cyan-500/20 text-cyan-200'
                    : 'border border-slate-800 bg-[#091222] text-slate-400 hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox="0 0 360 132"
          className="h-32 w-full overflow-visible touch-none"
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          <line
            x1="8"
            y1="66"
            x2="352"
            y2="66"
            stroke="rgba(148,163,184,0.16)"
            strokeDasharray="3 3"
          />

          {areaD && <path d={areaD} fill={`url(#${gradId})`} />}
          {pathD && (
            <path
              d={pathD}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {coords.map((pt, idx) => (
            <g key={`${pt.label}-${idx}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={hoverIndex === idx ? 4.5 : 2}
                fill={strokeColor}
                opacity={hoverIndex === idx ? 1 : 0.65}
              />
              <rect
                x={Math.max(0, pt.x - 14)}
                y={0}
                width={28}
                height={132}
                fill="transparent"
                onMouseEnter={() => setHoverIndex(idx)}
                onTouchStart={() => setHoverIndex(idx)}
              />
            </g>
          ))}
        </svg>
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums">
        <span>Low: {minPrice.toFixed(5)} SOL</span>
        <span>
          {trades.length >= 2 ? `From ${trades.length} trades` : 'Curve estimate'}
        </span>
        <span>High: {maxPrice.toFixed(5)} SOL</span>
      </div>
    </div>
  );
};

export default DexChart;
