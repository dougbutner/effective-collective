// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Splitter} from "../src/Splitter.sol";
import {Token} from "./Splitter.t.sol";
import {Test} from "forge-std/Test.sol";

/// Gas used inside the contract, written to snapshots/. A transaction adds 21,000 and its data
contract GasTest is Test {
    Token token = new Token();

    function list(uint256 n, uint256 salt) internal returns (Splitter.Recipient[] memory l) {
        l = new Splitter.Recipient[](n);
        for (uint256 i; i < n; ++i) {
            uint256 share = i == 0 ? 1_000_000 - (n - 1) * 10_000 : 10_000;
            l[i] = Splitter.Recipient(makeAddr(vm.toString(salt + i)), uint32(share));
        }
    }

    function test_GasOfPayments() public {
        uint256[3] memory sizes = [uint256(2), 5, 20];
        for (uint256 k; k < 3; ++k) {
            uint256 n = sizes[k];
            string memory tag = vm.toString(n);
            Splitter.Recipient[] memory l = list(n, 1000 * n);
            vm.startSnapshotGas(string.concat("deploy, ", tag, " recipients"));
            Splitter s = new Splitter(address(this), l, true, new address[](0));
            vm.stopSnapshotGas();
            for (uint256 i; i < n; ++i) {
                vm.deal(l[i].to, 1);
                token.mint(l[i].to, 1);
            }
            measure(s, l, 1 ether);  // The first split writes its block number to a fresh slot
            vm.roll(block.number + 1);
            measure(s, l, 1 ether);
            vm.snapshotGasLastCall(string.concat("coin payment, ", tag, " recipients"));
            token.mint(address(s), 1e18);
            cool(s, l);
            s.split(address(token));
            vm.snapshotGasLastCall(string.concat("token split, ", tag, " recipients"));
        }
    }

    function cool(Splitter s, Splitter.Recipient[] memory l) internal {
        (,,, address at) = s.settings();
        vm.cool(address(s));
        vm.cool(at);
        vm.cool(address(token));
        for (uint256 i; i < l.length; ++i) vm.cool(l[i].to);
    }

    function measure(Splitter s, Splitter.Recipient[] memory l, uint256 amount) internal {
        cool(s, l);
        vm.deal(address(this), amount);
        (bool ok,) = address(s).call{value: amount}("");
        assertTrue(ok);
    }
}
