// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./MintableToken.sol";
import "./RateOracle.sol";

/**
 * @title TransferManager
 * @notice General-purpose stablecoin swap: burns source token, mints target token.
 *         Supports any pair (XOF↔EUR, XOF↔USD, EUR↔USD) via RateOracle pricing.
 *         A configurable fee (in basis points) is minted to feeRecipient on every swap.
 *
 * @dev Swap flow:
 *   1. Compute gross amountTarget from oracle rates
 *   2. Deduct fee: amountFee = amountTarget * feeBps / 10_000
 *   3. Burn amountSource from msg.sender
 *   4. Mint (amountTarget - amountFee) to recipient
 *   5. Mint amountFee to feeRecipient
 *   6. Emit SwapCompleted
 *
 * Security:
 *   - nonReentrant prevents re-entrancy
 *   - Rate = 0 is treated as "unsupported" and reverts
 *   - feeBps capped at 1000 (10%) to prevent misconfiguration
 */
contract TransferManager is Ownable, ReentrancyGuard {
    MintableToken public immutable xofToken;
    RateOracle    public immutable rateOracle;

    uint256 public constant MIN_TRANSFER  = 1e15;
    uint256 public constant MAX_FEE_BPS   = 1000; // hard cap at 10%

    /// @notice Fee in basis points (100 = 1%). Applied to every swap output.
    uint256 public feeBps;

    /// @notice Address that collects swap fees.
    address public feeRecipient;

    // ── Events ────────────────────────────────────────────────────────────────

    event SwapCompleted(
        address indexed sender,
        address indexed recipient,
        address sourceToken,
        uint256 amountSource,
        address indexed targetToken,
        uint256 amountTarget  // net amount received by recipient (after fee)
    );

    event FeeUpdated(uint256 newFeeBps, address newFeeRecipient);

    // Legacy events kept for backward compatibility
    event TransferInitiated(
        address indexed sender,
        address indexed recipient,
        uint256 amountXOF,
        address indexed targetToken
    );
    event TransferCompleted(
        address indexed recipient,
        uint256 amountTarget,
        address indexed targetToken
    );

    // ── Constructor ────────────────────────────────────────────────────────────

    constructor(
        address xofToken_,
        address rateOracle_,
        address initialOwner,
        uint256 feeBps_,
        address feeRecipient_
    ) Ownable(initialOwner) {
        require(xofToken_      != address(0), "TransferManager: zero xofToken");
        require(rateOracle_    != address(0), "TransferManager: zero rateOracle");
        require(feeRecipient_  != address(0), "TransferManager: zero feeRecipient");
        require(feeBps_        <= MAX_FEE_BPS, "TransferManager: fee too high");
        xofToken     = MintableToken(xofToken_);
        rateOracle   = RateOracle(rateOracle_);
        feeBps       = feeBps_;
        feeRecipient = feeRecipient_;
    }

    // ── Owner functions ────────────────────────────────────────────────────────

    function setFee(uint256 newFeeBps, address newFeeRecipient) external onlyOwner {
        require(newFeeBps       <= MAX_FEE_BPS, "TransferManager: fee too high");
        require(newFeeRecipient != address(0),  "TransferManager: zero feeRecipient");
        feeBps       = newFeeBps;
        feeRecipient = newFeeRecipient;
        emit FeeUpdated(newFeeBps, newFeeRecipient);
    }

    /// @notice Mints XOF to any address. Owner-only — fiat onramp / test funding.
    function mintXOF(address to, uint256 amount) external onlyOwner {
        xofToken.mint(to, amount);
    }

    /// @notice Recovers ERC20 tokens accidentally sent to this contract.
    function recoverERC20(address token, address to, uint256 amount) external onlyOwner {
        require(to != address(0), "TransferManager: zero recovery target");
        MintableToken(token).transfer(to, amount);
    }

    // ── Core swap ──────────────────────────────────────────────────────────────

    /**
     * @notice Swap any supported token pair. 1% fee (configurable) goes to feeRecipient.
     * @param recipient   Receives (amountTarget - fee)
     * @param sourceToken Token burned from msg.sender
     * @param amountSource Amount of source tokens to burn
     * @param targetToken  Token minted to recipient and feeRecipient
     */
    function swap(
        address recipient,
        address sourceToken,
        uint256 amountSource,
        address targetToken
    ) external nonReentrant {
        require(recipient   != address(0), "TransferManager: zero recipient");
        require(sourceToken != address(0), "TransferManager: zero sourceToken");
        require(targetToken != address(0), "TransferManager: zero targetToken");
        require(sourceToken != targetToken, "TransferManager: identical tokens");
        require(amountSource >= MIN_TRANSFER, "TransferManager: amount too small");

        uint256 grossTarget = _computeGross(sourceToken, amountSource, targetToken);
        require(grossTarget > 0, "TransferManager: computed amount is zero");

        uint256 feeAmount = (grossTarget * feeBps) / 10_000;
        uint256 netTarget = grossTarget - feeAmount;
        require(netTarget > 0, "TransferManager: net amount is zero");

        MintableToken(sourceToken).burn(msg.sender, amountSource);
        MintableToken(targetToken).mint(recipient, netTarget);
        if (feeAmount > 0) {
            MintableToken(targetToken).mint(feeRecipient, feeAmount);
        }

        emit SwapCompleted(msg.sender, recipient, sourceToken, amountSource, targetToken, netTarget);
    }

    // ── Internal ───────────────────────────────────────────────────────────────

    function _computeGross(
        address sourceToken,
        uint256 amountSource,
        address targetToken
    ) internal view returns (uint256) {
        if (sourceToken == address(xofToken)) {
            // XOF → target
            uint256 rate = rateOracle.getRate(targetToken);
            require(rate > 0, "TransferManager: rate not set");
            return (amountSource * 1e18) / rate;
        } else if (targetToken == address(xofToken)) {
            // source → XOF  (rate = XOF per 1 source token)
            uint256 rate = rateOracle.getRate(sourceToken);
            require(rate > 0, "TransferManager: rate not set");
            return (amountSource * rate) / 1e18;
        } else {
            // source → XOF → target  (e.g. EUR → USD)
            uint256 srcRate = rateOracle.getRate(sourceToken);
            uint256 tgtRate = rateOracle.getRate(targetToken);
            require(srcRate > 0 && tgtRate > 0, "TransferManager: rate not set");
            uint256 amountXOF = (amountSource * srcRate) / 1e18;
            return (amountXOF * 1e18) / tgtRate;
        }
    }
}
