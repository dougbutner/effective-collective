/// The Garden Fund buys, conserves and regenerates land.
/// It holds any coin. Money leaves only through a grant that enough stewards approve.
/// To receive daily support, hand a project over to this object's address.
module effective_collective::garden;

use effective_collective::verify::OperatorCap;
use std::string::String;
use std::type_name::{Self, TypeName};
use sui::balance::{Self, Balance};
use sui::coin::Coin;
use sui::dynamic_field as df;
use sui::event;
use sui::table::{Self, Table};
use sui::transfer::Receiving;

#[error]
const EOnlySteward: vector<u8> = b"Only stewards can do this";
#[error]
const EOnlyProposer: vector<u8> = b"Only the proposer can cancel a grant";
#[error]
const EBadThreshold: vector<u8> = b"A grant needs at least two approvals, and enough stewards to give them";
#[error]
const EDuplicateSteward: vector<u8> = b"Each steward can be listed once";
#[error]
const EAlreadyApproved: vector<u8> = b"You already approved this grant";
#[error]
const ENoSuchGrant: vector<u8> = b"No such grant";
#[error]
const EEmptyGrant: vector<u8> = b"A grant needs an amount";
#[error]
const EWrongCoin: vector<u8> = b"This grant is for another coin";

public struct Garden has key {
    id: UID,
    stewards: vector<address>,
    threshold: u64,
    count: u64,
    grants: Table<u64, Grant>,
}

public struct Grant has drop, store {
    to: address,
    amount: u64,
    coin: TypeName,
    approvals: vector<address>, // The first is the steward who proposed it
}

/// Where each coin's balance is kept
public struct Purse<phantom T>() has copy, drop, store;

public struct StewardsSet has copy, drop { stewards: vector<address>, threshold: u64 }
public struct GrantProposed has copy, drop { id: u64, steward: address, to: address, coin: TypeName, amount: u64, purpose: String }
public struct GrantApproved has copy, drop { id: u64, steward: address }
public struct GrantPaid has copy, drop { id: u64 }
public struct GrantCancelled has copy, drop { id: u64 }
/// The public land registry. The latest event for an id is its current state
public struct PlotSet has copy, drop { id: u64, title: String, uri: String, square_meters: u64 }

public(package) fun create(stewards: vector<address>, threshold: u64, ctx: &mut TxContext) {
    check_stewards(&stewards, threshold);
    transfer::share_object(Garden { id: object::new(ctx), stewards, threshold, count: 0, grants: table::new(ctx) });
}

/// Chooses who approves grants, and how many approvals one needs. At least two
public fun set_stewards(_: &OperatorCap, self: &mut Garden, stewards: vector<address>, threshold: u64) {
    check_stewards(&stewards, threshold);
    self.stewards = stewards;
    self.threshold = threshold;
    event::emit(StewardsSet { stewards, threshold });
}

public fun deposit<T>(self: &mut Garden, coin: Coin<T>) {
    if (!df::exists(&self.id, Purse<T>())) df::add(&mut self.id, Purse<T>(), balance::zero<T>());
    let purse: &mut Balance<T> = df::borrow_mut(&mut self.id, Purse<T>());
    purse.join(coin.into_balance());
}

/// Takes in a coin that was sent to the garden's address, such as project income. Anyone can call it
public fun receive<T>(self: &mut Garden, coin: Receiving<Coin<T>>) {
    let coin = transfer::public_receive(&mut self.id, coin);
    self.deposit(coin);
}

/// Proposes a payment in coin `T`, with your approval
public fun propose<T>(self: &mut Garden, to: address, amount: u64, purpose: String, ctx: &TxContext): u64 {
    let steward = ctx.sender();
    assert!(self.stewards.contains(&steward), EOnlySteward);
    assert!(amount > 0, EEmptyGrant);
    self.count = self.count + 1;
    let id = self.count;
    let coin = type_name::with_defining_ids<T>();
    self.grants.add(id, Grant { to, amount, coin, approvals: vector[steward] });
    event::emit(GrantProposed { id, steward, to, coin, amount, purpose });
    id
}

/// Approves a grant, and pays it when it has enough approvals.
/// Approvals from stewards who have since left don't count
public fun approve<T>(self: &mut Garden, id: u64, ctx: &mut TxContext) {
    let steward = ctx.sender();
    assert!(self.stewards.contains(&steward), EOnlySteward);
    assert!(self.grants.contains(id), ENoSuchGrant);
    let grant = &mut self.grants[id];
    assert!(grant.coin == type_name::with_defining_ids<T>(), EWrongCoin);
    assert!(!grant.approvals.contains(&steward), EAlreadyApproved);
    grant.approvals.push_back(steward);
    event::emit(GrantApproved { id, steward });
    if (grant.approvals.count!(|a| self.stewards.contains(a)) < self.threshold) return;

    let Grant { to, amount, .. } = self.grants.remove(id);
    let purse: &mut Balance<T> = df::borrow_mut(&mut self.id, Purse<T>());
    transfer::public_transfer(purse.split(amount).into_coin(ctx), to);
    event::emit(GrantPaid { id });
}

/// Withdraws a grant you proposed
public fun cancel(self: &mut Garden, id: u64, ctx: &TxContext) {
    assert!(self.grants.contains(id), ENoSuchGrant);
    assert!(self.grants[id].approvals[0] == ctx.sender(), EOnlyProposer);
    self.remove(id);
}

/// Withdraws any grant
public fun cancel_as_operator(_: &OperatorCap, self: &mut Garden, id: u64) {
    assert!(self.grants.contains(id), ENoSuchGrant);
    self.remove(id);
}

/// Adds or updates a plot of land in the public registry
public fun set_plot(_: &OperatorCap, id: u64, title: String, uri: String, square_meters: u64) {
    event::emit(PlotSet { id, title, uri, square_meters });
}

fun remove(self: &mut Garden, id: u64) {
    self.grants.remove(id);
    event::emit(GrantCancelled { id });
}

fun check_stewards(stewards: &vector<address>, threshold: u64) {
    let count = stewards.length();
    assert!(threshold >= 2 && threshold <= count, EBadThreshold);
    count.do!(|i| {
        let (_, first) = stewards.index_of(&stewards[i]);
        assert!(first == i, EDuplicateSteward);
    });
}
