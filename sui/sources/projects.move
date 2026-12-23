/// Project registry, and the elective support members give.
/// Projects collect everything they are owed, from any number of supporters, in one transaction.
module effective_collective::projects;

use effective_collective::flow::{Self, Flow};
use effective_collective::sum::Treasury;
use effective_collective::verify::Members;
use std::string::String;
use sui::clock::Clock;
use sui::coin::Coin;
use sui::event;

#[error]
const ETooHeavy: vector<u8> = b"A list can't weigh more than 144";
#[error]
const ENothingToCollect: vector<u8> = b"Nothing to collect yet";

public struct Projects<phantom P> has key {
    id: UID,
    count: u32,
    flow: Flow<P>,
}

/// Title and link are only kept in events, which cost far less than storage.
/// `uri` links to the proposal, for example ipfs://
public struct ProjectSet has copy, drop { id: u32, owner: address, title: String, uri: String }
public struct ProjectClosed has copy, drop { id: u32 }
public struct Collected has copy, drop { id: u32, sum: u64, pot: u64 }

public(package) fun create<P>(mints: bool, ctx: &mut TxContext) {
    transfer::share_object(Projects<P> { id: object::new(ctx), count: 0, flow: flow::new(mints, ctx) });
}

public fun add_project<P>(self: &mut Projects<P>, title: String, uri: String, clock: &Clock, ctx: &TxContext): u32 {
    self.count = self.count + 1;
    let id = self.count;
    self.flow.open(id, ctx.sender(), clock);
    event::emit(ProjectSet { id, owner: ctx.sender(), title, uri });
    id
}

/// Updates the title or link, or hands the project to a new owner
public fun set_project<P>(self: &mut Projects<P>, id: u32, owner: address, title: String, uri: String, ctx: &TxContext) {
    self.flow.set_owner(id, owner, ctx);
    event::emit(ProjectSet { id, owner, title, uri });
}

/// Stops earning for good. What was already earned can still be collected
public fun close_project<P>(self: &mut Projects<P>, id: u32, clock: &Clock, ctx: &TxContext) {
    self.flow.close(id, clock, ctx);
    event::emit(ProjectClosed { id });
}

/// Sets your elective list: up to 144 weight in total, each unit worth 1 ∑ per day.
/// Ids are sorted, without repeats. Empty lists withdraw all support
public fun support<P>(
    self: &mut Projects<P>,
    members: &Members,
    ids: vector<u32>,
    weights: vector<u8>,
    clock: &Clock,
    ctx: &TxContext,
) {
    let (list, total) = flow::shares(ids, weights);
    assert!(total <= flow::square(), ETooHeavy);
    self.flow.support(members, list, clock, ctx);
}

/// Restarts your saved list after a pause
public fun resume<P>(self: &mut Projects<P>, members: &Members, clock: &Clock, ctx: &TxContext) {
    self.flow.resume(members, clock, ctx);
}

/// Pauses an inactive member's support. Anyone can call it
public fun sync<P>(self: &mut Projects<P>, members: &Members, member: address, clock: &Clock) {
    self.flow.sync(members, member, clock);
}

/// Divides coins between all projects by weight
public fun fund<P>(self: &mut Projects<P>, coin: Coin<P>) {
    self.flow.fund(coin.into_balance());
}

/// Pays a project's owner everything it is owed, elective and social. Anyone can call it
#[allow(lint(self_transfer))]
public fun collect<P>(self: &mut Projects<P>, treasury: &mut Treasury, id: u32, clock: &Clock, ctx: &mut TxContext) {
    let (sum, pot) = self.flow.take(id, 1, clock);
    let owner = self.flow.owner(id);
    assert!(sum > 0 || pot.value() > 0, ENothingToCollect);
    event::emit(Collected { id, sum, pot: pot.value() });
    if (sum > 0) transfer::public_transfer(treasury.mint(sum, ctx), owner);
    if (pot.value() > 0) transfer::public_transfer(pot.into_coin(ctx), owner)
    else pot.destroy_zero();
}

public fun flow<P>(self: &Projects<P>): &Flow<P> { &self.flow }

public(package) fun flow_mut<P>(self: &mut Projects<P>): &mut Flow<P> { &mut self.flow }
