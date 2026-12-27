import React from 'react';
import { Wallet, Zap } from 'lucide-react';
import { NetworkCluster } from '../types/mintos';

type TopBarProps = {
  walletAddress: string | null;
  solBalance: number | null;
  tps: number;
  cluster: NetworkCluster;
  onConnectClick: () => void;
  onToggleCluster: () => void;
};

function formatWallet(address: string): string {
  return `${address.slice(0, 3)}...${address.slice(-3)}`;
}

export const TopBar: React.FC<TopBarProps> = ({
  walletAddress,
  solBalance,
  tps,
  cluster,
  onConnectClick,
  onToggleCluster,
}) => {
  const clusterBadge = cluster === 'mainnet-beta' ? 'MintOS v1.2' : 'Devnet';

  return (
    <header className="sticky top-0 z-30 px-3 pt-3 pb-2 backdrop-blur-md bg-[#05080F]/75">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onConnectClick}
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-sky-300/35 bg-[#091529]/90 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap shadow-[0_0_14px_rgba(56,189,248,0.18)] hover:border-cyan-300/70"
        >
          <Wallet className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
          <span>
            {walletAddress
              ? `${formatWallet(walletAddress)} • ${(solBalance ?? 0).toFixed(1)} SOL`
              : 'Connect Wallet'}
          </span>
        </button>

        <div className="flex min-w-0 shrink-0 items-center gap-1.5 rounded-full border border-sky-300/25 bg-[#071122]/90 px-2.5 py-1.5 text-[10px] text-slate-200 whitespace-nowrap">
          <Zap className="h-3 w-3 text-cyan-300 shrink-0" />
          <span className="font-medium tabular-nums">
            Network: {tps.toLocaleString()} TPS
          </span>
          <span className="text-slate-600">|</span>
          <button
            type="button"
            onClick={onToggleCluster}
            title="Switch RPC Cluster"
            className="font-bold text-emerald-300 hover:text-emerald-200 whitespace-nowrap"
          >
            {clusterBadge}
          </button>
        </div>
      </div>
    </header>
  );
};

export default TopBar;
