import type { NetworkCluster } from '../types/mintos';

export type MeteoraDeployInput = {
  name: string;
  symbol: string;
  description?: string;
  imageUrl?: string | null;
  creatorAddress: string;
  cluster: NetworkCluster;
  migrationTarget: string;
  existingMintAddress?: string;
};

export type MeteoraDeployResult = {
  mode: 'onchain' | 'staged';
  mintAddress: string | null;
  poolAddress: string | null;
  unsignedTxBase64: string | null;
  txSignature: string | null;
  cluster: NetworkCluster;
  migrationTarget: string;
  message: string;
};

const BASE58_MINT_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const METEORA_DBC_ENDPOINT = '/api/meteora/dbc/create';

export function isValidSolanaMint(value?: string | null): boolean {
  return Boolean(value && BASE58_MINT_REGEX.test(value.trim()));
}

export async function createOrStageMeteoraDbcToken(
  input: MeteoraDeployInput,
): Promise<MeteoraDeployResult> {
  const cleanExistingMint = input.existingMintAddress?.trim();
  if (cleanExistingMint && isValidSolanaMint(cleanExistingMint)) {
    return {
      mode: 'onchain',
      mintAddress: cleanExistingMint,
      poolAddress: null,
      unsignedTxBase64: null,
      txSignature: null,
      cluster: input.cluster,
      migrationTarget: input.migrationTarget,
      message: `تم ربط Mint Address موجود مسبقاً (${cleanExistingMint.slice(0, 8)}...).`,
    };
  }

  const response = await fetch(METEORA_DBC_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name.trim(),
      symbol: input.symbol.trim(),
      description: input.description?.trim() || '',
      imageUrl: input.imageUrl || null,
      creatorAddress: input.creatorAddress,
      cluster: input.cluster,
      migrationTarget: input.migrationTarget,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    mintAddress?: string | null;
    poolAddress?: string | null;
    unsignedTxBase64?: string | null;
    staged?: boolean;
    cluster?: NetworkCluster;
    migrationTarget?: string;
    message?: string;
    error?: string;
  };

  if (!response.ok && response.status !== 202) {
    throw new Error(data.error || `Meteora DBC request failed (${response.status})`);
  }

  const mintAddress = isValidSolanaMint(data.mintAddress) ? data.mintAddress!.trim() : null;
  const hasUnsignedTransaction = Boolean(data.unsignedTxBase64);
  const mode = mintAddress && hasUnsignedTransaction && !data.staged ? 'onchain' : 'staged';

  return {
    mode,
    mintAddress,
    poolAddress: data.poolAddress ?? null,
    unsignedTxBase64: data.unsignedTxBase64 ?? null,
    txSignature: null,
    cluster: data.cluster ?? input.cluster,
    migrationTarget: data.migrationTarget ?? input.migrationTarget,
    message: data.message || (mode === 'onchain'
      ? 'تم تجهيز معاملة Meteora DBC للتوقيع.'
      : 'تم تجهيز الإطلاق كمسودة؛ لم يتم إنشاء Mint على البلوكشين.'),
  };
}
