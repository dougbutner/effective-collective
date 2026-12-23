// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Support lists
/// @notice A share is one line of a list: the recipient's id, then its weight in the last 8 bits.
/// In JavaScript: id * 256 + weight. Lists are sorted by id, without repeats.
library Shares {
    uint256 internal constant PER_SLOT = 6;  // Shares of 40 bits stored in one slot

    struct List {
        uint256 length;
        mapping(uint256 => uint256) slots;
    }

    error NotAscending();
    error EmptyWeight();

    function id(uint40 share) internal pure returns (uint256) { return share >> 8; }
    function weight(uint40 share) internal pure returns (uint256) { return share & 0xff; }

    /// @dev Checks order and weights, and returns the total weight
    function check(uint40[] memory list) internal pure returns (uint256 total) {
        uint256 last;
        for (uint256 i; i < list.length; ++i) {
            uint256 w = weight(list[i]);
            if (id(list[i]) <= last) revert NotAscending();
            if (w == 0) revert EmptyWeight();
            last = id(list[i]);
            total += w;
        }
    }

    function load(List storage self) internal view returns (uint40[] memory list) {
        uint256 length = self.length;
        list = new uint40[](length);
        uint256 word;
        for (uint256 i; i < length; ++i) {
            if (i % PER_SLOT == 0) word = self.slots[i / PER_SLOT];
            list[i] = uint40(word >> (i % PER_SLOT * 40));
        }
    }

    /// @dev Slots beyond the new length are left as they are, since length hides them
    function save(List storage self, uint40[] memory list) internal {
        uint256 word;
        if (self.length != list.length) self.length = list.length;
        for (uint256 i; i < list.length; ++i) {
            word |= uint256(list[i]) << (i % PER_SLOT * 40);
            if (i % PER_SLOT == PER_SLOT - 1 || i == list.length - 1) {
                self.slots[i / PER_SLOT] = word;
                word = 0;
            }
        }
    }
}
