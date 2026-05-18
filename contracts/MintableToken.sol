// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title MintableToken
 * @notice Generic ERC20 token whose owner can mint to and burn from any address.
 * @dev Deployed multiple times with different name/symbol for each currency (XOF, EUR, USD).
 *      Ownership is transferred to TransferManager post-deployment so it can
 *      orchestrate cross-currency burns and mints atomically.
 */
contract MintableToken is ERC20, Ownable {
    uint8 private immutable _decimals;

    constructor(
        string memory name_,
        string memory symbol_,
        uint8 decimals_,
        address initialOwner
    ) ERC20(name_, symbol_) Ownable(initialOwner) {
        _decimals = decimals_;
    }

    function decimals() public view virtual override returns (uint8) {
        return _decimals;
    }

    /// @notice Mints `amount` tokens to `to`. Only callable by owner.
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    /// @notice Burns `amount` tokens from `from`. Only callable by owner.
    /// @dev Calls internal _burn directly — no allowance required.
    ///      Safe because the owner (TransferManager) controls burns atomically.
    function burn(address from, uint256 amount) external onlyOwner {
        _burn(from, amount);
    }
}
