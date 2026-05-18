// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./MintableToken.sol";

/**
 * @title XOFToken
 * @notice CFA Franc stablecoin (XOF). Thin alias of MintableToken with XOF parameters.
 * @dev Exists as a named contract so its artifact appears distinctly in ABI output,
 *      deployed addresses, and Etherscan. No additional logic beyond MintableToken.
 *
 *      Deployment params: name="XOF Token", symbol="XOF", decimals=18
 */
contract XOFToken is MintableToken {
    constructor(address initialOwner)
        MintableToken("XOF Token", "XOF", 18, initialOwner)
    {}
}
