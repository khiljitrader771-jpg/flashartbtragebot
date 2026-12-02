import React, { useMemo } from 'react';
import { CheckCircle2, Download, Pause, Play, ShieldAlert, Trash2 } from 'lucide-react';
import { BotConfig, ExecutionLog, NetworkId } from '../types/arbitrage';
import { NETWORK_META } from '../utils/ammMath';

interface ExecutionEngineViewProps {
  config: BotConfig;
  onUpdateConfig: (patch: Partial<BotConfig>) => void;
  logs: ExecutionLog[];
  onClearLogs: () => void;
  onToggleBot: () => void;
}

export const ExecutionEngineView: React.FC<ExecutionEngineViewProps> = ({
  config,
  onUpdateConfig,
  logs,
  onClearLogs,
  onToggleBot,
}) => {
  const stats = useMemo(() => {
    let totalNetProfit = 0;
    let totalBorrowed = 0;
    let executedCount = 0;
    let revertedCount = 0;
    let totalLoss = 0;

    for (const log of logs) {
      if (log.outcome === 'Executed') {
        executedCount++;
        totalNetProfit += log.netProfitUsd;
        totalBorrowed += log.borrowedUsd;
      } else {
        revertedCount++;
        totalLoss += log.principalLossUsd;
      }
    }

    return {
      totalNetProfit,
      totalBorrowed,
      executedCount,
      revertedCount,
      totalLoss,
    };
  }, [logs]);

  // Build cumulative equity curve points (oldest to newest)
  const equityCurve = useMemo(() => {
    const ordered = [...logs].reverse();
    const pts: Array<{ index: number; cumulative: number; label: string }> = [
      { index: 0, cumulative: 0, label: 'Start' },
    ];
    let running = 0;
    ordered.forEach((l, i) => {
      if (l.outcome === 'Executed') {
        running += l.netProfitUsd;
      }
      pts.push({
        index: i + 1,
        cumulative: Number(running.toFixed(2)),
        label: l.pair,
      });
    });
    return pts;
  }, [logs]);

  const handleExportCsv = () => {
    const headers = [
      'Timestamp',
      'Block',
      'Network',
      'Pair',
      'Route',
      'FlashProvider',
      'BorrowedUSD',
      'FlashFeeUSD',
      'GasUSD',
      'NetProfitUSD',
      'PrincipalLossUSD',
      'Outcome',
      'TxHash',
    ];
    const rows = logs.map((l) => [
      new Date(l.timestamp).toISOString(),
      l.blockNumber,
      l.network,
      l.pair,
      l.route,
      l.flashLoanProvider,
      l.borrowedUsd.toFixed(2),
      l.flashFeeUsd.toFixed(2),
      l.gasCostUsd.toFixed(2),
      l.netProfitUsd.toFixed(2),
      l.principalLossUsd.toFixed(2),
      l.outcome,
      l.txHash,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aegisflash-execution-ledger-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleNetwork = (net: NetworkId) => {
    const exists = config.selectedNetworks.includes(net);
    if (exists && config.selectedNetworks.length === 1) return;
    const next = exists
      ? config.selectedNetworks.filter((n) => n !== net)
      : [...config.selectedNetworks, net];
    onUpdateConfig({ selectedNetworks: next });
  };

  // SVG Chart geometry
  const width = 680;
  const height = 180;
  const padX = 16;
  const padY = 18;
  const maxVal = Math.max(...equityCurve.map((p) => p.cumulative), 100);
  const minVal = 0;

  const polylinePoints = equityCurve
    .map((pt, idx) => {
      const x =
        equityCurve.length === 1
          ? padX
          : padX + (idx / (equityCurve.length - 1)) * (width - padX * 2);
      const y =
        height -
        padY -
        ((pt.cumulative - minVal) / (maxVal - minVal || 1)) * (height - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPoints =
    equityCurve.length > 1
      ? `${padX},${height - padY} ${polylinePoints} ${width - padX},${height - padY}`
      : '';

  return (
    <div className="space-y-6">
      {/* Top 4-Column Execution Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-800/80 rounded-xl bg-[#111622] divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-400">Cumulative Net Profit</div>
          <div className="mt-2 text-2xl font-display font-semibold tabular-nums text-emerald-400">
            +${stats.totalNetProfit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            After flash fees, gas & MEV bribes
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-400">Flash Volume Borrowed</div>
          <div className="mt-2 text-2xl font-display font-semibold tabular-nums text-slate-50">
            ${(stats.totalBorrowed / 1_000_000).toFixed(2)}M
          </div>
          <div className="mt-1 text-xs text-slate-400">
            $0.00 upfront collateral required
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-400">Atomic Bundle Ratio</div>
          <div className="mt-2 text-2xl font-display font-semibold tabular-nums text-slate-50">
            {stats.executedCount} <span className="text-sm font-normal text-slate-400">executed</span>
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {stats.revertedCount} negative-EV routes aborted
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-400">Realized Principal Loss</div>
          <div className="mt-2 text-2xl font-display font-semibold tabular-nums text-slate-50">
            ${stats.totalLoss.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-emerald-400">
            {config.mevMode} active
          </div>
        </div>
      </section>

      {/* Guardrails + Equity Curve Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Bot Guardrail Parameters */}
        <section className="lg:col-span-5 border border-slate-800/80 rounded-xl bg-[#111622] p-5 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Zero-Loss Guardrails
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                On-chain & builder constraints enforced before every flash loan
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleBot}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                config.enabled
                  ? 'bg-amber-600 hover:bg-amber-500 text-slate-950'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-slate-950'
              }`}
            >
              {config.enabled ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Run Bot</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="cfg-min-profit"
                className="block text-xs font-medium text-slate-400 mb-1"
              >
                Min Profit Floor (USD)
              </label>
              <input
                id="cfg-min-profit"
                type="number"
                min={1}
                max={5000}
                value={config.minProfitUsd}
                onChange={(e) =>
                  onUpdateConfig({ minProfitUsd: Math.max(1, Number(e.target.value) || 0) })
                }
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-max-gas"
                className="block text-xs font-medium text-slate-400 mb-1"
              >
                Max Gas Ceiling (Gwei)
              </label>
              <input
                id="cfg-max-gas"
                type="number"
                min={1}
                max={500}
                value={config.maxGasGwei}
                onChange={(e) =>
                  onUpdateConfig({ maxGasGwei: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-max-borrow"
                className="block text-xs font-medium text-slate-400 mb-1"
              >
                Max Flash Loan (USD)
              </label>
              <input
                id="cfg-max-borrow"
                type="number"
                step={25000}
                min={10000}
                max={10000000}
                value={config.maxBorrowUsd}
                onChange={(e) =>
                  onUpdateConfig({ maxBorrowUsd: Math.max(10000, Number(e.target.value) || 10000) })
                }
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-scan-interval"
                className="block text-xs font-medium text-slate-400 mb-1"
              >
                Scan Cadence (ms)
              </label>
              <select
                id="cfg-scan-interval"
                value={config.scanIntervalMs}
                onChange={(e) => onUpdateConfig({ scanIntervalMs: Number(e.target.value) })}
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value={2000}>2,000 ms</option>
                <option value={3500}>3,500 ms</option>
                <option value={5000}>5,000 ms</option>
                <option value={10000}>10,000 ms</option>
              </select>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-400 mb-2">Active Networks</div>
            <div className="flex flex-wrap gap-2">
              {(['ethereum', 'arbitrum', 'base', 'optimism', 'polygon'] as NetworkId[]).map(
                (net) => {
                  const active = config.selectedNetworks.includes(net);
                  return (
                    <button
                      key={net}
                      type="button"
                      onClick={() => toggleNetwork(net)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-600/15 border-emerald-600/50 text-emerald-300'
                          : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {NETWORK_META[net].label}
                    </button>
                  );
                }
              )}
            </div>
          </div>
        </section>

        {/* Right: Cumulative Profit Curve */}
        <section className="lg:col-span-7 border border-slate-800/80 rounded-xl bg-[#111622] p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Realized Arbitrage Equity Curve
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Monotonic profit progression · Negative-EV bundles revert prior to settlement
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-xs text-slate-400">Peak Net</div>
              <div className="text-sm font-semibold text-emerald-400">
                +${maxVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          <div className="mt-4 flex-1 flex items-center">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-44 overflow-visible"
              role="img"
              aria-label="Cumulative arbitrage profit chart"
            >
              <defs>
                <linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Horizontal gridlines */}
              {[0.25, 0.5, 0.75, 1].map((t) => {
                const y = height - padY - t * (height - padY * 2);
                return (
                  <line
                    key={t}
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke="#1E293B"
                    strokeDasharray="3 3"
                  />
                );
              })}

              <line
                x1={padX}
                y1={height - padY}
                x2={width - padX}
                y2={height - padY}
                stroke="#334155"
              />

              {areaPoints && <polygon points={areaPoints} fill="url(#profitFill)" />}

              {equityCurve.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={polylinePoints}
                />
              )}
            </svg>
          </div>
        </section>
      </div>

      {/* Execution & Revert Audit Ledger */}
      <section className="border border-slate-800/80 rounded-xl bg-[#111622] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Atomic Execution & Revert Ledger
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Every candidate bundle evaluated by the smart contract invariant
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={logs.length === 0}
              className="px-3 py-1.5 rounded-lg border border-slate-700/80 bg-[#0B0F17] hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onClearLogs}
              disabled={logs.length === 0}
              className="px-3 py-1.5 rounded-lg border border-slate-700/80 bg-[#0B0F17] hover:bg-slate-800 text-xs font-medium text-slate-300 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/80 text-xs font-medium text-slate-400">
                <th className="py-3 px-4">Time & Block</th>
                <th className="py-3 px-4">Pair & Route</th>
                <th className="py-3 px-4 text-right">Borrowed</th>
                <th className="py-3 px-4 text-right">Fees + Gas</th>
                <th className="py-3 px-4 text-right">Net Profit</th>
                <th className="py-3 px-4 text-right">Loss</th>
                <th className="py-3 px-4">Outcome</th>
                <th className="py-3 px-4">Bundle Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center text-slate-400">
                    No execution cycles recorded yet. Click Start Bot or Execute a route from the scanner.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const isSuccess = log.outcome === 'Executed';
                  return (
                    <tr key={log.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums">
                        <div className="text-slate-200">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {NETWORK_META[log.network].label} · #{log.blockNumber.toLocaleString()}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-100">{log.pair}</div>
                        <div className="text-[11px] text-slate-400">{log.route}</div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-200">
                        ${log.borrowedUsd.toLocaleString()}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-400">
                        ${(log.flashFeeUsd + log.gasCostUsd).toFixed(2)}
                      </td>

                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          isSuccess ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {isSuccess ? `+$${log.netProfitUsd.toFixed(2)}` : '$0.00'}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-200">
                        ${log.principalLossUsd.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {isSuccess ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Executed</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-amber-400">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                            <span>{log.outcome}</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap font-mono text-slate-400">
                        {log.txHash}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
