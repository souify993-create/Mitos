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

const DEVNET_RPC = 'https://api.devnet.solana.com';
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
  const latest = await connection.getLatestBlockhash('confirmed');
  transaction.feePayer = wallet;
  transaction.recentBlockhash = latest.blockhash;
  transaction.partialSign(extraSigner);

  if (!provider.signTransaction) {
    throw new Error('Your connected wallet does not support signing Solana transactions.');
  }
  const signed = await provider.signTransaction(transaction);
  const signature = await connection.sendRawTransaction(signed.serialize(), {
    skipPreflight: false,
    preflightCommitment: 'confirmed',
  });
  const confirmation = await connection.confirmTransaction(
    { signature, blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight },
    'confirmed',
  );
  if (confirmation.value.err) {
    throw new Error(`Solana transaction failed: ${JSON.stringify(confirmation.value.err)}`);
  }
  return signature;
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
  if (input.cluster !== 'devnet') {
    throw new Error('Meteora DBC launch is currently enabled on Devnet only. Mainnet remains disabled until Devnet testing is complete.');
  }
  if (!input.metadataUri || !/^https:\/\//i.test(input.metadataUri)) {
    throw new Error('A public HTTPS token metadata URI is required before creating the pool.');
  }

  const wallet = new PublicKey(input.creatorAddress);
  const provider = getSolanaSignerProvider() as WalletSigner | null;
  if (!provider?.signTransaction) {
    throw new Error('Could not access your connected wallet transaction signer.');
  }

  const connection = new Connection(DEVNET_RPC, 'confirmed');
  const client = new DynamicBondingCurveClient(connection, 'confirmed');
  const configKeypair = Keypair.generate();
  const mintKeypair = Keypair.generate();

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
  const configSignature = await signAndSend(
    connection,
    configTransaction,
    wallet,
    provider,
    configKeypair,
  );

  const poolBuild = await client.creator.createPool({
    baseMint: mintKeypair.publicKey,
    config: configKeypair.publicKey,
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
    poolAddress: deriveDbcPoolAddress(WRAPPED_SOL_MINT, mintKeypair.publicKey, configKeypair.publicKey).toBase58(),
    configAddress: configKeypair.publicKey.toBase58(),
    configSignature,
    poolSignature,
  };
}
