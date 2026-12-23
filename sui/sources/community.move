/// Areas, leaders, and the social support members give.
///
/// A node is anything that can receive social support: an area itself, or a leader standing in
/// that area. Every node has a public list of projects, and passes everything it receives on to
/// that list. A node can never spend it.
///
/// Levels: 0 community, 1 city, 2 county, 3 state, 4 nation, 5 world
module effective_collective::community;

use effective_collective::flow::{Self, Flow, Share};
use effective_collective::projects::Projects;
use effective_collective::verify::Members;
use std::string::String;
use sui::clock::Clock;
use sui::coin::Coin;
use sui::event;
use sui::table::{Self, Table};

const LEVELS: u64 = 6;
const WORLD: u8 = 5;
const WORLD_ID: u32 = 1;
/// Verified members needed to open an area
const FOUNDERS: u64 = 4;
/// Highest where people live: community, city, county, state, nation, world
const DEFAULT_WEIGHTS: vector<u8> = vector[48, 36, 24, 18, 12, 6];

#[error]
const ENotVerified: vector<u8> = b"Only verified members can do this";
#[error]
const EAreaNotOpen: vector<u8> = b"This area is not open";
#[error]
const EAlreadyFounder: vector<u8> = b"You already founded this area";
#[error]
const EParentMustBeHigher: vector<u8> = b"The parent must be an area of a higher level";
#[error]
const ENotInsideEachOther: vector<u8> = b"These areas are not inside each other";
#[error]
const EMustWeigh144: vector<u8> = b"The weights must add up to 144";
#[error]
const ESixLevels: vector<u8> = b"Give one id per level, 0 to skip it, and six weights or none";
#[error]
const ENoList: vector<u8> = b"This node has no project list yet";
#[error]
const ENothingToRoute: vector<u8> = b"Nothing to route yet";

public struct Node has store {
    area: u32, // An area's own id, or the area a leader stands in
    parent: u32, // Areas only. Can skip levels, for places without a county for example
    level: u8,
    open: bool,
    founders: vector<address>, // Emptied once the area opens
    list: vector<Share>, // Projects, weights add up to 144
}

public struct Community<phantom P> has key {
    id: UID,
    count: u32,
    nodes: Table<u32, Node>,
    flow: Flow<P>,
}

public struct AreaProposed has copy, drop { id: u32, parent: u32, level: u8, owner: address, title: String }
public struct AreaOpened has copy, drop { id: u32 }
public struct LeaderAdded has copy, drop { id: u32, area: u32, leader: address }
public struct OwnerSet has copy, drop { id: u32, owner: address }
public struct ListSet has copy, drop { id: u32, list: vector<Share> }
public struct Routed has copy, drop { id: u32, sum: u64, pot: u64 }

/// `world_owner` keeps the world's project list
public(package) fun create<P>(mints: bool, world_owner: address, clock: &Clock, ctx: &mut TxContext) {
    let mut self = Community<P> { id: object::new(ctx), count: 0, nodes: table::new(ctx), flow: flow::new(mints, ctx) };
    self.add_node(world_owner, WORLD_ID, 0, WORLD, vector[], true, clock);
    event::emit(AreaProposed { id: WORLD_ID, parent: 0, level: WORLD, owner: world_owner, title: b"World".to_string() });
    event::emit(AreaOpened { id: WORLD_ID });
    transfer::share_object(self);
}

/// Proposes a community, city, county, state or nation. It opens when four verified members found it
public fun propose_area<P>(
    self: &mut Community<P>,
    members: &Members,
    level: u8,
    parent: u32,
    owner: address,
    title: String,
    clock: &Clock,
    ctx: &TxContext,
): u32 {
    assert!(members.is_verified(ctx.sender()), ENotVerified);
    self.assert_open(parent);
    let up = &self.nodes[parent];
    assert!(up.area == parent && level < up.level, EParentMustBeHigher);
    let area = self.count + 1;
    let id = self.add_node(owner, area, parent, level, vector[ctx.sender()], false, clock);
    event::emit(AreaProposed { id, parent, level, owner, title });
    id
}

/// Joins as a founder of a proposed area
public fun found_area<P>(self: &mut Community<P>, members: &Members, id: u32, ctx: &TxContext) {
    let founder = ctx.sender();
    assert!(members.is_verified(founder), ENotVerified);
    assert!(self.nodes.contains(id) && !self.nodes[id].open, EAreaNotOpen);
    let node = &mut self.nodes[id];
    assert!(!node.founders.contains(&founder), EAlreadyFounder);
    node.founders.push_back(founder);
    if (node.founders.length() == FOUNDERS) {
        node.open = true;
        node.founders = vector[];
        event::emit(AreaOpened { id });
    }
}

/// Stands as a leader in an area
public fun add_leader<P>(self: &mut Community<P>, members: &Members, area: u32, clock: &Clock, ctx: &TxContext): u32 {
    let leader = ctx.sender();
    assert!(members.is_verified(leader), ENotVerified);
    self.assert_open(area);
    assert!(self.nodes[area].area == area, EAreaNotOpen);
    let level = self.nodes[area].level;
    let id = self.add_node(leader, area, 0, level, vector[], true, clock);
    event::emit(LeaderAdded { id, area, leader });
    id
}

/// Hands a node over, for example to newly elected leaders
public fun set_owner<P>(self: &mut Community<P>, id: u32, owner: address, ctx: &TxContext) {
    self.flow.set_owner(id, owner, ctx);
    event::emit(OwnerSet { id, owner });
}

/// Publishes the projects a node funds, with weights that add up to 144.
/// Anyone can call `route` before a change, so earlier support follows the earlier list
public fun set_list<P>(self: &mut Community<P>, id: u32, ids: vector<u32>, weights: vector<u8>, ctx: &TxContext) {
    self.flow.assert_owner(id, ctx);
    let (list, total) = flow::shares(ids, weights);
    assert!(total == flow::square(), EMustWeigh144);
    self.nodes[id].list = list;
    event::emit(ListSet { id, list });
}

/// Sets where your social support goes.
/// `ids`: one node per level, community first and world last. 0 skips a level.
/// `weights`: one weight per level adding up to 144, or empty for the default 48, 36, 24, 18, 12, 6.
/// The weight of a skipped level goes up to the next level that is set, and in the end to the world
public fun support<P>(
    self: &mut Community<P>,
    members: &Members,
    ids: vector<u32>,
    mut weights: vector<u8>,
    clock: &Clock,
    ctx: &TxContext,
) {
    if (weights.is_empty()) weights = DEFAULT_WEIGHTS;
    assert!(ids.length() == LEVELS && weights.length() == LEVELS, ESixLevels);

    let mut list = vector[];
    let mut total = 0;
    let mut carry = 0; // Weight of skipped levels
    let mut place = 0; // Lowest area checked so far
    LEVELS.do!(|i| {
        let level = i as u8;
        total = total + (weights[i] as u64);
        carry = carry + (weights[i] as u64);
        let id = if (ids[i] == 0 && level == WORLD) WORLD_ID else ids[i];
        if (id != 0) {
            // Areas must contain each other, so nobody supports two cities at once
            self.assert_open(id);
            let area = self.nodes[id].area;
            assert!(self.nodes[id].level == level, ENotInsideEachOther);
            if (place == 0) place = area;
            while (place != area) {
                let at = &self.nodes[place];
                assert!(at.level < level, ENotInsideEachOther);
                place = at.parent;
            };
            if (carry > 0) flow::insert(&mut list, id, carry.min(255));
            carry = 0;
        }
    });
    assert!(total == flow::square(), EMustWeigh144);
    self.flow.support(members, list, clock, ctx);
}

/// Restarts your saved choices after a pause
public fun resume<P>(self: &mut Community<P>, members: &Members, clock: &Clock, ctx: &TxContext) {
    self.flow.resume(members, clock, ctx);
}

/// Pauses an inactive member's support. Anyone can call it
public fun sync<P>(self: &mut Community<P>, members: &Members, member: address, clock: &Clock) {
    self.flow.sync(members, member, clock);
}

/// Divides coins between all areas and leaders by weight
public fun fund<P>(self: &mut Community<P>, coin: Coin<P>) {
    self.flow.fund(coin.into_balance());
}

/// Passes everything a node received on to its projects. Anyone can call it.
/// Only whole multiples of 144 move and the rest waits, so nothing is lost to rounding
public fun route<P>(self: &mut Community<P>, projects: &mut Projects<P>, id: u32, clock: &Clock) {
    assert!(self.nodes.contains(id) && !self.nodes[id].list.is_empty(), ENoList);
    let (sum, pot) = self.flow.take(id, flow::square(), clock);
    assert!(sum > 0 || pot.value() > 0, ENothingToRoute);
    event::emit(Routed { id, sum, pot: pot.value() });
    projects.flow_mut().credit(&self.nodes[id].list, sum / flow::square(), pot);
}

public fun flow<P>(self: &Community<P>): &Flow<P> { &self.flow }
public fun list_of<P>(self: &Community<P>, id: u32): vector<Share> { self.nodes[id].list }

fun assert_open<P>(self: &Community<P>, id: u32) {
    assert!(self.nodes.contains(id) && self.nodes[id].open, EAreaNotOpen);
}

fun add_node<P>(
    self: &mut Community<P>,
    owner: address,
    area: u32,
    parent: u32,
    level: u8,
    founders: vector<address>,
    open: bool,
    clock: &Clock,
): u32 {
    self.count = self.count + 1;
    let id = self.count;
    self.nodes.add(id, Node { area, parent, level, open, founders, list: vector[] });
    self.flow.open(id, owner, clock);
    id
}
