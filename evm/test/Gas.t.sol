// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Base} from "./Base.sol";

/// @notice Records what everyday transactions cost, in snapshots/. Every call starts with cold storage,
/// like a real transaction, and includes the 21,000 gas each transaction pays before it begins
/// forge-config: default.isolate = true
contract GasTest is Base {
    function test_gas() public {
        address ana = members[0];
        claim(ana);
        vm.snapshotGasLastCall("claim, first");
        support(ana, list(share(1, 72), share(2, 72)));
        vm.snapshotGasLastCall("support, 2 projects, first");
        skip(1 days);
        claim(ana);
        vm.snapshotGasLastCall("claim, daily");
        support(ana, list(share(1, 72), share(3, 72)));
        vm.snapshotGasLastCall("support, swap 1 of 2 projects");
        projects.collect(1);
        vm.snapshotGasLastCall("collect, first, 1 supporter");
        skip(1 days);
        projects.collect(1);
        vm.snapshotGasLastCall("collect, 1 supporter");

        address[] memory many = new address[](500);
        for (uint256 i; i < many.length; ++i) many[i] = address(uint160(0x10000 + i));
        vm.prank(operator);
        verify.seed(many);
        for (uint256 i; i < many.length; ++i) {
            claim(many[i]);
            support(many[i], list(share(1, 144)));
        }
        skip(1 days);
        projects.collect(1);
        vm.snapshotGasLastCall("collect, 501 supporters");

        uint8[6] memory weights;
        vm.prank(ana);
        community.support([uint32(0), 0, 0, 0, 0, 0], weights);
        vm.snapshotGasLastCall("social support, world only, first");
        vm.prank(chief);
        community.setList(1, list(share(1, 72), share(2, 72)));
        skip(1 days);
        community.route(1);
        vm.snapshotGasLastCall("route to 2 projects");
    }
}
