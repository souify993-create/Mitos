import React from 'react';

export const MintLogo: React.FC = () => {
  return (
    <div className="flex flex-col items-center justify-center py-1.5 select-none">
      <div className="flex items-center gap-2.5">
        <svg
          width="38"
          height="35"
          viewBox="0 0 64 58"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="drop-shadow-[0_0_12px_rgba(56,189,248,0.55)]"
          aria-hidden="true"
        >
          <path
            d="M8 44V14L22 28L32 10L42 28L56 14V44"
            stroke="#E2F1FF"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="8" cy="14" r="3" fill="#38BDF8" />
          <circle cx="56" cy="14" r="3" fill="#38BDF8" />
          <circle cx="32" cy="10" r="3" fill="#38BDF8" />
          <circle cx="8" cy="44" r="2.5" fill="#10B981" />
          <circle cx="56" cy="44" r="2.5" fill="#10B981" />
          <path
            d="M20 48L32 55L44 48"
            stroke="#38BDF8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <span className="text-[32px] leading-none font-bold tracking-tight text-white drop-shadow-[0_0_16px_rgba(255,255,255,0.22)]">
          MintOS
        </span>
      </div>

      <div className="mt-1 flex items-center gap-2 text-[10px] font-semibold tracking-[0.24em] text-cyan-200/90 uppercase">
        <span className="h-[1px] w-6 bg-gradient-to-r from-transparent to-cyan-400/70" />
        <span>Solana Token Engine</span>
        <span className="h-[1px] w-6 bg-gradient-to-l from-transparent to-cyan-400/70" />
      </div>
    </div>
  );
};
