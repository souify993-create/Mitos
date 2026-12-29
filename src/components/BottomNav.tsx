import React from 'react';
import { Rocket, ChartNoAxesCombined, ArrowLeftRight, CandlestickChart, Wallet } from 'lucide-react';
import { NavTab } from '../types/mintos';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'deploy', label: 'Deploy', icon: Rocket },
  { id: 'curves', label: 'Market', icon: ChartNoAxesCombined },
  { id: 'swap', label: 'Swap', icon: ArrowLeftRight },
  { id: 'dex', label: 'DEX', icon: CandlestickChart },
  { id: 'settings', label: 'Assets', icon: Wallet },
];

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelectTab }) => {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#05080F]/96 pb-[max(env(safe-area-inset-bottom),8px)] pt-1.5 px-2"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex flex-col items-center justify-center rounded-lg py-1.5 text-[10px] font-medium transition-colors ${
                isActive ? 'bg-[#101A29] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`h-4 w-4 mb-0.5 ${isActive ? 'text-cyan-300' : 'text-slate-500'}`} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
