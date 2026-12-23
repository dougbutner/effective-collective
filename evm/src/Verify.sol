// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "solady/auth/Ownable.sol";

/// @title One person, one account, by social verification
/// @notice Three verified members vouch for each new one. No name, birth date, government ID or
/// biometric data is stored. The owner is whoever set up the contracts.
contract Verify is Ownable {
    enum Status { None, Pending, Verified, Revoked }

    struct Member {
        Status status;
        uint8 vouches;   // Received
        uint8 strikes;   // People this member vouched for who were later revoked
        uint32 vouched;  // Day this member last vouched for someone
    }

    uint256 public constant VOUCHES_NEEDED = 3;
    uint256 public constant MAX_STRIKES = 3;

    mapping(address => Member) public members;
    mapping(address => address[3]) public vouchers;

    event Joined(address indexed account);
    event Vouched(address indexed voucher, address indexed candidate);
    event Verified(address indexed account);
    event Revoked(address indexed account);

    error AlreadyJoined();
    error TooYoung();
    error NotVerified();
    error NotPending();
    error AlreadyVouched();
    error OneVouchPerDay();
    error TooManyStrikes();
    error NotAMember();

    /// @param founders The first members, who can vouch for everyone else
    constructor(address owner, address[] memory founders) {
        _initializeOwner(owner);
        for (uint256 i; i < founders.length; ++i) _verify(founders[i]);
    }

    /// @notice Asks to become a member
    function join(bool is12OrOlder) external {
        if (!is12OrOlder) revert TooYoung();
        Member storage m = members[msg.sender];
        if (m.status != Status.None) revert AlreadyJoined();
        m.status = Status.Pending;
        emit Joined(msg.sender);
    }

    /// @notice States that you know the candidate, and that this is their only account
    /// @dev One vouch per day slows down anyone building a ring of fake accounts
    function vouch(address candidate) external {
        Member memory from = members[msg.sender];
        Member memory to = members[candidate];
        uint32 day = uint32(block.timestamp / 1 days);
        if (from.status != Status.Verified) revert NotVerified();
        if (from.strikes >= MAX_STRIKES) revert TooManyStrikes();
        if (from.vouched >= day) revert OneVouchPerDay();
        if (to.status != Status.Pending) revert NotPending();
        address[3] storage list = vouchers[candidate];
        for (uint256 i; i < to.vouches; ++i) if (list[i] == msg.sender) revert AlreadyVouched();

        members[msg.sender].vouched = day;
        list[to.vouches] = msg.sender;
        emit Vouched(msg.sender, candidate);
        if (++to.vouches == VOUCHES_NEEDED) {
            to.status = Status.Verified;
            emit Verified(candidate);
        }
        members[candidate] = to;
    }

    /// @notice Verifies founding members without vouches
    function seed(address[] calldata accounts) external onlyOwner {
        for (uint256 i; i < accounts.length; ++i) _verify(accounts[i]);
    }

    /// @notice Removes a duplicate or false account, and gives a strike to everyone who vouched for it
    function revoke(address account) external onlyOwner {
        Member storage m = members[account];
        if (m.status != Status.Pending && m.status != Status.Verified) revert NotAMember();
        m.status = Status.Revoked;
        for (uint256 i; i < m.vouches; ++i) {
            Member storage voucher = members[vouchers[account][i]];
            if (voucher.strikes < MAX_STRIKES) ++voucher.strikes;
        }
        emit Revoked(account);
    }

    function isVerified(address account) external view returns (bool) {
        return members[account].status == Status.Verified;
    }

    function _verify(address account) private {
        if (members[account].status != Status.None) revert AlreadyJoined();
        members[account].status = Status.Verified;
        emit Verified(account);
    }
}
