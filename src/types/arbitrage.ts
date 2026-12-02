export type NetworkId = 'ethereum' | 'arbitrum' | 'base' | 'optimism' | 'polygon';

export type DexProtocol =
  | 'Uniswap V3'
  | 'Sushiswap V2'
  | 'Balancer V2'
  | 'Curve Finance'
  | 'Maverick'
  | 'Aerodrome'
  | 'Camelot';

export type FlashLoanProvider = 'Balancer V2' | 'Aave V3' | 'Uniswap V3 Flash';

export type MevMode = 'Flashbots Protect' | 'Public Mempool';

export interface PoolSnapshot {
  dex: DexProtocol;
  poolAddress: string;
  feeBps: number;
  priceQuotePerBase: number;
  liquidityUsd: number;
  reserveBase: number;
  reserveQuote: number;
}

export interface ArbitrageOpportunity {
  id: string;
  network: NetworkId;
  pair: string;
  baseToken: string;
  quoteToken: string;
  baseSpotUsd: number;
  buyPool: PoolSnapshot;
  sellPool: PoolSnapshot;
  grossSpreadBps: number;
  optimalBorrowUsd: number;
  optimalBorrowQuote: number;
  expectedOutUsd: number;
  flashLoanProvider: FlashLoanProvider;
  flashLoanFeeUsd: number;
  gasCostUsd: number;
  mevBribeUsd: number;
  netProfitUsd: number;
  status: 'Executable' | 'Atomic Revert';
  revertReason?: string;
  timestamp: number;
  blockNumber: number;
}

export interface BotConfig {
  enabled: boolean;
  selectedNetworks: NetworkId[];
  flashLoanProvider: FlashLoanProvider;
  mevMode: MevMode;
  minProfitUsd: number;
  maxGasGwei: number;
  maxBorrowUsd: number;
  maxSlippageBps: number;
  scanIntervalMs: number;
}

export interface ExecutionLog {
  id: string;
  timestamp: number;
  blockNumber: number;
  network: NetworkId;
  pair: string;
  route: string;
  borrowedUsd: number;
  flashLoanProvider: FlashLoanProvider;
  grossSpreadUsd: number;
  flashFeeUsd: number;
  gasCostUsd: number;
  netProfitUsd: number;
  principalLossUsd: number;
  outcome: 'Executed' | 'Reverted (Protected)' | 'Skipped (Gas Ceiling)';
  txHash: string;
  reason: string;
}

export interface MarketSpotPrices {
  source: 'defillama' | 'reference';
  updatedAt: number;
  prices: Record<string, number>;
}

export interface SimulationParams {
  borrowUsd: number;
  basePriceUsd: number;
  poolALiquidityUsd: number;
  poolBLiquidityUsd: number;
  poolAFeeBps: number;
  poolBFeeBps: number;
  priceDiscrepancyBps: number;
  flashLoanProvider: FlashLoanProvider;
  gasGwei: number;
  ethPriceUsd: number;
  minProfitUsd: number;
  mevMode: MevMode;
}

export interface SimulationCurvePoint {
  borrowUsd: number;
  grossProfitUsd: number;
  netProfitUsd: number;
  priceImpactBps: number;
}

export interface SimulationOutput {
  optimalBorrowUsd: number;
  maxNetProfitUsd: number;
  currentGrossOutUsd: number;
  currentGrossProfitUsd: number;
  flashFeeUsd: number;
  gasCostUsd: number;
  mevBribeUsd: number;
  currentNetProfitUsd: number;
  priceImpactBps: number;
  willRevert: boolean;
  revertReason: string;
  effectiveLossUsd: number;
  curve: SimulationCurvePoint[];
}
