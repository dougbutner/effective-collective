// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Community} from "../src/Community.sol";
import {Flow} from "../src/Flow.sol";
import {Garden} from "../src/Garden.sol";
import {Projects} from "../src/Projects.sol";
import {Shares} from "../src/Shares.sol";
import {Sum} from "../src/Sum.sol";
import {Verify} from "../src/Verify.sol";
import {Ownable} from "solady/auth/Ownable.sol";
import {Base} from "./Base.sol";

contract ContractsTest is Base {
    // --- Sum ---

    function test_claim_pays_144_a_day_up_to_30_days() public {
        address ana = members[0];
        claim(ana);
        assertEq(sum.balanceOf(ana), 144);
        vm.expectRevert(Sum.AlreadyClaimed.selector);
        claim(ana);
        skip(5 days);
        claim(ana);
        assertEq(sum.balanceOf(ana), 6 * 144);
        skip(45 days);
        claim(ana);
        assertEq(sum.balanceOf(ana), 36 * 144);
        assertEq(sum.totalSupply(), 36 * 144);
        vm.expectRevert(Sum.NotVerified.selector);
        claim(eve);
        vm.expectRevert(Sum.OnlyProjects.selector);
        sum.mint(eve, 1);
    }

    // --- Verify ---

    function vouch(uint256 i) internal {
        vm.prank(members[i]);
        verify.vouch(eve);
    }

    function test_three_vouches_verify_and_revoking_gives_strikes() public {
        vm.startPrank(eve);
        vm.expectRevert(Verify.TooYoung.selector);
        verify.join(false);
        verify.join(true);
        vm.expectRevert(Verify.NotVerified.selector);
        verify.vouch(eve);
        vm.stopPrank();
        vouch(0);
        vm.expectRevert(Verify.OneVouchPerDay.selector);
        vouch(0);
        skip(1 days);
        vm.expectRevert(Verify.AlreadyVouched.selector);
        vouch(0);
        vouch(1);
        assertFalse(verify.isVerified(eve));
        vouch(2);
        assertTrue(verify.isVerified(eve));
        vm.expectRevert(Verify.NotPending.selector);
        vouch(3);
        vm.expectRevert(Ownable.Unauthorized.selector);
        verify.revoke(eve);
        vm.prank(operator);
        verify.revoke(eve);
        assertFalse(verify.isVerified(eve));
        (,, uint8 strikes,) = verify.members(members[0]);
        assertEq(strikes, 1);
        vm.prank(eve);
        vm.expectRevert(Verify.AlreadyJoined.selector);
        verify.join(true);
    }

    function test_three_strikes_stop_a_member_vouching() public {
        for (uint256 i; i < 4; ++i) {
            address fake = makeAddr(string.concat("fake", vm.toString(i)));
            vm.prank(fake);
            verify.join(true);
            vm.prank(members[0]);
            if (i == 3) vm.expectRevert(Verify.TooManyStrikes.selector);
            verify.vouch(fake);
            vm.prank(operator);
            verify.revoke(fake);
            skip(1 days);
        }
    }

    // --- Projects ---

    function test_collect_pays_everyones_support_at_once() public {
        vm.expectRevert(Flow.ClaimFirst.selector);
        support(members[0], list(share(1, 144)));
        for (uint256 i; i < 4; ++i) {
            claim(members[i]);
            support(members[i], list(share(1, 100), share(2, 44)));
        }
        vm.expectRevert(Flow.NothingToCollect.selector);
        projects.collect(1);
        skip(10 days);
        projects.collect(1);  // Anyone can, and the owner is paid
        assertEq(sum.balanceOf(owners[0]), 4000);
        support(members[0], list());
        skip(1 days);
        projects.collect(1);
        assertEq(sum.balanceOf(owners[0]), 4300);
    }

    function test_lists_are_checked() public {
        claim(members[0]);
        vm.expectRevert(Projects.TooHeavy.selector);
        support(members[0], list(share(1, 100), share(2, 45)));
        vm.expectRevert(Shares.NotAscending.selector);
        support(members[0], list(share(1, 1), share(1, 2)));
        vm.expectRevert(Shares.NotAscending.selector);
        support(members[0], list(share(2, 1), share(1, 2)));
        vm.expectRevert(Shares.EmptyWeight.selector);
        support(members[0], list(share(1, 0)));
        vm.expectRevert(abi.encodeWithSelector(Flow.RecipientClosed.selector, 9));
        support(members[0], list(share(9, 1)));
    }

    function test_late_sync_takes_back_exactly_the_inactive_days() public {
        address ana = members[0];
        claim(ana);
        support(ana, list(share(1, 10)));
        vm.expectRevert(Flow.AlreadyInSync.selector);
        projects.sync(ana);
        skip(40 days);
        projects.collect(1);
        assertEq(sum.balanceOf(owners[0]), 400);
        projects.sync(ana);
        (int256 owed,) = projects.owed(1);
        assertEq(owed, -100);
        vm.expectRevert(Flow.AlreadyPaused.selector);
        projects.sync(ana);
        claim(ana);
        vm.prank(ana);
        projects.resume();
        skip(15 days);
        projects.collect(1);
        assertEq(sum.balanceOf(owners[0]), 450);
    }

    function test_a_closed_project_keeps_what_it_earned() public {
        claim(members[0]);
        support(members[0], list(share(1, 144)));
        skip(2 days);
        vm.expectRevert(Projects.OnlyOwner.selector);
        projects.closeProject(1);
        vm.prank(owners[0]);
        projects.closeProject(1);
        skip(2 days);
        claim(members[1]);
        vm.expectRevert(abi.encodeWithSelector(Flow.RecipientClosed.selector, 1));
        support(members[1], list(share(1, 1)));
        support(members[0], list());
        projects.collect(1);
        assertEq(sum.balanceOf(owners[0]), 288);
        (uint64 total,) = projects.pool();
        assertEq(total, 0);
    }

    // --- Community ---

    function area(uint8 level, uint32 parent) internal returns (uint32 id) {
        vm.prank(members[0]);
        id = community.proposeArea(level, parent, chief, "Area");
        for (uint256 i = 1; i < 4; ++i) {
            vm.prank(members[i]);
            community.foundArea(id);
        }
    }

    // Ids: 1 world, 2 nation, 3 state, 4 county, 5 city, 6 community, 7 another city
    function world() internal {
        area(4, 1); area(3, 2); area(2, 3); area(1, 4); area(0, 5); area(1, 3);
        claim(members[0]);
    }

    function choose(uint32[6] memory ids, uint8[6] memory weights) internal {
        vm.prank(members[0]);
        community.support(ids, weights);
    }

    uint8[6] none;

    function assertWeights(uint256[7] memory expected) internal view {
        for (uint256 i; i < 7; ++i) assertEq(weightOf(i + 1), expected[i]);
    }

    function test_skipped_levels_move_up() public {
        world();
        choose([uint32(6), 5, 4, 3, 2, 1], none);
        assertWeights([uint256(6), 12, 18, 24, 36, 48, 0]);
        choose([uint32(0), 0, 0, 0, 0, 0], none);  // Nothing set: all to the world
        assertWeights([uint256(144), 0, 0, 0, 0, 0, 0]);
        choose([uint32(0), 0, 4, 3, 2, 1], none);  // No community or city: the county gets their share
        assertWeights([uint256(6), 12, 18, 108, 0, 0, 0]);
        choose([uint32(6), 5, 0, 3, 2, 0], none);  // County skipped: the state gets its share
        assertWeights([uint256(6), 12, 42, 0, 36, 48, 0]);
        choose([uint32(0), 7, 0, 3, 0, 0], none);  // A city outside any county, no nation
        assertWeights([uint256(18), 0, 42, 0, 0, 0, 84]);
        choose([uint32(6), 5, 4, 3, 2, 1], [uint8(144), 0, 0, 0, 0, 0]);  // Own weights
        assertWeights([uint256(0), 0, 0, 0, 0, 144, 0]);
    }

    function test_places_are_checked() public {
        world();
        vm.expectRevert(Community.NotInsideEachOther.selector);
        choose([uint32(6), 7, 0, 0, 0, 0], none);
        vm.expectRevert(Community.NotInsideEachOther.selector);
        choose([uint32(5), 0, 0, 0, 0, 0], none);
        vm.expectRevert(Community.NotInsideEachOther.selector);
        choose([uint32(0), 7, 4, 0, 0, 0], none);
        vm.expectRevert(Community.MustWeigh144.selector);
        choose([uint32(6), 5, 4, 3, 2, 1], [uint8(48), 36, 24, 18, 12, 7]);
        vm.prank(members[0]);
        vm.expectRevert(Community.ParentMustBeHigher.selector);
        community.proposeArea(4, 3, chief, "Upside down");
    }

    function test_an_area_opens_with_four_founders() public {
        vm.prank(members[0]);
        uint32 id = community.proposeArea(4, 1, chief, "Nation");
        vm.prank(members[0]);
        vm.expectRevert(Community.AlreadyFounder.selector);
        community.foundArea(id);
        vm.prank(eve);
        vm.expectRevert(Flow.NotVerified.selector);
        community.foundArea(id);
        claim(members[0]);
        vm.expectRevert(abi.encodeWithSelector(Community.AreaNotOpen.selector, id));
        choose([uint32(0), 0, 0, 0, id, 0], none);
        for (uint256 i = 1; i < 4; ++i) {
            vm.prank(members[i]);
            community.foundArea(id);
        }
        choose([uint32(0), 0, 0, 0, id, 0], none);
    }

    function test_leaders_pass_support_on_and_cannot_hold_it() public {
        world();
        vm.prank(members[1]);
        uint32 id = community.addLeader(6);
        choose([id, 5, 4, 3, 2, 1], none);
        skip(7 days);  // 336 owed: two whole multiples of 144 move, 48 waits
        vm.expectRevert(Community.NoList.selector);
        community.route(id);
        vm.startPrank(members[1]);
        vm.expectRevert(Community.MustWeigh144.selector);
        community.setList(id, list(share(1, 143)));
        community.setList(id, list(share(1, 100), share(2, 44)));
        vm.stopPrank();
        vm.expectRevert(Community.OnlyOwner.selector);
        community.setList(id, list(share(1, 144)));
        community.route(id);
        (int256 left,) = community.owed(id);
        assertEq(left, 48);
        projects.collect(1);
        projects.collect(2);
        assertEq(sum.balanceOf(owners[0]), 200);
        assertEq(sum.balanceOf(owners[1]), 88);
        vm.expectRevert(Projects.OnlyCommunity.selector);
        projects.credit(list(share(1, 1)), 1, 1);
    }

    // --- Pot ---

    function test_pot_is_divided_by_weight() public { pot(true); }
    function test_pot_works_without_minting() public { start(false); pot(false); }

    function pot(bool mints) internal {
        token.mint(address(this), 3000e18);
        token.approve(address(projects), type(uint256).max);
        token.approve(address(community), type(uint256).max);
        vm.expectRevert(Flow.NothingHasSupport.selector);
        projects.fund(1e18);
        claim(members[0]);
        claim(members[1]);
        support(members[0], list(share(1, 144)));
        support(members[1], list(share(1, 72), share(2, 72)));

        // Social pot money arrives first, before the projects' own pot is ever funded
        choose([uint32(0), 0, 0, 0, 0, 0], none);
        vm.prank(chief);
        community.setList(1, list(share(1, 96), share(2, 48)));
        community.fund(900e18);
        community.route(1);
        projects.collect(1);
        assertApproxEqAbs(token.balanceOf(owners[0]), 600e18, 1e10);
        vm.expectRevert(Flow.NothingToCollect.selector);
        projects.collect(1);

        projects.fund(1000e18);
        skip(1 days);
        support(members[0], list());
        projects.fund(1000e18);
        projects.collect(1);
        projects.collect(2);
        assertApproxEqAbs(token.balanceOf(owners[0]), 1850e18, 2e12);
        assertApproxEqAbs(token.balanceOf(owners[1]), 1050e18, 2e12);
        assertEq(sum.balanceOf(owners[0]), mints ? 216 : 0);
        assertLe(token.balanceOf(owners[0]) + token.balanceOf(owners[1]), 2900e18);
    }

    // --- Garden ---

    function test_grants_need_enough_current_stewards() public {
        vm.deal(address(garden), 5 ether);
        token.mint(address(garden), 100);
        vm.expectRevert(Garden.OnlySteward.selector);
        garden.propose(eve, address(token), 60, "Trees");
        vm.prank(members[0]);
        uint256 id = garden.propose(eve, address(token), 60, "Trees");
        vm.prank(members[0]);
        vm.expectRevert(Garden.AlreadyApproved.selector);
        garden.approve(id);

        address[] memory next = new address[](2);
        (next[0], next[1]) = (members[1], members[2]);
        vm.prank(operator);
        garden.setStewards(next, 2);
        vm.prank(members[1]);
        garden.approve(id);  // The proposer left, so this is only the first
        assertEq(token.balanceOf(eve), 0);
        vm.prank(members[2]);
        garden.approve(id);
        assertEq(token.balanceOf(eve), 60);
        vm.prank(members[2]);
        vm.expectRevert(Garden.NoSuchGrant.selector);
        garden.approve(id);

        vm.prank(members[1]);
        id = garden.propose(eve, address(0), 1 ether, "Land");
        vm.prank(members[2]);
        vm.expectRevert(Garden.OnlyProposer.selector);
        garden.cancel(id);
        vm.prank(members[2]);
        garden.approve(id);
        assertEq(eve.balance, 1 ether);
        next[1] = next[0];
        vm.prank(operator);
        vm.expectRevert(Garden.DuplicateSteward.selector);
        garden.setStewards(next, 2);
    }
}
