import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Search, ShieldAlert, SlidersHorizontal, Zap } from 'lucide-react';
import { ArbitrageOpportunity, BotConfig, NetworkId } from '../types/arbitrage';
import { FLASH_LOAN_FEES_BPS, NETWORK_META } from '../utils/ammMath';

interface ScannerViewProps {
  opportunities: ArbitrageOpportunity[];
  config: BotConfig;
  onSimulateOpportunity: (opp: ArbitrageOpportunity) => void;
  onDryRunOpportunity: (opp: ArbitrageOpportunity) => void;
  lastActionNotice: {
    id: string;
    title: string;
    detail: string;
    outcome: 'executed' | 'reverted';
  } | null;
}

type StatusFilter = 'all' | 'executable' | 'reverted';

export const ScannerView: React.FC<ScannerViewProps> = ({
  opportunities,
  config,
  onSimulateOpportunity,
  onDryRunOpportunity,
  lastActionNotice,
}) => {
  const [networkFilter, setNetworkFilter] = useState<'all' | NetworkId>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return opportunities.filter((opp) => {
      if (networkFilter !== 'all' && opp.network !== networkFilter) return false;
      if (statusFilter === 'executable' && opp.status !== 'Executable') return false;
      if (statusFilter === 'reverted' && opp.status !== 'Atomic Revert') return false;
      if (q) {
        const hay = `${opp.pair} ${opp.buyPool.dex} ${opp.sellPool.dex} ${opp.network}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [opportunities, networkFilter, statusFilter, searchQuery]);

  const executableOpps = useMemo(
    () => opportunities.filter((o) => o.status === 'Executable'),
    [opportunities]
  );

  const bestOpp = executableOpps[0] ?? opportunities[0];
  const flashFeeBps = FLASH_LOAN_FEES_BPS[config.flashLoanProvider];

  return (
    <div className="space-y-6">
      {/* 4-Column Metric Strip */}
      <section
        aria-label="Scanner Summary Metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-800/80 rounded-xl bg-[#111622] divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80"
      >
        <div className="p-5">
          <div className="text-xs font-medium text-slate-400">Executable Routes</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-display font-semibold tabular-nums text-slate-50">
              {executableOpps.length}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              / {opportunities.length} scanned
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Above ${config.minProfitUsd.toFixed(0)} net profit floor
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-400">Best Net Yield</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-2xl font-display font-semibold tabular-nums ${
                bestOpp && bestOpp.netProfitUsd > 0 ? 'text-emerald-400' : 'text-slate-200'
              }`}
            >
              {bestOpp
                ? `${bestOpp.netProfitUsd >= 0 ? '+' : ''}$${bestOpp.netProfitUsd.toFixed(2)}`
                : '$0.00'}
            </span>
            {bestOpp && (
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {bestOpp.grossSpreadBps.toFixed(1)} bps
              </span>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-400 truncate">
            {bestOpp ? `${bestOpp.pair} · ${NETWORK_META[bestOpp.network].label}` : 'Awaiting pool data'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-400">Principal At Risk</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-display font-semibold tabular-nums text-slate-50">
              $0.00
            </span>
            <span className="text-xs text-emerald-400">Atomic revert</span>
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {config.mevMode === 'Flashbots Protect'
              ? 'Zero gas loss on reverted bundles'
              : 'Gas paid only if reverted on-chain'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-400">Flash Loan Liquidity</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-display font-semibold text-slate-50 truncate">
              {config.flashLoanProvider}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {(flashFeeBps / 100).toFixed(2)}% protocol fee · Max ${(config.maxBorrowUsd / 1000).toFixed(0)}k
          </div>
        </div>
      </section>

      {/* Instant Dry-Run / Execution Feedback */}
      {lastActionNotice && (
        <div
          role="status"
          className={`px-4 py-3 rounded-xl border flex items-center justify-between gap-4 text-sm ${
            lastActionNotice.outcome === 'executed'
              ? 'bg-emerald-950/30 border-emerald-800/60 text-emerald-200'
              : 'bg-amber-950/30 border-amber-800/60 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {lastActionNotice.outcome === 'executed' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <div className="min-w-0">
              <span className="font-medium">{lastActionNotice.title}</span>
              <span className="mx-2 opacity-50" aria-hidden="true">
                ·
              </span>
              <span className="text-xs opacity-90">{lastActionNotice.detail}</span>
            </div>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Network Segmented Control */}
          <div className="inline-flex items-center p-1 bg-[#111622] border border-slate-800/80 rounded-lg overflow-x-auto">
            {(['all', 'ethereum', 'arbitrum', 'base', 'optimism', 'polygon'] as const).map((net) => (
              <button
                key={net}
                type="button"
                onClick={() => setNetworkFilter(net)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  networkFilter === net
                    ? 'bg-slate-800 text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {net === 'all' ? 'All Chains' : NETWORK_META[net].label}
              </button>
            ))}
          </div>

          {/* Outcome Filter */}
          <div className="inline-flex items-center p-1 bg-[#111622] border border-slate-800/80 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Routes' },
                { id: 'executable', label: 'Executable' },
                { id: 'reverted', label: 'Protected Reverts' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st.id
                    ? 'bg-slate-800 text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search Input */}
        <div className="relative w-full lg:w-64 shrink-0">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter pair or DEX..."
            aria-label="Filter arbitrage routes"
            className="w-full bg-[#111622] border border-slate-800/80 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {/* High-Density Arbitrage Matrix */}
      <div className="border border-slate-800/80 rounded-xl bg-[#111622] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                <th className="py-3 px-4">Pair & Chain</th>
                <th className="py-3 px-4">Atomic Route (Buy → Sell)</th>
                <th className="py-3 px-4 text-right">Spread</th>
                <th className="py-3 px-4 text-right">Optimal Borrow</th>
                <th className="py-3 px-4 text-right">Flash + Gas</th>
                <th className="py-3 px-4 text-right">Net Profit</th>
                <th className="py-3 px-4">Invariant Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center text-slate-400">
                    No pool routes match your current filter. Reset filters or scan pools again.
                  </td>
                </tr>
              ) : (
                filtered.map((opp) => {
                  const isProfitable = opp.status === 'Executable';
                  const totalCost = opp.flashLoanFeeUsd + opp.gasCostUsd + opp.mevBribeUsd;

                  return (
                    <tr
                      key={opp.id}
                      className="hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-100">{opp.pair}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {NETWORK_META[opp.network].label} · #{opp.blockNumber.toLocaleString()}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-slate-200">
                          <span>{opp.buyPool.dex}</span>
                          <ArrowRight className="w-3 h-3 text-slate-500" />
                          <span>{opp.sellPool.dex}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                          Fee {opp.buyPool.feeBps}bps / {opp.sellPool.feeBps}bps · Liq $
                          {((opp.buyPool.liquidityUsd + opp.sellPool.liquidityUsd) / 2_000_000).toFixed(1)}M
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-200">
                        {opp.grossSpreadBps.toFixed(1)} bps
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-200">
                        ${opp.optimalBorrowUsd.toLocaleString()}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-400">
                        ${totalCost.toFixed(2)}
                      </td>

                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          isProfitable ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {opp.netProfitUsd >= 0 ? '+' : ''}${opp.netProfitUsd.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {isProfitable ? (
                          <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Executable</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-slate-400">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span>Atomic Revert · $0 Loss</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSimulateOpportunity(opp)}
                            className="px-2.5 py-1.5 rounded-md border border-slate-700/80 text-slate-300 hover:text-slate-100 hover:bg-slate-800 transition-colors inline-flex items-center gap-1"
                            title="Load pools into AMM Simulator"
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            <span>Simulate</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onDryRunOpportunity(opp)}
                            className={`px-2.5 py-1.5 rounded-md font-medium transition-colors inline-flex items-center gap-1 ${
                              isProfitable
                                ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-600/40 hover:bg-emerald-600/30'
                                : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                            }`}
                          >
                            <Zap className="w-3 h-3" />
                            <span>{isProfitable ? 'Execute' : 'Test Revert'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
