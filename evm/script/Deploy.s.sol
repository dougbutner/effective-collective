// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {Community} from "../src/Community.sol";
import {Garden} from "../src/Garden.sol";
import {Projects} from "../src/Projects.sol";
import {Sum} from "../src/Sum.sol";
import {Verify} from "../src/Verify.sol";

struct Collective {
    Verify verify;
    Sum sum;
    Projects projects;
    Community community;
    Garden garden;
}

struct Settings {
    address operator;      // Manages members and the Garden Fund. Use a multisig if several people share this
    address[] founders;    // First verified members
    address worldOwner;    // Keeps the world's project list
    address[] stewards;    // Approve Garden Fund payments
    uint256 threshold;     // Approvals a payment needs
    address potToken;      // ERC-20 divided by weight, or zero for none
    bool mints;            // Whether support creates new ∑
}

/// @notice Deploys everything. The contracts refer to each other with fixed addresses, which are cheaper
/// to read than storage, so later addresses are worked out in advance.
abstract contract Deployer is Script {
    function deploy(Settings memory s, address deployer) internal returns (Collective memory c) {
        uint256 nonce = vm.getNonce(deployer);
        address projects = vm.computeCreateAddress(deployer, nonce + 2);
        address community = vm.computeCreateAddress(deployer, nonce + 3);

        c.verify = new Verify(s.operator, s.founders);
        c.sum = new Sum(c.verify, projects);
        c.projects = new Projects(c.sum, c.verify, community, s.potToken, s.mints);
        c.community = new Community(c.sum, c.verify, c.projects, s.potToken, s.mints, s.worldOwner);
        c.garden = new Garden(s.operator, s.stewards, s.threshold);
        require(address(c.projects) == projects && address(c.community) == community, "Addresses changed, run again");
    }
}

/// @dev Reads its settings from the environment, see .env.example
contract Deploy is Deployer {
    function run() external returns (Collective memory c) {
        Settings memory s = Settings({
            operator: vm.envAddress("OPERATOR"),
            founders: vm.envAddress("FOUNDERS", ","),
            worldOwner: vm.envAddress("WORLD_OWNER"),
            stewards: vm.envAddress("STEWARDS", ","),
            threshold: vm.envUint("STEWARD_THRESHOLD"),
            potToken: vm.envOr("POT_TOKEN", address(0)),
            mints: vm.envOr("MINTS", true)
        });
        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();
        c = deploy(s, deployer);
        vm.stopBroadcast();
    }
}
