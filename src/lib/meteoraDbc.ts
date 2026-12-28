import type { NetworkCluster } from '../types/mintos';

export type MeteoraDeployInput = {
  name: string;
  symbol: string;
  description?: string;
  imageUrl?: string | null;
  metadataUri?: string;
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

  if (input.cluster !== 'devnet') {
    return {
      mode: 'staged',
      mintAddress: null,
      poolAddress: null,
      unsignedTxBase64: null,
      txSignature: null,
      cluster: input.cluster,
      migrationTarget: 'Meteora DAMM V2',
      message: 'تم حفظ الإطلاق كمسودة. إنشاء Meteora DBC على Mainnet غير مفعّل قبل إكمال اختبار Devnet.',
    };
  }

  const { launchMeteoraDbcToken } = await import('./meteoraDbcLaunch');
  const launched = await launchMeteoraDbcToken({
    name: input.name,
    symbol: input.symbol,
    metadataUri: input.metadataUri || '',
    creatorAddress: input.creatorAddress,
    cluster: input.cluster,
  });

  return {
    mode: 'onchain',
    mintAddress: launched.mintAddress,
    poolAddress: launched.poolAddress,
    unsignedTxBase64: null,
    txSignature: launched.poolSignature,
    cluster: input.cluster,
    migrationTarget: 'Meteora DAMM V2',
    message: `تم تأكيد إنشاء Meteora DBC على Devnet. Mint: ${launched.mintAddress} | Config: ${launched.configAddress}`,
  };
}
