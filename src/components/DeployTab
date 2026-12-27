import React, { useState } from 'react';
import { Rocket, Sparkles, ShieldCheck } from 'lucide-react';
import { NetworkCluster } from '../types/mintos';

interface DeployTabProps {
  walletAddress: string | null;
  cluster: NetworkCluster;
  onDeploySuccess?: (summary: { symbol: string; name: string; initialBuySol: string }) => void;
}

export const DeployTab: React.FC<DeployTabProps> = ({
  walletAddress,
  cluster,
  onDeploySuccess,
}) => {
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [description, setDescription] = useState('');
  const [initialBuySol, setInitialBuySol] = useState('0.05');
  const [useBigBangDiscount, setUseBigBangDiscount] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isDeploying, setIsDeploying] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !symbol.trim()) {
      setStatusMessage('Enter both a token name and ticker symbol.');
      return;
    }

    setIsDeploying(true);
    setStatusMessage(null);

    try {
      const cleanSymbol = symbol.trim().startsWith('$')
        ? symbol.trim().toUpperCase()
        : `$${symbol.trim().toUpperCase()}`;

      // Placeholder for SPL / bonding-curve launch transaction signing via Phantom/Trust
      await new Promise((resolve) => setTimeout(resolve, 650));

      setStatusMessage(
        `Prepared ${cleanSymbol} (${name.trim()}) on ${cluster}${
          useBigBangDiscount ? ' with 10k $BIGBANG fee waiver' : ''
        }. Connect wallet signing hook to broadcast.`
      );
      onDeploySuccess?.({
        symbol: cleanSymbol,
        name: name.trim(),
        initialBuySol,
      });
    } finally {
      setIsDeploying(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <div className="mintos-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-bold text-white flex items-center gap-2">
              <Rocket className="h-4 w-4 text-cyan-400" />
              Deploy SPL Token
            </h2>
            <p className="text-[11px] text-slate-400">
              Bonding curve launch • Auto-migrates to Raydium
            </p>
          </div>
          <span className="rounded-md border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 uppercase">
            {cluster}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] text-slate-300 mb-1">Token Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Solaris Protocol"
              className="w-full rounded-xl border border-sky-300/25 bg-[#050A14] px-3 py-2 text-[13px] text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-300 mb-1">Ticker</label>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="$SOLARIS"
              className="w-full rounded-xl border border-sky-300/25 bg-[#050A14] px-3 py-2 text-[13px] text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none uppercase"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Description</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short utility or meme thesis..."
            className="w-full rounded-xl border border-sky-300/25 bg-[#050A14] px-3 py-2 text-[13px] text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none resize-none"
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Initial Dev Buy (SOL)</label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={initialBuySol}
            onChange={(e) => setInitialBuySol(e.target.value)}
            className="w-full rounded-xl border border-sky-300/25 bg-[#050A14] px-3 py-2 text-[13px] text-white tabular-nums focus:border-cyan-400 focus:outline-none"
          />
        </div>

        <label className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2.5 cursor-pointer">
          <div className="flex items-center gap-2 text-[11px] text-amber-100">
            <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
            <span>BIG BANG Utility: Launch free with 10k $BIGBANG</span>
          </div>
          <input
            type="checkbox"
            checked={useBigBangDiscount}
            onChange={(e) => setUseBigBangDiscount(e.target.checked)}
            className="h-4 w-4 accent-cyan-400"
          />
        </label>

        <button
          type="submit"
          disabled={isDeploying}
          className="w-full rounded-xl bg-gradient-to-b from-white via-sky-100 to-sky-200 py-3 text-[13px] font-bold tracking-wider text-slate-950 shadow-[0_0_18px_rgba(186,230,253,0.4)] active:scale-[0.99] transition disabled:opacity-60"
        >
          {isDeploying
            ? 'PREPARING LAUNCH...'
            : walletAddress
            ? 'LAUNCH ON BONDING CURVE'
            : 'PREVIEW LAUNCH (CONNECT WALLET)'}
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
