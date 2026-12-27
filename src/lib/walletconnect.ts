import { createAppKit } from '@reown/appkit/react';
import { SolanaAdapter } from '@reown/appkit-adapter-solana/react';
import { solana, solanaDevnet, solanaTestnet } from '@reown/appkit/networks';

const projectId =
  import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ||
  import.meta.env.VITE_REOWN_PROJECT_ID ||
  '';

const solanaAdapter = new SolanaAdapter();

let appKitInstance: ReturnType<typeof createAppKit> | null = null;

export function getWalletAppKit() {
  if (!projectId) {
    return null;
  }

  if (!appKitInstance) {
    appKitInstance = createAppKit({
      adapters: [solanaAdapter],
      networks: [solana, solanaDevnet, solanaTestnet],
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

export function isWalletConnectReady(): boolean {
  return Boolean(projectId);
}

export function getWalletConnectProjectId(): string {
  return projectId;
}
