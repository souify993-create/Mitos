import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DexChart, extractBasePriceSol } from './components/DexChart';
import { Copy, RefreshCw } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { MintLogo } from './components/MintLogo';
import { TokenCard } from './components/TokenCard';
import { DeployTab } from './components/DeployTab';
import { SwapTab } from './components/SwapTab';
import { BottomNav } from './components/BottomNav';
import { MOCK_TOKENS } from './data/mockTokens';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { getWalletAppKit, isWalletConnectReady, switchWalletCluster } from './lib/walletconnect';
import { MintToken, NavTab, NetworkCluster, TokenFilter } from './types/mintos';

const FILTERS: Array<{ id: TokenFilter; label: string }> = [
  { id: 'live', label: 'Live Tokens' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'new', label: 'New' },
  { id: 'trendy', label: 'Trendy' },
  { id: 'almost-out', label: 'Almost Out' },
];

type SolanaProvider = {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey?: { toString: () => string } }>;
};

type AppKitAccountState = {
  address?: string;
  isConnected?: boolean;
};

type AppKitWithAccountSubscription = {
  open: () => Promise<void> | void;
  subscribeAccount?: (callback: (account: AppKitAccountState) => void) => (() => void) | void;
};

declare global {
  interface Window {
    solana?: SolanaProvider;
    phantom?: { solana?: SolanaProvider };
  }
}

type SupabaseTokenRow = {
  id: string;
  symbol: string;
  name: string;
  mint_address?: string | null;
  description?: string | null;
  image_url?: string | null;
  status?: string | null;
  bonding_curve_pct?: number | null;
  migration_target?: string | null;
  price_sol?: number | string | null;
  price_change_pct?: number | string | null;
  market_cap_label?: string | null;
  volume_label?: string | null;
  holders?: number | null;
  created_at?: string | null;
  cluster?: string | null;
};

type WalletHolding = { mint: string; amount: number; decimals: number };

type TradeRow = {
  id: string;
  token_id?: string | null;
  symbol: string;
  wallet_address: string;
  cluster: string;
  side: 'buy' | 'sell' | string;
  amount_in: number | string;
  slippage_pct: number | string;
  tx_signature?: string | null;
  status: string;
  created_at: string;
};

function getRpcUrl(cluster: NetworkCluster): string {
  return cluster === 'devnet'
    ? 'https://api.devnet.solana.com'
    : 'https://api.mainnet-beta.solana.com';
}

async function rpcCall<T>(url: string, method: string, params: unknown[] = []): Promise<T | null> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return (json?.result ?? null) as T | null;
}

function mapRowToMintToken(row: SupabaseTokenRow): MintToken {
  const rawStatus = (row.status ?? 'NEW').toUpperCase();
  const status: MintToken['status'] =
    rawStatus === 'ALMOST_OUT' ||
    rawStatus === 'TRENDY' ||
    rawStatus === 'LIVE' ||
    rawStatus === 'NEW' ||
    rawStatus === 'UPCOMING'
      ? rawStatus
      : 'NEW';

  const solPrice = Number(row.price_sol ?? 0.0001);
  const pct = Number(row.price_change_pct ?? 0);

  return {
    id: row.id,
    cluster: row.cluster === 'devnet' ? 'devnet' : 'mainnet-beta',
    symbol: row.symbol,
    name: row.name,
    mintAddress: row.mint_address ?? null,
    imageUrl: row.image_url ?? null,
    status,
    bondingCurvePct: Number(row.bonding_curve_pct ?? 0),
    migrationTarget: row.migration_target ?? 'Raydium Pool Migration',
    priceLabel: `${Number.isFinite(solPrice) ? solPrice : 0.0001} SOL`,
    changePctLabel: `${pct >= 0 ? '+' : ''}${pct}%`,
    marketCapLabel: row.market_cap_label ?? '$0',
    volumeLabel: row.volume_label ?? '$0',
    holdersLabel: row.holders != null ? String(row.holders) : undefined,
  };
}

function shortAddr(addr?: string | null): string {
  if (!addr) return '—';
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('curves');
  const [swapDirection, setSwapDirection] = useState<'buy' | 'sell'>('buy');
  const [filter, setFilter] = useState<TokenFilter>('live');
  const [cluster, setCluster] = useState<NetworkCluster>('mainnet-beta');
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [walletHoldings, setWalletHoldings] = useState<WalletHolding[]>([]);
  const [tokens, setTokens] = useState<MintToken[]>(MOCK_TOKENS);
  const [selectedToken, setSelectedToken] = useState<MintToken | null>(MOCK_TOKENS[0] ?? null);
  const [trades, setTrades] = useState<TradeRow[]>([]);
  const [loadingTrades, setLoadingTrades] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const [tps, setTps] = useState<number>(2840);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const loadTokens = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;

    const { data, error } = await supabase
      .from('tokens')
      .select('*')
      .order('created_at', { ascending: false });

    if (error || !data || data.length === 0) return;

    const mapped = (data as SupabaseTokenRow[]).map(mapRowToMintToken);
    setTokens(mapped);
    setSelectedToken((prev) => {
      if (!prev) return mapped[0] ?? null;
      return mapped.find((t) => t.id === prev.id) ?? mapped[0] ?? null;
    });
  }, []);

  const loadTrades = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;

    setLoadingTrades(true);
    try {
      const { data, error } = await supabase
        .from('trades')
        .select('*')
        .eq('cluster', cluster)
        .order('created_at', { ascending: false })
        .limit(20);

      if (!error && Array.isArray(data)) {
        setTrades(data as TradeRow[]);
      }
    } finally {
      setLoadingTrades(false);
    }
  }, [cluster]);

  useEffect(() => {
    getWalletAppKit();
  }, []);

  useEffect(() => {
    const modal = getWalletAppKit() as AppKitWithAccountSubscription | null;
    if (!modal?.subscribeAccount) return;

    const unsubscribe = modal.subscribeAccount((account) => {
      if (account?.isConnected && account.address) {
        setWalletAddress(account.address);
      } else if (account && account.isConnected === false) {
        setWalletAddress(null);
        setSolBalance(null);
      }
    });

    return () => {
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let cancelled = false;

    const run = async () => {
      if (cancelled) return;
      await loadTokens();
    };

    run();

    const channel = supabase
      .channel('mintos-tokens-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tokens' },
        () => {
          loadTokens();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [loadTokens]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let cancelled = false;

    const run = async () => {
      if (cancelled) return;
      await loadTrades();
    };

    run();

    const channel = supabase
      .channel(`mintos-trades-${cluster}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trades' },
        () => {
          loadTrades();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [cluster, loadTrades]);

  useEffect(() => {
    let cancelled = false;
    const rpcUrl = getRpcUrl(cluster);

    const fetchTps = async () => {
      try {
        const samples = await rpcCall<Array<{ numTransactions: number; samplePeriodSecs: number }>>(
          rpcUrl,
          'getRecentPerformanceSamples',
          [1]
        );
        const first = samples?.[0];
        if (!cancelled && first && first.samplePeriodSecs > 0) {
          setTps(Math.round(first.numTransactions / first.samplePeriodSecs));
        }
      } catch {
        // Keep last known TPS on transient rate limits
      }
    };

    fetchTps();
    const timer = window.setInterval(fetchTps, 20000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [cluster]);

  useEffect(() => {
    if (!walletAddress) return;
    let cancelled = false;
    const rpcUrl = getRpcUrl(cluster);

    const fetchBalance = async () => {
      try {
        const result = await rpcCall<{ value?: number }>(rpcUrl, 'getBalance', [walletAddress]);
        if (!cancelled && typeof result?.value === 'number') {
          setSolBalance(result.value / 1_000_000_000);
        }
      } catch {
        // Keep current balance if RPC throttles
      }
    };

    fetchBalance();
    return () => {
      cancelled = true;
    };
  }, [walletAddress, cluster]);

  useEffect(() => {
    if (!walletAddress) {
      setWalletHoldings([]);
      return;
    }
    let cancelled = false;
    const loadHoldings = async () => {
      try {
        const response = await rpcCall<{
          value?: Array<{
            account?: {
              data?: {
                parsed?: {
                  info?: {
                    mint?: string;
                    tokenAmount?: { uiAmount?: number | null; uiAmountString?: string; decimals?: number };
                  };
                };
              };
            };
          }>;
        }>(getRpcUrl(cluster), 'getTokenAccountsByOwner', [
          walletAddress,
          { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
          { encoding: 'jsonParsed' },
        ]);
        const holdings = (response?.value ?? []).map((entry) => {
          const info = entry.account?.data?.parsed?.info;
          return {
            mint: info?.mint ?? '',
            amount: Number(info?.tokenAmount?.uiAmount ?? info?.tokenAmount?.uiAmountString ?? 0),
            decimals: Number(info?.tokenAmount?.decimals ?? 0),
          };
        }).filter((item) => item.mint && Number.isFinite(item.amount) && item.amount > 0);
        if (!cancelled) setWalletHoldings(holdings);
      } catch {
        if (!cancelled) setWalletHoldings([]);
      }
    };
    void loadHoldings();
    return () => { cancelled = true; };
  }, [walletAddress, cluster]);

  const handleConnectWallet = async () => {
    const modal = getWalletAppKit() as AppKitWithAccountSubscription | null;
    if (modal) {
      await modal.open();
      return;
    }

    const provider = window.phantom?.solana ?? window.solana;
    if (!provider?.connect) {
      showToast('Open in Phantom or Trust Wallet browser to connect.');
      return;
    }

    try {
      const resp = await provider.connect();
      const pubkey = resp?.publicKey?.toString();
      if (pubkey) {
        setWalletAddress(pubkey);
        setSolBalance(0);
        showToast(`Connected ${pubkey.slice(0, 4)}...${pubkey.slice(-4)}`);
      }
    } catch {
      showToast('Wallet connection cancelled.');
    }
  };

  const featuredToken = useMemo(
    () => tokens.find((t) => t.status === 'ALMOST_OUT') ?? tokens[0],
    [tokens]
  );

  const trendyTokens = useMemo(
    () =>
      tokens.filter(
        (t) => t.id !== featuredToken?.id && (t.status === 'TRENDY' || t.status === 'LIVE')
      ),
    [tokens, featuredToken]
  );

  const newTokens = useMemo(
    () => tokens.filter((t) => t.status === 'NEW'),
    [tokens]
  );

  const upcomingTokens = useMemo(
    () => tokens.filter((t) => t.status === 'UPCOMING'),
    [tokens]
  );

  const filteredTokens = useMemo(() => {
    switch (filter) {
      case 'upcoming':
        return upcomingTokens;
      case 'new':
        return newTokens;
      case 'trendy':
        return tokens.filter((t) => t.status === 'TRENDY' || t.status === 'ALMOST_OUT');
      case 'almost-out':
        return tokens.filter((t) => t.bondingCurvePct >= 65);
      case 'live':
      default:
        return tokens.filter((t) => t.id !== featuredToken?.id);
    }
  }, [filter, tokens, featuredToken, upcomingTokens, newTokens]);

  const tokenTrades = useMemo(() => {
    if (!selectedToken) return trades;
    const sym = selectedToken.symbol.toUpperCase();
    const matched = trades.filter((tr) => tr.symbol?.toUpperCase() === sym);
    return matched.length > 0 ? matched : trades;
  }, [trades, selectedToken]);

  const handleTradeToken = (token: MintToken) => {
    setSelectedToken(token);
    setActiveTab('dex');
  };

  const handleViewChart = (token: MintToken) => {
    setSelectedToken(token);
    setActiveTab('dex');
  };

  const handleCopyMint = async (value: string) => {
    try {
      await navigator.clipboard?.writeText(value);
      showToast('Copied mint / identifier');
    } catch {
      showToast('Unable to copy');
    }
  };

  return (
    <div className="min-h-screen w-full mintos-grid-bg text-white pb-24 flex justify-center">
      <div className="w-full max-w-md mx-auto">
        <TopBar
          walletAddress={walletAddress}
          solBalance={solBalance}
          tps={tps}
          cluster={cluster}
          onConnectClick={handleConnectWallet}
          onToggleCluster={() => {
            const next: NetworkCluster =
              cluster === 'mainnet-beta' ? 'devnet' : 'mainnet-beta';
            setCluster(next);
            void switchWalletCluster(next);
            showToast(`Switched RPC cluster to ${next}`);
          }}
        />

        <main className="px-3 space-y-3">
          <MintLogo />

          {toast && (
            <div className="rounded-xl border border-cyan-300/40 bg-[#0A182E]/95 px-3 py-2 text-[11px] font-medium text-cyan-100 shadow-[0_0_16px_rgba(56,189,248,0.25)]">
              {toast}
            </div>
          )}

          {activeTab === 'curves' && (
            <>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {FILTERS.map((f) => {
                  const active = filter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilter(f.id)}
                      className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[11px] font-semibold transition ${
                        active
                          ? 'mintos-pill-active text-white'
                          : 'border border-slate-700/80 bg-[#091120]/85 text-slate-300 hover:border-cyan-400/40'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {filter === 'live' ? (
                <div className="space-y-3">
                  {featuredToken && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold tracking-widest text-emerald-300 uppercase">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        ALMOST OUT · GRADUATING SOON
                      </div>
                      <TokenCard
                        token={featuredToken}
                        featured
                        onTrade={handleTradeToken}
                        onViewChart={handleViewChart}
                      />
                    </div>
                  )}

                  {trendyTokens.length > 0 && (
                    <div className="space-y-2">
                      <div className="px-1 text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                        TRENDY &amp; LIVE
                      </div>
                      {trendyTokens.map((token) => (
                        <TokenCard
                          key={token.id}
                          token={token}
                          onTrade={handleTradeToken}
                          onViewChart={handleViewChart}
                        />
                      ))}
                    </div>
                  )}

                  {newTokens.length > 0 && (
                    <div className="space-y-2">
                      <div className="px-1 text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                        NEWLY LAUNCHED
                      </div>
                      {newTokens.map((token) => (
                        <TokenCard
                          key={token.id}
                          token={token}
                          onTrade={handleTradeToken}
                          onViewChart={handleViewChart}
                        />
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="px-1 text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                      UPCOMING / WHITELIST
                    </div>
                    {upcomingTokens.map((token) => (
                      <TokenCard
                        key={token.id}
                        token={token}
                        onTrade={handleTradeToken}
                        onViewChart={handleViewChart}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => setActiveTab('deploy')}
                      className="w-full rounded-xl border border-amber-400/30 bg-[#12100A]/90 px-3 py-2.5 text-center text-[11px] font-semibold text-amber-200 hover:border-amber-300/60"
                    >
                      BIG BANG Utility: Launch free with 10k $BIGBANG
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredTokens.map((token) => (
                    <TokenCard
                      key={token.id}
                      token={token}
                      onTrade={handleTradeToken}
                      onViewChart={handleViewChart}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'deploy' && (
            <DeployTab
              walletAddress={walletAddress}
              cluster={cluster}
              onDeploySuccess={({ symbol, mintAddress, cluster: deployedCluster }) => {
                showToast(mintAddress
                  ? `${symbol} launched on ${deployedCluster}`
                  : `${symbol} saved as a staged draft; no on-chain mint was created`);
                void loadTokens();
              }}
            />
          )}

          {activeTab === 'swap' && (
            <SwapTab
              tokens={tokens}
              selectedToken={selectedToken}
              walletAddress={walletAddress}
              cluster={cluster}
              initialDirection={swapDirection}
            />
          )}

          {activeTab === 'dex' && (
            <div className="mintos-card rounded-2xl p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {selectedToken?.imageUrl ? (
                    <img
                      src={selectedToken.imageUrl}
                      alt={selectedToken.name}
                      className="h-10 w-10 rounded-full border border-sky-300/25 object-cover bg-[#0E1E36] shrink-0"
                    />
                  ) : null}
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-bold text-white truncate">
                      {selectedToken?.symbol ?? '$SOLARIS'}
                    </h2>
                    <p className="text-[11px] text-slate-400 truncate">
                      {selectedToken?.migrationTarget ?? 'Raydium Pool Migration'} · {cluster}
                    </p>
                  </div>
                </div>
                <span className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 shrink-0">
                  {selectedToken?.bondingCurvePct ?? 94}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                <div className="rounded-xl border border-sky-300/15 bg-[#050A14] p-3">
                  <div className="text-[10px] text-slate-400">Market Cap</div>
                  <div className="mt-0.5 font-bold text-white tabular-nums">
                    {selectedToken?.marketCapLabel ?? '$61,800'}
                  </div>
                </div>
                <div className="rounded-xl border border-sky-300/15 bg-[#050A14] p-3">
                  <div className="text-[10px] text-slate-400">Volume</div>
                  <div className="mt-0.5 font-bold text-white tabular-nums">
                    {selectedToken?.volumeLabel ?? '$34.2K'}
                  </div>
                </div>
                <div className="rounded-xl border border-sky-300/15 bg-[#050A14] p-3">
                  <div className="text-[10px] text-slate-400">Est. Price</div>
                  <div className="mt-0.5 font-bold text-cyan-200 tabular-nums">
                    {selectedToken?.priceLabel ?? '0.0001 SOL'}
                  </div>
                </div>
                              <DexChart
                symbol={selectedToken?.symbol ?? '$SOLARIS'}
                basePriceSol={extractBasePriceSol(selectedToken?.priceLabel)}
                bondingCurvePct={selectedToken?.bondingCurvePct ?? 0}
                trades={tokenTrades}
              />
          
                <div className="rounded-xl border border-sky-300/15 bg-[#050A14] p-3">
                  <div className="text-[10px] text-slate-400">Mint / ID</div>
                  <button
                    type="button"
                    onClick={() => selectedToken?.mintAddress && void handleCopyMint(selectedToken.mintAddress)}
                    className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-slate-200 hover:text-cyan-200"
                  >
                    <span>{shortAddr(selectedToken?.mintAddress)}</span>
                    <Copy className="h-3 w-3 text-slate-400" />
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold tracking-wider text-slate-300 uppercase">
                    Recent Trades
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadTrades()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-[#050A14] px-2 py-1 text-[10px] text-cyan-200 hover:border-cyan-400/40"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingTrades ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {!isSupabaseConfigured ? (
                  <div className="rounded-xl border border-slate-800 bg-[#050A14] p-3 text-[11px] text-slate-400">
                    Supabase not configured; showing local fallback telemetry.
                  </div>
                ) : tokenTrades.length === 0 ? (
                  <div className="rounded-xl border border-slate-800 bg-[#050A14] p-3 text-[11px] text-slate-400">
                    No trades recorded on {cluster} yet. Stage a swap in the Swap tab to test.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5">
                    {tokenTrades.map((tr) => (
                      <div
                        key={tr.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-[#050A14] px-3 py-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-bold uppercase ${
                                tr.side === 'buy' ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {tr.side}
                            </span>
                            <span className="font-semibold text-white">{tr.symbol}</span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-300">
                              {tr.status}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-slate-400 truncate">
                            {shortAddr(tr.wallet_address)}
                          </div>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <div className="font-semibold text-cyan-200">{tr.amount_in}</div>
                          <div className="text-[10px] text-slate-400">{tr.slippage_pct}% slip</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="fixed bottom-[76px] left-0 right-0 z-20 mx-auto grid max-w-md grid-cols-2 gap-3 border-t border-slate-800 bg-[#05080F] px-4 py-3">
                <button
                  type="button"
                  onClick={() => { setSwapDirection('buy'); setActiveTab('swap'); }}
                  className="rounded-lg bg-[#16A36A] py-3 text-sm font-semibold text-white active:bg-[#128657]"
                >
                  Buy
                </button>
                <button
                  type="button"
                  onClick={() => { setSwapDirection('sell'); setActiveTab('swap'); }}
                  className="rounded-lg bg-[#D94B55] py-3 text-sm font-semibold text-white active:bg-[#B83B45]"
                >
                  Sell
                </button>
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-4">
              <section className="mintos-card rounded-xl p-4 space-y-2">
                <div className="text-xs text-slate-400">Total wallet balance</div>
                <div className="text-3xl font-semibold tabular-nums text-white">
                  {solBalance === null ? '—' : solBalance.toFixed(5)} <span className="text-base text-slate-400">SOL</span>
                </div>
                <div className="font-mono text-[11px] text-slate-500 break-all">{walletAddress ?? 'Connect wallet to view assets'}</div>
              </section>
              <section className="mintos-card rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Your assets</h2>
                  <span className="text-xs text-slate-500">{walletHoldings.length} tokens</span>
                </div>
                {!walletAddress ? (
                  <p className="text-xs text-slate-400">Connect your wallet to view token balances.</p>
                ) : walletHoldings.length === 0 ? (
                  <p className="text-xs text-slate-400">No SPL token balances found on {cluster}.</p>
                ) : walletHoldings.map((holding) => {
                  const token = tokens.find((item) => item.mintAddress === holding.mint);
                  return (
                    <div key={holding.mint} className="flex items-center gap-3 border-t border-slate-800 pt-3">
                      {token?.imageUrl ? (
                        <img src={token.imageUrl} alt="" className="h-10 w-10 rounded-full object-cover bg-slate-800" />
                      ) : (
                        <div className="h-10 w-10 rounded-full bg-slate-800 flex items-center justify-center text-xs font-semibold text-slate-300">
                          {(token?.symbol ?? 'SPL').replace('
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2">
                <span className="shrink-0 text-slate-400">RPC Cluster</span>
                <span className="font-semibold text-cyan-200 text-right">{cluster}</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2">
                <span className="shrink-0 text-slate-400">WalletConnect</span>
                <span className="font-semibold text-cyan-200 text-right">
                  {isWalletConnectReady() ? 'Configured' : 'Missing Project ID'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2">
                <span className="shrink-0 text-slate-400">Supabase Feed</span>
                <span className="font-semibold text-white text-right">
                  {isSupabaseConfigured ? 'Connected' : 'Local Mock Fallback'}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="shrink-0 text-slate-400">Wallet</span>
                <span className="min-w-0 font-mono text-[11px] text-slate-200 break-all text-right">
                  {walletAddress ?? 'Not connected'}
                </span>
              </div>
              </section>
            </div>
          )}
        </main>
      </div>

      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}

export default App;
, '').slice(0, 3)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-white">{token?.name ?? shortAddr(holding.mint)}</div>
                        <div className="text-xs text-slate-500">{token?.symbol ?? holding.mint}</div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="text-sm font-medium text-white">{holding.amount.toLocaleString(undefined, { maximumFractionDigits: 6 })}</div>
                        <div className="text-[10px] text-slate-500">tokens</div>
                      </div>
                    </div>
                  );
                })}
              </section>
              <section className="mintos-card rounded-xl p-4 space-y-3 text-xs">
                <h2 className="text-sm font-semibold text-white">Settings &amp; network</h2>
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2">
                <span className="shrink-0 text-slate-400">RPC Cluster</span>
                <span className="font-semibold text-cyan-200 text-right">{cluster}</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2">
                <span className="shrink-0 text-slate-400">WalletConnect</span>
                <span className="font-semibold text-cyan-200 text-right">
                  {isWalletConnectReady() ? 'Configured' : 'Missing Project ID'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2">
                <span className="shrink-0 text-slate-400">Supabase Feed</span>
                <span className="font-semibold text-white text-right">
                  {isSupabaseConfigured ? 'Connected' : 'Local Mock Fallback'}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="shrink-0 text-slate-400">Wallet</span>
                <span className="min-w-0 font-mono text-[11px] text-slate-200 break-all text-right">
                  {walletAddress ?? 'Not connected'}
                </span>
              </div>
            </div>
          )}
        </main>
      </div>

      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}

export default App;
