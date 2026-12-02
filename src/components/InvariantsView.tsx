import React from 'react';
import { CheckCircle2, Lock, ShieldCheck, Zap } from 'lucide-react';

export const InvariantsView: React.FC = () => {
  const guarantees = [
    {
      title: '01. Single-Transaction Atomicity',
      summary:
        'A flash loan executes inside one EVM call stack: borrow principal, execute DEX swaps, verify profit, and repay debt. If the final token balance is even 1 wei below principal + flash fee + minProfit, the EVM reverts all state changes as if the trade never occurred.',
      icon: Lock,
    },
    {
      title: '02. Flashbots Protect Eliminates Revert Gas Loss',
      summary:
        'While atomic revert guarantees $0.00 principal loss, submitting transactions to the public mempool still burns gas when another searcher beats you to the block. Routing bundles through Flashbots Protect / MEV-Share ensures failed simulations are dropped off-chain by the block builder for $0.00 gas cost.',
      icon: ShieldCheck,
    },
    {
      title: '03. Closed-Form Optimal Borrow Sizing',
      summary:
        'Borrowing too much pushes AMM pool reserves down the constant-product curve (x·y=k), causing slippage to exceed the spread. AegisFlash computes the exact analytical peak q* for every pool pair before constructing the transaction.',
      icon: Zap,
    },
  ];

  const checklist = [
    {
      item: 'Post-Swap Balance Invariant',
      detail: 'require(endingBalance >= totalDebt + minProfit) placed immediately before Vault/Pool repayment.',
    },
    {
      item: 'Strict Approval Reset',
      detail: 'forceApprove(router, amount) followed by forceApprove(router, 0) after each swap leg prevents dangling router allowances.',
    },
    {
      item: 'Callback Caller Validation',
      detail: 'receiveFlashLoan / executeOperation verifies msg.sender == VAULT / AAVE_POOL and initiator == address(this).',
    },
    {
      item: 'Reentrancy Protection',
      detail: 'OpenZeppelin ReentrancyGuard wraps external entrypoints so malicious callback tokens cannot re-enter executeArbitrage.',
    },
    {
      item: 'Fee-on-Transfer Exclusion',
      detail: 'Bot scanner whitelists standard ERC-20 liquidity tokens (WETH, WBTC, USDC, wstETH, ARB) and excludes deflationary tax tokens.',
    },
    {
      item: 'Block-Pinned Simulation',
      detail: 'eth_call / debug_traceCall simulates the exact calldata against pending block state before signing the private bundle.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Three Core Guarantees */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {guarantees.map((g) => {
          const Icon = g.icon;
          return (
            <div
              key={g.title}
              className="border border-slate-800/80 rounded-xl bg-[#111622] p-6 space-y-3"
            >
              <div className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 text-emerald-400 shrink-0" />
                <h2 className="font-display text-base font-semibold text-slate-100">
                  {g.title}
                </h2>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">{g.summary}</p>
            </div>
          );
        })}
      </section>

      {/* Public Mempool vs Flashbots Comparison */}
      <section className="border border-slate-800/80 rounded-xl bg-[#111622] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80">
          <h2 className="font-display text-base font-semibold text-slate-100">
            Execution Risk Matrix: Public Mempool vs. Private MEV Relay
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Why private orderflow (Flashbots Protect / MEV-Share) is required for true zero-loss operation
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800/80 text-slate-400">
                <th className="py-3 px-6">Failure Scenario</th>
                <th className="py-3 px-6">Principal Risk</th>
                <th className="py-3 px-6">Public Mempool Gas Cost</th>
                <th className="py-3 px-6">Flashbots Private RPC Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-200">
                  Spread closes before block inclusion
                </td>
                <td className="py-3.5 px-6 font-mono tabular-nums text-emerald-400">$0.00 (Reverted)</td>
                <td className="py-3.5 px-6 text-amber-400">Forfeits ~110k gas</td>
                <td className="py-3.5 px-6 font-mono tabular-nums text-emerald-400">$0.00 (Dropped)</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-200">
                  Slippage exceeds minProfit floor
                </td>
                <td className="py-3.5 px-6 font-mono tabular-nums text-emerald-400">$0.00 (Reverted)</td>
                <td className="py-3.5 px-6 text-amber-400">Forfeits ~140k gas</td>
                <td className="py-3.5 px-6 font-mono tabular-nums text-emerald-400">$0.00 (Dropped)</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-200">
                  Front-run / Sandwich attempt by searcher
                </td>
                <td className="py-3.5 px-6 font-mono tabular-nums text-emerald-400">$0.00 (Reverted)</td>
                <td className="py-3.5 px-6 text-amber-400">Exposed in mempool</td>
                <td className="py-3.5 px-6 font-mono tabular-nums text-emerald-400">$0.00 (Sealed bundle)</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-slate-200">
                  Arbitrage succeeds above minProfit
                </td>
                <td className="py-3.5 px-6 font-mono tabular-nums text-emerald-400">$0.00 (Repaid)</td>
                <td className="py-3.5 px-6 text-slate-300">Paid from arb profit</td>
                <td className="py-3.5 px-6 text-emerald-400">Paid from arb profit</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Pre-Deployment Security Audit Checklist */}
      <section className="border border-slate-800/80 rounded-xl bg-[#111622] p-6">
        <h2 className="font-display text-base font-semibold text-slate-100 mb-4">
          Production Smart Contract Security Checklist
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {checklist.map((c) => (
            <div
              key={c.item}
              className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80 flex items-start gap-3"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-slate-100">{c.item}</div>
                <div className="text-xs text-slate-400 mt-1 leading-relaxed">{c.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
