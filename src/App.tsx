import { useCallback, useEffect, useMemo, useState } from 'react';
import { ContractView } from './components/ContractView';
import { ExecutionEngineView } from './components/ExecutionEngineView';
import { InvariantsView } from './components/InvariantsView';
import { ScannerView } from './components/ScannerView';
import { NavTab, Sidebar } from './components/Sidebar';
import { SimulatorView } from './components/SimulatorView';
import { TopBar } from './components/TopBar';
import { TradeExecutorModal } from './components/TradeExecutorModal';
import {
  ArbitrageOpportunity,
  BotConfig,
  ExecutionLog,
  MarketSpotPrices,
  SimulationParams,
} from './types/arbitrage';
import { generateOpportunities, NETWORK_META } from './utils/ammMath';

const DEFAULT_CONFIG: BotConfig = {
  enabled: false,
  selectedNetworks: ['ethereum', 'arbitrum', 'base', 'optimism', 'polygon'],
  flashLoanProvider: 'Balancer V2',
  mevMode: 'Flashbots Protect',
  minProfitUsd: 25,
  maxGasGwei: 35,
  maxBorrowUsd: 1_500_000,
  maxSlippageBps: 15,
  scanIntervalMs: 3500,
};

const DEFAULT_SIM_PARAMS: SimulationParams = {
  borrowUsd: 340_000,
  basePriceUsd: 3364,
  poolALiquidityUsd: 14_500_000,
  poolBLiquidityUsd: 12_800_000,
  poolAFeeBps: 5,
  poolBFeeBps: 5,
  priceDiscrepancyBps: 42,
  flashLoanProvider: 'Balancer V2',
  gasGwei: 14.5,
  ethPriceUsd: 3364,
  minProfitUsd: 25,
  mevMode: 'Flashbots Protect',
};

const FALLBACK_PRICES: Record<string, number> = {
  ETH: 3364.25,
  WBTC: 95420.0,
  WSTETH: 3982.5,
  LINK: 18.42,
  UNI: 11.85,
  AAVE: 214.6,
  ARB: 0.94,
  USDC: 1.0,
};

function makeTxHash(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (h >>> 0).toString(16).padStart(8, '0');
  return `0x${hex}...${hex.slice(0, 4)}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('scanner');
  const [config, setConfig] = useState<BotConfig>(() => {
    try {
      const saved = localStorage.getItem('aegisflash_config_v1');
      return saved ? { ...DEFAULT_CONFIG, ...JSON.parse(saved) } : DEFAULT_CONFIG;
    } catch {
      return DEFAULT_CONFIG;
    }
  });

  const [logs, setLogs] = useState<ExecutionLog[]>(() => {
    try {
      const saved = localStorage.getItem('aegisflash_logs_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [market, setMarket] = useState<MarketSpotPrices>({
    source: 'reference',
    updatedAt: Date.now(),
    prices: FALLBACK_PRICES,
  });

  const [blockOffset, setBlockOffset] = useState<number>(1);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [simParams, setSimParams] = useState<SimulationParams>(DEFAULT_SIM_PARAMS);
  const [selectedOppForExecutor, setSelectedOppForExecutor] =
    useState<ArbitrageOpportunity | null>(null);
  const [lastActionNotice, setLastActionNotice] = useState<{
    id: string;
    title: string;
    detail: string;
    outcome: 'executed' | 'reverted';
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('aegisflash_config_v1', JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem('aegisflash_logs_v1', JSON.stringify(logs.slice(0, 120)));
    } catch {
      // Ignore storage quota errors
    }
  }, [logs]);

  const fetchMarket = useCallback(async () => {
    setIsScanning(true);
    try {
      const res = await fetch('/api/market');
      if (res.ok) {
        const data = (await res.json()) as MarketSpotPrices;
        if (data && data.prices) {
          setMarket(data);
        }
      }
    } catch {
      // Keep current reference prices on network hiccup
    } finally {
      setBlockOffset((b) => b + 1);
      setIsScanning(false);
    }
  }, []);

  // Initial fetch on mount
  useEffect(() => {
    fetchMarket();
  }, [fetchMarket]);

  const opportunities = useMemo(() => {
    return generateOpportunities(
      market.prices,
      config.flashLoanProvider,
      config.mevMode,
      config.minProfitUsd,
      config.maxBorrowUsd,
      blockOffset
    );
  }, [
    market.prices,
    config.flashLoanProvider,
    config.mevMode,
    config.minProfitUsd,
    config.maxBorrowUsd,
    blockOffset,
  ]);

  const executableCount = useMemo(
    () => opportunities.filter((o) => o.status === 'Executable').length,
    [opportunities]
  );

  const evaluateAndLogOpportunity = useCallback(
    (opp: ArbitrageOpportunity, showNotice: boolean) => {
      const netMeta = NETWORK_META[opp.network];
      const gasExceeded =
        opp.network === 'ethereum' && netMeta.baseGwei > config.maxGasGwei;

      let outcome: ExecutionLog['outcome'] = 'Executed';
      let netProfitUsd = opp.netProfitUsd;
      let principalLossUsd = 0;
      let reason = 'Settled atomically within single block';

      if (gasExceeded) {
        outcome = 'Skipped (Gas Ceiling)';
        netProfitUsd = 0;
        reason = `Base fee ${netMeta.baseGwei} gwei > ${config.maxGasGwei} gwei ceiling`;
      } else if (opp.status === 'Atomic Revert') {
        outcome = 'Reverted (Protected)';
        netProfitUsd = 0;
        principalLossUsd =
          config.mevMode === 'Flashbots Protect' ? 0 : Number((opp.gasCostUsd * 0.38).toFixed(2));
        reason = opp.revertReason ?? 'Below minProfit threshold · Reverted';
      }

      const entry: ExecutionLog = {
        id: `${opp.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        blockNumber: opp.blockNumber,
        network: opp.network,
        pair: opp.pair,
        route: `${opp.buyPool.dex} → ${opp.sellPool.dex}`,
        borrowedUsd: opp.optimalBorrowUsd,
        flashLoanProvider: opp.flashLoanProvider,
        grossSpreadUsd: Number((opp.expectedOutUsd - opp.optimalBorrowUsd).toFixed(2)),
        flashFeeUsd: opp.flashLoanFeeUsd,
        gasCostUsd: outcome === 'Executed' ? opp.gasCostUsd : principalLossUsd,
        netProfitUsd,
        principalLossUsd,
        outcome,
        txHash: makeTxHash(`${opp.id}-${Date.now()}`),
        reason,
      };

      setLogs((prev) => [entry, ...prev].slice(0, 120));

      if (showNotice) {
        setLastActionNotice({
          id: entry.id,
          outcome: outcome === 'Executed' ? 'executed' : 'reverted',
          title:
            outcome === 'Executed'
              ? `Atomic Arbitrage Settled (+$${netProfitUsd.toFixed(2)})`
              : `Atomic Revert Triggered ($${principalLossUsd.toFixed(2)} Principal Loss)`,
          detail: `${opp.pair} via ${opp.buyPool.dex} → ${opp.sellPool.dex} · Borrowed $${opp.optimalBorrowUsd.toLocaleString()} (${opp.flashLoanProvider})`,
        });
      }
    },
    [config.maxGasGwei, config.mevMode]
  );

  // Autonomous Bot Execution Loop
  useEffect(() => {
    if (!config.enabled) return;

    const timer = setInterval(() => {
      const nextOffset = blockOffset + 1;
      setBlockOffset(nextOffset);

      const batch = generateOpportunities(
        market.prices,
        config.flashLoanProvider,
        config.mevMode,
        config.minProfitUsd,
        config.maxBorrowUsd,
        nextOffset
      ).filter((o) => config.selectedNetworks.includes(o.network));

      if (batch.length > 0) {
        // Always evaluate the highest-ranked opportunity; occasionally test a borderline route
        const target = batch[0];
        evaluateAndLogOpportunity(target, false);
      }
    }, config.scanIntervalMs);

    return () => clearInterval(timer);
  }, [
    config.enabled,
    config.scanIntervalMs,
    config.selectedNetworks,
    config.flashLoanProvider,
    config.mevMode,
    config.minProfitUsd,
    config.maxBorrowUsd,
    market.prices,
    blockOffset,
    evaluateAndLogOpportunity,
  ]);

  const handleUpdateConfig = (patch: Partial<BotConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleSimulateOpportunity = (opp: ArbitrageOpportunity) => {
    setSimParams({
      borrowUsd: opp.optimalBorrowUsd,
      basePriceUsd: opp.baseSpotUsd,
      poolALiquidityUsd: opp.buyPool.liquidityUsd,
      poolBLiquidityUsd: opp.sellPool.liquidityUsd,
      poolAFeeBps: opp.buyPool.feeBps,
      poolBFeeBps: opp.sellPool.feeBps,
      priceDiscrepancyBps: Math.round(opp.grossSpreadBps),
      flashLoanProvider: config.flashLoanProvider,
      gasGwei: NETWORK_META[opp.network].baseGwei,
      ethPriceUsd: market.prices.ETH ?? 3364,
      minProfitUsd: config.minProfitUsd,
      mevMode: config.mevMode,
    });
    setActiveTab('simulator');
  };

  const priceSourceLabel =
    market.source === 'defillama' ? 'Live Spot Feed · DeFiLlama' : 'AMM Reference Feed';

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <div className="hidden md:block">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          config={config}
          onUpdateConfig={handleUpdateConfig}
          executableCount={executableCount}
        />
      </div>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          botRunning={config.enabled}
          onToggleBot={() => handleUpdateConfig({ enabled: !config.enabled })}
          onManualScan={fetchMarket}
          isScanning={isScanning}
          priceSourceLabel={priceSourceLabel}
        />

        {/* Mobile Tab Switcher */}
        <div className="md:hidden px-4 py-2 border-b border-slate-800/80 bg-[#0F141F] flex items-center gap-2 overflow-x-auto">
          {(
            [
              { id: 'scanner', label: 'Scanner' },
              { id: 'engine', label: 'Engine' },
              { id: 'simulator', label: 'Simulator' },
              { id: 'contract', label: 'Contract' },
              { id: 'invariants', label: 'Invariants' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-slate-800 text-slate-50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'scanner' && (
            <ScannerView
              opportunities={opportunities}
              config={config}
              onSimulateOpportunity={handleSimulateOpportunity}
              onDryRunOpportunity={(opp) => setSelectedOppForExecutor(opp)}
              lastActionNotice={lastActionNotice}
            />
          )}

          {activeTab === 'engine' && (
            <ExecutionEngineView
              config={config}
              onUpdateConfig={handleUpdateConfig}
              logs={logs}
              onClearLogs={() => setLogs([])}
              onToggleBot={() => handleUpdateConfig({ enabled: !config.enabled })}
            />
          )}

          {activeTab === 'simulator' && (
            <SimulatorView
              params={simParams}
              onChangeParams={(patch) => setSimParams((prev) => ({ ...prev, ...patch }))}
              onResetDefaults={() => setSimParams(DEFAULT_SIM_PARAMS)}
            />
          )}

          {activeTab === 'contract' && (
            <ContractView defaultProvider={config.flashLoanProvider} />
          )}

          {activeTab === 'invariants' && <InvariantsView />}
        </main>
      </div>

      <TradeExecutorModal
        opportunity={selectedOppForExecutor}
        config={config}
        onClose={() => setSelectedOppForExecutor(null)}
        onCommitDryRun={(opp) => evaluateAndLogOpportunity(opp, true)}
      />
    </div>
  );
}
