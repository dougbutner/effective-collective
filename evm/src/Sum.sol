// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "solady/tokens/ERC20.sol";
import {Verify} from "./Verify.sol";

/// @title Sum (∑), the Effective Collective currency
/// @notice A standard ERC-20. One ∑ cannot be divided. Every verified member can claim 144 per day.
contract Sum is ERC20 {
    uint256 public constant SQUARE = 144;
    uint256 public constant ACTIVE_WINDOW = 30;  // Days a claim keeps a member active, and the most days one claim can pay

    Verify public immutable verify;
    address public immutable projects;  // Creates the ∑ that projects collect

    struct Claimer {
        uint32 last;    // Day of the last claim
        uint32 missed;  // Total days spent inactive before the last claim
    }

    mapping(address => Claimer) public claimers;

    error NotVerified();
    error AlreadyClaimed();
    error OnlyProjects();

    constructor(Verify verify_, address projects_) {
        verify = verify_;
        projects = projects_;
    }

    function name() public pure override returns (string memory) { return "Effective Collective Sum"; }
    function symbol() public pure override returns (string memory) { return "SUM"; }
    function decimals() public pure override returns (uint8) { return 0; }

    /// @notice Pays 144 ∑ for each day since your last claim, up to 30 days. Also keeps your support active
    function claim() external {
        if (!verify.isVerified(msg.sender)) revert NotVerified();
        Claimer memory c = claimers[msg.sender];
        uint256 day = block.timestamp / 1 days;
        uint256 count = 1;
        if (c.last != 0) {
            count = day - c.last;
            if (count == 0) revert AlreadyClaimed();
            if (count > ACTIVE_WINDOW) {
                c.missed += uint32(count - ACTIVE_WINDOW);
                count = ACTIVE_WINDOW;
            }
        }
        c.last = uint32(day);
        claimers[msg.sender] = c;
        _mint(msg.sender, count * SQUARE);
    }

    function mint(address to, uint256 amount) external {
        if (msg.sender != projects) revert OnlyProjects();
        _mint(to, amount);
    }

    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }

    /// @return active Whether the member claimed within the window
    /// @return missed Total inactive days, up to today
    function activity(address member) external view returns (bool active, uint256 missed) {
        Claimer memory c = claimers[member];
        if (c.last == 0) return (false, 0);
        uint256 day = block.timestamp / 1 days;
        uint256 end = c.last + ACTIVE_WINDOW;
        active = day <= end;
        missed = active ? c.missed : c.missed + day - end;
    }
}
