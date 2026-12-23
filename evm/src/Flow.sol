// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Shares} from "./Shares.sol";
import {Sum} from "./Sum.sol";
import {Verify} from "./Verify.sol";

/// @title Claimable flow funding
/// @notice Support is stored as a weight on the recipient, never as a stream of transfers. Each
/// recipient works out what it is owed when it collects, so the cost is the same for one supporter
/// or one million, and nothing runs daily.
///
/// A weight pays out in two ways:
///   1. Minting: 1 weight = 1 new ∑ per day (when `mints` is true)
///   2. Pot: any ERC-20 deposited with `fund` is divided by weight
abstract contract Flow {
    using Shares for uint40;
    using Shares for uint40[];
    using Shares for Shares.List;

    uint256 public constant SQUARE = 144;     // Total weight of a full list
    uint256 internal constant INDEX_SHIFT = 32;  // Fixed-point bits of the pot index

    Sum public immutable sum;
    Verify public immutable verify;
    address public immutable potToken;  // Zero when there is no pot
    bool public immutable mints;

    struct Stream {
        // Slot 1
        uint40 weight;  // Sum of all supporters' weights
        uint32 day;     // Last day ∑ was settled
        int104 owed;    // Uncollected ∑. Below zero after late syncs, repaid by later flow
        bool open;      // Closed streams stop earning
        // Slot 2, only used once the pot has been funded
        uint160 paid;   // Pot index already settled
        uint96 pot;     // Uncollected pot tokens
    }

    struct Pool {
        uint64 total;    // Weight of all open streams
        uint160 index;   // Pot tokens per unit of weight, all time, fixed-point
    }

    struct Supporter {
        bool live;       // Counted in the recipients' weights
        uint32 missed;   // Inactive days already accounted for
    }

    Pool public pool;
    mapping(uint256 => Stream) public streams;
    mapping(address => Supporter) public supporters;
    mapping(address => Shares.List) internal _lists;

    event Supported(address indexed member, uint40[] shares);
    event Paused(address indexed member);
    event Funded(address indexed from, uint256 amount);

    error ClaimFirst();
    error NotVerified();
    error NothingToResume();
    error AlreadyPaused();
    error AlreadyInSync();
    error RecipientClosed(uint256 id);
    error NothingHasSupport();
    error NothingToCollect();
    error NoPot();
    error TooLarge();
    error UnsupportedToken();

    constructor(Sum sum_, Verify verify_, address potToken_, bool mints_) {
        sum = sum_;
        verify = verify_;
        potToken = potToken_;
        mints = mints_;
    }

    /// @notice Divides pot tokens between all recipients by weight. Approve this contract first
    /// @dev Tokens that charge a fee on transfer are refused. The same check stops a token that calls
    /// back into this contract from counting one deposit twice
    function fund(uint256 amount) external {
        if (potToken == address(0)) revert NoPot();
        Pool memory p = pool;
        if (p.total == 0) revert NothingHasSupport();
        if (amount > type(uint96).max) revert TooLarge();
        uint256 before = SafeTransferLib.balanceOf(potToken, address(this));
        SafeTransferLib.safeTransferFrom(potToken, msg.sender, address(this), amount);
        if (SafeTransferLib.balanceOf(potToken, address(this)) != before + amount) revert UnsupportedToken();
        // The total is read again, in case the token's callback changed any support
        p = pool;
        if (p.total == 0) revert NothingHasSupport();
        pool.index = p.index + uint160((amount << INDEX_SHIFT) / p.total);
        emit Funded(msg.sender, amount);
    }

    /// @notice Restarts your saved list after a pause
    function resume() external {
        if (supporters[msg.sender].live || _lists[msg.sender].length == 0) revert NothingToResume();
        _support(msg.sender, _lists[msg.sender].load(), false);
    }

    /// @notice Takes back what flowed while a member was inactive, and pauses them if they still are
    /// @dev Anyone can call this. Being late loses nothing, the exact days are deducted
    function sync(address member) external {
        Supporter memory s = supporters[member];
        if (!s.live) revert AlreadyPaused();
        (bool active, uint256 total) = sum.activity(member);
        bool live = active && verify.isVerified(member);
        uint256 missed = total - s.missed;
        if (live && missed == 0) revert AlreadyInSync();

        uint40[] memory list = _lists[member].load();
        _retarget(list, live ? list : new uint40[](0), missed);
        supporters[member] = Supporter(live, uint32(total));
        if (!live) emit Paused(member);
    }

    /// @notice A member's saved list
    function listOf(address member) external view returns (uint40[] memory) {
        return _lists[member].load();
    }

    /// @notice What a recipient could collect or pass on right now
    function owed(uint256 id) external view returns (int256 sumOwed, uint256 potOwed) {
        Stream memory s = streams[id];
        _settle(s, pool);
        return (s.owed, s.pot);
    }

    /// @dev Replaces a member's list
    function _support(address member, uint40[] memory next, bool save) internal {
        (bool active, uint256 total) = sum.activity(member);
        if (!active) revert ClaimFirst();
        if (!verify.isVerified(member)) revert NotVerified();

        Supporter memory s = supporters[member];
        if (s.live) _retarget(_lists[member].load(), next, total - s.missed);
        else _retarget(new uint40[](0), next, 0);

        if (!s.live || s.missed != total) supporters[member] = Supporter(true, uint32(total));
        if (save) _lists[member].save(next);
        emit Supported(member, next);
    }

    /// @dev Moves a supporter from one list to another. Both are sorted, so one pass finds the
    /// differences and unchanged lines cost nothing
    /// @param missed Days the supporter was inactive while still counted, taken back from each recipient
    function _retarget(uint40[] memory before, uint40[] memory next, uint256 missed) private {
        Pool memory p = pool;
        uint256 total = p.total;
        uint256 b;
        uint256 n;
        while (b < before.length || n < next.length) {
            uint256 idB = b < before.length ? before[b].id() : type(uint256).max;
            uint256 idN = n < next.length ? next[n].id() : type(uint256).max;
            uint256 id = idB < idN ? idB : idN;
            uint256 weightB = idB == id ? before[b++].weight() : 0;
            uint256 weightN = idN == id ? next[n++].weight() : 0;
            if (weightB == weightN && missed == 0) continue;

            Stream memory s = streams[id];
            if (s.open) {
                _settle(s, p);
                if (mints) s.owed -= int104(int256(missed * weightB));
                total = total + weightN - weightB;
            } else if (weightN > weightB) {
                revert RecipientClosed(id);
            }
            s.weight = uint40(s.weight + weightN - weightB);
            _store(id, s, p);
        }
        if (total != p.total) pool.total = uint64(total);
    }

    /// @dev Brings a stream up to date, in memory
    function _settle(Stream memory s, Pool memory p) internal view {
        if (!s.open) return;
        uint32 day = uint32(block.timestamp / 1 days);
        if (mints) s.owed += int104(int256(uint256(s.weight) * (day - s.day)));
        s.day = day;
        if (p.index != s.paid) {
            uint256 pot = s.pot + (uint256(p.index - s.paid) * s.weight >> INDEX_SHIFT);
            if (pot > type(uint96).max) revert TooLarge();
            s.pot = uint96(pot);
            s.paid = p.index;
        }
    }

    /// @dev Skips the second slot while the pot has never been used
    function _store(uint256 id, Stream memory s, Pool memory p) internal {
        Stream storage to = streams[id];
        (to.weight, to.day, to.owed, to.open) = (s.weight, s.day, s.owed, s.open);
        if (p.index != 0) (to.paid, to.pot) = (s.paid, s.pot);
    }

    function _open(uint256 id) internal {
        streams[id] = Stream({
            weight: 0, day: uint32(block.timestamp / 1 days), owed: 0, open: true, paid: pool.index, pot: 0
        });
    }
}
