import React, { useState } from 'react';
import { ArrowDownUp, ShieldCheck } from 'lucide-react';
import { MintToken, NetworkCluster } from '../types/mintos';

interface SwapTabProps {
  tokens: MintToken[];
  selectedToken: MintToken | null;
  walletAddress: string | null;
  cluster: NetworkCluster;
}

export const SwapTab: React.FC<SwapTabProps> = ({
  tokens,
  selectedToken,
  walletAddress,
  cluster,
}) => {
  const [solAmount, setSolAmount] = useState('0.25');
  const [targetTokenId, setTargetTokenId] = useState<string>(
    selectedToken?.id ?? tokens[0]?.id ?? 'solaris'
  );
  const [slippageBps, setSlippageBps] = useState(150);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const activeToken =
    tokens.find((t) => t.id === (selectedToken?.id ?? targetTokenId)) ?? tokens[0];

  const numericSol = Number.parseFloat(solAmount) || 0;
  const estimatedTokens = activeToken
    ? Math.max(0, Math.round((numericSol / 0.00034) * 100))
    : 0;

  const handleSwap = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeToken || numericSol <= 0) {
      setStatusMessage('Enter a valid SOL amount to swap.');
      return;
    }

    setStatusMessage(
      `Swap quote locked: ${numericSol} SOL → ~${estimatedTokens.toLocaleString()} ${activeToken.symbol} (${(slippageBps / 100).toFixed(1)}% slippage on ${cluster}).`
    );
  };

  return (
    <form onSubmit={handleSwap} className="space-y-3.5">
      <div className="mintos-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-white flex items-center gap-2">
            <ArrowDownUp className="h-4 w-4 text-cyan-400" />
            Instant Bonding Swap
          </h2>
          <div className="flex items-center gap-1">
            {[50, 150, 300].map((bps) => (
              <button
                key={bps}
                type="button"
                onClick={() => setSlippageBps(bps)}
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border transition ${
                  slippageBps === bps
                    ? 'border-cyan-300 bg-cyan-500/20 text-white'
                    : 'border-slate-700 bg-slate-900/70 text-slate-400'
                }`}
              >
                {(bps / 100).toFixed(1)}%
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-sky-300/20 bg-[#050A14] p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>You Pay</span>
            <span>SOL</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <input
              type="number"
              step="0.01"
              min="0"
              value={solAmount}
              onChange={(e) => setSolAmount(e.target.value)}
              className="w-full bg-transparent text-[22px] font-bold text-white tabular-nums focus:outline-none"
            />
            <div className="flex gap-1.5 shrink-0">
              {['0.1', '0.5', '1'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSolAmount(preset)}
                  className="rounded-lg border border-sky-300/25 bg-sky-950/60 px-2 py-1 text-[10px] font-semibold text-sky-200 active:scale-95"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-sky-300/20 bg-[#050A14] p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>You Receive (Est.)</span>
            <span>Curve: {activeToken?.bondingCurvePct ?? 0}%</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <select
              value={activeToken?.id ?? ''}
              onChange={(e) => setTargetTokenId(e.target.value)}
              className="rounded-lg border border-sky-300/30 bg-[#0B1426] px-2.5 py-1.5 text-[13px] font-bold text-white focus:outline-none"
            >
              {tokens.map((token) => (
                <option key={token.id} value={token.id}>
                  {token.symbol}
                </option>
              ))}
            </select>
            <span className="text-[18px] font-bold text-cyan-200 tabular-nums">
              {estimatedTokens.toLocaleString()}
            </span>
          </div>
        </div>

        <button
          type="submit"
          className="w-full rounded-xl bg-gradient-to-b from-white via-sky-100 to-sky-200 py-3 text-[13px] font-bold tracking-wider text-slate-950 shadow-[0_0_18px_rgba(186,230,253,0.4)] active:scale-[0.99] transition"
        >
          {walletAddress ? `SWAP ${activeToken?.symbol ?? 'TOKEN'}` : 'QUOTE SWAP (CONNECT WALLET)'}
        </button>

        {statusMessage && (
          <div className="flex items-start gap-2 rounded-xl border border-cyan-400/30 bg-cyan-950/40 p-2.5 text-[11px] text-cyan-100">
            <ShieldCheck className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>
    </form>
  );
};
