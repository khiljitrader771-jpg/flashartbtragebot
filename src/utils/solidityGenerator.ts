import { FlashLoanProvider } from '../types/arbitrage';

export interface ContractOptions {
  provider: FlashLoanProvider;
  minProfitBps: number;
  enforceOwnerGuard: boolean;
  includeEmergencyWithdraw: boolean;
}

export function generateFlashLoanContract(options: ContractOptions): string {
  const { provider, minProfitBps, enforceOwnerGuard, includeEmergencyWithdraw } = options;

  if (provider === 'Balancer V2') {
    return `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IVault {
    function flashLoan(
        IFlashLoanRecipient recipient,
        IERC20[] memory tokens,
        uint256[] memory amounts,
        bytes memory userData
    ) external;
}

interface IFlashLoanRecipient {
    function receiveFlashLoan(
        IERC20[] memory tokens,
        uint256[] memory amounts,
        uint256[] memory feeAmounts,
        bytes memory userData
    ) external;
}

/**
 * @title AegisFlashBalancer
 * @notice Zero-loss atomic flash loan arbitrage executor via Balancer V2 Vault (0.00% fee).
 * @dev Reverts atomically if final balance < principal + fee + minProfit.
 */
contract AegisFlashBalancer is IFlashLoanRecipient, ReentrancyGuard {
    using SafeERC20 for IERC20;

    IVault public constant BALANCER_VAULT = IVault(0xBA12222222228d8Ba445958a75a0704d566BF2C8);
    uint256 public constant MIN_PROFIT_BPS = ${minProfitBps};
    address public immutable owner;

    struct SwapLeg {
        address router;
        address tokenIn;
        address tokenOut;
        bytes callData;
    }

    struct ArbParams {
        SwapLeg[] legs;
        uint256 minProfitAbsolute;
    }

    error UnauthorizedCaller();
    error InsufficientArbitrageProfit(uint256 finalBalance, uint256 requiredRepayment);
    error SwapExecutionFailed(uint256 legIndex);

    event ArbitrageExecuted(address indexed asset, uint256 borrowed, uint256 netProfit);

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        ${enforceOwnerGuard ? 'if (msg.sender != owner) revert UnauthorizedCaller();' : '// Open executor mode'}
        _;
    }

    function executeArbitrage(
        address loanAsset,
        uint256 loanAmount,
        SwapLeg[] calldata legs,
        uint256 minProfitAbsolute
    ) external onlyOwner nonReentrant {
        IERC20[] memory tokens = new IERC20[](1);
        tokens[0] = IERC20(loanAsset);

        uint256[] memory amounts = new uint256[](1);
        amounts[0] = loanAmount;

        bytes memory userData = abi.encode(ArbParams({
            legs: legs,
            minProfitAbsolute: minProfitAbsolute
        }));

        BALANCER_VAULT.flashLoan(this, tokens, amounts, userData);
    }

    function receiveFlashLoan(
        IERC20[] memory tokens,
        uint256[] memory amounts,
        uint256[] memory feeAmounts,
        bytes memory userData
    ) external override {
        if (msg.sender != address(BALANCER_VAULT)) revert UnauthorizedCaller();

        IERC20 asset = tokens[0];
        uint256 borrowed = amounts[0];
        uint256 totalDebt = borrowed + feeAmounts[0];

        ArbParams memory params = abi.decode(userData, (ArbParams));
        uint256 balanceBefore = asset.balanceOf(address(this)) - borrowed;

        // Execute multi-hop DEX swaps atomically
        for (uint256 i = 0; i < params.legs.length; i++) {
            SwapLeg memory leg = params.legs[i];
            uint256 spendAmount = IERC20(leg.tokenIn).balanceOf(address(this));

            IERC20(leg.tokenIn).forceApprove(leg.router, spendAmount);
            (bool ok, ) = leg.router.call(leg.callData);
            if (!ok) revert SwapExecutionFailed(i);
            IERC20(leg.tokenIn).forceApprove(leg.router, 0);
        }

        // Strict Zero-Loss Invariant:
        // Must repay flash loan + fee + strictly exceed minProfitAbsolute.
        // Any deficit triggers an immediate EVM revert, preserving zero principal loss.
        uint256 currentBalance = asset.balanceOf(address(this));
        uint256 minBpsProfit = (borrowed * MIN_PROFIT_BPS) / 10_000;
        uint256 requiredMinimum = balanceBefore + totalDebt +
            (params.minProfitAbsolute > minBpsProfit ? params.minProfitAbsolute : minBpsProfit);

        if (currentBalance < requiredMinimum) {
            revert InsufficientArbitrageProfit(currentBalance, requiredMinimum);
        }

        // Repay Balancer Vault
        asset.safeTransfer(address(BALANCER_VAULT), totalDebt);

        uint256 netProfit = currentBalance - totalDebt - balanceBefore;
        asset.safeTransfer(owner, netProfit);

        emit ArbitrageExecuted(address(asset), borrowed, netProfit);
    }${
      includeEmergencyWithdraw
        ? `

    function sweepToken(address token) external onlyOwner {
        uint256 bal = IERC20(token).balanceOf(address(this));
        if (bal > 0) IERC20(token).safeTransfer(owner, bal);
    }`
        : ''
    }
}
`;
  }

  return `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IPoolAddressesProvider {
    function getPool() external view returns (address);
}

interface IAavePool {
    function flashLoanSimple(
        address receiverAddress,
        address asset,
        uint256 amount,
        bytes calldata params,
        uint16 referralCode
    ) external;
}

interface IFlashLoanSimpleReceiver {
    function executeOperation(
        address asset,
        uint256 amount,
        uint256 premium,
        address initiator,
        bytes calldata params
    ) external returns (bool);
}

/**
 * @title AegisFlashAaveV3
 * @notice Zero-loss atomic flash loan arbitrage executor via Aave V3 (0.05% premium).
 * @dev Enforces strict post-swap profitability invariant before repaying Aave Pool.
 */
contract AegisFlashAaveV3 is IFlashLoanSimpleReceiver, ReentrancyGuard {
    using SafeERC20 for IERC20;

    IAavePool public immutable AAVE_POOL;
    uint256 public constant MIN_PROFIT_BPS = ${minProfitBps};
    address public immutable owner;

    struct SwapLeg {
        address router;
        address tokenIn;
        bytes callData;
    }

    struct ArbPayload {
        SwapLeg[] legs;
        uint256 minProfitAbsolute;
    }

    error UnauthorizedCaller();
    error InsufficientArbitrageProfit(uint256 finalBalance, uint256 requiredRepayment);
    error SwapExecutionFailed(uint256 legIndex);

    event ArbitrageExecuted(address indexed asset, uint256 borrowed, uint256 premium, uint256 netProfit);

    constructor(address addressesProvider) {
        owner = msg.sender;
        AAVE_POOL = IAavePool(IPoolAddressesProvider(addressesProvider).getPool());
    }

    modifier onlyOwner() {
        ${enforceOwnerGuard ? 'if (msg.sender != owner) revert UnauthorizedCaller();' : '// Open executor mode'}
        _;
    }

    function executeArbitrage(
        address asset,
        uint256 amount,
        SwapLeg[] calldata legs,
        uint256 minProfitAbsolute
    ) external onlyOwner nonReentrant {
        bytes memory params = abi.encode(ArbPayload({
            legs: legs,
            minProfitAbsolute: minProfitAbsolute
        }));

        AAVE_POOL.flashLoanSimple(address(this), asset, amount, params, 0);
    }

    function executeOperation(
        address asset,
        uint256 amount,
        uint256 premium,
        address initiator,
        bytes calldata params
    ) external override returns (bool) {
        if (msg.sender != address(AAVE_POOL)) revert UnauthorizedCaller();
        if (initiator != address(this)) revert UnauthorizedCaller();

        ArbPayload memory payload = abi.decode(params, (ArbPayload));
        uint256 totalDebt = amount + premium;

        for (uint256 i = 0; i < payload.legs.length; i++) {
            SwapLeg memory leg = payload.legs[i];
            uint256 spendAmount = IERC20(leg.tokenIn).balanceOf(address(this));

            IERC20(leg.tokenIn).forceApprove(leg.router, spendAmount);
            (bool ok, ) = leg.router.call(leg.callData);
            if (!ok) revert SwapExecutionFailed(i);
            IERC20(leg.tokenIn).forceApprove(leg.router, 0);
        }

        // Strict Zero-Loss Invariant:
        // If balance < amount + premium + minProfit, revert entire EVM state.
        uint256 endingBalance = IERC20(asset).balanceOf(address(this));
        uint256 minBpsProfit = (amount * MIN_PROFIT_BPS) / 10_000;
        uint256 requiredTotal = totalDebt +
            (payload.minProfitAbsolute > minBpsProfit ? payload.minProfitAbsolute : minBpsProfit);

        if (endingBalance < requiredTotal) {
            revert InsufficientArbitrageProfit(endingBalance, requiredTotal);
        }

        // Approve Aave V3 Pool to pull totalDebt
        IERC20(asset).forceApprove(address(AAVE_POOL), totalDebt);

        uint256 netProfit = endingBalance - totalDebt;
        if (netProfit > 0) {
            IERC20(asset).safeTransfer(owner, netProfit);
        }

        emit ArbitrageExecuted(asset, amount, premium, netProfit);
        return true;
    }${
      includeEmergencyWithdraw
        ? `

    function sweepToken(address token) external onlyOwner {
        uint256 bal = IERC20(token).balanceOf(address(this));
        if (bal > 0) IERC20(token).safeTransfer(owner, bal);
    }`
        : ''
    }
}
`;
}
