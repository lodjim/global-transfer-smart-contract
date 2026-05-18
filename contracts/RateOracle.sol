// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title RateOracle
 * @notice Stores XOF → target token exchange rates, updated manually by the owner.
 * @dev Rates are fixed-point: XOF per 1 target token × 1e18.
 *      Example: 1 EUR = 655.957 XOF → rate[eurToken] = 655.957e18
 *      A rate of 0 means the token is not supported; TransferManager reverts on it.
 *
 *      This is a centralised oracle suitable for MVP. Production would use
 *      Chainlink price feeds or a TWAP oracle for trustless rate updates.
 */
contract RateOracle is Ownable {
    /// @dev rate[targetToken] = XOF per 1 target token * 1e18
    mapping(address => uint256) private _rates;

    /// @notice Emitted whenever a rate is created or updated.
    event RateUpdated(address indexed targetToken, uint256 newRate);

    constructor(address initialOwner) Ownable(initialOwner) {}

    /**
     * @notice Sets the exchange rate for a target token.
     * @dev Setting rate to 0 effectively disables that token for transfers.
     * @param targetToken ERC20 address of the target currency
     * @param rate        XOF per 1 target token × 1e18
     */
    function setRate(address targetToken, uint256 rate) external onlyOwner {
        require(targetToken != address(0), "RateOracle: zero address");
        _rates[targetToken] = rate;
        emit RateUpdated(targetToken, rate);
    }

    /**
     * @notice Returns the exchange rate for a target token.
     * @param targetToken ERC20 address to query
     * @return XOF per 1 target token × 1e18, or 0 if not set
     */
    function getRate(address targetToken) external view returns (uint256) {
        return _rates[targetToken];
    }
}
