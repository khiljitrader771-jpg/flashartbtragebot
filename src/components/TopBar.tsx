import React from 'react';
import { Pause, Play, RefreshCw } from 'lucide-react';
import { NavTab } from './Sidebar';

interface TopBarProps {
  activeTab: NavTab;
  botRunning: boolean;
  onToggleBot: () => void;
  onManualScan: () => void;
  isScanning: boolean;
  priceSourceLabel: string;
}

const TAB_TITLES: Record<NavTab, string> = {
  scanner: 'Arbitrage Scanner',
  engine: 'Execution Engine',
  simulator: 'AMM Simulator',
  contract: 'Solidity Contract',
  invariants: 'Zero-Loss Invariants',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  botRunning,
  onToggleBot,
  onManualScan,
  isScanning,
  priceSourceLabel,
}) => {
  return (
    <header className="h-16 px-6 border-b border-slate-800/80 bg-[#0B0F17] flex items-center justify-between gap-8 shrink-0">
      <div className="flex items-center gap-2 text-sm min-w-0">
        <span className="text-slate-500 whitespace-nowrap shrink-0">Workspace</span>
        <span className="text-slate-600" aria-hidden="true">
          /
        </span>
        <h1 className="font-display font-semibold text-slate-100 truncate">
          {TAB_TITLES[activeTab]}
        </h1>
        <span className="hidden sm:inline text-slate-600 mx-1" aria-hidden="true">
          ·
        </span>
        <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap shrink-0">
          {priceSourceLabel}
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onManualScan}
          disabled={isScanning}
          className="px-3.5 py-2 rounded-lg border border-slate-700/80 bg-[#121722] hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
          <span>Scan Pools</span>
        </button>

        <button
          type="button"
          onClick={onToggleBot}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
            botRunning
              ? 'bg-amber-600 hover:bg-amber-500 text-slate-950'
              : 'bg-emerald-600 hover:bg-emerald-500 text-slate-950'
          }`}
        >
          {botRunning ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>Pause Bot</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" />
              <span>Start Bot</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
