export type TokenFilter = 'popular' | 'new' | 'stocks' | 'crypto';

export type NavTab = 'deploy' | 'curves' | 'swap' | 'dex' | 'settings';

export type NetworkCluster = 'mainnet-beta' | 'devnet';

export interface MintToken {
  id: string;
  symbol: string;
  name: string;
  mintAddress: string | null;
  imageUrl?: string | null;
  status: 'TRENDY' | 'LIVE' | 'NEW' | 'ALMOST_OUT' | 'UPCOMING';
  bondingCurvePct: number;
  migrationTarget: string;
  priceLabel: string;
  priceUsdLabel?: string;
  changePctLabel?: string;
  marketCapLabel: string;
  volumeLabel: string;
  holdersLabel?: string;
  createdAgo?: string;
  launchIn?: string;
  preMintCap?: string;
  accent?: 'cyan' | 'emerald' | 'amber';
  cluster?: NetworkCluster;
}
