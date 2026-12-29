import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Check, ChevronDown, RefreshCw, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getSolanaSignerProvider } from '../lib/walletconnect';
import { executeMeteoraDbcSwap, getMeteoraDbcQuote } from '../lib/meteoraDbcSwap';
import { MintToken, NetworkCluster } from '../types/mintos';

type SwapTabProps = {
  tokens: MintToken[];
  selectedToken: MintToken | null;
  walletAddress: string | null;
  cluster: NetworkCluster;
  initialDirection?: 'buy' | 'sell';
};

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

const DEFAULT_MAINNET_RPC =
  import.meta.env.VITE_SOLANA_RPC_URL ||
  'https://api.mainnet-beta.solana.com';

const JUPITER_REFERRAL_ACCOUNT =
  import.meta.env.VITE_JUPITER_REFERRAL_ACCOUNT ||
  '9JCFpj6GU9PTSSiWU3RSNnXU3wSnteHkQTrcFjUazFj3';
const JUPITER_FEE_BPS = Math.max(
  0,
  Number(import.meta.env.VITE_JUPITER_FEE_BPS || 50)
);
const JUPITER_API_BASE = (
  import.meta.env.VITE_JUPITER_API_BASE || 'https://lite-api.jup.ag/swap/v1'
).replace(/\/+$/, '');

const PRESETS = ['0.1', '0.5', '1'];
const SLIPPAGES = [0.5, 1.5, 3.0];

type QuickAsset = MintToken & { decimals: number };

const QUICK_ASSETS: QuickAsset[] = [
  {
    id: 'jupiter-usdc',
    symbol: 'USDC',
    name: 'USD Coin (Jupiter)',
    priceLabel: '1',
    bondingCurvePct: 100,
    mintAddress: USDC_MINT,
    decimals: 6,
  },
  {
    id: 'jupiter-usdt',
    symbol: 'USDT',
    name: 'Tether USD (Jupiter)',
    priceLabel: '1',
    bondingCurvePct: 100,
    mintAddress: USDT_MINT,
    decimals: 6,
  },
];

type JupiterQuoteResponse = {
  outAmount?: string;
  priceImpactPct?: string;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
};

type SerializableTx = {
  serialize: () => Uint8Array;
};

type SignerProviderWithTx = {
  signTransaction?: (tx: unknown) => Promise<SerializableTx | Uint8Array | string>;
  signAndSendTransaction?: (
    tx: unknown,
    options?: Record<string, unknown>
  ) => Promise<{ signature?: string } | string>;
  request?: (args: { method: string; params?: unknown }) => Promise<unknown>;
};

function parsePriceSol(priceLabel?: string): number {
  if (!priceLabel) return 0.0001;
  const match = priceLabel.replace(/,/g, '').match(/[\d.]+/);
  const parsed = match ? Number(match[0]) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0.0001;
}

function isLikelySolanaMint(value?: string): boolean {
  if (!value) return false;
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.trim());
}

function getMintDecimals(mint?: string): number {
  if (!mint) return 6;
  if (mint === SOL_MINT) return 9;
  if (mint === USDC_MINT || mint === USDT_MINT) return 6;
  return 6;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function sendBase64TxViaRpc(base64Tx: string): Promise<string> {
  const res = await fetch(DEFAULT_MAINNET_RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'sendTransaction',
      params: [
        base64Tx,
        {
          encoding: 'base64',
          skipPreflight: false,
          preflightCommitment: 'confirmed',
          maxRetries: 3,
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`فشل إرسال المعاملة إلى RPC (${res.status}).`);
  }

  const json = (await res.json()) as {
    result?: string;
    error?: { message?: string };
  };

  if (json.error?.message) {
    throw new Error(`RPC Error: ${json.error.message}`);
  }
  if (!json.result) {
    throw new Error('لم يُرجع RPC توقيع معاملة صالحاً.');
  }
  return json.result;
}

async function signAndSendJupiterTransaction(
  signer: SignerProviderWithTx,
  swapTransactionBase64: string
): Promise<string> {
  const txBytes = base64ToBytes(swapTransactionBase64);

  // 1) مسار WalletConnect / RPC المباشر بـ base64 (بدون Buffer)
  if (signer.request) {
    for (const method of ['solana_signAndSendTransaction', 'solana_signTransaction']) {
      try {
        const res = await signer.request({
          method,
          params: { transaction: swapTransactionBase64 },
        });
        if (typeof res === 'string') {
          return method === 'solana_signAndSendTransaction'
            ? res
            : sendBase64TxViaRpc(res);
        }
        if (res && typeof res === 'object') {
          const obj = res as {
            signature?: string;
            signedTransaction?: string;
            transaction?: string;
          };
          if (obj.signature) return obj.signature;
          const signedBase64 = obj.signedTransaction || obj.transaction;
          if (signedBase64) return sendBase64TxViaRpc(signedBase64);
        }
      } catch {
        // جرّب الطريقة التالية
      }
    }
  }

  // 2) signTransaction مع Uint8Array (بدون web3.js / Buffer)
  if (signer.signTransaction) {
    const signed = await signer.signTransaction(txBytes);
    if (signed instanceof Uint8Array) {
      return sendBase64TxViaRpc(bytesToBase64(signed));
    }
    if (
      signed &&
      typeof signed === 'object' &&
      'serialize' in signed &&
      typeof (signed as SerializableTx).serialize === 'function'
    ) {
      return sendBase64TxViaRpc(bytesToBase64((signed as SerializableTx).serialize()));
    }
    if (typeof signed === 'string') {
      return sendBase64TxViaRpc(signed);
    }
  }

  // 3) سقوط أخير لمحافظ تقبل Uint8Array في signAndSendTransaction
  if (signer.signAndSendTransaction) {
    const result = await signer.signAndSendTransaction(txBytes);
    const sig = typeof result === 'string' ? result : result?.signature;
    if (sig) return sig;
  }

  throw new Error(
    'المحفظة المتصلة لم تدعم توقيع/إرسال المعاملة. افتح mitos.idhemzirah.workers.dev داخل متصفح المحفظة أو تحقق من رصيد SOL للرسوم.'
  );
}

async function fetchJupiterQuote(params: {
  inputMint: string;
  outputMint: string;
  rawAmount: number;
  slippageBps: number;
}): Promise<JupiterQuoteResponse> {
  const feeParam =
    JUPITER_FEE_BPS > 0 ? `&platformFeeBps=${JUPITER_FEE_BPS}` : '';
  const url = `${JUPITER_API_BASE}/quote?inputMint=${params.inputMint}&outputMint=${params.outputMint}&amount=${params.rawAmount}&slippageBps=${params.slippageBps}${feeParam}`;

  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Quote unavailable (${res.status}) ${text.slice(0, 80)}`);
  }
  return (await res.json()) as JupiterQuoteResponse;
}

async function postJupiterSwap(payload: {
  quoteResponse: JupiterQuoteResponse;
  userPublicKey: string;
}): Promise<{ swapTransaction?: string }> {
  const res = await fetch(`${JUPITER_API_BASE}/swap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: payload.quoteResponse,
      userPublicKey: payload.userPublicKey,
      wrapAndUnwrapSol: true,
      feeAccount: JUPITER_REFERRAL_ACCOUNT,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Swap build failed (${res.status}) ${text.slice(0, 80)}`);
  }
  return (await res.json()) as { swapTransaction?: string };
}

export const SwapTab: React.FC<SwapTabProps> = ({
  tokens,
  selectedToken,
  walletAddress,
  cluster,
  initialDirection = 'buy',
}) => {
  const selectableTokens = useMemo<MintToken[]>(() => {
    const existingMints = new Set(
      tokens.map((t) => t.mintAddress?.trim()).filter(Boolean)
    );
    const extras = QUICK_ASSETS.filter(
      (a) => a.mintAddress && !existingMints.has(a.mintAddress)
    );
    return [...extras, ...tokens];
  }, [tokens]);

  const [amountInput, setAmountInput] = useState<string>('0.005');
  const [slippagePct, setSlippagePct] = useState<number>(1.5);
  const [selectedId, setSelectedId] = useState<string>(QUICK_ASSETS[0].id);
  const [direction, setDirection] = useState<'buy' | 'sell'>(initialDirection);

  useEffect(() => {
    setDirection(initialDirection);
  }, [initialDirection]);
  const [quoteText, setQuoteText] = useState<string>('0');
  const [minReceivedText, setMinReceivedText] = useState<string>('0');
  const [quoteSource, setQuoteSource] = useState<string>('Curve Est.');
  const [loadingQuote, setLoadingQuote] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);

  useEffect(() => {
    if (selectedToken?.id && isLikelySolanaMint(selectedToken.mintAddress)) {
      setSelectedId(selectedToken.id);
    }
  }, [selectedToken]);

  const activeToken = useMemo(
    () =>
      selectableTokens.find((t) => t.id === selectedId) ??
      selectableTokens[0] ??
      null,
    [selectableTokens, selectedId]
  );

  const isMeteoraDbcToken =
    Boolean(activeToken?.mintAddress) &&
    activeToken?.migrationTarget === 'Meteora DAMM V2' &&
    (activeToken.cluster ?? cluster) === cluster;

  const fetchQuote = async () => {
    const numericAmount = Number(amountInput);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setQuoteText('0');
      setMinReceivedText('0');
      return;
    }

    if (activeToken?.cluster && activeToken.cluster !== cluster) {
      setQuoteText('—');
      setMinReceivedText('—');
      setQuoteSource(`Token on ${activeToken.cluster}`);
      setStatusNote(`هذا التوكن موجود على ${activeToken.cluster}. بدّل الشبكة قبل التداول.`);
      return;
    }

    const tokenPriceSol = parsePriceSol(activeToken?.priceLabel);
    const feeMultiplier = 0.99;
    const slippageFactor = Math.max(0, 1 - slippagePct / 100);

    const estOut =
      direction === 'buy'
        ? (numericAmount / tokenPriceSol) * feeMultiplier
        : numericAmount * tokenPriceSol * feeMultiplier;

    const minOut = estOut * slippageFactor;

    const formatNum = (val: number) => {
      if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
      if (val >= 1_000) return val.toLocaleString(undefined, { maximumFractionDigits: 0 });
      if (val >= 1) return val.toFixed(2);
      return val.toFixed(5);
    };

    const curveFallbackText =
      direction === 'buy'
        ? `${formatNum(estOut)} ${activeToken?.symbol ?? 'USDC'}`
        : `${formatNum(estOut)} SOL`;

    const curveMinText =
      direction === 'buy'
        ? `${formatNum(minOut)} ${activeToken?.symbol ?? 'USDC'}`
        : `${formatNum(minOut)} SOL`;

    if (isMeteoraDbcToken && isLikelySolanaMint(activeToken?.mintAddress)) {
      setLoadingQuote(true);
      setStatusNote(null);
      try {
        const quote = await getMeteoraDbcQuote({
          mintAddress: activeToken!.mintAddress!,
          cluster,
          direction,
          amount: amountInput,
          slippageBps: Math.round(slippagePct * 100),
        });
        const formatQuote = (value: string) =>
          Number(value).toLocaleString(undefined, { maximumFractionDigits: 6 });
        setQuoteText(
          direction === 'buy'
            ? `${formatQuote(quote.outputAmount)} ${activeToken?.symbol ?? 'TOKEN'}`
            : `${formatQuote(quote.outputAmount)} SOL`
        );
        setMinReceivedText(
          direction === 'buy'
            ? `${formatQuote(quote.minimumAmountOut)} ${activeToken?.symbol ?? 'TOKEN'}`
            : `${formatQuote(quote.minimumAmountOut)} SOL`
        );
        setQuoteSource(`Meteora DBC · ${cluster}`);
      } catch (err) {
        setQuoteText('—');
        setMinReceivedText('—');
        setQuoteSource(`Meteora DBC · ${cluster}`);
        setStatusNote(err instanceof Error ? err.message : `تعذر جلب سعر Meteora من ${cluster}.`);
      } finally {
        setLoadingQuote(false);
      }
      return;
    }

    const canQueryJupiter =
      cluster === 'mainnet-beta' && !isMeteoraDbcToken &&
      isLikelySolanaMint(activeToken?.mintAddress) &&
      activeToken?.mintAddress !== walletAddress;

    if (!canQueryJupiter) {
      setQuoteText(curveFallbackText);
      setMinReceivedText(curveMinText);
      setQuoteSource(
        cluster === 'devnet'
          ? `Devnet Curve · ${activeToken?.bondingCurvePct ?? 0}%`
          : `Curve · ${activeToken?.bondingCurvePct ?? 0}%`
      );
      return;
    }

    setLoadingQuote(true);
    setStatusNote(null);

    try {
      const targetMint = activeToken!.mintAddress!;
      const inputMint = direction === 'buy' ? SOL_MINT : targetMint;
      const outputMint = direction === 'buy' ? targetMint : SOL_MINT;
      const inputDecimals = getMintDecimals(inputMint);
      const outputDecimals = getMintDecimals(outputMint);
      const rawAmount = Math.round(numericAmount * 10 ** inputDecimals);
      const slippageBps = Math.round(slippagePct * 100);

      const data = await fetchJupiterQuote({
        inputMint,
        outputMint,
        rawAmount,
        slippageBps,
      });
      const rawOut = Number(data?.outAmount ?? 0);

      if (rawOut > 0) {
        const uiOut = rawOut / 10 ** outputDecimals;
        const routeLabel = data?.routePlan?.[0]?.swapInfo?.label ?? 'Jupiter v1';
        setQuoteText(
          direction === 'buy'
            ? `${formatNum(uiOut)} ${activeToken?.symbol ?? 'USDC'}`
            : `${formatNum(uiOut)} SOL`
        );
        setMinReceivedText(
          direction === 'buy'
            ? `${formatNum(uiOut * slippageFactor)} ${activeToken?.symbol ?? 'USDC'}`
            : `${formatNum(uiOut * slippageFactor)} SOL`
        );
        setQuoteSource(`Route: ${routeLabel}`);
      } else {
        setQuoteText(curveFallbackText);
        setMinReceivedText(curveMinText);
        setQuoteSource(`Curve · ${activeToken?.bondingCurvePct ?? 0}%`);
      }
    } catch (err) {
      setQuoteText(curveFallbackText);
      setMinReceivedText(curveMinText);
      setQuoteSource(`Curve · ${activeToken?.bondingCurvePct ?? 0}%`);
      setStatusNote(
        err instanceof Error ? err.message : 'Failed to fetch quote'
      );
    } finally {
      setLoadingQuote(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchQuote();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    amountInput,
    slippagePct,
    selectedId,
    cluster,
    direction,
    activeToken?.priceLabel,
    activeToken?.mintAddress,
  ]);

  const recordTradeAttempt = async (signature: string | null) => {
    if (!isSupabaseConfigured || !supabase || !activeToken || !walletAddress) return;
    try {
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          activeToken.id
        );
      await supabase.from('trades').insert({
        token_id: isUuid ? activeToken.id : null,
        symbol: activeToken.symbol,
        wallet_address: walletAddress,
        cluster,
        side: direction,
        amount_in: Number(amountInput) || 0,
        slippage_pct: slippagePct,
        tx_signature: signature,
        status: signature ? 'submitted' : 'staged',
      });
    } catch {
      // تجاهل الخطأ إذا لم يتم إنشاء جدول trades بعد
    }
  };

  const handleAction = async () => {
    setStatusNote(null);

    if (!walletAddress) {
      setStatusNote('اربط Phantom أو Trust Wallet من الشريط العلوي أولاً.');
      return;
    }

    if (activeToken?.cluster && activeToken.cluster !== cluster) {
      setStatusNote(`هذا التوكن موجود على ${activeToken.cluster}. بدّل الشبكة قبل التداول.`);
      return;
    }

    const numericAmount = Number(amountInput);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setStatusNote('أدخل كمية صحيحة أكبر من 0.');
      return;
    }

    setIsSubmitting(true);
    try {
      const signer = getSolanaSignerProvider() as SignerProviderWithTx | null;
      const hasOnChainProgram = isLikelySolanaMint(activeToken?.mintAddress);

      if (!signer || (!signer.signTransaction && !signer.signAndSendTransaction && !signer.request)) {
        await recordTradeAttempt(null);
        setStatusNote(
          `تم تجهيز أمر ${direction === 'buy' ? 'الشراء' : 'البيع'} لـ ${activeToken?.symbol ?? 'USDC'} على ${cluster} (بانتظار مزود توقيع يدعم إرسال المعاملات).`
        );
        return;
      }

      if (!hasOnChainProgram) {
        await recordTradeAttempt(null);
        setStatusNote(
          `التوكن ${activeToken?.symbol ?? 'TOKEN'} حالياً مسجّل في قاعدة البيانات فقط (لا يملك Mint Address منشور على ${cluster} بعد).`
        );
        return;
      }

      if (isMeteoraDbcToken) {
        const signature = await executeMeteoraDbcSwap({
          mintAddress: activeToken!.mintAddress!,
          cluster,
          walletAddress,
          direction,
          amount: amountInput,
          slippageBps: Math.round(slippagePct * 100),
        });
        await recordTradeAttempt(signature);
        setStatusNote(
          `نجحت معاملة ${direction === 'buy' ? 'الشراء' : 'البيع'} على Meteora ${cluster} (${signature.slice(0, 8)}...).`
        );
        return;
      }

      if (cluster !== 'mainnet-beta') {
        await recordTradeAttempt(null);
        setStatusNote(
          'Jupiter Referral يعمل على mainnet-beta فقط. بدّل الشبكة إلى mainnet-beta لتنفيذ Swap بالعمولة.'
        );
        return;
      }

      const targetMint = activeToken!.mintAddress!;
      const inputMint = direction === 'buy' ? SOL_MINT : targetMint;
      const outputMint = direction === 'buy' ? targetMint : SOL_MINT;
      const inputDecimals = getMintDecimals(inputMint);
      const rawAmount = Math.round(numericAmount * 10 ** inputDecimals);
      const slippageBps = Math.round(slippagePct * 100);

      const quoteResponse = await fetchJupiterQuote({
        inputMint,
        outputMint,
        rawAmount,
        slippageBps,
      });

      const swapData = await postJupiterSwap({
        quoteResponse,
        userPublicKey: walletAddress,
      });

      if (!swapData.swapTransaction) {
        throw new Error('لم تُرجع Jupiter معاملة صالحة للتوقيع.');
      }

      const signature = await signAndSendJupiterTransaction(
        signer,
        swapData.swapTransaction
      );

      await recordTradeAttempt(signature);
      setStatusNote(
        `تم إرسال المعاملة بنجاح (${signature.slice(0, 8)}...) مع تفعيل عمولة الإحالة.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تنفيذ المعاملة.';
      setStatusNote(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-sky-300/20 bg-[#071120]/88 p-4 space-y-3.5 shadow-[0_10px_28px_rgba(2,8,20,0.45)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDirection((d) => (d === 'buy' ? 'sell' : 'buy'))}
            title="Switch direction"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-sky-300/20 bg-[#0B192E] text-cyan-300/90 hover:border-cyan-300/50"
          >
            <ArrowUpDown className="h-4 w-4" />
          </button>
          <div>
            <h2 className="text-[15px] font-bold leading-tight text-white/95">
              Instant Bonding Swap
            </h2>
            <p className="text-[10px] text-slate-400">
              {direction === 'buy' ? 'SOL → Token' : 'Token → SOL'} · {cluster}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {SLIPPAGES.map((s) => {
            const active = slippagePct === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => setSlippagePct(s)}
                className={`rounded-lg px-2 py-1 text-[10px] font-semibold tabular-nums transition ${
                  active
                    ? 'border border-cyan-300/50 bg-cyan-500/15 text-cyan-200'
                    : 'border border-slate-700/70 bg-[#0A1526] text-slate-400'
                }`}
              >
                {s}%
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-700/60 bg-[#050C18]/90 p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>You Pay</span>
          <span className="font-semibold text-slate-200">
            {direction === 'buy' ? 'SOL' : activeToken?.symbol ?? 'USDC'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <input
            type="number"
            min="0"
            step="0.05"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            className="w-28 bg-transparent text-2xl font-bold text-white/95 tabular-nums focus:outline-none"
          />

          <div className="flex items-center gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmountInput(preset)}
                className="rounded-lg border border-sky-300/20 bg-[#0C1A30] px-2.5 py-1 text-[11px] font-semibold text-sky-200/90 hover:border-sky-300/45"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-700/60 bg-[#050C18]/90 p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            You Receive (Est.)
            <button
              type="button"
              onClick={fetchQuote}
              className="text-cyan-300/80 hover:text-cyan-200"
              title="Refresh quote"
            >
              <RefreshCw className={`h-3 w-3 ${loadingQuote ? 'animate-spin' : ''}`} />
            </button>
          </span>
          <span className="font-medium text-cyan-200/85 tabular-nums">{quoteSource}</span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-sky-300/25 bg-[#0A1628] px-3 py-1.5 text-[12px] font-bold text-white/95 hover:border-cyan-300/50 transition"
          >
            <span>{activeToken?.symbol ?? 'USDC'}</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          <div className="text-xl font-bold text-cyan-200/95 tabular-nums">
            {loadingQuote ? '...' : quoteText}
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
          <span>Min. Received ({slippagePct}% slippage)</span>
          <span className="text-slate-200 tabular-nums">{minReceivedText}</span>
        </div>
      </div>

      {statusNote && (
        <div className="rounded-lg border border-sky-300/20 bg-[#09182D] px-3 py-2 text-[11px] text-sky-100/90">
          {statusNote}
        </div>
      )}

      <button
        type="button"
        disabled={isSubmitting}
        onClick={handleAction}
        className="w-full rounded-xl bg-gradient-to-b from-slate-100/95 via-sky-100/85 to-sky-200/80 py-2.5 text-[12px] font-bold tracking-wider text-slate-900 shadow-[0_2px_12px_rgba(125,211,252,0.16)] transition hover:brightness-105 disabled:opacity-60"
      >
        {isSubmitting
          ? 'SIGNING & SENDING...'
          : walletAddress
            ? `${direction === 'buy' ? 'BUY' : 'SELL'} ${activeToken?.symbol ?? 'USDC'}`
            : 'QUOTE SWAP (CONNECT WALLET)'}
      </button>

      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-sky-300/25 bg-[#071120] p-3.5 shadow-[0_16px_48px_rgba(0,0,0,0.65)] space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-800/80">
              <span className="text-[13px] font-bold text-white/95">Select Token</span>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800/60 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {selectableTokens.map((t) => {
                const isSelected = t.id === activeToken?.id;
                const initials = t.symbol.replace('$', '').slice(0, 2).toUpperCase() || 'TK';
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(t.id);
                      setPickerOpen(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                      isSelected
                        ? 'border-cyan-300/45 bg-cyan-500/10'
                        : 'border-slate-800/90 bg-[#0A1628]/75 hover:border-sky-300/30'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {t.imageUrl ? (
                        <img
                          src={t.imageUrl}
                          alt={t.name}
                          className="h-8 w-8 rounded-full border border-sky-300/25 object-cover bg-[#0E1E36]"
                        />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded-full border border-sky-300/25 bg-[#0E1E36] text-[10px] font-bold text-sky-200/90">
                          {initials}
                        </div>
                      )}
                      <div>
                        <div className="text-[13px] font-bold text-white/95">{t.symbol}</div>
                        <div className="text-[10px] text-slate-400">
                          {t.name} · Curve {t.bondingCurvePct}%
                        </div>
                      </div>
                    </div>

                    {isSelected && (
                      <div className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-400/20 text-cyan-300">
                        <Check className="h-3.5 w-3.5" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SwapTab;
