// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Flow} from "./Flow.sol";
import {Shares} from "./Shares.sol";
import {Sum} from "./Sum.sol";
import {Verify} from "./Verify.sol";

/// @title Project registry, and the elective support members give
/// @notice Projects collect everything they are owed, from any number of supporters, in one transaction.
contract Projects is Flow {
    using Shares for uint40;
    using Shares for uint40[];

    address public immutable community;
    uint256 public count;
    mapping(uint256 => address) public ownerOf;  // Receives the funds. Can be a multisig

    /// @dev Title and link are only kept in events, which cost far less than storage
    event ProjectSet(uint256 indexed id, address indexed owner, string title, string uri);
    event ProjectClosed(uint256 indexed id);
    event Collected(uint256 indexed id, uint256 sum, uint256 pot);

    error OnlyOwner();
    error OnlyCommunity();
    error TooHeavy();
    error ZeroAddress();

    constructor(Sum sum_, Verify verify_, address community_, address potToken_, bool mints_)
        Flow(sum_, verify_, potToken_, mints_)
    {
        community = community_;
    }

    /// @param uri Link to the proposal, for example ipfs://
    function addProject(string calldata title, string calldata uri) external returns (uint256 id) {
        id = ++count;
        if (id > type(uint32).max) revert TooLarge();
        ownerOf[id] = msg.sender;
        _open(id);
        emit ProjectSet(id, msg.sender, title, uri);
    }

    /// @notice Updates the title or link, or hands the project to a new owner
    function setProject(uint256 id, address owner, string calldata title, string calldata uri) external {
        if (msg.sender != ownerOf[id]) revert OnlyOwner();
        if (owner == address(0)) revert ZeroAddress();
        if (owner != msg.sender) ownerOf[id] = owner;
        emit ProjectSet(id, owner, title, uri);
    }

    /// @notice Stops earning for good. What was already earned can still be collected
    function closeProject(uint256 id) external {
        if (msg.sender != ownerOf[id]) revert OnlyOwner();
        Stream memory s = streams[id];
        if (!s.open) revert RecipientClosed(id);
        Pool memory p = pool;
        _settle(s, p);
        s.open = false;
        _store(id, s, p);
        pool.total = p.total - s.weight;
        emit ProjectClosed(id);
    }

    /// @notice Sets your elective list: up to 144 weight in total, each unit worth 1 ∑ per day
    /// @param shares id * 256 + weight for each project, sorted. An empty list withdraws all support
    function support(uint40[] calldata shares) external {
        uint40[] memory next = shares;
        if (next.check() > SQUARE) revert TooHeavy();
        _support(msg.sender, next, true);
    }

    /// @notice Pays a project's owner everything it is owed, elective and social. Anyone can call it
    function collect(uint256 id) external {
        Stream memory s = streams[id];
        Pool memory p = pool;
        _settle(s, p);
        uint256 sumOwed = s.owed > 0 ? uint256(int256(s.owed)) : 0;
        uint256 potOwed = s.pot;
        if (sumOwed == 0 && potOwed == 0) revert NothingToCollect();
        if (sumOwed != 0) s.owed = 0;
        s.pot = 0;
        _store(id, s, p);
        // Social pot money can arrive before this contract's own pot is ever used
        if (potOwed != 0 && p.index == 0) streams[id].pot = 0;

        address owner = ownerOf[id];
        emit Collected(id, sumOwed, potOwed);
        if (sumOwed != 0) sum.mint(owner, sumOwed);
        if (potOwed != 0) SafeTransferLib.safeTransfer(potToken, owner, potOwed);
    }

    /// @dev Records social funds passed on by an area or leader: `sumUnit` and `potUnit` per unit of weight
    function credit(uint40[] calldata list, uint256 sumUnit, uint256 potUnit) external {
        if (msg.sender != community) revert OnlyCommunity();
        for (uint256 i; i < list.length; ++i) {
            uint256 id = list[i].id();
            uint256 weight = list[i].weight();
            Stream storage s = streams[id];
            if (!s.open) revert RecipientClosed(id);
            if (sumUnit != 0) s.owed += int104(int256(sumUnit * weight));
            if (potUnit != 0) s.pot += uint96(potUnit * weight);
        }
    }
}
