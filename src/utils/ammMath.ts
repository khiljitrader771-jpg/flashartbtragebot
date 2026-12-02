import {
  ArbitrageOpportunity,
  DexProtocol,
  FlashLoanProvider,
  MevMode,
  NetworkId,
  PoolSnapshot,
  SimulationCurvePoint,
  SimulationOutput,
  SimulationParams,
} from '../types/arbitrage';

export const FLASH_LOAN_FEES_BPS: Record<FlashLoanProvider, number> = {
  'Balancer V2': 0,
  'Aave V3': 5, // 0.05%
  'Uniswap V3 Flash': 5,
};

export const NETWORK_META: Record<
  NetworkId,
  {
    label: string;
    gasUnits: number;
    baseGwei: number;
    blockTimeSec: number;
    dexes: DexProtocol[];
  }
> = {
  ethereum: {
    label: 'Ethereum',
    gasUnits: 295_000,
    baseGwei: 14.5,
    blockTimeSec: 12,
    dexes: ['Uniswap V3', 'Sushiswap V2', 'Balancer V2', 'Curve Finance', 'Maverick'],
  },
  arbitrum: {
    label: 'Arbitrum',
    gasUnits: 420_000,
    baseGwei: 0.02,
    blockTimeSec: 0.25,
    dexes: ['Uniswap V3', 'Camelot', 'Balancer V2', 'Sushiswap V2', 'Curve Finance'],
  },
  base: {
    label: 'Base',
    gasUnits: 340_000,
    baseGwei: 0.015,
    blockTimeSec: 2,
    dexes: ['Uniswap V3', 'Aerodrome', 'Balancer V2', 'Maverick'],
  },
  optimism: {
    label: 'Optimism',
    gasUnits: 350_000,
    baseGwei: 0.018,
    blockTimeSec: 2,
    dexes: ['Uniswap V3', 'Balancer V2', 'Curve Finance'],
  },
  polygon: {
    label: 'Polygon',
    gasUnits: 360_000,
    baseGwei: 32,
    blockTimeSec: 2,
    dexes: ['Uniswap V3', 'Sushiswap V2', 'Balancer V2', 'Curve Finance'],
  },
};

/**
 * Computes constant-product AMM output given input amount and pool reserves.
 * out = (reserveOut * gamma * amountIn) / (reserveIn + gamma * amountIn)
 */
export function getConstantProductOut(
  amountIn: number,
  reserveIn: number,
  reserveOut: number,
  feeBps: number
): number {
  if (amountIn <= 0 || reserveIn <= 0 || reserveOut <= 0) return 0;
  const gamma = 1 - feeBps / 10_000;
  const effectiveIn = amountIn * gamma;
  return (reserveOut * effectiveIn) / (reserveIn + effectiveIn);
}

/**
 * Closed-form optimal borrow amount (in Quote USD) maximizing gross two-hop profit:
 * y(x) = (A*x) / (B + C*x) - (1 + flashFee)*x
 */
export function computeOptimalBorrowQuote(
  reserveQuoteA: number,
  reserveBaseA: number,
  feeBpsA: number,
  reserveBaseB: number,
  reserveQuoteB: number,
  feeBpsB: number,
  flashFeeBps: number
): number {
  const g1 = 1 - feeBpsA / 10_000;
  const g2 = 1 - feeBpsB / 10_000;
  const rFlash = 1 + flashFeeBps / 10_000;

  const A = g1 * g2 * reserveBaseA * reserveQuoteB;
  const B = reserveQuoteA * reserveBaseB;
  const C = g1 * reserveBaseB + g1 * g2 * reserveBaseA;

  if (B <= 0 || C <= 0 || A <= B * rFlash) {
    return 0;
  }

  const optimal = (Math.sqrt((A * B) / rFlash) - B) / C;
  return Math.max(0, optimal);
}

export function estimateGasCostUsd(
  network: NetworkId,
  gasGwei: number,
  ethPriceUsd: number
): number {
  const meta = NETWORK_META[network];
  if (network === 'polygon') {
    // Polygon gas paid in POL (~$0.55)
    return meta.gasUnits * gasGwei * 1e-9 * 0.55;
  }
  const l1DataFee = network === 'arbitrum' || network === 'base' || network === 'optimism' ? 0.08 : 0;
  return meta.gasUnits * gasGwei * 1e-9 * ethPriceUsd + l1DataFee;
}

export function runFlashLoanSimulation(params: SimulationParams): SimulationOutput {
  const flashFeeBps = FLASH_LOAN_FEES_BPS[params.flashLoanProvider];
  const spreadFactor = 1 + params.priceDiscrepancyBps / 10_000;

  // Pool A: Base is cheaper (buy Base here with Quote)
  const priceA = params.basePriceUsd;
  const reserveQuoteA = params.poolALiquidityUsd / 2;
  const reserveBaseA = reserveQuoteA / priceA;

  // Pool B: Base is more expensive (sell Base here for Quote)
  const priceB = params.basePriceUsd * spreadFactor;
  const reserveQuoteB = params.poolBLiquidityUsd / 2;
  const reserveBaseB = reserveQuoteB / priceB;

  const rawOptimal = computeOptimalBorrowQuote(
    reserveQuoteA,
    reserveBaseA,
    params.poolAFeeBps,
    reserveBaseB,
    reserveQuoteB,
    params.poolBFeeBps,
    flashFeeBps
  );

  const evaluateAt = (borrowUsd: number) => {
    const baseBought = getConstantProductOut(
      borrowUsd,
      reserveQuoteA,
      reserveBaseA,
      params.poolAFeeBps
    );
    const quoteReturned = getConstantProductOut(
      baseBought,
      reserveBaseB,
      reserveQuoteB,
      params.poolBFeeBps
    );

    const flashFeeUsd = borrowUsd * (flashFeeBps / 10_000);
    const grossProfitUsd = quoteReturned - borrowUsd;
    const gasCostUsd = (295_000 * params.gasGwei * 1e-9) * params.ethPriceUsd;
    const mevBribeUsd =
      grossProfitUsd - flashFeeUsd - gasCostUsd > 0 && params.mevMode === 'Flashbots Protect'
        ? (grossProfitUsd - flashFeeUsd - gasCostUsd) * 0.12
        : 0;
    const netProfitUsd = grossProfitUsd - flashFeeUsd - gasCostUsd - mevBribeUsd;

    const spotOut = borrowUsd * spreadFactor;
    const priceImpactBps = spotOut > 0 ? Math.max(0, ((spotOut - quoteReturned) / spotOut) * 10_000) : 0;

    return {
      quoteReturned,
      flashFeeUsd,
      grossProfitUsd,
      gasCostUsd,
      mevBribeUsd,
      netProfitUsd,
      priceImpactBps,
    };
  };

  const optimalEval = evaluateAt(rawOptimal);
  const currentEval = evaluateAt(params.borrowUsd);

  const willRevert = currentEval.netProfitUsd < params.minProfitUsd;
  let revertReason = '';
  if (willRevert) {
    if (currentEval.grossProfitUsd <= currentEval.flashFeeUsd) {
      revertReason = 'Negative Spread After Slippage & Flash Fee (Atomic Revert)';
    } else if (currentEval.netProfitUsd < 0) {
      revertReason = 'Gas Exceeds Gross Arbitrage Yield (Atomic Revert)';
    } else {
      revertReason = `Net Profit Below $${params.minProfitUsd.toFixed(2)} Floor (Atomic Revert)`;
    }
  }

  // On Flashbots Protect, reverted transactions are dropped by the block builder -> $0.00 gas loss.
  // On Public Mempool, an on-chain revert forfeits gas (~38% of gas limit used before assert).
  const effectiveLossUsd = willRevert
    ? params.mevMode === 'Flashbots Protect'
      ? 0
      : currentEval.gasCostUsd * 0.38
    : 0;

  const maxChartBorrow = Math.max(params.borrowUsd * 1.6, rawOptimal * 2.1, 250_000);
  const steps = 40;
  const curve: SimulationCurvePoint[] = [];
  for (let i = 1; i <= steps; i++) {
    const b = (maxChartBorrow / steps) * i;
    const res = evaluateAt(b);
    curve.push({
      borrowUsd: Math.round(b),
      grossProfitUsd: Number(res.grossProfitUsd.toFixed(2)),
      netProfitUsd: Number(res.netProfitUsd.toFixed(2)),
      priceImpactBps: Number(res.priceImpactBps.toFixed(1)),
    });
  }

  return {
    optimalBorrowUsd: Math.round(rawOptimal),
    maxNetProfitUsd: Number(optimalEval.netProfitUsd.toFixed(2)),
    currentGrossOutUsd: Number(currentEval.quoteReturned.toFixed(2)),
    currentGrossProfitUsd: Number(currentEval.grossProfitUsd.toFixed(2)),
    flashFeeUsd: Number(currentEval.flashFeeUsd.toFixed(2)),
    gasCostUsd: Number(currentEval.gasCostUsd.toFixed(2)),
    mevBribeUsd: Number(currentEval.mevBribeUsd.toFixed(2)),
    currentNetProfitUsd: Number(currentEval.netProfitUsd.toFixed(2)),
    priceImpactBps: Number(currentEval.priceImpactBps.toFixed(1)),
    willRevert,
    revertReason,
    effectiveLossUsd: Number(effectiveLossUsd.toFixed(2)),
    curve,
  };
}

const PAIR_TEMPLATES: Array<{
  pair: string;
  base: string;
  quote: string;
  networks: NetworkId[];
  baseLiqUsd: number;
}> = [
  { pair: 'WETH / USDC', base: 'ETH', quote: 'USDC', networks: ['ethereum', 'arbitrum', 'base', 'optimism'], baseLiqUsd: 14_500_000 },
  { pair: 'WBTC / USDC', base: 'WBTC', quote: 'USDC', networks: ['ethereum', 'arbitrum', 'polygon'], baseLiqUsd: 9_800_000 },
  { pair: 'wstETH / WETH', base: 'WSTETH', quote: 'ETH', networks: ['ethereum', 'arbitrum', 'optimism'], baseLiqUsd: 18_200_000 },
  { pair: 'LINK / USDC', base: 'LINK', quote: 'USDC', networks: ['ethereum', 'arbitrum', 'polygon'], baseLiqUsd: 3_400_000 },
  { pair: 'UNI / USDC', base: 'UNI', quote: 'USDC', networks: ['ethereum', 'arbitrum', 'polygon'], baseLiqUsd: 2_800_000 },
  { pair: 'AAVE / WETH', base: 'AAVE', quote: 'ETH', networks: ['ethereum', 'polygon'], baseLiqUsd: 2_600_000 },
  { pair: 'ARB / USDC', base: 'ARB', quote: 'USDC', networks: ['arbitrum'], baseLiqUsd: 6_500_000 },
  { pair: 'cbBTC / USDC', base: 'WBTC', quote: 'USDC', networks: ['base'], baseLiqUsd: 5_200_000 },
];

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function pseudoAddr(seed: string): string {
  const hex = '0123456789abcdef';
  let out = '0x';
  for (let i = 0; i < 8; i++) {
    const idx = Math.floor(deterministicHash(seed + i) * 16);
    out += hex[idx];
  }
  return out + '...' + out.slice(2, 6);
}

export function generateOpportunities(
  spotPrices: Record<string, number>,
  flashLoanProvider: FlashLoanProvider,
  mevMode: MevMode,
  minProfitUsd: number,
  maxBorrowUsd: number,
  blockOffset: number,
  gasMultiplier = 1
): ArbitrageOpportunity[] {
  const ethPrice = spotPrices.ETH ?? 3350;
  const flashFeeBps = FLASH_LOAN_FEES_BPS[flashLoanProvider];
  const opportunities: ArbitrageOpportunity[] = [];
  const now = Date.now();

  for (const tpl of PAIR_TEMPLATES) {
    const baseUsd = spotPrices[tpl.base] ?? 100;
    const quoteUsd = tpl.quote === 'ETH' ? ethPrice : 1;
    const spotRatio = baseUsd / quoteUsd;

    for (const net of tpl.networks) {
      const meta = NETWORK_META[net];
      const seedKey = `${tpl.pair}-${net}-${blockOffset}`;
      const r1 = deterministicHash(seedKey + '-a');
      const r2 = deterministicHash(seedKey + '-b');
      const r3 = deterministicHash(seedKey + '-c');

      const dexAIndex = Math.floor(r1 * meta.dexes.length);
      let dexBIndex = Math.floor(r2 * meta.dexes.length);
      if (dexBIndex === dexAIndex) {
        dexBIndex = (dexAIndex + 1) % meta.dexes.length;
      }

      const dexA = meta.dexes[dexAIndex];
      const dexB = meta.dexes[dexBIndex];

      // Create realistic spreads: ~35% executable opportunities (18 - 65 bps), ~65% tight/unprofitable (3 - 17 bps)
      const isSpike = r3 > 0.56;
      const spreadBps = isSpike ? 18 + r1 * 48 : 3 + r1 * 14;

      const feeBpsA = dexA === 'Curve Finance' ? 4 : dexA === 'Uniswap V3' ? 5 : 30;
      const feeBpsB = dexB === 'Curve Finance' ? 4 : dexB === 'Uniswap V3' ? 5 : 30;

      const liqScale = net === 'ethereum' ? 1.0 : net === 'arbitrum' || net === 'base' ? 0.55 : 0.35;
      const liqA = tpl.baseLiqUsd * liqScale * (0.7 + r1 * 0.6);
      const liqB = tpl.baseLiqUsd * liqScale * (0.7 + r2 * 0.6);

      const priceA = spotRatio * (1 - (spreadBps * 0.45) / 10_000);
      const priceB = spotRatio * (1 + (spreadBps * 0.55) / 10_000);

      const reserveQuoteUsdA = liqA / 2;
      const reserveQuoteA = reserveQuoteUsdA / quoteUsd;
      const reserveBaseA = reserveQuoteA / priceA;

      const reserveQuoteUsdB = liqB / 2;
      const reserveQuoteB = reserveQuoteUsdB / quoteUsd;
      const reserveBaseB = reserveQuoteB / priceB;

      let optimalQuote = computeOptimalBorrowQuote(
        reserveQuoteA,
        reserveBaseA,
        feeBpsA,
        reserveBaseB,
        reserveQuoteB,
        feeBpsB,
        flashFeeBps
      );

      let optimalBorrowUsd = optimalQuote * quoteUsd;
      if (optimalBorrowUsd > maxBorrowUsd) {
        optimalBorrowUsd = maxBorrowUsd;
        optimalQuote = maxBorrowUsd / quoteUsd;
      }
      if (optimalBorrowUsd < 5000) {
        // Test with $25,000 probe to show why contract reverts
        optimalBorrowUsd = 25_000;
        optimalQuote = 25_000 / quoteUsd;
      }

      const boughtBase = getConstantProductOut(optimalQuote, reserveQuoteA, reserveBaseA, feeBpsA);
      const returnedQuote = getConstantProductOut(boughtBase, reserveBaseB, reserveQuoteB, feeBpsB);

      const expectedOutUsd = returnedQuote * quoteUsd;
      const grossProfitUsd = expectedOutUsd - optimalBorrowUsd;
      const flashLoanFeeUsd = optimalBorrowUsd * (flashFeeBps / 10_000);
      const gasCostUsd = estimateGasCostUsd(net, meta.baseGwei * gasMultiplier, ethPrice);
      const preBribe = grossProfitUsd - flashLoanFeeUsd - gasCostUsd;
      const mevBribeUsd = preBribe > 0 && mevMode === 'Flashbots Protect' ? preBribe * 0.12 : 0;
      const netProfitUsd = preBribe - mevBribeUsd;

      const executable = netProfitUsd >= minProfitUsd;
      let revertReason: string | undefined;
      if (!executable) {
        if (grossProfitUsd <= flashLoanFeeUsd) {
          revertReason = 'DEX fees exceed spread · Atomic Revert';
        } else if (netProfitUsd < 0) {
          revertReason = 'Gas exceeds yield · Atomic Revert';
        } else {
          revertReason = `Below $${minProfitUsd} min profit · Atomic Revert`;
        }
      }

      const buyPool: PoolSnapshot = {
        dex: dexA,
        poolAddress: pseudoAddr(seedKey + 'poolA'),
        feeBps: feeBpsA,
        priceQuotePerBase: priceA,
        liquidityUsd: Math.round(liqA),
        reserveBase: reserveBaseA,
        reserveQuote: reserveQuoteA,
      };

      const sellPool: PoolSnapshot = {
        dex: dexB,
        poolAddress: pseudoAddr(seedKey + 'poolB'),
        feeBps: feeBpsB,
        priceQuotePerBase: priceB,
        liquidityUsd: Math.round(liqB),
        reserveBase: reserveBaseB,
        reserveQuote: reserveQuoteB,
      };

      const baseBlock =
        net === 'ethereum'
          ? 21_482_100
          : net === 'arbitrum'
          ? 284_910_400
          : net === 'base'
          ? 23_190_800
          : net === 'optimism'
          ? 129_440_200
          : 64_920_100;

      opportunities.push({
        id: `${net}-${tpl.pair.replace(/\s+/g, '')}-${blockOffset}`,
        network: net,
        pair: tpl.pair,
        baseToken: tpl.base,
        quoteToken: tpl.quote,
        baseSpotUsd: baseUsd,
        buyPool,
        sellPool,
        grossSpreadBps: Number(spreadBps.toFixed(2)),
        optimalBorrowUsd: Math.round(optimalBorrowUsd),
        optimalBorrowQuote: Number(optimalQuote.toFixed(4)),
        expectedOutUsd: Number(expectedOutUsd.toFixed(2)),
        flashLoanProvider,
        flashLoanFeeUsd: Number(flashLoanFeeUsd.toFixed(2)),
        gasCostUsd: Number(gasCostUsd.toFixed(2)),
        mevBribeUsd: Number(mevBribeUsd.toFixed(2)),
        netProfitUsd: Number(netProfitUsd.toFixed(2)),
        status: executable ? 'Executable' : 'Atomic Revert',
        revertReason,
        timestamp: now,
        blockNumber: baseBlock + blockOffset * 3,
      });
    }
  }

  return opportunities.sort((a, b) => b.netProfitUsd - a.netProfitUsd);
}
