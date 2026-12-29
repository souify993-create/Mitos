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
  baseToken?: { address?: string; name?: string; symbol?: string };
};

type DexResponse = { pairs?: DexPair[] };
type TokenProfile = { chainId?: string; tokenAddress?: string; icon?: string };

const DEX = 'https://api.dexscreener.com';
const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';

function formatCompactUsd(value?: number): string {
  if (!value || !Number.isFinite(value) || value <= 0) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

function isSolanaPubkey(address?: string): boolean {
  return Boolean(address && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address.trim()));
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`DexScreener request failed (${response.status})`);
  return response.json() as Promise<T>;
}

async function fetchExternalSolanaTokens(limit: number) {
  const [profiles, boosts, topBoosts, search] = await Promise.all([
    fetchJson<TokenProfile[]>(`${DEX}/token-profiles/latest/v1`).catch(() => []),
    fetchJson<TokenProfile[]>(`${DEX}/token-boosts/latest/v1`).catch(() => []),
    fetchJson<TokenProfile[]>(`${DEX}/token-boosts/top/v1`).catch(() => []),
    fetchJson<DexResponse>(`${DEX}/latest/dex/search?q=solana`).catch(() => ({ pairs: [] })),
  ]);

  const profileImages = new Map<string, string>();
  const candidateMints = new Set<string>();
  for (const item of [...profiles, ...boosts, ...topBoosts]) {
    if (item.chainId !== 'solana' || !isSolanaPubkey(item.tokenAddress)) continue;
    candidateMints.add(item.tokenAddress!.trim());
    if (item.icon) profileImages.set(item.tokenAddress!.trim(), item.icon);
  }

  const profileMints = [...candidateMints].slice(0, 30);
  let profilePairs: DexPair[] = [];
  if (profileMints.length) {
    const result = await fetchJson<DexPair[]>(
      `${DEX}/tokens/v1/solana/${profileMints.map(encodeURIComponent).join(',')}`
    ).catch(() => []);
    profilePairs = result;
  }

  const searchPairs = (search.pairs ?? []).filter((pair) => pair.chainId === 'solana');
  const combined = [...profilePairs, ...searchPairs];
  const bestByMint = new Map<string, DexPair>();

  for (const pair of combined) {
    const mint = pair.baseToken?.address?.trim();
    if (pair.chainId !== 'solana' || !isSolanaPubkey(mint) || mint === WRAPPED_SOL_MINT) continue;
    const current = bestByMint.get(mint!);
    const score = (pair.liquidity?.usd ?? 0) * 2 + (pair.volume?.h24 ?? 0);
    const currentScore = current
      ? (current.liquidity?.usd ?? 0) * 2 + (current.volume?.h24 ?? 0)
      : -1;
    if (score > currentScore) bestByMint.set(mint!, pair);
  }

  const ranked = [...bestByMint.entries()]
    .filter(([, pair]) => (pair.liquidity?.usd ?? 0) > 0)
    .sort((a, b) =>
      ((b[1].liquidity?.usd ?? 0) * 2 + (b[1].volume?.h24 ?? 0)) -
      ((a[1].liquidity?.usd ?? 0) * 2 + (a[1].volume?.h24 ?? 0))
    )
    .slice(0, limit);

  return ranked.map(([mint, pair]) => {
    const rawSymbol = (pair.baseToken?.symbol || 'TOK').toUpperCase().replace(/^\$+/, '');
    const name = (pair.baseToken?.name || rawSymbol).slice(0, 48);
    const nativePrice = Number(pair.priceNative);
    const priceSol = Number.isFinite(nativePrice) && nativePrice > 0 ? nativePrice : 0;
    const priceUsd = Number(pair.priceUsd);
    const changePct = Number(pair.priceChange?.h24 ?? pair.priceChange?.m5 ?? 0);
    const marketCap = pair.marketCap ?? pair.fdv ?? 0;
    const volume24h = pair.volume?.h24 ?? 0;
    const liquidity = pair.liquidity?.usd ?? 0;
    const curvePct = Math.max(5, Math.min(99, Math.round((Math.log10(Math.max(liquidity, 100)) - 2) * 24)));

    return {
      name,
      symbol: `$${rawSymbol.slice(0, 10)}`,
      mint_address: mint,
      description: `Imported from ${pair.dexId ?? 'Solana DEX'} (${pair.url ?? 'Solana'}).`,
      image_url: pair.info?.imageUrl ?? profileImages.get(mint) ?? null,
      creator_wallet: null,
      cluster: 'mainnet-beta',
      status: changePct >= 25 ? 'TRENDY' : 'NEW',
      bonding_curve_pct: curvePct,
      migration_target: 'Raydium Pool Migration',
      price_sol: priceSol,
      price_usd: Number.isFinite(priceUsd) && priceUsd > 0 ? priceUsd : null,
      price_change_pct: Number.isFinite(changePct) ? Number(changePct.toFixed(2)) : 0,
      market_cap_label: formatCompactUsd(marketCap),
      volume_label: formatCompactUsd(volume24h),
      holders: 0,
    } satisfies Record<string, unknown>;
  });
}

async function upsertTokensToSupabase(env: Env, rows: Array<Record<string, unknown>>) {
  if (!rows.length) return { inserted: 0, updated: 0 };
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY Worker binding.');
  }

  const baseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  };
  let inserted = 0;
  let updated = 0;

  for (const row of rows) {
    const mint = typeof row.mint_address === 'string' ? row.mint_address : '';
    if (!mint) continue;
    const filter = `mint_address=eq.${encodeURIComponent(mint)}`;
    const lookup = await fetch(`${baseUrl}/rest/v1/tokens?select=id,image_url&${filter}&limit=1`, { headers });
    if (!lookup.ok) throw new Error(`Supabase lookup failed (${lookup.status}): ${await lookup.text()}`);
    const existing = await lookup.json() as Array<{ id: string; image_url?: string | null }>;

    const payload = { ...row };
    if (existing.length && !payload.image_url && existing[0].image_url) {
      payload.image_url = existing[0].image_url;
    }

    const save = existing.length
      ? await fetch(`${baseUrl}/rest/v1/tokens?${filter}`, {
          method: 'PATCH',
          headers: { ...headers, Prefer: 'return=minimal' },
          body: JSON.stringify(payload),
        })
      : await fetch(`${baseUrl}/rest/v1/tokens`, {
          method: 'POST',
          headers: { ...headers, Prefer: 'return=minimal' },
          body: JSON.stringify(payload),
        });
    if (!save.ok) throw new Error(`Supabase save failed (${save.status}): ${await save.text()}`);
    if (existing.length) updated += 1;
    else inserted += 1;
  }
  return { inserted, updated };
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const limit = Math.max(1, Math.min(20, Number(env.BATCH_LIMIT || '20') || 20));
    ctx.waitUntil((async () => {
      const rows = await fetchExternalSolanaTokens(limit);
      await upsertTokensToSupabase(env, rows);
    })());
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/run') {
      try {
        const limit = Math.max(1, Math.min(20, Number(env.BATCH_LIMIT || '20') || 20));
        const rows = await fetchExternalSolanaTokens(limit);
        const result = await upsertTokensToSupabase(env, rows);
        return new Response(JSON.stringify({ ok: true, cluster: 'mainnet-beta', limit, fetched: rows.length, ...result }), {
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Ingest error';
        return new Response(JSON.stringify({ ok: false, error: message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }
    return new Response(JSON.stringify({
      service: 'mintos-token-ingestor',
      schedule: '*/15 * * * * (up to 80 tokens/hour)',
      manualTrigger: '/run',
    }), { headers: { 'Content-Type': 'application/json' } });
  },
};
