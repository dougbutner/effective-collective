// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "solady/tokens/ERC20.sol";
import {Community} from "../src/Community.sol";
import {Projects} from "../src/Projects.sol";
import {Collective, Deployer, Settings} from "./Deploy.s.sol";

contract TrialToken is ERC20 {
    function name() public pure override returns (string memory) { return "Trial Dollar"; }
    function symbol() public pure override returns (string memory) { return "TRIAL"; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

/// @notice Deploys to a public testnet and uses every main feature with five test members.
/// @dev Members get keys derived from TRIAL_KEY, which needs test coins. Never use a key that holds real money.
/// Amounts are checked while the transactions are prepared, so nothing is sent if one is wrong
contract Trial is Deployer {
    uint256[5] keys;
    address[] members;

    function setUp() public {
        uint256 key = vm.envUint("TRIAL_KEY");
        for (uint256 i; i < 5; ++i) {
            keys[i] = uint256(keccak256(abi.encode(key, i)));
            members.push(vm.addr(keys[i]));
        }
    }

    function run() external returns (Collective memory c, TrialToken token) {
        uint256 key = vm.envUint("TRIAL_KEY");
        address operator = vm.addr(key);
        address[] memory founders = new address[](4);
        for (uint256 i; i < 4; ++i) founders[i] = members[i];
        address[] memory stewards = new address[](2);
        (stewards[0], stewards[1]) = (members[0], members[1]);

        vm.startBroadcast(key);
        for (uint256 i; i < 5; ++i) payable(members[i]).transfer(vm.envUint("MEMBER_GAS"));
        token = new TrialToken();
        c = deploy(Settings(operator, founders, operator, stewards, 2, address(token), true), operator);
        token.mint(operator, 10_000 ether);
        token.approve(address(c.projects), type(uint256).max);
        token.approve(address(c.community), type(uint256).max);
        vm.stopBroadcast();

        // Members
        vm.broadcast(keys[4]);
        c.verify.join(true);
        refused(4, address(c.sum), abi.encodeCall(c.sum.claim, ()));
        for (uint256 i; i < 3; ++i) {
            vm.broadcast(keys[i]);
            c.verify.vouch(members[4]);
        }
        for (uint256 i; i < 5; ++i) {
            vm.broadcast(keys[i]);
            c.sum.claim();
        }
        refused(0, address(c.sum), abi.encodeCall(c.sum.claim, ()));

        // Projects
        for (uint256 i = 2; i < 4; ++i) {
            vm.broadcast(keys[i]);
            c.projects.addProject("Test garden", "ipfs://test");
        }
        vm.broadcast(keys[0]);
        c.projects.support(list(100, 44));
        uint40[] memory one = new uint40[](1);
        one[0] = 1 << 8 | 144;
        vm.broadcast(keys[1]);
        c.projects.support(one);
        refused(0, address(c.projects), abi.encodeCall(c.projects.support, (list(144, 1))));

        // A nation inside the world
        vm.broadcast(keys[0]);
        uint32 nation = c.community.proposeArea(4, 1, members[4], "Test nation");
        for (uint256 i = 1; i < 4; ++i) {
            vm.broadcast(keys[i]);
            c.community.foundArea(nation);
        }
        uint32[6] memory ids;
        uint8[6] memory weights;
        ids[4] = nation;
        vm.broadcast(keys[0]);
        c.community.support(ids, weights);
        vm.broadcast(key);
        c.community.setList(1, list(96, 48));
        vm.broadcast(keys[4]);
        c.community.setList(nation, list(96, 48));

        // The pot
        vm.startBroadcast(key);
        c.projects.fund(2880 ether);
        c.community.fund(2880 ether);
        token.transfer(address(c.garden), 100 ether);
        vm.stopBroadcast();
        vm.broadcast(keys[1]);
        c.community.route(nation);
        for (uint256 id = 1; id < 3; ++id) {
            vm.broadcast(keys[0]);
            c.projects.collect(id);
        }
        refused(0, address(c.projects), abi.encodeCall(c.projects.collect, (1)));
        // Direct support 244 of 288 and 44 of 288, plus two thirds and one third of the nation's 138 of 144
        near(token.balanceOf(members[2]), 2440 ether + 1840 ether);
        near(token.balanceOf(members[3]), 440 ether + 920 ether);

        // The Garden Fund
        vm.broadcast(keys[0]);
        uint256 grant = c.garden.propose(members[4], address(token), 50 ether, "Trees");
        vm.broadcast(keys[1]);
        c.garden.approve(grant);
        require(token.balanceOf(members[4]) == 50 ether, "Grant not paid");
    }

    /// @notice Run this on a later day, to collect the ∑ that support earned
    function collect(Projects projects, Community community) external {
        vm.broadcast(keys[1]);
        community.route(2);
        for (uint256 id = 1; id < 3; ++id) {
            vm.broadcast(keys[0]);
            projects.collect(id);
        }
    }

    function list(uint40 a, uint40 b) private pure returns (uint40[] memory shares) {
        shares = new uint40[](2);
        (shares[0], shares[1]) = (1 << 8 | a, 2 << 8 | b);
    }

    function refused(uint256 member, address target, bytes memory data) private {
        vm.prank(members[member]);
        (bool success,) = target.call(data);
        require(!success, "Should have been refused");
    }

    function near(uint256 paid, uint256 expected) private pure {
        require(paid <= expected && expected - paid < 1e12, "Wrong amount");
    }
}
