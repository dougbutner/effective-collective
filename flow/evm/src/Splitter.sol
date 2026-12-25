// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";

/// @title Flow funding splitter
/// @notice Pay this one address, and exact percentages go on to the recipients on its list.
///
/// The chain's own coin (ETH, TLOS, XRP...) is divided inside the payment itself. ERC-20 tokens can't
/// start a contract when they arrive, so anyone calls `split(token)` after a payment.
///
/// Shares are parts per million and always total 1,000,000. What rounding leaves, less than one
/// smallest unit per recipient, goes to the last recipient, so nothing stays behind.
contract Splitter {
    uint256 public constant WHOLE = 1_000_000;  // 100%
    uint256 public constant MAX_RECIPIENTS = 50;
    string public constant VERSION = "flow-splitter-1";

    address internal constant COIN = address(0);         // Stands for the chain's own coin
    uint256 internal constant COIN_GAS = 300_000;        // Most gas a recipient may use on receiving the coin
    uint256 internal constant TOKEN_GAS = 500_000;       // Most gas a token may use for one transfer

    struct Recipient {
        address to;
        uint32 share;  // Parts per million
    }

    /// @dev One slot, so a payment reads its settings once
    struct State {
        address list;       // Contract whose code is the recipient list. Cheaper to read than storage
        uint40 lastBlock;   // Block of the latest split. Each Split event names the one before it
        bool busy;          // A split is running
        bool allCoins;      // Split every coin, or only those in `chosen`
        bool owing;         // At least one failed payment has been set aside
    }

    State internal _state;
    address public owner;         // Zero when the list is locked for good
    address public pendingOwner;
    mapping(address coin => bool) public chosen;
    mapping(address coin => uint256) public setAside;                       // Total waiting in `owed`
    mapping(address coin => mapping(address to => uint256)) public owed;    // Payments that failed

    /// @param list The contract that holds the recipients used, see `recipientsAt`
    /// @param previousBlock Block of the split before this one, zero for the first
    event Split(address indexed coin, uint256 amount, address list, uint256 previousBlock);
    event PaymentFailed(address indexed coin, address indexed to, uint256 amount);
    event Claimed(address indexed coin, address indexed to, uint256 amount);
    event RecipientsChanged(address list);
    event CoinsChanged(bool allCoins, address[] coins, bool on);
    event OwnerChanged(address owner);

    error NotOwner();
    error Busy();
    error BadRecipient(address to);
    error BadShare();
    error SharesMustTotal100();
    error BadRecipientCount();
    error CoinNotSplit();
    error CoinIsSplit();
    error NothingToSplit();
    error NothingOwed();
    error NoCoins();
    error LockedNeedsAllCoins();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier notBusy() {
        if (_state.busy) revert Busy();
        _;
    }

    /// @param owner_ May change the list and coins. Zero locks both for good
    /// @param recipients_ Who is paid. Shares must total 1,000,000
    /// @param allCoins_ Split every coin that arrives
    /// @param coins_ With `allCoins_` false, the only coins to split. The zero address is the chain's own coin
    constructor(address owner_, Recipient[] memory recipients_, bool allCoins_, address[] memory coins_) payable {
        // Without an owner, a coin that isn't split could never leave
        if (owner_ == address(0) && !allCoins_) revert LockedNeedsAllCoins();
        if (!allCoins_ && coins_.length == 0) revert NoCoins();
        owner = owner_;
        emit OwnerChanged(owner_);
        _setRecipients(recipients_);
        _setCoins(allCoins_, coins_, true);
    }

    // --- Paying ---

    /// @notice Divides the chain's own coin as it arrives
    receive() external payable {
        // Some contracts send with only 2,300 gas, too little to divide. Their payment waits for `split`.
        // Any other shortage of gas fails the payment, so wallets estimate enough for the whole split
        if (gasleft() <= 2300) return;
        State memory s = _state;
        if (s.busy) return;  // A recipient sent money back during a split. It joins the next one
        if (!s.allCoins && !chosen[COIN]) revert CoinNotSplit();
        _split(COIN, s);
    }

    /// @notice Divides everything this address holds of one coin. Anyone can call this
    /// @param coin Token address, or zero for the chain's own coin
    function split(address coin) public {
        State memory s = _state;
        if (s.busy) revert Busy();
        if (!s.allCoins && !chosen[coin]) revert CoinNotSplit();
        _split(coin, s);
    }

    /// @notice Divides several coins in one transaction
    function splitMany(address[] calldata coins) external {
        for (uint256 i; i < coins.length; ++i) split(coins[i]);
    }

    /// @notice Pays out a payment that failed earlier. Anyone can call this, the recipient is always paid
    function claim(address coin, address to) external notBusy {
        uint256 amount = owed[coin][to];
        if (amount == 0) revert NothingOwed();
        owed[coin][to] = 0;
        setAside[coin] -= amount;
        emit Claimed(coin, to, amount);
        if (coin == COIN) SafeTransferLib.safeTransferETH(to, amount);
        else SafeTransferLib.safeTransfer(coin, to, amount);
    }

    // --- Settings ---

    /// @notice Replaces the whole list. Payments that arrived earlier but aren't split yet use the new list
    function setRecipients(Recipient[] calldata recipients_) external onlyOwner notBusy {
        _setRecipients(recipients_);
    }

    /// @notice Splits every coin, or turns single coins on or off
    function setCoins(bool allCoins_, address[] calldata coins, bool on) external onlyOwner notBusy {
        _setCoins(allCoins_, coins, on);
    }

    /// @notice Takes out a coin that this address doesn't split, for example one sent by mistake
    function withdraw(address coin, address to, uint256 amount) external onlyOwner notBusy {
        if (_state.allCoins || chosen[coin]) revert CoinIsSplit();
        if (to == address(0)) revert BadRecipient(to);
        if (amount > _available(coin, true)) revert NothingToSplit();
        if (coin == COIN) SafeTransferLib.safeTransferETH(to, amount);
        else SafeTransferLib.safeTransfer(coin, to, amount);
    }

    /// @notice Starts handing over the settings. The new owner calls `acceptOwner`
    function transferOwner(address next) external onlyOwner {
        pendingOwner = next;
    }

    function acceptOwner() external {
        if (msg.sender != pendingOwner) revert NotOwner();
        owner = msg.sender;
        delete pendingOwner;
        emit OwnerChanged(msg.sender);
    }

    /// @notice Locks the list and coins for good. Nobody can undo this
    function lock() external onlyOwner {
        if (!_state.allCoins) revert LockedNeedsAllCoins();
        delete owner;
        delete pendingOwner;
        emit OwnerChanged(address(0));
    }

    // --- Reading ---

    function recipients() external view returns (Recipient[] memory) {
        return recipientsAt(_state.list);
    }

    /// @notice The recipients in a list named by a Split event, also after the list has changed
    function recipientsAt(address list) public view returns (Recipient[] memory) {
        bytes memory data = new bytes(list.code.length - 1);
        assembly ("memory-safe") {
            extcodecopy(list, add(data, 32), 1, mload(data))
        }
        return abi.decode(data, (Recipient[]));
    }

    function settings() external view returns (address owner_, bool allCoins, uint256 lastBlock, address list) {
        State memory s = _state;
        return (owner, s.allCoins, s.lastBlock, s.list);
    }

    /// @notice What `split` would divide right now
    function waiting(address coin) external view returns (uint256) {
        return _available(coin, _state.owing);
    }

    // --- Internal ---

    function _available(address coin, bool owing) internal view returns (uint256 amount) {
        amount = coin == COIN ? address(this).balance : SafeTransferLib.balanceOf(coin, address(this));
        if (owing) amount -= setAside[coin];
    }

    function _split(address coin, State memory s) internal {
        uint256 amount = _available(coin, s.owing);
        if (amount == 0) revert NothingToSplit();
        Recipient[] memory list = recipientsAt(s.list);
        _state.busy = true;

        uint256 left = amount;
        uint256 last = list.length - 1;
        for (uint256 i; i <= last; ++i) {
            // Split in two steps, so that no amount can overflow
            uint256 share = list[i].share;
            uint256 part = i == last ? left : amount / WHOLE * share + amount % WHOLE * share / WHOLE;
            if (part == 0) continue;
            left -= part;
            if (!_send(coin, list[i].to, part)) {
                // One recipient that can't be paid must not stop the others
                owed[coin][list[i].to] += part;
                setAside[coin] += part;
                s.owing = true;
                emit PaymentFailed(coin, list[i].to, part);
            }
        }

        emit Split(coin, amount, s.list, s.lastBlock);
        s.lastBlock = uint40(block.number);
        _state = s;
    }

    function _send(address coin, address to, uint256 amount) internal returns (bool ok) {
        if (coin == COIN) {
            assembly ("memory-safe") {
                ok := call(COIN_GAS, to, amount, 0, 0, 0, 0)
            }
        } else {
            bytes memory data = abi.encodeWithSignature("transfer(address,uint256)", to, amount);
            assembly ("memory-safe") {
                // Success is `true` or no answer at all, which some older tokens give
                mstore(0, 0)
                ok := call(TOKEN_GAS, coin, 0, add(data, 32), mload(data), 0, 32)
                ok := and(ok, or(iszero(returndatasize()), and(gt(returndatasize(), 31), eq(mload(0), 1))))
            }
        }
    }

    function _setRecipients(Recipient[] memory list) internal {
        if (list.length == 0 || list.length > MAX_RECIPIENTS) revert BadRecipientCount();
        uint256 total;
        for (uint256 i; i < list.length; ++i) {
            address to = list[i].to;
            if (to == address(0) || to == address(this)) revert BadRecipient(to);
            if (list[i].share == 0) revert BadShare();
            for (uint256 j; j < i; ++j) if (list[j].to == to) revert BadRecipient(to);
            total += list[i].share;
        }
        if (total != WHOLE) revert SharesMustTotal100();

        // The list becomes the code of a new contract. The leading zero byte means it can never run
        bytes memory code = abi.encodePacked(hex"00", abi.encode(list));
        bytes memory creation = abi.encodePacked(hex"61", uint16(code.length), hex"80600a3d393df3", code);
        address at;
        assembly ("memory-safe") {
            at := create(0, add(creation, 32), mload(creation))
        }
        if (at == address(0)) revert BadRecipientCount();
        _state.list = at;
        emit RecipientsChanged(at);
    }

    function _setCoins(bool allCoins_, address[] memory coins, bool on) internal {
        _state.allCoins = allCoins_;
        for (uint256 i; i < coins.length; ++i) chosen[coins[i]] = on;
        emit CoinsChanged(allCoins_, coins, on);
    }
}
