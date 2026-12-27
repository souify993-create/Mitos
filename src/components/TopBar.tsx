import React from 'react';
import { Wallet, Zap } from 'lucide-react';
import { NetworkCluster } from '../types/mintos';

interface TopBarProps {
  walletAddress: string | null;
  solBalance: number | null;
  tps: number;
  cluster: NetworkCluster;
  onConnectClick: () => void;
  onToggleCluster: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  walletAddress,
  solBalance,
  tps,
  cluster,
  onConnectClick,
  onToggleCluster,
}) => {
  const shortAddr = walletAddress
    ? `${walletAddress.slice(0, 3)}...${walletAddress.slice(-4)}`
    : 'Connect';

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 px-3 pt-3 pb-2 bg-[#05080F]/85 backdrop-blur-md">
      <button
        type="button"
        onClick={onConnectClick}
        className="flex items-center gap-1.5 rounded-full border border-cyan-300/35 bg-[#0A1324]/90 px-3 py-1.5 text-[11px] font-semibold text-cyan-100 shadow-[0_0_12px_rgba(56,189,248,0.18)] active:scale-95 transition"
      >
        <Wallet className="h-3.5 w-3.5 text-cyan-400" />
        <span>
          {walletAddress
            ? `${shortAddr} • ${solBalance !== null ? solBalance.toFixed(1) : '—'} SOL`
            : 'Connect Wallet'}
        </span>
      </button>

      <button
        type="button"
        onClick={onToggleCluster}
        title="Switch Mainnet / Devnet"
        className="flex items-center gap-1.5 rounded-full border border-cyan-300/30 bg-[#0A1324]/90 px-3 py-1.5 text-[11px] font-medium text-slate-200 active:scale-95 transition"
      >
        <Zap className="h-3.5 w-3.5 text-cyan-400" />
        <span className="tabular-nums">Network: {tps.toLocaleString()} TPS</span>
        <span className="text-slate-500">|</span>
        <span className="text-cyan-300 font-semibold">
          {cluster === 'mainnet-beta' ? 'MintOS v1.2' : 'Devnet'}
        </span>
      </button>
    </header>
  );
};
