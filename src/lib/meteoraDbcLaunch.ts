import {
  ActivationType,
  BaseFeeMode,
  buildCurve,
  CollectFeeMode,
  DynamicBondingCurveClient,
  deriveDbcPoolAddress,
  MigrationFeeOption,
  MigrationOption,
  TokenAuthorityOption,
  TokenDecimal,
  TokenType,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from '@solana/web3.js';
import { getSolanaSignerProvider } from './walletconnect';
import type { NetworkCluster } from '../types/mintos';

function getRpcUrl(cluster: NetworkCluster): string {
  if (cluster === 'devnet') return 'https://api.devnet.solana.com';
  return 'https://mainnet.helius-rpc.com/?api-key=09b7c4db-079b-4fa5-9d19-31e5c80594f6';
}
const WRAPPED_SOL_MINT = new PublicKey('So11111111111111111111111111111111111111112');

type WalletSigner = {
  signTransaction?: (transaction: Transaction) => Promise<Transaction>;
};

type TransactionBuildResult = Transaction | {
  transaction?: Transaction;
  instructions?: TransactionInstruction[];
};

function toTransaction(value: unknown): Transaction {
  if (value instanceof Transaction) return value;
  const candidate = value as { transaction?: Transaction; instructions?: TransactionInstruction[] };
  if (candidate?.transaction instanceof Transaction) return candidate.transaction;
  if (Array.isArray(candidate?.instructions)) {
    const transaction = new Transaction();
    transaction.add(...candidate.instructions);
    return transaction;
  }
  throw new Error('Meteora SDK returned an unsupported transaction format.');
}

async function signAndSend(
  connection: Connection,
  transaction: Transaction,
  wallet: PublicKey,
  provider: WalletSigner,
  extraSigner: Keypair,
): Promise<string> {
  if (!provider.signTransaction) {
    throw new Error('Your connected wallet does not support signing Solana transactions.');
  }

  // Wallet hand-offs (especially mobile deep links) can take long enough for a
  // blockhash fetched before the prompt to expire. Refresh and re-sign instead
  // of submitting a transaction that is already stale.
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const latest = await connection.getLatestBlockhash('confirmed');
    transaction.feePayer = wallet;
    transaction.recentBlockhash = latest.blockhash;
    transaction.partialSign(extraSigner);

    const signed = await provider.signTransaction(transaction);
    const currentBlockHeight = await connection.getBlockHeight('confirmed');
    if (currentBlockHeight > latest.lastValidBlockHeight) {
      if (attempt < 3) continue;
      throw new Error('انتهت صلاحية المعاملة أثناء التوقيع. لم نرسلها؛ أعد المحاولة عندما تكون المحفظة جاهزة.');
    }

    const signature = await connection.sendRawTransaction(signed.serialize(), {
      skipPreflight: false,
      preflightCommitment: 'confirmed',
      maxRetries: 5,
    });

    try {
      const confirmation = await connection.confirmTransaction(
        { signature, blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight },
        'confirmed',
      );
      if (confirmation.value.err) {
        throw new Error(`Solana transaction failed: ${JSON.stringify(confirmation.value.err)}`);
      }
      return signature;
    } catch (error) {
      // A confirmation timeout does not prove the transaction failed. Check
      // the signature history before surfacing an error that could invite a
      // duplicate launch.
      const status = await connection.getSignatureStatuses([signature], {
        searchTransactionHistory: true,
      });
      const observed = status.value[0];
      if (observed?.err) {
        throw new Error(`Solana transaction failed: ${JSON.stringify(observed.err)}`);
      }
      if (observed?.confirmationStatus === 'confirmed' || observed?.confirmationStatus === 'finalized') {
        return signature;
      }
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `تم إرسال المعاملة لكن لم نتمكن من تأكيدها بعد. لا تكرر الإطلاق قبل فحص هذه المعاملة: ${signature}. ${detail}`,
      );
    }
  }

  throw new Error('تعذر الحصول على توقيع صالح للمعاملة. لم يكتمل الإرسال.');
}

export type MeteoraDbcLaunchInput = {
  name: string;
  symbol: string;
  metadataUri: string;
  creatorAddress: string;
  cluster: NetworkCluster;
};

export type MeteoraDbcLaunchResult = {
  mintAddress: string;
  poolAddress: string;
  configAddress: string;
  configSignature: string;
  poolSignature: string;
};

export async function launchMeteoraDbcToken(
  input: MeteoraDbcLaunchInput,
): Promise<MeteoraDbcLaunchResult> {
  if (!input.metadataUri || !/^https:\/\//i.test(input.metadataUri)) {
    throw new Error('A public HTTPS token metadata URI is required before creating the pool.');
  }

  const wallet = new PublicKey(input.creatorAddress);
  const provider = getSolanaSignerProvider() as WalletSigner | null;
  if (!provider?.signTransaction) {
    throw new Error('Could not access your connected wallet transaction signer.');
  }

  const connection = new Connection(getRpcUrl(input.cluster), 'confirmed');
  const client = new DynamicBondingCurveClient(connection, 'confirmed');
  const configKeypair = Keypair.generate();
  const mintKeypair = Keypair.generate();
  // Reuse the already-created Mainnet PoolConfig for its original fee claimer.
  // Other wallets and Devnet still create their own config as before.
  const reusableMainnetConfig =
    input.cluster !== 'devnet' && wallet.toBase58() === '6ZvMZmj61ao7VUu3twwARH1KfbcubtpZZ7Zr2s3gvPb'
      ? new PublicKey('vc4dbRdSF9iTJqrAcbk8PtuB6dMpYfM2erx37Dyo7mD')
      : null;
  const configAddress = reusableMainnetConfig ?? configKeypair.publicKey;

  const curveConfig = buildCurve({
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: TokenDecimal.SIX,
      tokenQuoteDecimal: 9,
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: 1_000_000_000,
      leftover: 0,
    },
    fee: {
      baseFeeParams: {
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        feeSchedulerParam: {
          startingFeeBps: 100,
          endingFeeBps: 100,
          numberOfPeriod: 0,
          totalDuration: 0,
        },
      },
      dynamicFeeEnabled: true,
      collectFeeMode: CollectFeeMode.QuoteToken,
      creatorTradingFeePercentage: 50,
      poolCreationFee: 0,
      enableFirstSwapWithMinFee: false,
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      migrationFeeOption: MigrationFeeOption.FixedBps200,
      migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
    },
    liquidityDistribution: {
      partnerLiquidityPercentage: 50,
      partnerPermanentLockedLiquidityPercentage: 5,
      creatorLiquidityPercentage: 40,
      creatorPermanentLockedLiquidityPercentage: 5,
    },
    lockedVesting: {
      totalLockedVestingAmount: 0,
      numberOfVestingPeriod: 0,
      cliffUnlockAmount: 0,
      totalVestingDuration: 0,
      cliffDurationFromMigrationTime: 0,
    },
    activationType: ActivationType.Timestamp,
    percentageSupplyOnMigration: 20,
    migrationQuoteThreshold: 10,
  });

  let configSignature = '';
  if (!reusableMainnetConfig) {
    const configBuild = await client.partner.createConfig2({
      config: configKeypair.publicKey,
      feeClaimer: wallet,
      leftoverReceiver: wallet,
      payer: wallet,
      quoteMint: WRAPPED_SOL_MINT,
      ...curveConfig,
      transferFeeParameters: null,
    });
    const configTransaction = toTransaction(configBuild);
    configSignature = await signAndSend(
      connection,
      configTransaction,
      wallet,
      provider,
      configKeypair,
    );
  }

  const poolBuild = await client.creator.createPool({
    baseMint: mintKeypair.publicKey,
    config: configAddress,
    name: input.name.trim(),
    symbol: input.symbol.trim().toUpperCase().replace(/^\$+/, ''),
    uri: input.metadataUri,
    payer: wallet,
    poolCreator: wallet,
  });
  const poolTransaction = toTransaction(poolBuild);
  const poolSignature = await signAndSend(
    connection,
    poolTransaction,
    wallet,
    provider,
    mintKeypair,
  );

  return {
    mintAddress: mintKeypair.publicKey.toBase58(),
    poolAddress: deriveDbcPoolAddress(WRAPPED_SOL_MINT, mintKeypair.publicKey, configAddress).toBase58(),
    configAddress: configAddress.toBase58(),
    configSignature,
    poolSignature,
  };
}
