import React, { useEffect, useState } from 'react';
import { ImagePlus, Rocket, Trash2, UploadCloud } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { NetworkCluster } from '../types/mintos';
import { Transaction, VersionedTransaction } from '@solana/web3.js';
import { createOrStageMeteoraDbcToken } from '../lib/meteoraDbc';
import { getSolanaSignerProvider } from '../lib/walletconnect';

const BUCKET_NAME = 'token-images';
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

type DeploySuccessPayload = {
  symbol: string;
  name: string;
  imageUrl: string | null;
  mintAddress?: string | null;
  cluster: NetworkCluster;
  creatorWallet: string | null;
};

type DeployTabProps = {
  walletAddress: string | null;
  cluster: NetworkCluster;
  onDeploySuccess?: (payload: DeploySuccessPayload) => void;
};

export function DeployTab({ walletAddress, cluster, onDeploySuccess }: DeployTabProps) {
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [description, setDescription] = useState('');
  const [migrationTarget, setMigrationTarget] = useState('Meteora DAMM V2');
  const [mintAddressInput, setMintAddressInput] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(imageFile);
    setImagePreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [imageFile]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    const file = event.target.files?.[0] ?? null;

    if (!file) {
      setImageFile(null);
      return;
    }

    if (!file.type.startsWith('image/')) {
      setErrorMessage('اختر ملف صورة بصيغة PNG أو JPG أو WEBP أو GIF.');
      event.target.value = '';
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setErrorMessage('حجم الصورة يجب أن يكون 2 MB أو أقل.');
      event.target.value = '';
      return;
    }

    setImageFile(file);
  };

  const uploadTokenImage = async (file: File, cleanSymbol: string): Promise<string | null> => {
    if (!isSupabaseConfigured || !supabase) {
      return imagePreviewUrl;
    }

    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    const ownerPart = walletAddress ? walletAddress.slice(0, 8) : 'anon';
    const filePath = `${ownerPart}/${Date.now()}-${cleanSymbol || 'token'}.${ext || 'png'}`;

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type,
      });

    if (uploadError) {
      throw new Error(`فشل رفع الصورة: ${uploadError.message}`);
    }

    const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(filePath);
    return data?.publicUrl ?? null;
  };

  const uploadTokenMetadata = async (
    cleanName: string,
    cleanSymbol: string,
    cleanDescription: string,
    imageUrl: string | null,
  ): Promise<string> => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase غير متصل؛ يلزم رابط metadata عام لإنشاء DBC.');
    }

    const ownerPart = walletAddress ? walletAddress.slice(0, 8) : 'anon';
    const metadataPath = `${ownerPart}/${Date.now()}-${cleanSymbol || 'token'}.json`;
    const metadata = {
      name: cleanName,
      symbol: cleanSymbol,
      description: cleanDescription,
      image: imageUrl || '',
      external_url: 'https://mitos.idhemzirah.workers.dev',
      properties: {
        category: 'image',
        files: imageUrl ? [{ uri: imageUrl, type: 'image' }] : [],
      },
    };
    const metadataFile = new Blob([JSON.stringify(metadata)], { type: 'application/json' });
    const { error: metadataError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(metadataPath, metadataFile, {
        cacheControl: '3600',
        upsert: false,
        contentType: 'application/json',
      });

    if (metadataError) {
      throw new Error(`فشل رفع بيانات التوكن (metadata): ${metadataError.message}`);
    }
    return supabase.storage.from(BUCKET_NAME).getPublicUrl(metadataPath).data.publicUrl;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const trimmedName = name.trim();
    const cleanSymbol = symbol.trim().toUpperCase().replace(/^\$+/, '');
    const cleanMintAddress = mintAddressInput.trim() || undefined;

    if (trimmedName.length < 2 || cleanSymbol.length < 2) {
      setErrorMessage('اسم التوكن والرمز يجب أن يحتوي كل منهما على حرفين على الأقل.');
      return;
    }
    if (!walletAddress) {
      setErrorMessage('اربط محفظة Solana أولاً قبل إطلاق التوكن.');
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setErrorMessage('Supabase غير متصل؛ لا يمكن حفظ إطلاق التوكن بأمان.');
      return;
    }

    setIsSubmitting(true);
    try {
      let uploadedImageUrl: string | null = null;
      if (imageFile) uploadedImageUrl = await uploadTokenImage(imageFile, cleanSymbol);
      const metadataUri = await uploadTokenMetadata(
        trimmedName,
        cleanSymbol,
        description.trim(),
        uploadedImageUrl,
      );

      const result = await createOrStageMeteoraDbcToken({
        name: trimmedName,
        symbol: cleanSymbol,
        description,
        imageUrl: uploadedImageUrl,
        metadataUri,
        creatorAddress: walletAddress,
        cluster,
        migrationTarget,
        existingMintAddress: cleanMintAddress,
      });

      let actualMintAddress: string | null = null;
      let txSignature: string | null = result.txSignature;
      let finalStatus = 'NEW';
      let finalMessage = result.message;

      if (result.unsignedTxBase64) {
        if (!result.mintAddress) {
          throw new Error('الخادم أعاد معاملة دون Mint Address؛ أوقفنا التوقيع لحماية بياناتك.');
        }
        const provider = getSolanaSignerProvider() as {
          signTransaction?: (transaction: unknown) => Promise<unknown>;
          request?: (args: { method: string; params?: unknown }) => Promise<unknown>;
        } | null;
        if (!provider) throw new Error('لم أتمكن من الوصول إلى محفظة التوقيع.');

        const bytes = Uint8Array.from(atob(result.unsignedTxBase64), (char) => char.charCodeAt(0));
        let unsignedTransaction: Transaction | VersionedTransaction;
        try {
          unsignedTransaction = VersionedTransaction.deserialize(bytes);
        } catch {
          unsignedTransaction = Transaction.from(bytes);
        }

        let signedBytes: Uint8Array;
        if (provider.signTransaction) {
          const signed = await provider.signTransaction(unsignedTransaction);
          if (signed instanceof VersionedTransaction) {
            signedBytes = signed.serialize();
          } else if (signed instanceof Transaction) {
            signedBytes = signed.serialize({ requireAllSignatures: false, verifySignatures: false });
          } else {
            throw new Error('المحفظة أعادت صيغة توقيع غير مدعومة.');
          }
        } else if (provider.request) {
          const signedResult = await provider.request({
            method: 'solana_signTransaction',
            params: { transaction: result.unsignedTxBase64 },
          });
          const signedBase64 = typeof signedResult === 'string'
            ? signedResult
            : (signedResult as { signedTransaction?: string; transaction?: string })?.signedTransaction
              ?? (signedResult as { transaction?: string })?.transaction;
          if (!signedBase64) throw new Error('المحفظة لم تُرجع المعاملة الموقعة.');
          signedBytes = Uint8Array.from(atob(signedBase64), (char) => char.charCodeAt(0));
        } else {
          throw new Error('هذه المحفظة لا تدعم signTransaction أو solana_signTransaction.');
        }

        const rpcUrl = cluster === 'devnet'
          ? 'https://api.devnet.solana.com'
          : 'https://api.mainnet-beta.solana.com';
        const sendResponse = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'sendTransaction',
            params: [btoa(String.fromCharCode(...signedBytes)), { encoding: 'base64', preflightCommitment: 'confirmed' }],
          }),
        });
        const sendPayload = await sendResponse.json() as { result?: string; error?: { message?: string } };
        if (!sendResponse.ok || sendPayload.error || !sendPayload.result) {
          throw new Error(sendPayload.error?.message || 'فشل إرسال المعاملة إلى Solana.');
        }
        txSignature = sendPayload.result;

        const confirmResponse = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 2,
            method: 'getSignatureStatuses',
            params: [[txSignature], { searchTransactionHistory: true }],
          }),
        });
        const confirmPayload = await confirmResponse.json() as {
          result?: { value?: Array<{ confirmationStatus?: string; err?: unknown } | null> };
        };
        const signatureStatus = confirmPayload.result?.value?.[0];
        if (!signatureStatus || signatureStatus.err || !['confirmed', 'finalized'].includes(signatureStatus.confirmationStatus || '')) {
          throw new Error(`تم إرسال المعاملة (${txSignature}) لكن لم نتأكد بعد من تأكيدها. لم نحفظ Mint كإطلاق مكتمل.`);
        }
        actualMintAddress = result.mintAddress;
        finalMessage = `تم تأكيد معاملة الإطلاق على ${cluster}. Mint: ${actualMintAddress}`;
      } else if (result.mode === 'onchain' && result.mintAddress) {
        actualMintAddress = result.mintAddress;
        finalMessage = result.message;
      } else {
        finalStatus = 'UPCOMING';
        finalMessage = result.message || 'تم حفظ الإطلاق كمسودة فقط؛ لم يتم إنشاء Mint على البلوكشين.';
      }

      const payload = {
        name: trimmedName,
        symbol: `$${cleanSymbol}`,
        description: description.trim() || `${trimmedName} Meteora DBC launch on MintOS.`,
        image_url: uploadedImageUrl,
        creator_wallet: walletAddress,
        cluster,
        mint_address: actualMintAddress,
        status: finalStatus,
        bonding_curve_pct: 0,
        migration_target: migrationTarget,
        price_sol: 0.0001,
        price_change_pct: 0,
        market_cap_label: '$0',
        volume_label: '$0',
        holders: 0,
      };

      const { error: insertError } = await supabase.from('tokens').insert(payload);
      if (insertError) throw new Error(`فشل حفظ سجل الإطلاق في Supabase: ${insertError.message}`);

      setStatusMessage(finalMessage);
      onDeploySuccess?.({
        symbol: `$${cleanSymbol}`,
        name: trimmedName,
        imageUrl: uploadedImageUrl,
        mintAddress: actualMintAddress,
        cluster,
        creatorWallet: walletAddress,
      });
      setName('');
      setSymbol('');
      setDescription('');
      setMintAddressInput('');
      setImageFile(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر تجهيز إطلاق التوكن.';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mintos-card rounded-2xl p-4 space-y-3.5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-bold text-white">Deploy Bonding Curve Token</h2>
          <p className="text-[11px] text-slate-400">
            Upload token artwork and stage your launch on {cluster}.
          </p>
        </div>
        <Rocket className="h-4 w-4 text-cyan-300 shrink-0" />
      </div>

      <div className="space-y-1.5">
        <span className="block text-[11px] font-semibold text-slate-300">Token Image</span>

        <div className="flex items-center gap-3 rounded-xl border border-dashed border-sky-300/30 bg-[#050A14] p-3">
          <div className="h-16 w-16 shrink-0 rounded-xl border border-slate-700 bg-slate-900 overflow-hidden flex items-center justify-center">
            {imagePreviewUrl ? (
              <img
                src={imagePreviewUrl}
                alt="Token artwork preview"
                className="h-full w-full object-cover"
              />
            ) : (
              <ImagePlus className="h-6 w-6 text-slate-500" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-3 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20">
              <UploadCloud className="h-3.5 w-3.5" />
              <span>{imageFile ? 'Change Image' : 'Choose Image'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
              <span className="truncate">
                {imageFile ? imageFile.name : 'PNG, JPG, WEBP, GIF · Max 2 MB'}
              </span>
              {imageFile && (
                <button
                  type="button"
                  onClick={() => setImageFile(null)}
                  className="inline-flex items-center gap-1 text-rose-300 hover:text-rose-200 shrink-0"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="space-y-1 text-[11px]">
          <span className="text-slate-300 font-medium">Token Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Solaris"
            className="w-full rounded-xl border border-slate-700/80 bg-[#050A14] px-3 py-2 text-[12px] text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </label>

        <label className="space-y-1 text-[11px]">
          <span className="text-slate-300 font-medium">Symbol</span>
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="SOLR"
            maxLength={12}
            className="w-full rounded-xl border border-slate-700/80 bg-[#050A14] px-3 py-2 text-[12px] uppercase text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </label>
      </div>

      <label className="block space-y-1 text-[11px]">
        <span className="text-slate-300 font-medium">Mint Address (Optional)</span>
        <input
          type="text"
          value={mintAddressInput}
          onChange={(e) => setMintAddressInput(e.target.value)}
          placeholder="Solana SPL Mint pubkey (if already minted)"
          className="w-full rounded-xl border border-slate-700/80 bg-[#050A14] px-3 py-2 font-mono text-[11px] text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
        />
      </label>

      <label className="block space-y-1 text-[11px]">
        <span className="text-slate-300 font-medium">Migration Target</span>
        <select
          value={migrationTarget}
          onChange={(e) => setMigrationTarget(e.target.value)}
          className="w-full rounded-xl border border-slate-700/80 bg-[#050A14] px-3 py-2 text-[12px] text-white focus:border-cyan-400 focus:outline-none"
        >
          <option value="Meteora DAMM V2">Meteora DAMM V2</option>
        </select>
        <p className="text-[10px] text-slate-500">New DBC launches graduate to Meteora DAMM V2.</p>
      </label>

      <label className="block space-y-1 text-[11px]">
        <span className="text-slate-300 font-medium">Description</span>
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short thesis, utility, or community notes..."
          className="w-full rounded-xl border border-slate-700/80 bg-[#050A14] px-3 py-2 text-[12px] text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
        />
      </label>

      {errorMessage && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-[11px] text-rose-200">
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-[11px] text-emerald-200">
          {statusMessage}
        </div>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full rounded-xl bg-gradient-to-b from-white via-sky-100 to-sky-200 py-2.5 text-[12px] font-bold tracking-wider text-slate-950 disabled:opacity-60"
      >
        {isSubmitting ? 'PREPARING & SIGNING...' : 'LAUNCH TOKEN'}
      </button>

      <p className="text-[10px] text-slate-400">
        {walletAddress
          ? `Creator: ${walletAddress.slice(0, 6)}...${walletAddress.slice(-6)}`
          : 'Connect a wallet in the header before on-chain signing.'}
      </p>
    </form>
  );
}

export default DeployTab;
