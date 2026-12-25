// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "solady/tokens/ERC20.sol";
import {Splitter} from "../src/Splitter.sol";

contract Token is ERC20 {
    mapping(address => bool) public blocked;

    function name() public pure override returns (string memory) { return "Test Dollar"; }
    function symbol() public pure override returns (string memory) { return "TUSD"; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
    function setBlocked(address who, bool on) external { blocked[who] = on; }
    function _beforeTokenTransfer(address, address to, uint256) internal view override {
        require(!blocked[to], "blocked");
    }
}

/// Answers nothing on transfer, as USDT does on Ethereum
contract SilentToken {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
    function transfer(address to, uint256 amount) external {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }
}

/// Answers false on transfer instead of failing
contract LyingToken {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
    function transfer(address, uint256) external pure returns (bool) { return false; }
}

contract Refuses {
    bool public open;

    function setOpen() external { open = true; }
    receive() external payable { require(open); }
}

contract BurnsGas {
    receive() external payable { while (true) {} }
}

/// Calls back into the splitter while being paid
contract Greedy {
    Splitter public target;
    bool public reentered;

    function set(Splitter target_) external { target = target_; }
    receive() external payable {
        try target.split(address(0)) { reentered = true; } catch {}
        (bool ok,) = address(target).call{value: 1 wei}("");
        require(ok);
    }
}

contract OldSender {
    function pay(address payable to) external payable { to.transfer(msg.value); }
}

contract SplitterTest is Test {
    address owner = makeAddr("owner");
    address ana = makeAddr("ana");
    address ben = makeAddr("ben");
    address cam = makeAddr("cam");
    Token token = new Token();
    address constant COIN = address(0);

    function r(address to, uint256 share) internal pure returns (Splitter.Recipient memory) {
        return Splitter.Recipient(to, uint32(share));
    }

    function three(address a, address b, address c) internal pure returns (Splitter.Recipient[] memory list) {
        list = new Splitter.Recipient[](3);
        (list[0], list[1], list[2]) = (r(a, 500_000), r(b, 333_333), r(c, 166_667));
    }

    function coins() internal pure returns (address[] memory) { return new address[](0); }
    function coins(address a) internal pure returns (address[] memory list) {
        list = new address[](1);
        list[0] = a;
    }

    function make() internal returns (Splitter) { return new Splitter(owner, three(ana, ben, cam), true, coins()); }

    function pay(Splitter s, uint256 amount) internal returns (bool ok) {
        vm.deal(address(this), amount);
        (ok,) = address(s).call{value: amount}("");
    }

    // --- Automatic splitting ---

    function test_CoinIsDividedInsideThePayment() public {
        Splitter s = make();
        assertTrue(pay(s, 1 ether));
        assertEq(ana.balance, 0.5 ether);
        assertEq(ben.balance, 0.333333 ether);
        assertEq(cam.balance, 0.166667 ether);
        assertEq(address(s).balance, 0);
    }

    function test_TokenIsDividedOnSplitByAnyone() public {
        Splitter s = make();
        token.mint(address(s), 100e6);
        vm.prank(makeAddr("anyone"));
        s.split(address(token));
        assertEq(token.balanceOf(ana), 50e6);
        assertEq(token.balanceOf(ben), 33_333_300);
        assertEq(token.balanceOf(cam), 16_666_700);
    }

    function testFuzz_NothingIsLostOrLeftBehind(uint256 amount, uint256 seed, uint8 count) public {
        amount = bound(amount, 1, type(uint256).max);
        uint256 n = bound(count, 1, 50);
        Splitter.Recipient[] memory list = new Splitter.Recipient[](n);
        uint256 left = 1_000_000;
        for (uint256 i; i < n; ++i) {
            uint256 share = i == n - 1 ? left : bound(uint256(keccak256(abi.encode(seed, i))), 1, left - (n - 1 - i));
            left -= share;
            list[i] = r(address(uint160(0x10000 + i)), share);
        }
        Splitter s = new Splitter(address(0), list, true, coins());
        token.mint(address(s), amount);
        s.split(address(token));
        uint256 sum;
        for (uint256 i; i < n; ++i) {
            uint256 got = token.balanceOf(list[i].to);
            uint256 exact = mulDiv(amount, list[i].share);
            if (i < n - 1) assertEq(got, exact);
            else assertLt(got - exact, n);  // Rounding, always less than one unit per recipient
            sum += got;
        }
        assertEq(sum, amount);
        assertEq(token.balanceOf(address(s)), 0);
    }

    // amount * share / 1,000,000, checked in another way than the contract does it
    function mulDiv(uint256 amount, uint256 share) internal pure returns (uint256) {
        unchecked {
            uint256 low = amount * share;
            uint256 mm = mulmod(amount, share, type(uint256).max);
            uint256 high = mm - low - (mm < low ? 1 : 0);
            uint256 rem = mulmod(amount, share, 1_000_000);
            high -= rem > low ? 1 : 0;
            low -= rem;
            low /= 64;                                      // 1,000,000 = 64 * 15,625
            low |= high * (type(uint256).max / 64 + 1);
            uint256 inv = (3 * 15_625) ^ 2;
            for (uint256 i; i < 6; ++i) inv *= 2 - 15_625 * inv;
            return low * inv;
        }
    }

    function test_SeveralTokensInOneTransaction() public {
        Splitter s = make();
        SilentToken silent = new SilentToken();
        token.mint(address(s), 1000);
        silent.mint(address(s), 2000);
        address[] memory both = new address[](2);
        (both[0], both[1]) = (address(token), address(silent));
        s.splitMany(both);
        assertEq(token.balanceOf(ana), 500);
        assertEq(silent.balanceOf(ana), 1000);
    }

    function test_SplittersCanBeChained() public {
        Splitter inner = make();
        Splitter.Recipient[] memory list = new Splitter.Recipient[](2);
        (list[0], list[1]) = (r(address(inner), 400_000), r(owner, 600_000));
        Splitter outer = new Splitter(owner, list, true, coins());
        assertTrue(pay(outer, 1 ether));
        assertEq(owner.balance, 0.6 ether);
        assertEq(ana.balance, 0.2 ether);
        assertEq(address(inner).balance, 0);
    }

    function test_SendWith2300GasWaitsForSplit() public {
        Splitter s = make();
        new OldSender().pay{value: 1 ether}(payable(s));
        assertEq(s.waiting(COIN), 1 ether);
        s.split(COIN);
        assertEq(ana.balance, 0.5 ether);
    }

    // Wallets search for the lowest gas at which a payment works, so too little must fail, not skip the split
    function test_AnyOtherGasShortageFailsThePayment() public {
        Splitter s = make();
        vm.deal(address(this), 100 ether);
        uint256 worked;
        for (uint256 g = 3000; g < 200_000; g += 1000) {
            uint256 before = ana.balance;
            (bool ok,) = address(s).call{value: 1 ether, gas: g}("");
            if (ok) {
                assertEq(ana.balance, before + 0.5 ether);
                ++worked;
            }
            assertEq(address(s).balance, 0);
            assertFalse(_owing(s));
        }
        assertGt(worked, 0);
    }

    function _owing(Splitter s) internal view returns (bool) { return s.setAside(COIN) != 0; }

    // --- Recipients that can't be paid ---

    function test_OneRefusalDoesNotStopTheOthers() public {
        Refuses bad = new Refuses();
        Splitter s = new Splitter(owner, three(ana, address(bad), cam), true, coins());
        assertTrue(pay(s, 1 ether));
        assertEq(ana.balance, 0.5 ether);
        assertEq(cam.balance, 0.166667 ether);
        assertEq(s.owed(COIN, address(bad)), 0.333333 ether);
        assertEq(s.waiting(COIN), 0);

        // The amount set aside is never divided again
        assertTrue(pay(s, 1 ether));
        assertEq(ana.balance, 1 ether);
        assertEq(s.owed(COIN, address(bad)), 0.666666 ether);

        vm.expectRevert();
        s.claim(COIN, address(bad));
        bad.setOpen();
        s.claim(COIN, address(bad));
        assertEq(address(bad).balance, 0.666666 ether);
        assertEq(address(s).balance, 0);
        vm.expectRevert(Splitter.NothingOwed.selector);
        s.claim(COIN, address(bad));
    }

    function test_BlockedTokenHolder() public {
        Splitter s = make();
        token.setBlocked(ben, true);
        token.mint(address(s), 1_000_000);
        s.split(address(token));
        assertEq(token.balanceOf(ana), 500_000);
        assertEq(s.owed(address(token), ben), 333_333);
        vm.expectRevert(Splitter.NothingToSplit.selector);
        s.split(address(token));
        token.setBlocked(ben, false);
        s.claim(address(token), ben);
        assertEq(token.balanceOf(ben), 333_333);
    }

    function test_TokenThatAnswersFalseIsSetAside() public {
        Splitter s = make();
        LyingToken lying = new LyingToken();
        lying.mint(address(s), 100);
        s.split(address(lying));
        assertEq(s.setAside(address(lying)), 100);
    }

    function test_GasBurnerIsLimited() public {
        Splitter s = new Splitter(owner, three(ana, address(new BurnsGas()), cam), true, coins());
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(s).call{value: 1 ether, gas: 600_000}("");
        assertTrue(ok);
        assertEq(cam.balance, 0.166667 ether);
    }

    function test_ReentryChangesNothing() public {
        Greedy greedy = new Greedy();
        vm.deal(address(greedy), 1 ether);
        Splitter s = new Splitter(owner, three(address(greedy), ben, cam), true, coins());
        greedy.set(s);
        assertTrue(pay(s, 1 ether));
        assertFalse(greedy.reentered());
        assertEq(ben.balance, 0.333333 ether);
        assertEq(cam.balance, 0.166667 ether);
        assertEq(s.waiting(COIN), 1);  // Joins the next split
    }

    // --- Choosing coins ---

    function test_OnlyChosenCoinsAreSplit() public {
        Splitter s = new Splitter(owner, three(ana, ben, cam), false, coins(address(token)));
        assertFalse(pay(s, 1 ether));  // The coin is off, so the payment is refused
        token.mint(address(s), 100);
        s.split(address(token));

        Token other = new Token();
        other.mint(address(s), 100);
        vm.expectRevert(Splitter.CoinNotSplit.selector);
        s.split(address(other));
        vm.startPrank(owner);
        vm.expectRevert(Splitter.CoinIsSplit.selector);
        s.withdraw(address(token), owner, 0);
        s.withdraw(address(other), owner, 40);
        s.setCoins(false, coins(address(other)), true);
        vm.stopPrank();
        s.split(address(other));
        assertEq(other.balanceOf(owner), 40);
        assertEq(other.balanceOf(ana), 30);
    }

    function test_WithdrawCannotTouchWhatIsOwed() public {
        Splitter s = make();
        token.setBlocked(ben, true);
        token.mint(address(s), 1_000_000);
        s.split(address(token));
        vm.startPrank(owner);
        s.setCoins(false, coins(), false);
        vm.expectRevert(Splitter.NothingToSplit.selector);
        s.withdraw(address(token), owner, 1);
    }

    // --- Settings ---

    function test_OnlyTheOwnerChangesTheList() public {
        Splitter s = make();
        (,,, address before) = s.settings();
        vm.expectRevert(Splitter.NotOwner.selector);
        s.setRecipients(three(cam, ben, ana));
        vm.prank(owner);
        s.setRecipients(three(cam, ben, ana));
        pay(s, 1 ether);
        assertEq(cam.balance, 0.5 ether);
        assertEq(s.recipients()[0].to, cam);
        assertEq(s.recipientsAt(before)[0].to, ana);  // Old lists stay readable
    }

    function test_OwnerHandsOverAndLocks() public {
        Splitter s = make();
        vm.prank(owner);
        s.transferOwner(ana);
        vm.expectRevert(Splitter.NotOwner.selector);
        s.acceptOwner();
        vm.prank(ana);
        s.acceptOwner();
        vm.prank(owner);
        vm.expectRevert(Splitter.NotOwner.selector);
        s.lock();
        vm.prank(ana);
        s.lock();
        assertEq(s.owner(), address(0));
        vm.prank(ana);
        vm.expectRevert(Splitter.NotOwner.selector);
        s.setRecipients(three(cam, ben, ana));
        assertTrue(pay(s, 1 ether));
    }

    function test_RefusesBadSettings() public {
        Splitter.Recipient[] memory list = three(ana, ben, cam);
        vm.expectRevert(Splitter.LockedNeedsAllCoins.selector);
        new Splitter(address(0), list, false, coins(COIN));
        vm.expectRevert(Splitter.NoCoins.selector);
        new Splitter(owner, list, false, coins());
        list[0].share = 500_001;
        vm.expectRevert(Splitter.SharesMustTotal100.selector);
        new Splitter(owner, list, true, coins());
        list[0].share = 0;
        vm.expectRevert(Splitter.BadShare.selector);
        new Splitter(owner, list, true, coins());
        vm.expectRevert(abi.encodeWithSelector(Splitter.BadRecipient.selector, ana));
        new Splitter(owner, three(ana, ana, cam), true, coins());
        vm.expectRevert(abi.encodeWithSelector(Splitter.BadRecipient.selector, address(0)));
        new Splitter(owner, three(ana, address(0), cam), true, coins());
        vm.expectRevert(Splitter.BadRecipientCount.selector);
        new Splitter(owner, new Splitter.Recipient[](0), true, coins());
        vm.expectRevert(Splitter.BadRecipientCount.selector);
        new Splitter(owner, new Splitter.Recipient[](51), true, coins());
    }

    // Each event names the block of the one before, so a page can walk back without an indexer
    function test_HistoryIsLinked() public {
        Splitter s = make();
        (,,, address list) = s.settings();
        vm.roll(100);
        vm.expectEmit(true, true, true, true);
        emit Splitter.Split(COIN, 1 ether, list, 0);
        pay(s, 1 ether);
        vm.roll(250);
        vm.expectEmit(true, true, true, true);
        emit Splitter.Split(COIN, 2 ether, list, 100);
        pay(s, 2 ether);
        (,, uint256 lastBlock,) = s.settings();
        assertEq(lastBlock, 250);
    }
}
