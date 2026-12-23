// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "solady/auth/Ownable.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";

/// @title Garden Fund: buys, conserves and regenerates land
/// @notice Holds any token sent to it, and the chain's own coin. Money leaves only through a grant that
/// enough stewards approve. To receive daily support, hand a project over to this contract.
contract Garden is Ownable {
    struct Grant {
        address to;
        uint96 amount;
        address token;  // Zero for the chain's own coin
        address[] approvals;  // The first is the steward who proposed it
    }

    uint256 public threshold;
    uint256 public grantCount;
    address[] internal _stewards;
    mapping(address => bool) public isSteward;
    mapping(uint256 => Grant) internal _grants;

    event StewardsSet(address[] stewards, uint256 threshold);
    event GrantProposed(uint256 indexed id, address indexed steward, address to, address token, uint256 amount, string purpose);
    event GrantApproved(uint256 indexed id, address indexed steward);
    event GrantPaid(uint256 indexed id);
    event GrantCancelled(uint256 indexed id);
    /// @dev The public land registry. The latest event for an id is its current state
    event PlotSet(uint256 indexed id, string title, string uri, uint256 squareMeters);

    error OnlySteward();
    error OnlyProposer();
    error BadThreshold();
    error DuplicateSteward();
    error AlreadyApproved();
    error NoSuchGrant();
    error BadGrant();

    constructor(address owner, address[] memory stewards_, uint256 threshold_) {
        _initializeOwner(owner);
        _setStewards(stewards_, threshold_);
    }

    receive() external payable {}

    modifier onlySteward() {
        if (!isSteward[msg.sender]) revert OnlySteward();
        _;
    }

    /// @notice Chooses who approves grants, and how many approvals one needs. At least two
    function setStewards(address[] calldata stewards_, uint256 threshold_) external onlyOwner {
        _setStewards(stewards_, threshold_);
    }

    /// @notice Proposes a payment, with your approval
    function propose(address to, address token, uint96 amount, string calldata purpose) external onlySteward returns (uint256 id) {
        if (to == address(0) || amount == 0) revert BadGrant();
        id = ++grantCount;
        Grant storage g = _grants[id];
        (g.to, g.amount, g.token) = (to, amount, token);
        g.approvals.push(msg.sender);
        emit GrantProposed(id, msg.sender, to, token, amount, purpose);
    }

    /// @notice Approves a grant, and pays it when it has enough approvals
    /// @dev Approvals from stewards who have since left don't count
    function approve(uint256 id) external onlySteward {
        Grant memory g = _grants[id];
        if (g.to == address(0)) revert NoSuchGrant();
        uint256 valid = 1;
        for (uint256 i; i < g.approvals.length; ++i) {
            if (g.approvals[i] == msg.sender) revert AlreadyApproved();
            if (isSteward[g.approvals[i]]) ++valid;
        }
        emit GrantApproved(id, msg.sender);
        if (valid < threshold) {
            _grants[id].approvals.push(msg.sender);
            return;
        }
        delete _grants[id];
        emit GrantPaid(id);
        if (g.token == address(0)) SafeTransferLib.safeTransferETH(g.to, g.amount);
        else SafeTransferLib.safeTransfer(g.token, g.to, g.amount);
    }

    /// @notice Withdraws a grant. For the steward who proposed it, or the owner
    function cancel(uint256 id) external {
        Grant storage g = _grants[id];
        if (g.to == address(0)) revert NoSuchGrant();
        if (msg.sender != g.approvals[0] && msg.sender != owner()) revert OnlyProposer();
        delete _grants[id];
        emit GrantCancelled(id);
    }

    /// @notice Adds or updates a plot of land in the public registry
    function setPlot(uint256 id, string calldata title, string calldata uri, uint256 squareMeters) external onlyOwner {
        emit PlotSet(id, title, uri, squareMeters);
    }

    function stewards() external view returns (address[] memory) { return _stewards; }
    function grants(uint256 id) external view returns (Grant memory) { return _grants[id]; }

    function _setStewards(address[] memory next, uint256 threshold_) private {
        if (threshold_ < 2 || threshold_ > next.length) revert BadThreshold();
        for (uint256 i; i < _stewards.length; ++i) isSteward[_stewards[i]] = false;
        for (uint256 i; i < next.length; ++i) {
            if (isSteward[next[i]]) revert DuplicateSteward();
            isSteward[next[i]] = true;
        }
        _stewards = next;
        threshold = threshold_;
        emit StewardsSet(next, threshold_);
    }
}
