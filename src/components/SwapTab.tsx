import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Check, ChevronDown, RefreshCw, X } from 'lucide-react';
import { MintToken, NetworkCluster } from '../types/mintos';

type SwapTabProps = {
  tokens: MintToken[];
  selectedToken: MintToken | null;
  walletAddress: string | null;
  cluster: NetworkCluster;
};

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const PRESETS = ['0.1', '0.5', '1'];
const SLIPPAGES = [0.5, 1.5, 3.0];

type JupiterQuoteResponse = {
  outAmount?: string;
  priceImpactPct?: string;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
};

export const SwapTab: React.FC<SwapTabProps> = ({
  tokens,
  selectedToken,
  walletAddress,
  cluster,
}) => {
  const [amountSol, setAmountSol] = useState<string>('0.25');
  const [slippagePct, setSlippagePct] = useState<number>(1.5);
  const [selectedId, setSelectedId] = useState<string>(
    selectedToken?.id ?? tokens[0]?.id ?? ''
  );
  const [direction, setDirection] = useState<'buy' | 'sell'>('buy');
  const [quoteText, setQuoteText] = useState<string>('73,529');
  const [quoteSource, setQuoteSource] = useState<string>('Curve: 94%');
  const [loadingQuote, setLoadingQuote] = useState<boolean>(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);

  useEffect(() => {
    if (selectedToken?.id) {
      setSelectedId(selectedToken.id);
    }
  }, [selectedToken]);

  const activeToken = useMemo(
    () => tokens.find((t) => t.id === selectedId) ?? selectedToken ?? tokens[0] ?? null,
    [tokens, selectedId, selectedToken]
  );

  const fetchQuote = async () => {
    const numericSol = Number(amountSol);
    if (!Number.isFinite(numericSol) || numericSol <= 0) {
      setQuoteText('0');
      return;
    }

    const fallbackCurveEst = Math.round(
      (numericSol / Math.max(activeToken?.priceSol ?? 0.00034, 0.000001)) * 0.96
    ).toLocaleString();

    if (cluster !== 'mainnet-beta') {
      setQuoteText(fallbackCurveEst);
      setQuoteSource('Devnet Curve Est.');
      setStatusNote('Devnet active: showing bonding-curve estimate.');
      return;
    }

    setLoadingQuote(true);
    setStatusNote(null);

    try {
      const lamports = Math.round(numericSol * 1_000_000_000);
      const slippageBps = Math.round(slippagePct * 100);
      const url = `https://quote-api.jup.ag/v6/quote?inputMint=${SOL_MINT}&outputMint=${USDC_MINT}&amount=${lamports}&slippageBps=${slippageBps}`;

      const res = await fetch(url);
      if (!res.ok) throw new Error('Quote unavailable');

      const data = (await res.json()) as JupiterQuoteResponse;
      const rawOut = Number(data?.outAmount ?? 0);

      if (rawOut > 0) {
        const usdcOut = rawOut / 1_000_000;
        const routeLabel = data?.routePlan?.[0]?.swapInfo?.label ?? 'Jupiter v6';
        setQuoteText(`${usdcOut.toFixed(2)} USDC`);
        setQuoteSource(`Route: ${routeLabel}`);
      } else {
        setQuoteText(fallbackCurveEst);
        setQuoteSource(`Curve: ${activeToken?.bondingCurvePct ?? 94}%`);
      }
    } catch {
      setQuoteText(fallbackCurveEst);
      setQuoteSource(`Curve: ${activeToken?.bondingCurvePct ?? 94}%`);
      setStatusNote('Using bonding-curve fallback (Jupiter unreachable/throttled).');
    } finally {
      setLoadingQuote(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchQuote();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [amountSol, slippagePct, selectedId, cluster, direction]);

  const handleAction = () => {
    if (!walletAddress) {
      setStatusNote('Connect Phantom or Trust Wallet in the top bar first.');
      return;
    }
    setStatusNote(
      `Ready to ${direction} ${amountSol} SOL → ${quoteText} (${activeToken?.symbol ?? '$SOLARIS'})`
    );
  };

  return (
    <div className="rounded-2xl border border-sky-300/20 bg-[#071120]/88 p-4 space-y-3.5 shadow-[0_10px_28px_rgba(2,8,20,0.45)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDirection((d) => (d === 'buy' ? 'sell' : 'buy'))}
            title="Switch direction"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-sky-300/20 bg-[#0B192E] text-cyan-300/90 hover:border-cyan-300/50"
          >
            <ArrowUpDown className="h-4 w-4" />
          </button>
          <div>
            <h2 className="text-[15px] font-bold leading-tight text-white/95">
              Instant Bonding Swap
            </h2>
            <p className="text-[10px] text-slate-400">
              {direction === 'buy' ? 'SOL → Token' : 'Token → SOL'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {SLIPPAGES.map((s) => {
            const active = slippagePct === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => setSlippagePct(s)}
                className={`rounded-lg px-2 py-1 text-[10px] font-semibold tabular-nums transition ${
                  active
                    ? 'border border-cyan-300/50 bg-cyan-500/15 text-cyan-200'
                    : 'border border-slate-700/70 bg-[#0A1526] text-slate-400'
                }`}
              >
                {s}%
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-700/60 bg-[#050C18]/90 p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>You Pay</span>
          <span className="font-semibold text-slate-200">
            {direction === 'buy' ? 'SOL' : activeToken?.symbol ?? '$SOLARIS'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <input
            type="number"
            min="0"
            step="0.05"
            value={amountSol}
            onChange={(e) => setAmountSol(e.target.value)}
            className="w-28 bg-transparent text-2xl font-bold text-white/95 tabular-nums focus:outline-none"
          />

          <div className="flex items-center gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmountSol(preset)}
                className="rounded-lg border border-sky-300/20 bg-[#0C1A30] px-2.5 py-1 text-[11px] font-semibold text-sky-200/90 hover:border-sky-300/45"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-700/60 bg-[#050C18]/90 p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            You Receive (Est.)
            <button
              type="button"
              onClick={fetchQuote}
              className="text-cyan-300/80 hover:text-cyan-200"
              title="Refresh quote"
            >
              <RefreshCw className={`h-3 w-3 ${loadingQuote ? 'animate-spin' : ''}`} />
            </button>
          </span>
          <span className="font-medium text-cyan-200/85 tabular-nums">{quoteSource}</span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-sky-300/25 bg-[#0A1628] px-3 py-1.5 text-[12px] font-bold text-white/95 hover:border-cyan-300/50 transition"
          >
            <span>{activeToken?.symbol ?? '$SOLARIS'}</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          <div className="text-xl font-bold text-cyan-200/95 tabular-nums">
            {loadingQuote ? '...' : quoteText}
          </div>
        </div>
      </div>

      {statusNote && (
        <div className="rounded-lg border border-sky-300/20 bg-[#09182D] px-3 py-2 text-[11px] text-sky-100/90">
          {statusNote}
        </div>
      )}

      <button
        type="button"
        onClick={handleAction}
        className="w-full rounded-xl bg-gradient-to-b from-slate-100/95 via-sky-100/85 to-sky-200/80 py-2.5 text-[12px] font-bold tracking-wider text-slate-900 shadow-[0_2px_12px_rgba(125,211,252,0.16)] transition hover:brightness-105"
      >
        {walletAddress
          ? `${direction === 'buy' ? 'BUY' : 'SELL'} ${activeToken?.symbol ?? '$SOLARIS'}`
          : 'QUOTE SWAP (CONNECT WALLET)'}
      </button>

      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-sky-300/25 bg-[#071120] p-3.5 shadow-[0_16px_48px_rgba(0,0,0,0.65)] space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-800/80">
              <span className="text-[13px] font-bold text-white/95">Select Token</span>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800/60 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {tokens.map((t) => {
                const isSelected = t.id === activeToken?.id;
                const initials = t.symbol.replace('$', '').slice(0, 2).toUpperCase() || 'TK';
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(t.id);
                      setPickerOpen(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                      isSelected
                        ? 'border-cyan-300/45 bg-cyan-500/10'
                        : 'border-slate-800/90 bg-[#0A1628]/75 hover:border-sky-300/30'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full border border-sky-300/25 bg-[#0E1E36] text-[10px] font-bold text-sky-200/90">
                        {initials}
                      </div>
                      <div>
                        <div className="text-[13px] font-bold text-white/95">{t.symbol}</div>
                        <div className="text-[10px] text-slate-400">
                          {t.name} · Curve {t.bondingCurvePct}%
                        </div>
                      </div>
                    </div>

                    {isSelected && (
                      <div className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-400/20 text-cyan-300">
                        <Check className="h-3.5 w-3.5" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SwapTab;
