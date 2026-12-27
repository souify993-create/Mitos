import React, { useState } from 'react';
import { Rocket, Sparkles } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { NetworkCluster } from '../types/mintos';

type DeployTabProps = {
  walletAddress: string | null;
  cluster: NetworkCluster;
  onDeploySuccess?: (token: { symbol: string; name: string }) => void;
};

export const DeployTab: React.FC<DeployTabProps> = ({
  walletAddress,
  cluster,
  onDeploySuccess,
}) => {
  const [name, setName] = useState<string>('');
  const [symbol, setSymbol] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [initialBuySol, setInitialBuySol] = useState<string>('0.05');
  const [useBigBang, setUseBigBang] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const normalizedSymbol = symbol.trim()
    ? symbol.trim().startsWith('$')
      ? symbol.trim().toUpperCase()
      : `$${symbol.trim().toUpperCase()}`
    : '';

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    if (!name.trim() || !normalizedSymbol) {
      setStatusMsg({
        type: 'err',
        text: 'Enter a Token Name and Ticker first.',
      });
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      setStatusMsg({
        type: 'err',
        text: 'Supabase is not configured. Check your Cloudflare env variables.',
      });
      return;
    }

    const devBuy = Number(initialBuySol);
    const curvePct = Number.isFinite(devBuy) && devBuy > 0
      ? Math.min(25, Math.max(1, Math.round(devBuy * 20)))
      : 1;

    setSubmitting(true);

    try {
      const { error } = await supabase.from('tokens').insert([
        {
          symbol: normalizedSymbol,
          name: name.trim(),
          description: description.trim() || 'Launched via MintOS Token Engine',
          status: 'NEW',
          bonding_curve_pct: curvePct,
          migration_target: 'Raydium Pool Migration',
          price_sol: 0.0001,
          price_change_pct: 0,
          market_cap_label: `$${Math.max(4200, Math.round((devBuy || 0.05) * 85000)).toLocaleString()}`,
          volume_label: devBuy > 0 ? `$${Math.round(devBuy * 180)}` : '$0',
          holders: walletAddress ? 1 : 0,
        },
      ]);

      if (error) throw error;

      setStatusMsg({
        type: 'ok',
        text: `${normalizedSymbol} published to ${cluster} feed! Check Curves tab.`,
      });

      onDeploySuccess?.({ symbol: normalizedSymbol, name: name.trim() });

      setName('');
      setSymbol('');
      setDescription('');
      setInitialBuySol('0.05');
      setUseBigBang(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to insert token into Supabase.';
      setStatusMsg({ type: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleDeploy}
      className="rounded-2xl border border-sky-300/20 bg-[#071120]/88 p-4 space-y-3.5 shadow-[0_10px_28px_rgba(2,8,20,0.45)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <Rocket className="h-4 w-4 text-cyan-300" />
            <h2 className="text-[15px] font-bold text-white/95">Deploy SPL Token</h2>
          </div>
          <p className="text-[11px] text-slate-400">
            Bonding curve launch • Auto-migrates to Raydium
          </p>
        </div>

        <span className="shrink-0 rounded-lg border border-sky-300/25 bg-[#0A1A30] px-2 py-1 text-[9px] font-bold tracking-wider text-cyan-200 uppercase">
          {cluster}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-slate-300">
            Token Name
          </label>
          <input
            type="text"
            placeholder="Solaris Protocol"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-700/70 bg-[#050C18]/90 px-3 py-2 text-[12px] text-white placeholder-slate-500 focus:border-cyan-300/50 focus:outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-slate-300">
            Ticker
          </label>
          <input
            type="text"
            placeholder="$SOLARIS"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="w-full rounded-xl border border-slate-700/70 bg-[#050C18]/90 px-3 py-2 text-[12px] uppercase text-white placeholder-slate-500 focus:border-cyan-300/50 focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="block text-[11px] font-medium text-slate-300">
          Description
        </label>
        <textarea
          rows={2}
          placeholder="Short utility or meme thesis..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full resize-none rounded-xl border border-slate-700/70 bg-[#050C18]/90 px-3 py-2 text-[12px] text-white placeholder-slate-500 focus:border-cyan-300/50 focus:outline-none"
        />
      </div>

      <div className="space-y-1">
        <label className="block text-[11px] font-medium text-slate-300">
          Initial Dev Buy (SOL)
        </label>
        <input
          type="number"
          min="0"
          step="0.01"
          value={initialBuySol}
          onChange={(e) => setInitialBuySol(e.target.value)}
          className="w-full rounded-xl border border-slate-700/70 bg-[#050C18]/90 px-3 py-2 text-[13px] font-semibold text-white tabular-nums focus:border-cyan-300/50 focus:outline-none"
        />
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-[#141008]/85 px-3 py-2.5">
        <div className="flex items-center gap-2 text-[11px] font-medium text-amber-200/95">
          <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
          <span>BIG BANG Utility: Launch free with 10k $BIGBANG</span>
        </div>
        <input
          type="checkbox"
          checked={useBigBang}
          onChange={(e) => setUseBigBang(e.target.checked)}
          className="h-4 w-4 rounded border-amber-400/40 bg-transparent accent-amber-400"
        />
      </label>

      {statusMsg && (
        <div
          className={`rounded-lg border px-3 py-2 text-[11px] ${
            statusMsg.type === 'ok'
              ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-400/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-xl bg-gradient-to-b from-slate-100/95 via-sky-100/85 to-sky-200/80 py-2.5 text-[12px] font-bold tracking-wider text-slate-900 shadow-[0_2px_12px_rgba(125,211,252,0.16)] transition hover:brightness-105 disabled:opacity-60"
      >
        {submitting
          ? 'PUBLISHING TOKEN...'
          : walletAddress
            ? 'LAUNCH TOKEN NOW'
            : 'LAUNCH TOKEN (TEST FEED)'}
      </button>
    </form>
  );
};

export default DeployTab;
