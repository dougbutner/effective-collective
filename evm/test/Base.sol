// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "solady/tokens/ERC20.sol";
import {Test} from "forge-std/Test.sol";
import {Community} from "../src/Community.sol";
import {Garden} from "../src/Garden.sol";
import {Projects} from "../src/Projects.sol";
import {Sum} from "../src/Sum.sol";
import {Verify} from "../src/Verify.sol";
import {Collective, Deployer, Settings} from "../script/Deploy.s.sol";

contract Token is ERC20 {
    function name() public pure override returns (string memory) { return "Test Dollar"; }
    function symbol() public pure override returns (string memory) { return "TUSD"; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

abstract contract Base is Test, Deployer {
    Verify verify;
    Sum sum;
    Projects projects;
    Community community;
    Garden garden;
    Token token;

    address operator = makeAddr("operator");
    address chief = makeAddr("chief");
    address eve = makeAddr("eve");
    address[] members;
    address[] owners;

    function setUp() public virtual { start(true); }

    function start(bool mints) internal {
        vm.warp(20_000 days + 1 hours);
        delete members;
        delete owners;
        for (uint256 i; i < 4; ++i) members.push(makeAddr(string.concat("member", vm.toString(i))));
        for (uint256 i; i < 3; ++i) owners.push(makeAddr(string.concat("owner", vm.toString(i))));
        token = new Token();
        Collective memory c = deploy(Settings(operator, members, chief, members, 2, address(token), mints), address(this));
        (verify, sum, projects, community, garden) = (c.verify, c.sum, c.projects, c.community, c.garden);
        for (uint256 i; i < 3; ++i) {
            vm.prank(owners[i]);
            projects.addProject("Project", "ipfs://x");
        }
    }

    function share(uint256 id, uint256 weight) internal pure returns (uint40) { return uint40(id << 8 | weight); }

    function list() internal pure returns (uint40[] memory l) { l = new uint40[](0); }
    function list(uint40 a) internal pure returns (uint40[] memory l) { l = new uint40[](1); l[0] = a; }
    function list(uint40 a, uint40 b) internal pure returns (uint40[] memory l) {
        l = new uint40[](2);
        (l[0], l[1]) = (a, b);
    }

    function claim(address who) internal {
        vm.prank(who);
        sum.claim();
    }

    function support(address who, uint40[] memory l) internal {
        vm.prank(who);
        projects.support(l);
    }

    function weightOf(uint256 node) internal view returns (uint256 w) { (w,,,,,) = community.streams(node); }
}
