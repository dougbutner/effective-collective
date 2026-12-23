/// Claimable flow funding.
///
/// Support is stored as a weight on the recipient, never as a stream of transfers. Each
/// recipient works out what it is owed when it collects, so the cost is the same for one
/// supporter or one million, and nothing runs daily.
///
/// A weight pays out in two ways:
///   1. Minting: 1 weight = 1 new ∑ per day (when `mints` is true)
///   2. Pot: any deposited coin of type `P` is divided by weight
module effective_collective::flow;

use effective_collective::verify::{Self, Members};
use sui::balance::{Self, Balance};
use sui::clock::Clock;
use sui::table::{Self, Table};

/// Total weight of a full list
const SQUARE: u64 = 144;
/// Fixed-point bits of the pot index
const INDEX_SHIFT: u8 = 32;

#[error]
const EClaimFirst: vector<u8> = b"Claim your SUM first, support follows active members";
#[error]
const ENotAscending: vector<u8> = b"List ids must be ascending, without repeats";
#[error]
const EEmptyWeight: vector<u8> = b"Every line needs a weight";
#[error]
const ELengths: vector<u8> = b"Give one weight for each id";
#[error]
const ENothingToResume: vector<u8> = b"There is no paused support to resume";
#[error]
const EAlreadyPaused: vector<u8> = b"Support is already paused";
#[error]
const EAlreadyInSync: vector<u8> = b"Already in sync";
#[error]
const EClosed: vector<u8> = b"A recipient on this list is closed";
#[error]
const ENoSuchRecipient: vector<u8> = b"No such recipient";
#[error]
const ENothingHasSupport: vector<u8> = b"Nothing has support yet, so the pot can't be divided";
#[error]
const ENotOwner: vector<u8> = b"Only the owner can do this";

/// One line of a support list
public struct Share has copy, drop, store { id: u32, weight: u8 }

/// What a recipient has been given and has not collected
public struct Stream has store {
    owner: address,
    open: bool, // Closed streams stop earning
    day: u32, // Last day ∑ was settled
    weight: u64, // Sum of all supporters' weights
    owed: u64, // Uncollected ∑
    debt: u64, // ∑ collected for inactive days, repaid by later flow. One of owed and debt is always 0
    pot: u64, // Uncollected pot coins
    paid: u128, // Pot index already settled
}

public struct Supporter has store {
    live: bool, // Counted in the recipients' weights
    missed: u32, // Inactive days already accounted for
    shares: vector<Share>,
}

public struct Flow<phantom P> has store {
    mints: bool,
    total: u64, // Weight of all open streams
    index: u128, // Pot coins per unit of weight, all time, fixed-point
    pot: Balance<P>,
    streams: Table<u32, Stream>,
    supporters: Table<address, Supporter>,
}

public(package) fun new<P>(mints: bool, ctx: &mut TxContext): Flow<P> {
    Flow { mints, total: 0, index: 0, pot: balance::zero(), streams: table::new(ctx), supporters: table::new(ctx) }
}

public fun square(): u64 { SQUARE }
public fun id(share: &Share): u32 { share.id }
public fun weight(share: &Share): u8 { share.weight }
public fun owner<P>(self: &Flow<P>, id: u32): address { self.streams[id].owner }
public fun weight_of<P>(self: &Flow<P>, id: u32): u64 { self.streams[id].weight }

/// What a recipient could collect or pass on right now: ∑ owed, ∑ of debt, and pot coins
public fun owed<P>(self: &Flow<P>, id: u32, clock: &Clock): (u64, u64, u64) {
    let s = &self.streams[id];
    if (!s.open) return (s.owed, s.debt, s.pot);
    let earned = if (self.mints) s.weight * ((verify::today(clock) - s.day) as u64) else 0;
    let gained = s.owed + earned;
    (
        if (gained > s.debt) gained - s.debt else 0,
        if (s.debt > gained) s.debt - gained else 0,
        s.pot + pot_share(self.index, s.paid, s.weight),
    )
}

/// Builds a list, checks its order and weights, and returns it with its total weight
public(package) fun shares(ids: vector<u32>, weights: vector<u8>): (vector<Share>, u64) {
    assert!(ids.length() == weights.length(), ELengths);
    let mut last = 0;
    let mut total = 0;
    let list = ids.zip_map!(weights, |id, weight| {
        assert!(id > last, ENotAscending);
        assert!(weight > 0, EEmptyWeight);
        last = id;
        total = total + (weight as u64);
        Share { id, weight }
    });
    (list, total)
}

/// Adds a share where it belongs in a sorted list
public(package) fun insert(list: &mut vector<Share>, id: u32, weight: u64) {
    let mut i = list.length();
    while (i > 0 && list[i - 1].id > id) i = i - 1;
    list.insert(Share { id, weight: weight as u8 }, i);
}

public(package) fun open<P>(self: &mut Flow<P>, id: u32, owner: address, clock: &Clock) {
    self.streams.add(id, Stream {
        owner,
        open: true,
        day: verify::today(clock),
        weight: 0,
        owed: 0,
        debt: 0,
        pot: 0,
        paid: self.index,
    });
}

public(package) fun set_owner<P>(self: &mut Flow<P>, id: u32, owner: address, ctx: &TxContext) {
    self.assert_owner(id, ctx);
    self.streams[id].owner = owner;
}

public(package) fun assert_owner<P>(self: &Flow<P>, id: u32, ctx: &TxContext) {
    assert!(self.streams.contains(id), ENoSuchRecipient);
    assert!(self.streams[id].owner == ctx.sender(), ENotOwner);
}

/// Stops earning for good. What was already earned can still be collected
public(package) fun close<P>(self: &mut Flow<P>, id: u32, clock: &Clock, ctx: &TxContext) {
    self.assert_owner(id, ctx);
    let s = &mut self.streams[id];
    assert!(s.open, EClosed);
    s.settle(self.mints, self.index, verify::today(clock));
    s.open = false;
    self.total = self.total - s.weight;
}

/// Divides a deposit between all open streams
public(package) fun fund<P>(self: &mut Flow<P>, deposit: Balance<P>) {
    assert!(self.total > 0, ENothingHasSupport);
    self.index = self.index + ((deposit.value() as u128) << INDEX_SHIFT) / (self.total as u128);
    self.pot.join(deposit);
}

/// Replaces a member's list
public(package) fun support<P>(self: &mut Flow<P>, members: &Members, next: vector<Share>, clock: &Clock, ctx: &TxContext) {
    let member = ctx.sender();
    let (active, total) = members.activity(member, clock);
    assert!(active, EClaimFirst);
    if (!self.supporters.contains(member)) {
        self.supporters.add(member, Supporter { live: false, missed: 0, shares: vector[] });
    };
    let s = &mut self.supporters[member];
    let before = if (s.live) s.shares else vector[];
    let missed = if (s.live) total - s.missed else 0;
    s.live = true;
    s.missed = total;
    s.shares = next;
    self.retarget(before, next, missed, verify::today(clock));
}

/// Restarts a member's saved list after a pause
public(package) fun resume<P>(self: &mut Flow<P>, members: &Members, clock: &Clock, ctx: &TxContext) {
    let member = ctx.sender();
    assert!(self.supporters.contains(member) && !self.supporters[member].live, ENothingToResume);
    let saved = self.supporters[member].shares;
    self.support(members, saved, clock, ctx);
}

/// Takes back what flowed while a member was inactive, and pauses them if they still are.
/// Anyone can call this. Being late loses nothing, the exact days are deducted
public(package) fun sync<P>(self: &mut Flow<P>, members: &Members, member: address, clock: &Clock) {
    assert!(self.supporters.contains(member) && self.supporters[member].live, EAlreadyPaused);
    let (active, total) = members.activity(member, clock);
    let s = &mut self.supporters[member];
    let missed = total - s.missed;
    assert!(!active || missed > 0, EAlreadyInSync);
    s.live = active;
    s.missed = total;
    let list = s.shares;
    self.retarget(list, if (active) list else vector[], missed, verify::today(clock));
}

/// Takes everything a recipient is owed, in whole multiples of `unit`. The rest waits
public(package) fun take<P>(self: &mut Flow<P>, id: u32, unit: u64, clock: &Clock): (u64, Balance<P>) {
    assert!(self.streams.contains(id), ENoSuchRecipient);
    let s = &mut self.streams[id];
    s.settle(self.mints, self.index, verify::today(clock));
    let sum = s.owed - s.owed % unit;
    let pot = s.pot - s.pot % unit;
    s.owed = s.owed - sum;
    s.pot = s.pot - pot;
    (sum, self.pot.split(pot))
}

/// Records funds passed on by an area or leader, by weight
public(package) fun credit<P>(self: &mut Flow<P>, list: &vector<Share>, sum_unit: u64, pot: Balance<P>) {
    let pot_unit = pot.value() / SQUARE;
    list.do_ref!(|share| {
        assert!(self.streams.contains(share.id), ENoSuchRecipient);
        let s = &mut self.streams[share.id];
        assert!(s.open, EClosed);
        s.earn(sum_unit * (share.weight as u64));
        s.pot = s.pot + pot_unit * (share.weight as u64);
    });
    self.pot.join(pot);
}

/// Moves a supporter from one list to another. Both are sorted, so one pass finds the
/// differences and unchanged lines cost nothing.
/// `missed`: days the supporter was inactive while still counted, taken back from each recipient
fun retarget<P>(self: &mut Flow<P>, before: vector<Share>, next: vector<Share>, missed: u32, day: u32) {
    let (mut b, mut n) = (0, 0);
    while (b < before.length() || n < next.length()) {
        let use_b = b < before.length() && (n == next.length() || before[b].id <= next[n].id);
        let use_n = n < next.length() && (b == before.length() || next[n].id <= before[b].id);
        let id = if (use_b) before[b].id else next[n].id;
        let weight_b = if (use_b) before[b].weight as u64 else 0;
        let weight_n = if (use_n) next[n].weight as u64 else 0;
        if (use_b) b = b + 1;
        if (use_n) n = n + 1;
        if (weight_b == weight_n && missed == 0) continue;

        assert!(self.streams.contains(id), ENoSuchRecipient);
        let s = &mut self.streams[id];
        assert!(s.open || weight_n <= weight_b, EClosed);
        if (s.open) {
            s.settle(self.mints, self.index, day);
            if (self.mints) s.deduct(missed as u64 * weight_b);
            self.total = self.total + weight_n - weight_b;
        };
        s.weight = s.weight + weight_n - weight_b;
    }
}

/// Brings a stream up to date
fun settle(s: &mut Stream, mints: bool, index: u128, day: u32) {
    if (!s.open) return;
    let earned = s.weight * ((day - s.day) as u64);
    if (mints) s.earn(earned);
    s.pot = s.pot + pot_share(index, s.paid, s.weight);
    s.day = day;
    s.paid = index;
}

fun earn(s: &mut Stream, amount: u64) {
    let repaid = amount.min(s.debt);
    s.debt = s.debt - repaid;
    s.owed = s.owed + amount - repaid;
}

fun deduct(s: &mut Stream, amount: u64) {
    let covered = amount.min(s.owed);
    s.owed = s.owed - covered;
    s.debt = s.debt + amount - covered;
}

/// Wide enough that neither the index nor the product can overflow
fun pot_share(index: u128, paid: u128, weight: u64): u64 {
    ((((index - paid) as u256) * (weight as u256)) >> INDEX_SHIFT) as u64
}
