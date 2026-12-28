import { createAppKit } from '@reown/appkit/react';
import { SolanaAdapter } from '@reown/appkit-adapter-solana/react';
import { solana, solanaDevnet } from '@reown/appkit/networks';
import type { NetworkCluster } from '../types/mintos';

const projectId =
  import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ||
  import.meta.env.VITE_REOWN_PROJECT_ID ||
  '';

const solanaAdapter = new SolanaAdapter();

let appKitInstance: ReturnType<typeof createAppKit> | null = null;

type SolanaProviderLike = Record<string, unknown> & {
  isTrust?: boolean;
  isTrustWallet?: boolean;
  publicKey?: { toString(): string } | string | null;
};

function getInjectedSolanaProvider(): SolanaProviderLike | null {
  if (typeof window === 'undefined') return null;

  const win = window as unknown as {
    trustwallet?: { solana?: SolanaProviderLike };
    solana?: SolanaProviderLike;
    phantom?: { solana?: SolanaProviderLike };
  };

  // Trust Wallet's in-app browser exposes its native Solana signer here.
  // Prefer it over AppKit's WalletConnect provider to avoid stale CAIP chain IDs.
  const trustProvider = win.trustwallet?.solana ??
    (win.solana?.isTrust || win.solana?.isTrustWallet ? win.solana : null);

  return trustProvider ?? win.phantom?.solana ?? null;
}

export function getNetworkForCluster(cluster: NetworkCluster) {
  return cluster === 'devnet' ? solanaDevnet : solana;
}

export function getWalletAppKit() {
  if (!projectId) {
    return null;
  }

  if (!appKitInstance) {
    appKitInstance = createAppKit({
      adapters: [solanaAdapter],
      networks: [solana, solanaDevnet],
      defaultNetwork: solana,
      projectId,
      metadata: {
        name: 'MintOS',
        description: 'Solana Token Engine & Bonding Curve PWA',
        url: 'https://mitos.idhemzirah.workers.dev',
        icons: ['https://mitos.idhemzirah.workers.dev/icon-192.png'],
      },
      features: {
        analytics: false,
      },
      themeMode: 'dark',
    });
  }

  return appKitInstance;
}

export async function switchWalletCluster(cluster: NetworkCluster): Promise<void> {
  const modal = getWalletAppKit() as
    | { switchNetwork?: (network: typeof solana) => Promise<void> | void }
    | null;
  if (!modal?.switchNetwork) return;

  try {
    await modal.switchNetwork(getNetworkForCluster(cluster));
  } catch {
    // Some injected wallets manage their selected network inside the wallet app.
  }
}

export function getSolanaSignerProvider() {
  const injected = getInjectedSolanaProvider();
  if (injected) return injected;

  const modal = getWalletAppKit() as
    | {
        getProvider?: (namespace: 'solana') => Record<string, unknown> | undefined;
      }
    | null;

  const fromAppKit = modal?.getProvider?.('solana');
  if (fromAppKit && typeof fromAppKit === 'object') {
    return fromAppKit;
  }

  const adapterProvider = solanaAdapter as unknown as {
    provider?: unknown;
    walletProvider?: unknown;
  };

  const fromAdapter =
    (adapterProvider.walletProvider as Record<string, unknown> | undefined) ??
    (adapterProvider.provider as Record<string, unknown> | undefined);

  return fromAdapter && typeof fromAdapter === 'object' ? fromAdapter : null;
}

export function isWalletConnectReady(): boolean {
  return Boolean(projectId);
}

export function getWalletConnectProjectId(): string {
  return projectId;
}
