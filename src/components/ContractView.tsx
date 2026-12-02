import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import { FlashLoanProvider } from '../types/arbitrage';
import { generateFlashLoanContract } from '../utils/solidityGenerator';

interface ContractViewProps {
  defaultProvider: FlashLoanProvider;
}

export const ContractView: React.FC<ContractViewProps> = ({ defaultProvider }) => {
  const [provider, setProvider] = useState<'Balancer V2' | 'Aave V3'>(
    defaultProvider === 'Balancer V2' ? 'Balancer V2' : 'Aave V3'
  );
  const [minProfitBps, setMinProfitBps] = useState<number>(5);
  const [enforceOwnerGuard, setEnforceOwnerGuard] = useState<boolean>(true);
  const [includeEmergencyWithdraw, setIncludeEmergencyWithdraw] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  const contractCode = useMemo(
    () =>
      generateFlashLoanContract({
        provider,
        minProfitBps,
        enforceOwnerGuard,
        includeEmergencyWithdraw,
      }),
    [provider, minProfitBps, enforceOwnerGuard, includeEmergencyWithdraw]
  );

  const fileName =
    provider === 'Balancer V2' ? 'AegisFlashBalancer.sol' : 'AegisFlashAaveV3.sol';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(contractCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownload = () => {
    const blob = new Blob([contractCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const foundryDeployCmd =
    provider === 'Balancer V2'
      ? `forge create src/${fileName}:AegisFlashBalancer --rpc-url $ETH_RPC_URL --private-key $DEPLOYER_KEY --verify`
      : `forge create src/${fileName}:AegisFlashAaveV3 --constructor-args 0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e --rpc-url $ETH_RPC_URL --private-key $DEPLOYER_KEY --verify`;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Configuration Panel */}
        <section className="lg:col-span-4 border border-slate-800/80 rounded-xl bg-[#111622] p-5 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Contract Configuration
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Solidity 0.8.24 executor with strict post-swap balance assertion
            </p>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-400 mb-2">Flash Loan Vault</div>
            <div className="grid grid-cols-2 gap-2">
              {(['Balancer V2', 'Aave V3'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProvider(p)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                    provider === p
                      ? 'bg-emerald-600/15 border-emerald-600/50 text-emerald-300'
                      : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p === 'Balancer V2' ? 'Balancer V2 (0%)' : 'Aave V3 (0.05%)'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="contract-min-bps"
              className="block text-xs font-medium text-slate-400 mb-1"
            >
              On-Chain Minimum Profit (bps)
            </label>
            <input
              id="contract-min-bps"
              type="number"
              min={1}
              max={200}
              value={minProfitBps}
              onChange={(e) => setMinProfitBps(Math.max(1, Number(e.target.value) || 1))}
              className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Reverts if return is below principal + fee + {(minProfitBps / 100).toFixed(2)}%
            </p>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-800/60">
            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>Enforce onlyOwner executor guard</span>
              <input
                type="checkbox"
                checked={enforceOwnerGuard}
                onChange={(e) => setEnforceOwnerGuard(e.target.checked)}
                className="accent-emerald-500 w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>Include emergency token sweep</span>
              <input
                type="checkbox"
                checked={includeEmergencyWithdraw}
                onChange={(e) => setIncludeEmergencyWithdraw(e.target.checked)}
                className="accent-emerald-500 w-4 h-4"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-slate-800/60 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Terminal className="w-3.5 h-3.5 text-slate-400" />
              <span>Foundry Deployment Command</span>
            </div>
            <pre className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800 text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap break-all">
              {foundryDeployCmd}
            </pre>
          </div>
        </section>

        {/* Source Code Viewer */}
        <section className="lg:col-span-8 border border-slate-800/80 rounded-xl bg-[#111622] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono font-semibold text-slate-100">{fileName}</span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-400">Solidity ^0.8.24 · OpenZeppelin v5</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="px-3 py-1.5 rounded-lg border border-slate-700/80 bg-[#0B0F17] hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors inline-flex items-center gap-1.5"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Source</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownload}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-slate-950 transition-colors inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .sol</span>
              </button>
            </div>
          </div>

          <pre className="p-5 text-xs font-mono leading-relaxed text-slate-200 overflow-x-auto max-h-[640px]">
            <code>{contractCode}</code>
          </pre>
        </section>
      </div>
    </div>
  );
};
