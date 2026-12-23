// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Flow} from "./Flow.sol";
import {Projects} from "./Projects.sol";
import {Shares} from "./Shares.sol";
import {Sum} from "./Sum.sol";
import {Verify} from "./Verify.sol";

/// @title Areas, leaders, and the social support members give
/// @notice A node is anything that can receive social support: an area itself, or a leader standing in
/// that area. Every node has a public list of projects, and passes everything it receives on to that
/// list. A node can never spend it.
///
/// Levels: 0 community, 1 city, 2 county, 3 state, 4 nation, 5 world
contract Community is Flow {
    using Shares for uint40[];
    using Shares for Shares.List;

    uint256 internal constant LEVELS = 6;
    uint256 internal constant WORLD = 5;
    uint32 public constant WORLD_ID = 1;
    uint8 public constant FOUNDERS = 4;  // Verified members needed to open an area

    struct Node {
        address owner;    // The leader, or for an area the account its founders chose
        uint32 area;      // An area's own id, or the area a leader stands in
        uint32 parent;    // Areas only. Can skip levels, for places without a county for example
        uint8 level;
        uint8 founders;   // Open at four
    }

    Projects public immutable projects;
    uint32 public count;
    mapping(uint256 => Node) public nodes;
    mapping(uint256 => mapping(address => bool)) public isFounder;
    mapping(uint256 => Shares.List) internal _nodeLists;

    event AreaProposed(uint256 indexed id, uint256 indexed parent, uint256 level, address owner, string title);
    event AreaOpened(uint256 indexed id);
    event LeaderAdded(uint256 indexed id, uint256 indexed area, address indexed leader);
    event OwnerSet(uint256 indexed id, address indexed owner);
    event ListSet(uint256 indexed id, uint40[] shares);
    event Routed(uint256 indexed id, uint256 sum, uint256 pot);

    error OnlyOwner();
    error AlreadyFounder();
    error AreaAlreadyOpen();
    error AreaNotOpen(uint256 id);
    error ParentMustBeHigher();
    error NotInsideEachOther();
    error MustWeigh144();
    error NoList();
    error ZeroAddress();

    /// @param worldOwner Keeps the world's project list
    constructor(Sum sum_, Verify verify_, Projects projects_, address potToken_, bool mints_, address worldOwner)
        Flow(sum_, verify_, potToken_, mints_)
    {
        projects = projects_;
        if (worldOwner == address(0)) revert ZeroAddress();
        _add(Node({owner: worldOwner, area: WORLD_ID, parent: 0, level: uint8(WORLD), founders: FOUNDERS}));
        emit AreaProposed(WORLD_ID, 0, WORLD, worldOwner, "World");
        emit AreaOpened(WORLD_ID);
    }

    /// @notice Proposes a community, city, county, state or nation. It opens when four verified members found it
    function proposeArea(uint8 level, uint32 parent, address owner, string calldata title) external returns (uint32 id) {
        if (!verify.isVerified(msg.sender)) revert NotVerified();
        if (owner == address(0)) revert ZeroAddress();
        Node memory up = _openNode(parent);
        if (up.area != parent || level >= up.level) revert ParentMustBeHigher();
        id = _add(Node({owner: owner, area: count + 1, parent: parent, level: level, founders: 1}));
        isFounder[id][msg.sender] = true;
        emit AreaProposed(id, parent, level, owner, title);
    }

    /// @notice Joins as a founder of a proposed area
    function foundArea(uint32 id) external {
        if (!verify.isVerified(msg.sender)) revert NotVerified();
        Node memory node = nodes[id];
        if (node.founders == 0) revert AreaNotOpen(id);
        if (node.founders == FOUNDERS) revert AreaAlreadyOpen();
        if (isFounder[id][msg.sender]) revert AlreadyFounder();
        isFounder[id][msg.sender] = true;
        nodes[id].founders = node.founders + 1;
        if (node.founders + 1 == FOUNDERS) emit AreaOpened(id);
    }

    /// @notice Stands as a leader in an area
    function addLeader(uint32 area) external returns (uint32 id) {
        if (!verify.isVerified(msg.sender)) revert NotVerified();
        Node memory up = _openNode(area);
        if (up.area != area) revert AreaNotOpen(area);
        id = _add(Node({owner: msg.sender, area: area, parent: 0, level: up.level, founders: FOUNDERS}));
        emit LeaderAdded(id, area, msg.sender);
    }

    /// @notice Hands a node over, for example to newly elected leaders
    function setOwner(uint32 id, address owner) external {
        if (msg.sender != nodes[id].owner) revert OnlyOwner();
        if (owner == address(0)) revert ZeroAddress();
        nodes[id].owner = owner;
        emit OwnerSet(id, owner);
    }

    /// @notice Publishes the projects a node funds, with weights that add up to 144
    /// @dev Anyone can call `route` before a change, so earlier support follows the earlier list
    function setList(uint32 id, uint40[] calldata shares) external {
        if (msg.sender != nodes[id].owner) revert OnlyOwner();
        uint40[] memory list = shares;
        if (list.check() != SQUARE) revert MustWeigh144();
        _nodeLists[id].save(list);
        emit ListSet(id, list);
    }

    /// @notice Sets where your social support goes
    /// @param ids One node per level, community first and world last. 0 skips a level
    /// @param weights One weight per level adding up to 144, or all 0 for the default 48, 36, 24, 18, 12, 6
    /// @dev The weight of a skipped level goes up to the next level that is set, and in the end to the world
    function support(uint32[6] calldata ids, uint8[6] calldata weights) external {
        uint256 total;
        for (uint256 i; i < LEVELS; ++i) total += weights[i];
        if (total != 0 && total != SQUARE) revert MustWeigh144();

        uint40[] memory shares = new uint40[](LEVELS);
        uint256 length;
        uint256 carry;  // Weight of skipped levels
        uint32 place;   // Lowest area checked so far
        for (uint256 level; level < LEVELS; ++level) {
            carry += total == 0 ? _defaultWeight(level) : weights[level];
            uint32 id = ids[level];
            if (id == 0) {
                if (level != WORLD) continue;
                id = WORLD_ID;
            }
            // Areas must contain each other, so nobody supports two cities at once
            Node memory node = _openNode(id);
            if (node.level != level) revert NotInsideEachOther();
            if (place == 0) place = node.area;
            while (place != node.area) {
                Node memory at = nodes[place];
                if (at.level >= level) revert NotInsideEachOther();
                place = at.parent;
            }
            if (carry != 0) {
                // Lists are stored by id. Six lines at most, so inserting in place is cheapest
                uint40 share = uint40(uint256(id) << 8 | carry);
                uint256 j = length++;
                for (; j > 0 && shares[j - 1] > share; --j) shares[j] = shares[j - 1];
                shares[j] = share;
                carry = 0;
            }
        }
        assembly ("memory-safe") { mstore(shares, length) }
        _support(msg.sender, shares, true);
    }

    /// @notice Passes everything a node received on to its projects. Anyone can call it
    /// @dev Only whole multiples of 144 move and the rest waits, so nothing is lost to rounding
    function route(uint32 id) external {
        uint40[] memory list = _nodeLists[id].load();
        if (list.length == 0) revert NoList();
        Stream memory s = streams[id];
        Pool memory p = pool;
        _settle(s, p);
        uint256 sumUnit = s.owed > 0 ? uint256(int256(s.owed)) / SQUARE : 0;
        uint256 potUnit = s.pot / SQUARE;
        if (sumUnit == 0 && potUnit == 0) revert NothingToCollect();
        s.owed -= int104(int256(sumUnit * SQUARE));
        s.pot -= uint96(potUnit * SQUARE);
        _store(id, s, p);

        emit Routed(id, sumUnit * SQUARE, potUnit * SQUARE);
        projects.credit(list, sumUnit, potUnit);
        if (potUnit != 0) SafeTransferLib.safeTransfer(potToken, address(projects), potUnit * SQUARE);
    }

    /// @notice A node's project list
    function projectsOf(uint32 id) external view returns (uint40[] memory) {
        return _nodeLists[id].load();
    }

    /// @dev Highest where people live: community, city, county, state, nation, world
    function _defaultWeight(uint256 level) private pure returns (uint256) {
        return uint8(bytes6(0x302418120c06)[level]);
    }

    function _openNode(uint32 id) private view returns (Node memory node) {
        node = nodes[id];
        if (node.founders != FOUNDERS) revert AreaNotOpen(id);
    }

    function _add(Node memory node) private returns (uint32 id) {
        id = ++count;
        nodes[id] = node;
        _open(id);
    }
}
