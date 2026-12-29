import React from 'react';
import { MintToken } from '../types/mintos';

type Props = { token: MintToken; onOpen: (token: MintToken) => void };

function numericPrice(value: string): number {
  const parsed = Number(value.replace(/[^0-9.eE+-]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

export const MarketTokenRow: React.FC<Props> = ({ token, onOpen }) => {
  const change = Number((token.changePctLabel ?? '0').replace('%', '').replace('+', ''));
  const positive = change >= 0;
  return (
    <button
      type="button"
      onClick={() => onOpen(token)}
      className="flex w-full items-center gap-3 border-b border-slate-800/80 px-1 py-3 text-left active:bg-slate-900/70"
    >
      {token.imageUrl ? (
        <img src={token.imageUrl} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-full bg-slate-800 object-cover" />
      ) : (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold text-slate-300">
          {token.symbol.replace('$', '').slice(0, 3).toUpperCase()}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-white">{token.symbol.replace(/^\$/, '')}</div>
        <div className="truncate text-xs text-slate-500">{token.name} · Vol {token.volumeLabel}</div>
      </div>
      <div className="shrink-0 text-right tabular-nums">
        <div className="text-sm font-semibold text-white">{numericPrice(token.priceLabel).toLocaleString(undefined, { maximumSignificantDigits: 7 })} SOL</div>
        <div className={`text-xs font-medium ${positive ? 'text-emerald-400' : 'text-red-400'}`}>
          {token.changePctLabel ?? '—'}
        </div>
      </div>
    </button>
  );
};

export default MarketTokenRow;
