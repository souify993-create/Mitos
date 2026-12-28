export type MeteoraDbcEnv = {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  ALCHEMY_SOLANA_RPC_URL?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_DEVNET_RPC_URL?: string;
  METEORA_DBC_CONFIG_KEY?: string;
};

type CreateBody = {
  name?: unknown;
  symbol?: unknown;
  creatorAddress?: unknown;
  cluster?: unknown;
  migrationTarget?: unknown;
};

const ROUTE_PATH = '/api/meteora/dbc/create';
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function rpcForCluster(env: MeteoraDbcEnv, cluster: 'mainnet-beta' | 'devnet'): string {
  if (cluster === 'devnet') {
    return env.SOLANA_DEVNET_RPC_URL || 'https://api.devnet.solana.com';
  }
  return env.ALCHEMY_SOLANA_RPC_URL || env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
}

async function checkRpc(rpcUrl: string): Promise<void> {
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLatestBlockhash', params: [{ commitment: 'confirmed' }] }),
  });
  if (!response.ok) throw new Error(`Solana RPC returned HTTP ${response.status}`);
  const payload = (await response.json()) as { result?: unknown; error?: { message?: string } };
  if (payload.error || !payload.result) {
    throw new Error(payload.error?.message || 'Solana RPC did not return a latest blockhash');
  }
}

/**
 * Meteora DBC SDK integration hook.
 *
 * When the server-side DBC SDK adapter is added, build the unsigned transaction
 * here using the validated input, RPC connection, and METEORA_DBC_CONFIG_KEY.
 * Return the actual mint/pool addresses and serialized unsigned transaction.
 * Never fabricate a mint address or return a placeholder transaction.
 */
async function buildMeteoraDbcUnsignedTransaction(
  _input: Required<Pick<CreateBody, 'name' | 'symbol' | 'creatorAddress' | 'cluster' | 'migrationTarget'>>,
  _env: MeteoraDbcEnv,
  _rpcUrl: string,
): Promise<{ mintAddress: string; poolAddress: string; unsignedTxBase64: string } | null> {
  // TODO: wire the Meteora DBC SDK builder and serialize its unsigned transaction to base64.
  return null;
}

export async function handleMeteoraDbcRoute(
  request: Request,
  env: MeteoraDbcEnv,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== ROUTE_PATH) return null;

  if (request.method === 'OPTIONS') return json({ ok: true });
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  let body: CreateBody;
  try {
    body = (await request.json()) as CreateBody;
  } catch {
    return json({ ok: false, error: 'Request body must be valid JSON' }, 400);
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const symbol = typeof body.symbol === 'string' ? body.symbol.trim() : '';
  const creatorAddress = typeof body.creatorAddress === 'string' ? body.creatorAddress.trim() : '';
  const cluster = body.cluster;
  const migrationTarget = typeof body.migrationTarget === 'string' ? body.migrationTarget.trim() : '';

  if (name.length < 2 || name.length > 64) return json({ ok: false, error: 'name must be between 2 and 64 characters' }, 400);
  if (symbol.length < 2 || symbol.length > 12) return json({ ok: false, error: 'symbol must be between 2 and 12 characters' }, 400);
  if (!BASE58.test(creatorAddress)) return json({ ok: false, error: 'creatorAddress must be a valid Solana Base58 address' }, 400);
  if (cluster !== 'mainnet-beta' && cluster !== 'devnet') return json({ ok: false, error: 'cluster must be mainnet-beta or devnet' }, 400);
  if (!migrationTarget || migrationTarget.length > 80) return json({ ok: false, error: 'migrationTarget is required and must be 80 characters or fewer' }, 400);

  const rpcUrl = rpcForCluster(env, cluster);
  try {
    await checkRpc(rpcUrl);
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : 'Solana RPC health check failed' }, 502);
  }

  const normalizedInput = { name, symbol, creatorAddress, cluster, migrationTarget } as const;
  if (!env.METEORA_DBC_CONFIG_KEY) {
    return json({
      mintAddress: null,
      poolAddress: null,
      unsignedTxBase64: null,
      staged: true,
      cluster,
      migrationTarget,
      message: 'Meteora DBC configuration is not set. The launch was staged without creating an on-chain mint.',
    }, 202);
  }

  try {
    const built = await buildMeteoraDbcUnsignedTransaction(normalizedInput, env, rpcUrl);
    if (!built) {
      return json({
        mintAddress: null,
        poolAddress: null,
        unsignedTxBase64: null,
        staged: true,
        cluster,
        migrationTarget,
        message: 'Meteora DBC configuration is present, but the SDK transaction builder is not wired yet. No on-chain mint was created.',
      }, 202);
    }
    return json({ ...built, staged: false, cluster, migrationTarget }, 200);
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : 'Meteora DBC transaction build failed' }, 502);
  }
}
