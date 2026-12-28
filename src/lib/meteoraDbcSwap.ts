import BN from 'bn.js';
import {
  ActivationType,
  DynamicBondingCurveClient,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import { Connection, PublicKey, Transaction } from '@solana/web3.js';
import { getSolanaSignerProvider } from './walletconnect';
import type { NetworkCluster } from '../types/mintos';

function getRpcUrl(cluster: NetworkCluster): string {
  if (cluster === 'devnet') return 'https://api.devnet.solana.com';
  return import.meta.env.VITE_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
}
const SOL_DECIMALS = 9;
const TOKEN_DECIMALS = 6;

type SwapDirection = 'buy' | 'sell';
type WalletSigner = {
  signTransaction?: (transaction: Transaction) => Promise<Transaction>;
};

function toBaseUnits(value: string, decimals: number): BN {
  const clean = value.trim();
  if (!/^\d+(\.\d*)?$/.test(clean)) {
    throw new Error('أدخل كمية رقمية صحيحة.');
  }
  const [whole, fraction = ''] = clean.split('.');
  if (fraction.length > decimals) {
    throw new Error(`الحد الأقصى ${decimals} أرقام بعد الفاصلة.`);
  }
  return new BN(whole + fraction.padEnd(decimals, '0'));
}

function fromBaseUnits(value: BN, decimals: number): string {
  const raw = value.toString().padStart(decimals + 1, '0');
  const whole = raw.slice(0, -decimals);
  const fraction = raw.slice(-decimals).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

async function loadPool(mintAddress: string, cluster: NetworkCluster) {
  const connection = new Connection(getRpcUrl(cluster), 'confirmed');
  const client = new DynamicBondingCurveClient(connection, 'confirmed');
  const baseMint = new PublicKey(mintAddress);
  const poolAccount = await client.state.getPoolByBaseMint(baseMint);
  if (!poolAccount) {
    throw new Error('لم نعثر على Meteora DBC Pool لهذا التوكن على الشبكة المحددة.');
  }
  const virtualPool = await client.state.getPool(poolAccount.publicKey);
  if (!virtualPool) {
    throw new Error('تعذر تحميل بيانات Meteora Pool.');
  }
  const config = await client.state.getPoolConfig(virtualPool.poolState.config);
  if (!config) {
    throw new Error('تعذر تحميل إعدادات منحنى التداول.');
  }
  const slot = await connection.getSlot('confirmed');
  const currentPointValue =
    config.activationType === ActivationType.Timestamp
      ? await connection.getBlockTime(slot)
      : slot;
  if (currentPointValue == null) {
    throw new Error('تعذر تحديد وقت/موضع منحنى التداول من Devnet.');
  }
  return {
    connection,
    client,
    pool: poolAccount,
    virtualPool,
    config,
    currentPoint: new BN(currentPointValue),
  };
}

export async function getMeteoraDbcQuote(params: {
  mintAddress: string;
  cluster: NetworkCluster;
  direction: SwapDirection;
  amount: string;
  slippageBps: number;
}): Promise<{ outputAmount: string; minimumAmountOut: string }> {
  const state = await loadPool(params.mintAddress, params.cluster);
  const amountIn = toBaseUnits(
    params.amount,
    params.direction === 'buy' ? SOL_DECIMALS : TOKEN_DECIMALS,
  );
  const quote = state.client.pool.swapQuote({
    virtualPool: state.virtualPool,
    config: state.config,
    swapBaseForQuote: params.direction === 'sell',
    amountIn,
    slippageBps: params.slippageBps,
    hasReferral: false,
    eligibleForFirstSwapWithMinFee: false,
    currentPoint: state.currentPoint,
  });
  const outputDecimals = params.direction === 'buy' ? TOKEN_DECIMALS : SOL_DECIMALS;
  return {
    outputAmount: fromBaseUnits(quote.outputAmount, outputDecimals),
    minimumAmountOut: fromBaseUnits(quote.minimumAmountOut, outputDecimals),
  };
}

export async function executeMeteoraDbcSwap(params: {
  mintAddress: string;
  cluster: NetworkCluster;
  walletAddress: string;
  direction: SwapDirection;
  amount: string;
  slippageBps: number;
}): Promise<string> {
  const signer = getSolanaSignerProvider() as WalletSigner | null;
  if (!signer?.signTransaction) {
    throw new Error('المحفظة المتصلة لا تدعم توقيع معاملات Solana.');
  }
  const state = await loadPool(params.mintAddress, params.cluster);
  const amountIn = toBaseUnits(
    params.amount,
    params.direction === 'buy' ? SOL_DECIMALS : TOKEN_DECIMALS,
  );
  const quote = state.client.pool.swapQuote({
    virtualPool: state.virtualPool,
    config: state.config,
    swapBaseForQuote: params.direction === 'sell',
    amountIn,
    slippageBps: params.slippageBps,
    hasReferral: false,
    eligibleForFirstSwapWithMinFee: false,
    currentPoint: state.currentPoint,
  });
  const transaction = await state.client.pool.swap({
    owner: new PublicKey(params.walletAddress),
    pool: state.pool.publicKey,
    amountIn,
    minimumAmountOut: quote.minimumAmountOut,
    swapBaseForQuote: params.direction === 'sell',
    referralTokenAccount: null,
  });
  if (!(transaction instanceof Transaction)) {
    throw new Error('أعاد Meteora معاملة بصيغة غير مدعومة.');
  }
  const latest = await state.connection.getLatestBlockhash('confirmed');
  transaction.feePayer = new PublicKey(params.walletAddress);
  transaction.recentBlockhash = latest.blockhash;
  const signed = await signer.signTransaction(transaction);
  const signature = await state.connection.sendRawTransaction(signed.serialize(), {
    skipPreflight: false,
    preflightCommitment: 'confirmed',
    maxRetries: 3,
  });
  const confirmation = await state.connection.confirmTransaction(
    { signature, blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight },
    'confirmed',
  );
  if (confirmation.value.err) {
    throw new Error(`فشلت معاملة التداول: ${JSON.stringify(confirmation.value.err)}`);
  }
  return signature;
}
