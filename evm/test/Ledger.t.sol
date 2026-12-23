// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Base} from "./Base.sol";

/// @notice Compares the contracts with a plain ledger that pays every project every day
contract LedgerTest is Base {
    struct Model {
        uint256 last;
        bool live;
        uint8[3] weights;
    }

    Model[4] model;
    uint256[3] expected;
    uint256 day;

    function testFuzz_random_activity_matches_a_daily_ledger(uint256 seed) public {
        for (uint256 step; step < 60; ++step) {
            seed = uint256(keccak256(abi.encode(seed)));
            uint256 jump = seed % 10 == 0 ? 25 + (seed >> 8) % 30 : (seed >> 8) % 4;
            for (uint256 i; i < jump; ++i) tick();
            skip(jump * 1 days);
            act((seed >> 16) % 4, (seed >> 24) % 100, seed >> 32);
        }
        for (uint256 i; i < 4; ++i) try projects.sync(members[i]) {} catch {}
        for (uint256 i; i < 3; ++i) {
            (int256 owed,) = projects.owed(i + 1);
            assertEq(int256(sum.balanceOf(owners[i])) + owed, int256(expected[i]));
        }
    }

    function tick() internal {
        ++day;
        for (uint256 m; m < 4; ++m) {
            if (!model[m].live || day > model[m].last + 30) continue;
            for (uint256 p; p < 3; ++p) expected[p] += model[m].weights[p];
        }
    }

    function act(uint256 who, uint256 dice, uint256 random) internal {
        Model storage m = model[who];
        address member = members[who];
        (bool active,) = sum.activity(member);
        if (dice < 40) {
            (uint32 last,) = sum.claimers(member);
            if (last == block.timestamp / 1 days) return;
            claim(member);
            m.last = day;
        } else if (dice < 65) {
            if (!active) return;
            uint40[] memory l = new uint40[](3);
            uint256 n;
            for (uint256 p; p < 3; ++p) {
                m.weights[p] = uint8((random >> (p * 8)) % 49);
                if (m.weights[p] != 0) l[n++] = share(p + 1, m.weights[p]);
            }
            assembly { mstore(l, n) }
            support(member, l);
            m.live = true;
        } else if (dice < 80) {
            try projects.sync(member) { if (!active) m.live = false; } catch {}
        } else if (dice < 90) {
            if (!active || m.live) return;
            vm.prank(member);
            try projects.resume() { m.live = true; } catch {}
        } else {
            try projects.collect(1 + random % 3) {} catch {}
        }
    }
}
