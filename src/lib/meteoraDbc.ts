import { NetworkCluster } from '../types/mintos';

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
  txSignature: string | null;
  message: string;
};

const BASE58_MINT_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidSolanaMint(value?: string | null): boolean {
  if (!value) return false;
  return BASE58_MINT_REGEX.test(value.trim());
}

const METEORA_DBC_ENDPOINT = (
  import.meta.env.VITE_METEORA_DBC_API_URL || '/api/meteora/dbc/create'
).trim();

export async function createOrStageMeteoraDbcToken(
  input: MeteoraDeployInput
): Promise<MeteoraDeployResult> {
  const cleanExistingMint = input.existingMintAddress?.trim();
  if (cleanExistingMint && isValidSolanaMint(cleanExistingMint)) {
    return {
      mode: 'onchain',
      mintAddress: cleanExistingMint,
      poolAddress: null,
      txSignature: null,
      message: `تم ربط Mint Address موجود مسبقاً (${cleanExistingMint.slice(0, 8)}...).`,
    };
  }

  try {
    const res = await fetch(METEORA_DBC_ENDPOINT, {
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

    if (!res.ok) {
      return {
        mode: 'staged',
        mintAddress: null,
        poolAddress: null,
        txSignature: null,
        message: `تم تجهيز الإطلاق في قاعدة البيانات (مسار Meteora DBC الخادمي غير مفعّل بعد: ${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      mintAddress?: string;
      poolAddress?: string;
      txSignature?: string;
      unsignedTxBase64?: string;
    };

    const mint = isValidSolanaMint(data.mintAddress) ? data.mintAddress!.trim() : null;

    return {
      mode: mint ? 'onchain' : 'staged',
      mintAddress: mint,
      poolAddress: data.poolAddress ?? null,
      txSignature: data.txSignature ?? null,
      message: mint
        ? `تم إنشاء التوكن وربط Mint (${mint.slice(0, 8)}...) على ${input.cluster}.`
        : 'تم تجهيز مسودة Meteora DBC بانتظار التوقيع النهائي.',
    };
  } catch {
    return {
      mode: 'staged',
      mintAddress: null,
      poolAddress: null,
      txSignature: null,
      message:
        'تم حفظ التوكن كمسودة (staged) في Supabase؛ أضف مسار /api/meteora/dbc/create لتوليد Mint حقيقي.',
    };
  }
}
