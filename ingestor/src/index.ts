export interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  BATCH_LIMIT?: string;
}

type DexPair = {
  chainId?: string;
  dexId?: string;
  url?: string;
  priceUsd?: string;
  priceNative?: string;
  priceChange?: { h24?: number; m5?: number };
  volume?: { h24?: number; m5?: number };
  liquidity?: { usd?: number };
  fdv?: number;
  marketCap?: number;
  info?: { imageUrl?: string };
  baseToken?: {
    address?: string;
    name?: string;
    symbol?: string;
  };
};

type DexResponse = {
  pairs?: DexPair[];
};

function formatCompactUsd(val?: number): string {
  if (!val || !Number.isFinite(val) || val <= 0) return '$0';
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

function isSolanaPubkey(addr?: string): boolean {
  if (!addr) return false;
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr.trim());
}

async function fetchExternalSolanaTokens(limit: number) {
  const endpoint = 'https://api.dexscreener.com/latest/dex/search?q=solana';
  const res = await fetch(endpoint, {
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error(`DexScreener fetch failed: ${res.status}`);
  }

  const data = (await res.json()) as DexResponse;
  const pairs = Array.isArray(data?.pairs) ? data.pairs : [];

  const seen = new Set<string>();
  const rows: Array<Record<string, unknown>> = [];

  for (const pair of pairs) {
    if (pair.chainId !== 'solana') continue;
    const mint = pair.baseToken?.address?.trim();
    if (!mint || !isSolanaPubkey(mint) || seen.has(mint)) continue;

    seen.add(mint);

    const rawSymbol = (pair.baseToken?.symbol || 'TOK').toUpperCase().replace(/^\$+/, '');
    const name = (pair.baseToken?.name || rawSymbol).slice(0, 48);
    const nativePrice = Number(pair.priceNative);
    const priceSol = Number.isFinite(nativePrice) && nativePrice > 0 ? nativePrice : 0.0001;
    const changePct = Number(pair.priceChange?.h24 ?? pair.priceChange?.m5 ?? 0);
    const mcap = pair.marketCap ?? pair.fdv ?? 0;
    const vol24 = pair.volume?.h24 ?? pair.volume?.m5 ?? 0;
    const liqUsd = pair.liquidity?.usd ?? 0;

    const curvePct = Math.max(
      5,
      Math.min(99, Math.round((Math.log10(Math.max(liqUsd, 100)) - 2) * 24))
    );

    rows.push({
      name,
      symbol: `$${rawSymbol.slice(0, 10)}`,
      mint_address: mint,
      description: `Imported from ${pair.dexId ?? 'DEX'} (${pair.url ?? 'Solana'}).`,
      image_url: pair.info?.imageUrl ?? null,
      creator_wallet: null,
      cluster: 'mainnet-beta',
      status: changePct >= 25 ? 'TRENDY' : 'NEW',
      bonding_curve_pct: curvePct,
      migration_target: 'Raydium Pool Migration',
      price_sol: priceSol,
      price_change_pct: Number.isFinite(changePct) ? Number(changePct.toFixed(2)) : 0,
      market_cap_label: formatCompactUsd(mcap),
      volume_label: formatCompactUsd(vol24),
      holders: 0,
    });

    if (rows.length >= limit) break;
  }

  return rows;
}

async function upsertTokensToSupabase(env: Env, rows: Array<Record<string, unknown>>) {
  if (rows.length === 0) return { inserted: 0 };

  const url = `${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/tokens?on_conflict=mint_address`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify(rows),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase upsert failed (${res.status}): ${errText}`);
  }

  const saved = (await res.json()) as unknown[];
  return { inserted: Array.isArray(saved) ? saved.length : rows.length };
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const limit = Math.max(1, Math.min(20, Number(env.BATCH_LIMIT || '5') || 5));
    ctx.waitUntil(
      (async () => {
        const rows = await fetchExternalSolanaTokens(limit);
        await upsertTokensToSupabase(env, rows);
      })()
    );
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/run') {
      try {
        const limit = Math.max(1, Math.min(20, Number(env.BATCH_LIMIT || '5') || 5));
        const rows = await fetchExternalSolanaTokens(limit);
        const result = await upsertTokensToSupabase(env, rows);
        return new Response(
          JSON.stringify({ ok: true, cluster: 'mainnet-beta', limit, ...result }),
          { headers: { 'Content-Type': 'application/json' } }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Ingest error';
        return new Response(JSON.stringify({ ok: false, error: msg }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response(
      JSON.stringify({
        service: 'mintos-token-ingestor',
        schedule: '*/15 * * * * (~20 tokens/hour)',
        manualTrigger: '/run',
      }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  },
};
