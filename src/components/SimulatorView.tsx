import React, { useMemo } from 'react';
import { CheckCircle2, RotateCcw, ShieldAlert } from 'lucide-react';
import { FlashLoanProvider, MevMode, SimulationParams } from '../types/arbitrage';
import { runFlashLoanSimulation } from '../utils/ammMath';

interface SimulatorViewProps {
  params: SimulationParams;
  onChangeParams: (patch: Partial<SimulationParams>) => void;
  onResetDefaults: () => void;
}

export const SimulatorView: React.FC<SimulatorViewProps> = ({
  params,
  onChangeParams,
  onResetDefaults,
}) => {
  const output = useMemo(() => runFlashLoanSimulation(params), [params]);

  // SVG Parabola Chart dimensions
  const width = 680;
  const height = 240;
  const padX = 48;
  const padY = 24;

  const maxBorrow = output.curve[output.curve.length - 1]?.borrowUsd ?? 250_000;
  const profits = output.curve.map((c) => c.netProfitUsd);
  const maxProfit = Math.max(...profits, params.minProfitUsd * 2, 50);
  const minProfit = Math.min(...profits, -50);
  const rangeY = maxProfit - minProfit || 1;

  const toX = (borrow: number) =>
    padX + (borrow / (maxBorrow || 1)) * (width - padX * 2);
  const toY = (profit: number) =>
    height - padY - ((profit - minProfit) / rangeY) * (height - padY * 2);

  const curvePath = output.curve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.borrowUsd).toFixed(1)} ${toY(pt.netProfitUsd).toFixed(1)}`)
    .join(' ');

  const zeroY = toY(0);
  const floorY = toY(params.minProfitUsd);
  const currentX = toX(Math.min(params.borrowUsd, maxBorrow));
  const currentY = toY(output.currentNetProfitUsd);
  const optimalX = toX(Math.min(output.optimalBorrowUsd, maxBorrow));
  const optimalY = toY(output.maxNetProfitUsd);

  const callTrace = [
    {
      step: '1. Flash Borrow',
      action: `Receive $${params.borrowUsd.toLocaleString()} liquidity from ${params.flashLoanProvider}`,
      value: `+$${params.borrowUsd.toLocaleString()}`,
    },
    {
      step: '2. Leg A Swap (Buy)',
      action: `Swap quote into base token on Pool A ($${(params.poolALiquidityUsd / 1e6).toFixed(1)}M TVL, ${params.poolAFeeBps} bps fee)`,
      value: `${output.priceImpactBps.toFixed(1)} bps impact`,
    },
    {
      step: '3. Leg B Swap (Sell)',
      action: `Sell base token back to quote on Pool B (+${params.priceDiscrepancyBps} bps spread, ${params.poolBFeeBps} bps fee)`,
      value: `$${output.currentGrossOutUsd.toLocaleString()}`,
    },
    {
      step: '4. Debt & Fee Check',
      action: `Flash fee ($${output.flashFeeUsd.toFixed(2)}) + Gas ($${output.gasCostUsd.toFixed(2)}) + MEV Bribe ($${output.mevBribeUsd.toFixed(2)})`,
      value: `${output.currentNetProfitUsd >= 0 ? '+' : ''}$${output.currentNetProfitUsd.toFixed(2)}`,
    },
    {
      step: '5. Invariant Assert',
      action: output.willRevert
        ? `REVERT: ${output.revertReason}`
        : `PASS: Net profit exceeds $${params.minProfitUsd.toFixed(2)} floor`,
      value: output.willRevert ? `$${output.effectiveLossUsd.toFixed(2)} loss` : 'Committed',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Control Panel */}
        <section className="lg:col-span-5 border border-slate-800/80 rounded-xl bg-[#111622] p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                AMM Pool & Loan Parameters
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Closed-form x·y=k slippage & flash loan profit solver
              </p>
            </div>
            <button
              type="button"
              onClick={onResetDefaults}
              className="px-2.5 py-1.5 rounded-lg border border-slate-700/80 text-xs text-slate-300 hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>

          {/* Borrow Amount Slider */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="sim-borrow" className="font-medium text-slate-300">
                Flash Loan Size
              </label>
              <span className="font-mono tabular-nums text-emerald-400 font-semibold">
                ${params.borrowUsd.toLocaleString()}
              </span>
            </div>
            <input
              id="sim-borrow"
              type="range"
              min={10_000}
              max={2_500_000}
              step={10_000}
              value={params.borrowUsd}
              onChange={(e) => onChangeParams({ borrowUsd: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
            <div className="flex items-center justify-between mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              <span>$10k</span>
              <button
                type="button"
                onClick={() => onChangeParams({ borrowUsd: Math.max(10_000, output.optimalBorrowUsd) })}
                className="text-emerald-400 hover:underline"
              >
                Snap to Optimal (${output.optimalBorrowUsd.toLocaleString()})
              </button>
              <span>$2.5M</span>
            </div>
          </div>

          {/* Spread Slider */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="sim-spread" className="font-medium text-slate-300">
                Cross-DEX Price Spread
              </label>
              <span className="font-mono tabular-nums text-slate-200">
                {params.priceDiscrepancyBps} bps ({(params.priceDiscrepancyBps / 100).toFixed(2)}%)
              </span>
            </div>
            <input
              id="sim-spread"
              type="range"
              min={5}
              max={150}
              step={1}
              value={params.priceDiscrepancyBps}
              onChange={(e) => onChangeParams({ priceDiscrepancyBps: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </div>

          {/* Pool Liquidities */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="sim-liq-a" className="block text-xs font-medium text-slate-400 mb-1">
                Pool A TVL ($M)
              </label>
              <input
                id="sim-liq-a"
                type="number"
                min={0.5}
                max={100}
                step={0.5}
                value={Number((params.poolALiquidityUsd / 1_000_000).toFixed(2))}
                onChange={(e) =>
                  onChangeParams({
                    poolALiquidityUsd: Math.max(250_000, Number(e.target.value) * 1_000_000),
                  })
                }
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label htmlFor="sim-liq-b" className="block text-xs font-medium text-slate-400 mb-1">
                Pool B TVL ($M)
              </label>
              <input
                id="sim-liq-b"
                type="number"
                min={0.5}
                max={100}
                step={0.5}
                value={Number((params.poolBLiquidityUsd / 1_000_000).toFixed(2))}
                onChange={(e) =>
                  onChangeParams({
                    poolBLiquidityUsd: Math.max(250_000, Number(e.target.value) * 1_000_000),
                  })
                }
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label htmlFor="sim-fee-a" className="block text-xs font-medium text-slate-400 mb-1">
                Pool A Fee (bps)
              </label>
              <select
                id="sim-fee-a"
                value={params.poolAFeeBps}
                onChange={(e) => onChangeParams({ poolAFeeBps: Number(e.target.value) })}
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value={1}>1 bps (0.01%)</option>
                <option value={4}>4 bps (Curve)</option>
                <option value={5}>5 bps (Uni V3)</option>
                <option value={30}>30 bps (Uni V2 / Sushi)</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-fee-b" className="block text-xs font-medium text-slate-400 mb-1">
                Pool B Fee (bps)
              </label>
              <select
                id="sim-fee-b"
                value={params.poolBFeeBps}
                onChange={(e) => onChangeParams({ poolBFeeBps: Number(e.target.value) })}
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value={1}>1 bps (0.01%)</option>
                <option value={4}>4 bps (Curve)</option>
                <option value={5}>5 bps (Uni V3)</option>
                <option value={30}>30 bps (Uni V2 / Sushi)</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-provider" className="block text-xs font-medium text-slate-400 mb-1">
                Flash Provider
              </label>
              <select
                id="sim-provider"
                value={params.flashLoanProvider}
                onChange={(e) =>
                  onChangeParams({ flashLoanProvider: e.target.value as FlashLoanProvider })
                }
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="Balancer V2">Balancer V2 (0.00%)</option>
                <option value="Aave V3">Aave V3 (0.05%)</option>
                <option value="Uniswap V3 Flash">Uniswap V3 (0.05%)</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-gas" className="block text-xs font-medium text-slate-400 mb-1">
                Gas Price (Gwei)
              </label>
              <input
                id="sim-gas"
                type="number"
                min={0.01}
                max={300}
                step={0.5}
                value={params.gasGwei}
                onChange={(e) => onChangeParams({ gasGwei: Math.max(0.01, Number(e.target.value) || 0.01) })}
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label htmlFor="sim-mev" className="block text-xs font-medium text-slate-400 mb-1">
                MEV Routing
              </label>
              <select
                id="sim-mev"
                value={params.mevMode}
                onChange={(e) => onChangeParams({ mevMode: e.target.value as MevMode })}
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="Flashbots Protect">Flashbots Protect</option>
                <option value="Public Mempool">Public Mempool</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-min-profit" className="block text-xs font-medium text-slate-400 mb-1">
                Min Profit Floor ($)
              </label>
              <input
                id="sim-min-profit"
                type="number"
                min={0}
                max={5000}
                value={params.minProfitUsd}
                onChange={(e) => onChangeParams({ minProfitUsd: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
        </section>

        {/* Right: Profit Parabola + Atomic Call Trace */}
        <section className="lg:col-span-7 space-y-6">
          {/* Outcome Banner */}
          <div
            className={`p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              output.willRevert
                ? 'bg-amber-950/20 border-amber-800/60'
                : 'bg-emerald-950/20 border-emerald-800/60'
            }`}
          >
            <div className="flex items-start gap-3">
              {output.willRevert ? (
                <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="text-sm font-semibold text-slate-100">
                  {output.willRevert
                    ? 'Transaction Will Revert Atomically ($0.00 Principal Risk)'
                    : 'Profitable Atomic Bundle Verified'}
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  {output.willRevert
                    ? output.revertReason
                    : `Optimal borrow is $${output.optimalBorrowUsd.toLocaleString()} yielding up to +$${output.maxNetProfitUsd.toLocaleString()} net`}
                </div>
              </div>
            </div>

            <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
              <div className="text-xs text-slate-400">Simulated Net PnL</div>
              <div
                className={`text-xl font-semibold ${
                  output.willRevert ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {output.willRevert
                  ? `-$${output.effectiveLossUsd.toFixed(2)} (${params.mevMode === 'Flashbots Protect' ? 'Protected' : 'Gas'})`
                  : `+$${output.currentNetProfitUsd.toFixed(2)}`}
              </div>
            </div>
          </div>

          {/* Profit vs Borrow Curve */}
          <div className="border border-slate-800/80 rounded-xl bg-[#111622] p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Net Profit vs. Flash Loan Size
                </h3>
                <p className="text-xs text-slate-400">
                  Over-borrowing increases AMM slippage faster than spread capture
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-400">
                q* = ${output.optimalBorrowUsd.toLocaleString()}
              </div>
            </div>

            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-56 overflow-visible"
              role="img"
              aria-label="Flash loan profit curve chart"
            >
              {/* Zero profit line */}
              <line
                x1={padX}
                y1={zeroY}
                x2={width - padX}
                y2={zeroY}
                stroke="#334155"
                strokeWidth="1"
              />
              <text x={4} y={zeroY + 4} fill="#64748B" fontSize="10" fontFamily="JetBrains Mono">
                $0
              </text>

              {/* Min profit floor line */}
              {params.minProfitUsd > 0 && (
                <>
                  <line
                    x1={padX}
                    y1={floorY}
                    x2={width - padX}
                    y2={floorY}
                    stroke="#D97706"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <text x={4} y={floorY + 3} fill="#D97706" fontSize="9" fontFamily="JetBrains Mono">
                    Min
                  </text>
                </>
              )}

              {/* Profit parabola */}
              <path
                d={curvePath}
                fill="none"
                stroke="#10B981"
                strokeWidth="2.4"
                strokeLinecap="round"
              />

              {/* Optimal borrow marker */}
              {output.optimalBorrowUsd > 0 && (
                <g>
                  <line
                    x1={optimalX}
                    y1={padY}
                    x2={optimalX}
                    y2={height - padY}
                    stroke="#475569"
                    strokeDasharray="3 3"
                  />
                  <circle cx={optimalX} cy={optimalY} r="4.5" fill="#10B981" />
                </g>
              )}

              {/* Current selected borrow marker */}
              <circle
                cx={currentX}
                cy={currentY}
                r="6"
                fill={output.willRevert ? '#D97706' : '#34D399'}
                stroke="#0B0F17"
                strokeWidth="2"
              />
            </svg>
          </div>

          {/* Atomic Transaction Call Trace */}
          <div className="border border-slate-800/80 rounded-xl bg-[#111622] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800/80">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Single-Transaction Atomic Call Trace
              </h3>
            </div>
            <div className="divide-y divide-slate-800/60">
              {callTrace.map((item) => (
                <div
                  key={item.step}
                  className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-200 mr-2">{item.step}</span>
                    <span className="text-slate-400">{item.action}</span>
                  </div>
                  <span className="font-mono tabular-nums text-slate-200 whitespace-nowrap shrink-0">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
