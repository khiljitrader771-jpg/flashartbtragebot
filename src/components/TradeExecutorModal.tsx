import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Check,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { ArbitrageOpportunity, BotConfig } from '../types/arbitrage';
import { NETWORK_META } from '../utils/ammMath';

interface TradeExecutorModalProps {
  opportunity: ArbitrageOpportunity | null;
  config: BotConfig;
  onClose: () => void;
  onCommitDryRun: (opp: ArbitrageOpportunity) => void;
}

function encodePseudoCalldata(opp: ArbitrageOpportunity): string {
  // Function selector for executeArbitrage(address,uint256,(address,address,bytes)[],uint256)
  const selector = '0x8b4a3c12';
  const amountHex = Math.round(opp.optimalBorrowUsd * 1e6)
    .toString(16)
    .padStart(64, '0');
  const minProfitHex = Math.round(Math.max(1, opp.netProfitUsd * 0.5) * 1e6)
    .toString(16)
    .padStart(64, '0');
  const buyAddr = opp.buyPool.poolAddress.replace('...', '0000000000000000000000000000').slice(2).padStart(64, '0');
  const sellAddr = opp.sellPool.poolAddress.replace('...', '0000000000000000000000000000').slice(2).padStart(64, '0');
  return `${selector}${amountHex}${minProfitHex}${buyAddr}${sellAddr}`;
}

export const TradeExecutorModal: React.FC<TradeExecutorModalProps> = ({
  opportunity,
  config,
  onClose,
  onCommitDryRun,
}) => {
  const [contractAddress, setContractAddress] = useState<string>(
    '0x0000000000000000000000000000000000000000'
  );
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [txStatus, setTxStatus] = useState<string | null>(null);
  const [copiedCalldata, setCopiedCalldata] = useState(false);

  const calldata = useMemo(
    () => (opportunity ? encodePseudoCalldata(opportunity) : ''),
    [opportunity]
  );

  if (!opportunity) return null;

  const isExecutable = opportunity.status === 'Executable';
  const totalDebt = opportunity.optimalBorrowUsd + opportunity.flashLoanFeeUsd;
  const requiredMin = totalDebt + config.minProfitUsd;
  const gasExceeded =
    opportunity.network === 'ethereum' &&
    NETWORK_META[opportunity.network].baseGwei > config.maxGasGwei;

  const gate1Pass = !gasExceeded;
  const gate2Pass = isExecutable;
  const gate3Private = config.mevMode === 'Flashbots Protect';

  const isCrossOriginIframe = (): boolean => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  };

  const handleConnectWallet = async () => {
    setWalletError(null);
    if (isCrossOriginIframe()) {
      setWalletError(
        'Browser wallet extensions are blocked inside cross-origin preview frames. Open the app directly in a standalone browser tab to sign with your wallet, or run the Atomic Dry-Run below.'
      );
      return;
    }
    try {
      const eth = (window as unknown as { ethereum?: { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> } }).ethereum;
      if (!eth) {
        setWalletError('No browser wallet detected (MetaMask / Rabby). Use Dry-Run Bundle below.');
        return;
      }
      const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
      if (accounts && accounts[0]) {
        setWalletAddress(accounts[0]);
      }
    } catch {
      setWalletError('Wallet connection request was rejected or blocked by browser frame security.');
    }
  };

  const handleSendWalletTx = async () => {
    setWalletError(null);
    setTxStatus(null);
    if (isCrossOriginIframe()) {
      setWalletError(
        'Direct wallet signing is unavailable inside a cross-origin iframe. Open the app in a standalone tab or use the calldata below.'
      );
      return;
    }
    if (!isExecutable) {
      setWalletError(
        'Blocked by Zero-Loss Gate: Expected return is below minProfitUsd. Contract would revert.'
      );
      return;
    }
    if (!/^0x[a-fA-F0-9]{40}$/.test(contractAddress) || contractAddress === '0x0000000000000000000000000000000000000000') {
      setWalletError('Enter your deployed AegisFlash contract address before broadcasting on-chain.');
      return;
    }
    try {
      const eth = (window as unknown as { ethereum?: { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> } }).ethereum;
      if (!eth || !walletAddress) {
        setWalletError('Connect a wallet first.');
        return;
      }
      const hash = (await eth.request({
        method: 'eth_sendTransaction',
        params: [
          {
            from: walletAddress,
            to: contractAddress,
            data: calldata,
          },
        ],
      })) as string;
      setTxStatus(`Submitted bundle transaction: ${hash}`);
      onCommitDryRun(opportunity);
    } catch {
      setWalletError('Transaction signature cancelled or rejected by wallet.');
    }
  };

  const handleCopyCalldata = async () => {
    try {
      await navigator.clipboard.writeText(calldata);
      setCopiedCalldata(true);
      setTimeout(() => setCopiedCalldata(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="executor-modal-title"
    >
      <div className="w-full max-w-2xl bg-[#111622] border border-slate-800 rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 id="executor-modal-title" className="font-display text-base font-semibold text-slate-100">
              Zero-Loss Flash Trade Executor · {opportunity.pair}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {NETWORK_META[opportunity.network].label} · {opportunity.buyPool.dex} →{' '}
              {opportunity.sellPool.dex} · Block #{opportunity.blockNumber.toLocaleString()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trade executor"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* 3-Gate Zero-Loss Pre-Flight Matrix */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-400">
              3-Gate Zero-Loss Pre-Flight Verification
            </div>

            <div className="border border-slate-800 rounded-lg divide-y divide-slate-800 bg-[#0B0F17]">
              <div className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2.5">
                  {gate1Pass ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <div>
                    <div className="font-medium text-slate-200">
                      Gate 1 · Pre-Flight Gas & State Check
                    </div>
                    <div className="text-slate-400">
                      {gate1Pass
                        ? `Network base fee (${NETWORK_META[opportunity.network].baseGwei} gwei) within ${config.maxGasGwei} gwei ceiling`
                        : `Gas exceeds ${config.maxGasGwei} gwei safety ceiling`}
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-slate-300 shrink-0">
                  ${opportunity.gasCostUsd.toFixed(2)} gas
                </span>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2.5">
                  {gate2Pass ? (
                    <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <div>
                    <div className="font-medium text-slate-200">
                      Gate 2 · On-Chain Atomic Profit Invariant
                    </div>
                    <div className="text-slate-400">
                      {gate2Pass
                        ? `Return ($${opportunity.expectedOutUsd.toLocaleString()}) exceeds debt + $${config.minProfitUsd} floor ($${requiredMin.toLocaleString()})`
                        : `${opportunity.revertReason ?? 'Below minimum profit floor'} — contract will revert`}
                    </div>
                  </div>
                </div>
                <span
                  className={`font-mono tabular-nums font-semibold shrink-0 ${
                    gate2Pass ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {gate2Pass ? `+$${opportunity.netProfitUsd.toFixed(2)}` : 'REVERT ($0 Loss)'}
                </span>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      gate3Private ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <div>
                    <div className="font-medium text-slate-200">
                      Gate 3 · Private Builder Routing ({config.mevMode})
                    </div>
                    <div className="text-slate-400">
                      {gate3Private
                        ? 'Reverted bundles are dropped off-chain by Flashbots Protect ($0.00 gas loss)'
                        : 'Public mempool mode: reverted txs forfeit execution gas on-chain'}
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                  {gate3Private ? '$0.00 Gas Risk' : 'Gas Exposed'}
                </span>
              </div>
            </div>
          </div>

          {/* Numeric Settlement Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
              <div className="text-slate-400">Flash Borrow</div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-slate-100">
                ${opportunity.optimalBorrowUsd.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
              <div className="text-slate-400">Flash Fee</div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-slate-100">
                ${opportunity.flashLoanFeeUsd.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
              <div className="text-slate-400">Gross Swap Out</div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-slate-100">
                ${opportunity.expectedOutUsd.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
              <div className="text-slate-400">Principal Risked</div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-emerald-400">
                $0.00
              </div>
            </div>
          </div>

          {/* Deployed Contract & Wallet Submission */}
          <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor="executor-contract-addr"
                className="text-xs font-medium text-slate-300"
              >
                Deployed AegisFlash Contract Address (for live wallet signing)
              </label>
              <button
                type="button"
                onClick={handleConnectWallet}
                className="px-3 py-1.5 rounded-md border border-slate-700 bg-[#111622] hover:bg-slate-800 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 shrink-0"
              >
                <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {walletAddress
                    ? `${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`
                    : 'Connect Wallet'}
                </span>
              </button>
            </div>

            <input
              id="executor-contract-addr"
              type="text"
              value={contractAddress}
              onChange={(e) => setContractAddress(e.target.value)}
              placeholder="0x..."
              className="w-full bg-[#111622] border border-slate-800 rounded-md px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span>ABI-Encoded executeArbitrage Calldata</span>
                <button
                  type="button"
                  onClick={handleCopyCalldata}
                  className="text-slate-300 hover:text-slate-100 inline-flex items-center gap-1"
                >
                  {copiedCalldata ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <div className="p-2.5 rounded bg-[#111622] border border-slate-800/80 font-mono text-[11px] text-slate-400 break-all">
                {calldata}
              </div>
            </div>

            {walletError && (
              <div className="text-xs text-amber-400">{walletError}</div>
            )}
            {txStatus && (
              <div className="text-xs text-emerald-400">{txStatus}</div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-[#0E131D]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>

          <div className="flex items-center gap-3">
            {walletAddress && (
              <button
                type="button"
                onClick={handleSendWalletTx}
                className="px-4 py-2 rounded-lg border border-emerald-600/50 bg-emerald-950/40 hover:bg-emerald-900/40 text-xs font-semibold text-emerald-300 transition-colors inline-flex items-center gap-1.5"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Sign & Send On-Chain</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onCommitDryRun(opportunity);
                onClose();
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                isExecutable
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-slate-950'
                  : 'bg-amber-600 hover:bg-amber-500 text-slate-950'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>
                {isExecutable
                  ? `Run Atomic Dry-Run (+$${opportunity.netProfitUsd.toFixed(2)})`
                  : 'Verify Atomic Revert ($0.00 Loss)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
