import React from 'react';
import {
  Activity,
  Code2,
  Cpu,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { BotConfig, FlashLoanProvider, MevMode } from '../types/arbitrage';

export type NavTab = 'scanner' | 'engine' | 'simulator' | 'contract' | 'invariants';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  config: BotConfig;
  onUpdateConfig: (patch: Partial<BotConfig>) => void;
  executableCount: number;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'scanner', label: 'Arbitrage Scanner', icon: Activity },
  { id: 'engine', label: 'Execution Engine', icon: Cpu },
  { id: 'simulator', label: 'AMM Simulator', icon: SlidersHorizontal },
  { id: 'contract', label: 'Solidity Contract', icon: Code2 },
  { id: 'invariants', label: 'Zero-Loss Invariants', icon: ShieldCheck },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  config,
  onUpdateConfig,
  executableCount,
}) => {
  return (
    <aside className="w-60 shrink-0 bg-[#0F141F] border-r border-slate-800/80 flex flex-col justify-between min-h-screen">
      <div>
        {/* Brand Wordmark */}
        <div className="h-16 px-5 flex items-center border-b border-slate-800/80">
          <span className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
            AegisFlash
          </span>
        </div>

        {/* Navigation */}
        <nav className="p-3 space-y-1" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isActive
                    ? 'bg-slate-800/90 text-slate-50'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'scanner' && executableCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-emerald-400">
                    {executableCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Guardrail Quick Controls */}
      <div className="p-4 border-t border-slate-800/80 space-y-4">
        <div>
          <label
            htmlFor="sidebar-flash-provider"
            className="block text-xs font-medium text-slate-400 mb-1.5"
          >
            Flash Loan Liquidity
          </label>
          <select
            id="sidebar-flash-provider"
            value={config.flashLoanProvider}
            onChange={(e) =>
              onUpdateConfig({ flashLoanProvider: e.target.value as FlashLoanProvider })
            }
            className="w-full bg-[#0B0F17] border border-slate-800 rounded-md px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="Balancer V2">Balancer V2 · 0.00% fee</option>
            <option value="Aave V3">Aave V3 · 0.05% fee</option>
            <option value="Uniswap V3 Flash">Uniswap V3 · 0.05% fee</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="sidebar-mev-mode"
            className="block text-xs font-medium text-slate-400 mb-1.5"
          >
            Bundle Submission
          </label>
          <select
            id="sidebar-mev-mode"
            value={config.mevMode}
            onChange={(e) => onUpdateConfig({ mevMode: e.target.value as MevMode })}
            className="w-full bg-[#0B0F17] border border-slate-800 rounded-md px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="Flashbots Protect">Flashbots Protect · Private</option>
            <option value="Public Mempool">Public Mempool · Standard</option>
          </select>
        </div>

        <div className="pt-2 border-t border-slate-800/60 flex items-center justify-between text-xs">
          <span className="text-slate-400">Min Profit Floor</span>
          <span className="font-mono tabular-nums text-slate-200">
            ${config.minProfitUsd.toFixed(0)}
          </span>
        </div>
      </div>
    </aside>
  );
};
