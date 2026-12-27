import React from 'react';
import { Rocket, TrendingUp, ArrowLeftRight, BarChart3, Settings } from 'lucide-react';
import { NavTab } from '../types/mintos';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'deploy', label: 'Deploy', icon: Rocket },
  { id: 'curves', label: 'Curves', icon: TrendingUp },
  { id: 'swap', label: 'Swap', icon: ArrowLeftRight },
  { id: 'dex', label: 'DEX', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelectTab }) => {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-30 border-t border-cyan-300/20 bg-[#05080F]/92 backdrop-blur-md pb-[max(env(safe-area-inset-bottom),8px)] pt-1.5 px-2"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex flex-col items-center justify-center rounded-xl py-1.5 text-[10px] font-semibold transition active:scale-95 ${
                isActive
                  ? 'mintos-pill-active text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon
                className={`h-4 w-4 mb-0.5 ${
                  isActive ? 'text-cyan-300' : 'text-slate-400'
                }`}
              />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
