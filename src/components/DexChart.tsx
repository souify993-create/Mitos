import React, { useEffect, useMemo, useState } from 'react';

type Timeframe = '1H' | '24H' | 'ALL';
type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
type PoolResource = { id?: string; attributes?: { reserve_in_usd?: string; h24_volume_usd?: string } };
type GeckoResponse = {
  data?: Array<PoolResource> | { attributes?: { ohlcv_list?: number[][] } };
};

type DexChartProps = {
  symbol: string;
  mintAddress?: string | null;
  cluster: 'mainnet-beta' | 'devnet';
  basePriceSol: number;
  bondingCurvePct: number;
  trades: Array<{ id: string; side: string; amount_in: number | string; created_at: string }>;
};

const API = 'https://api.geckoterminal.com/api/v2';

export function extractBasePriceSol(label?: string): number {
  if (!label) return 0;
  const match = label.replace(/,/g, '').match(/[\\d.]+/);
  const value = match ? Number(match[0]) : 0;
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function fmtPrice(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value < 0.000001) return value.toExponential(3);
  if (value < 1) return value.toPrecision(5);
  return value.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/json;version=20230302' } });
  if (!response.ok) throw new Error(`Market data unavailable (${response.status})`);
  return response.json() as Promise<T>;
}

export const DexChart: React.FC<DexChartProps> = ({ symbol, mintAddress, cluster, trades }) => {
  const [timeframe, setTimeframe] = useState<Timeframe>('24H');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<'gecko' | 'none'>('none');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setCandles([]);
      setError(null);
      setSource('none');
      if (cluster !== 'mainnet-beta' || !mintAddress) {
        setError(cluster === 'devnet'
          ? 'Devnet: market candles are not indexed. Showing only recorded trades below.'
          : 'Token mint is not available.');
        return;
      }
      setLoading(true);
      try {
        const poolsResponse = await getJson<GeckoResponse>(
          `${API}/networks/solana/tokens/${encodeURIComponent(mintAddress)}/pools?page=1`
        );
        const pools = Array.isArray(poolsResponse.data) ? poolsResponse.data : [];
        const pool = pools
          .filter((item) => item.id && item.attributes)
          .sort((a, b) => Number(b.attributes?.reserve_in_usd ?? 0) - Number(a.attributes?.reserve_in_usd ?? 0))[0];
        if (!pool?.id) throw new Error('No indexed liquidity pool for this token yet.');
        const poolAddress = pool.id.split('_').slice(1).join('_');
        if (!poolAddress) throw new Error('Pool address unavailable.');
        const interval = timeframe === '1H'
          ? { frame: 'minute', aggregate: 1, limit: 60 }
          : timeframe === '24H'
            ? { frame: 'minute', aggregate: 15, limit: 96 }
            : { frame: 'hour', aggregate: 1, limit: 168 };
        const chart = await getJson<GeckoResponse>(
          `${API}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${interval.frame}?aggregate=${interval.aggregate}&limit=${interval.limit}&currency=usd&token=${encodeURIComponent(mintAddress)}`
        );
        const rows = (chart.data as { attributes?: { ohlcv_list?: number[][] } } | undefined)?.attributes?.ohlcv_list ?? [];
        const parsed = rows.map((row) => ({
          time: Number(row[0]) * 1000,
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[4]),
          close: Number(row[2]),
          volume: Number(row[5]),
        })).filter((c) => [c.time, c.open, c.high, c.low, c.close].every(Number.isFinite) && c.open > 0 && c.low > 0 && c.high > 0 && c.close > 0).reverse();
        if (!parsed.length) throw new Error('No candle history is available for this pool yet.');
        if (!cancelled) {
          setCandles(parsed);
          setSource('gecko');
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Unable to load market candles.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [mintAddress, cluster, timeframe]);

  const chart = useMemo(() => {
    if (!candles.length) return null;
    const width = 720;
    const height = 260;
    const pad = { top: 12, right: 10, bottom: 22, left: 10 };
    const min = Math.min(...candles.map((c) => c.low));
    const max = Math.max(...candles.map((c) => c.high));
    const span = Math.max(max - min, max * 0.0001);
    const slot = (width - pad.left - pad.right) / candles.length;
    const y = (price: number) => pad.top + ((max - price) / span) * (height - pad.top - pad.bottom);
    return {
      min, max, slot, y,
      items: candles.map((c, i) => ({
        ...c,
        x: pad.left + i * slot + slot / 2,
        up: c.close >= c.open,
      })),
      first: candles[0].open,
      last: candles[candles.length - 1].close,
    };
  }, [candles]);

  const change = chart && chart.first > 0 ? ((chart.last - chart.first) / chart.first) * 100 : null;
  const latest = candles[candles.length - 1];

  return (
    <section className="rounded-xl border border-slate-800 bg-[#080C12] p-3 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-300">Price · USD</div>
          <div className="mt-1 text-xl font-semibold tabular-nums text-white">
            {latest ? `$${fmtPrice(latest.close)}` : '—'}
          </div>
          <div className={`text-xs tabular-nums ${change === null ? 'text-slate-500' : change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {change === null ? '—' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {(['1H', '24H', 'ALL'] as Timeframe[]).map((tf) => (
            <button key={tf} type="button" onClick={() => setTimeframe(tf)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${timeframe === tf ? 'bg-slate-700 text-white' : 'text-slate-400'}`}>
              {tf}
            </button>
          ))}
        </div>
      </div>

      <div className="relative">
        {loading ? (
          <div className="flex h-56 items-center justify-center text-xs text-slate-500">Loading market data…</div>
        ) : chart ? (
          <svg viewBox="0 0 720 260" className="h-56 w-full" role="img" aria-label={`${symbol} candlestick price chart`}>
            {[0, 1, 2, 3].map((line) => {
              const y = 12 + line * 75;
              return <line key={line} x1="8" x2="712" y1={y} y2={y} stroke="#27303A" strokeDasharray="3 5" />;
            })}
            {chart.items.map((c, index) => {
              const color = c.up ? '#16A36A' : '#D94B55';
              const bodyTop = chart.y(Math.max(c.open, c.close));
              const bodyBottom = chart.y(Math.min(c.open, c.close));
              const bodyHeight = Math.max(1.5, bodyBottom - bodyTop);
              const bodyWidth = Math.max(2, Math.min(8, chart.slot * 0.68));
              return (
                <g key={c.time + '-' + index}>
                  <line x1={c.x} x2={c.x} y1={chart.y(c.high)} y2={chart.y(c.low)} stroke={color} strokeWidth="1.5" />
                  <rect x={c.x - bodyWidth / 2} y={bodyTop} width={bodyWidth} height={bodyHeight} fill={color} />
                </g>
              );
            })}
            <text x="10" y="254" fill="#64748B" fontSize="10">{new Date(candles[0].time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</text>
            <text x="710" y="254" textAnchor="end" fill="#64748B" fontSize="10">{new Date(candles[candles.length - 1].time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</text>
          </svg>
        ) : (
          <div className="flex min-h-44 flex-col items-center justify-center gap-2 px-4 text-center">
            <div className="text-sm font-medium text-slate-300">{loading ? 'Loading…' : 'Chart unavailable'}</div>
            <p className="max-w-xs text-xs leading-5 text-slate-500">{error ?? 'No market candles available for this token.'}</p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-slate-800 pt-2 text-[10px] text-slate-500">
        <span>{source === 'gecko' ? 'Source: GeckoTerminal · Solana' : cluster === 'devnet' ? 'Recorded trades · Devnet' : 'Market data unavailable'}</span>
        {chart && <span>Low ${fmtPrice(chart.min)} · High ${fmtPrice(chart.max)}</span>}
      </div>

      {trades.length > 0 && (
        <div className="border-t border-slate-800 pt-2">
          <div className="mb-2 text-[11px] font-semibold text-slate-300">MintOS recorded trades</div>
          <div className="max-h-24 space-y-1 overflow-y-auto">
            {trades.slice(0, 8).map((trade) => (
              <div key={trade.id} className="flex items-center justify-between text-[10px]">
                <span className={trade.side.toLowerCase() === 'buy' ? 'font-semibold text-emerald-400' : 'font-semibold text-red-400'}>{trade.side.toUpperCase()}</span>
                <span className="text-slate-400">{new Date(trade.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                <span className="tabular-nums text-slate-300">{trade.amount_in}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

export default DexChart;
