#[test_only, allow(deprecated_usage, untyped_literal)]
module effective_collective::collective_tests;

use effective_collective::community::{Self, Community};
use effective_collective::flow;
use effective_collective::garden::{Self, Garden};
use effective_collective::projects::{Self, Projects};
use effective_collective::setup;
use effective_collective::sum::{Self, SUM, Treasury};
use effective_collective::verify::{Self, Members, OperatorCap};
use std::unit_test::{assert_eq, destroy};
use sui::clock::{Self, Clock};
use sui::coin::{Self, Coin};
use sui::test_scenario::{Self as ts, Scenario};

/// The coin divided by weight
public struct USD has drop {}

const OPERATOR: address = @0xA0;
const CHIEF: address = @0xC0;
const EVE: address = @0xE0;
const DAY_MS: u64 = 86_400_000;

fun member(i: u64): address { vector[@0x1, @0x2, @0x3, @0x4][i] }
fun owner(i: u64): address { vector[@0x11, @0x12, @0x13][i] }

/// Everything a test needs, taken out of shared storage once
public struct World {
    scenario: Scenario,
    clock: Clock,
    cap: OperatorCap,
    members: Members,
    treasury: Treasury,
    projects: Projects<USD>,
    community: Community<USD>,
    garden: Garden,
}

fun begin(mints: bool): World {
    let mut scenario = ts::begin(OPERATOR);
    verify::init_for_testing(scenario.ctx());
    sum::init_for_testing(scenario.ctx());
    let mut clock = clock::create_for_testing(scenario.ctx());
    clock.set_for_testing(20_000 * DAY_MS + 3_600_000);

    scenario.next_tx(OPERATOR);
    let cap = scenario.take_from_sender<OperatorCap>();
    let mut members = scenario.take_shared<Members>();
    let mut treasury = scenario.take_shared<Treasury>();
    let founders = vector::tabulate!(4, |i| member(i));
    cap.seed(&mut members, founders);
    setup::start<USD>(&cap, &mut treasury, mints, CHIEF, founders, 2, &clock, scenario.ctx());

    scenario.next_tx(OPERATOR);
    let projects = scenario.take_shared<Projects<USD>>();
    let community = scenario.take_shared<Community<USD>>();
    let garden = scenario.take_shared<Garden>();
    let mut world = World { scenario, clock, cap, members, treasury, projects, community, garden };
    let w = &mut world;
    3u64.do!(|i| {
        w.as_user(owner(i));
        w.projects.add_project(b"Project".to_string(), b"ipfs://x".to_string(), &w.clock, w.scenario.ctx());
    });
    world
}

fun end(w: World) { destroy(w) }

fun as_user(w: &mut World, user: address) { w.scenario.next_tx(user); }
fun skip(w: &mut World, days: u64) { w.clock.increment_for_testing(days * DAY_MS); }

/// Claims, and returns the amount
fun claim(w: &mut World, user: address): u64 {
    w.as_user(user);
    let coin = w.treasury.claim(&mut w.members, &w.clock, w.scenario.ctx());
    coin.burn_for_testing()
}

fun support(w: &mut World, user: address, ids: vector<u32>, weights: vector<u8>) {
    w.as_user(user);
    w.projects.support(&w.members, ids, weights, &w.clock, w.scenario.ctx());
}

fun choose(w: &mut World, ids: vector<u32>, weights: vector<u8>) {
    w.as_user(member(0));
    w.community.support(&w.members, ids, weights, &w.clock, w.scenario.ctx());
}

/// Collects, and returns what the owner received
fun collect<T>(w: &mut World, id: u32): u64 {
    w.as_user(EVE); // Anyone can, and the owner is paid
    w.projects.collect(&mut w.treasury, id, &w.clock, w.scenario.ctx());
    let owner = w.projects.flow().owner(id);
    w.received<T>(owner)
}

fun received<T>(w: &mut World, user: address): u64 {
    w.as_user(user);
    if (!w.scenario.has_most_recent_for_sender<Coin<T>>()) return 0;
    w.scenario.take_from_sender<Coin<T>>().burn_for_testing()
}

fun usd(w: &mut World, amount: u64): Coin<USD> { coin::mint_for_testing(amount, w.scenario.ctx()) }

// === Claims and members ===

#[test]
fun claim_pays_144_a_day_up_to_30_days() {
    let mut world = begin(true);
    let w = &mut world;
    assert_eq!(w.claim(member(0)), 144);
    w.skip(1);
    assert_eq!(w.claim(member(0)), 144);
    w.skip(5);
    assert_eq!(w.claim(member(0)), 5 * 144);
    w.skip(45);
    assert_eq!(w.claim(member(0)), 30 * 144);
    world.end();
}

#[test, expected_failure(abort_code = verify::EAlreadyClaimed)]
fun claim_only_once_a_day() {
    let mut world = begin(true);
    let w = &mut world;
    w.claim(member(0));
    w.claim(member(0));
    abort
}

#[test, expected_failure(abort_code = verify::ENotVerified)]
fun strangers_cannot_claim() {
    let mut world = begin(true);
    let w = &mut world;
    w.claim(EVE);
    abort
}

fun vouch(w: &mut World, i: u64, candidate: address) {
    w.as_user(member(i));
    w.members.vouch(candidate, &w.clock, w.scenario.ctx());
}

#[test]
fun three_vouches_verify_and_revoking_gives_strikes() {
    let mut world = begin(true);
    let w = &mut world;
    w.as_user(EVE);
    w.members.join(true, w.scenario.ctx());
    w.vouch(0, EVE);
    w.vouch(1, EVE);
    assert!(!w.members.is_verified(EVE));
    w.vouch(2, EVE);
    assert!(w.members.is_verified(EVE));
    w.cap.revoke(&mut w.members, EVE);
    assert!(!w.members.is_verified(EVE));
    assert_eq!(w.members.strikes(member(0)), 1);
    assert_eq!(w.members.strikes(member(3)), 0);
    world.end();
}

#[test, expected_failure(abort_code = verify::EAlreadyVouched)]
fun nobody_vouches_twice_for_one_person() {
    let mut world = begin(true);
    let w = &mut world;
    w.as_user(EVE);
    w.members.join(true, w.scenario.ctx());
    w.vouch(0, EVE);
    w.skip(1);
    w.vouch(0, EVE);
    abort
}

#[test, expected_failure(abort_code = verify::EOneVouchPerDay)]
fun one_vouch_per_day() {
    let mut world = begin(true);
    let w = &mut world;
    vector[EVE, CHIEF].do!(|user| {
        w.as_user(user);
        w.members.join(true, w.scenario.ctx());
        w.vouch(0, user);
    });
    abort
}

#[test, expected_failure(abort_code = sum::EAlreadyStarted)]
fun a_treasury_serves_one_registry() {
    let mut world = begin(true);
    let w = &mut world;
    w.as_user(OPERATOR);
    setup::start<SUM>(&w.cap, &mut w.treasury, true, CHIEF, vector[@0x1, @0x2], 2, &w.clock, w.scenario.ctx());
    abort
}

// === Projects ===

#[test]
fun collect_pays_everyones_support_at_once() {
    let mut world = begin(true);
    let w = &mut world;
    4u64.do!(|i| {
        w.claim(member(i));
        w.support(member(i), vector[1, 2], vector[100, 44]);
    });
    w.skip(10);
    assert_eq!(w.collect<SUM>(1), 4000);
    w.support(member(0), vector[], vector[]);
    w.skip(1);
    assert_eq!(w.collect<SUM>(1), 300);
    world.end();
}

#[test, expected_failure(abort_code = projects::ENothingToCollect)]
fun collecting_twice_pays_once() {
    let mut world = begin(true);
    let w = &mut world;
    w.claim(member(0));
    w.support(member(0), vector[1], vector[1]);
    w.skip(1);
    w.collect<SUM>(1);
    w.collect<SUM>(1);
    abort
}

#[test, expected_failure(abort_code = flow::EClaimFirst)]
fun support_needs_a_claim() {
    let mut world = begin(true);
    let w = &mut world;
    w.support(member(0), vector[1], vector[1]);
    abort
}

#[test, expected_failure(abort_code = projects::ETooHeavy)]
fun a_list_weighs_at_most_144() {
    let mut world = begin(true);
    let w = &mut world;
    w.claim(member(0));
    w.support(member(0), vector[1, 2], vector[100, 45]);
    abort
}

#[test, expected_failure(abort_code = flow::ENotAscending)]
fun a_list_has_no_repeats() {
    let mut world = begin(true);
    let w = &mut world;
    w.claim(member(0));
    w.support(member(0), vector[1, 1], vector[1, 1]);
    abort
}

#[test, expected_failure(abort_code = flow::ENotOwner)]
fun only_owners_close_projects() {
    let mut world = begin(true);
    let w = &mut world;
    w.as_user(EVE);
    w.projects.close_project(1, &w.clock, w.scenario.ctx());
    abort
}

#[test]
fun late_sync_takes_back_exactly_the_inactive_days() {
    let mut world = begin(true);
    let w = &mut world;
    let ana = member(0);
    w.claim(ana);
    w.support(ana, vector[1], vector[10]);
    w.skip(40); // Active for 30 of them
    assert_eq!(w.collect<SUM>(1), 400);
    w.projects.sync(&w.members, ana, &w.clock);
    let (owed, debt, _) = w.projects.flow().owed(1, &w.clock);
    assert_eq!(owed, 0);
    assert_eq!(debt, 100);
    assert_eq!(w.projects.flow().weight_of(1), 0);
    w.claim(ana);
    w.as_user(ana);
    w.projects.resume(&w.members, &w.clock, w.scenario.ctx());
    w.skip(15);
    assert_eq!(w.collect<SUM>(1), 50);
    world.end();
}

#[test, expected_failure(abort_code = flow::EAlreadyInSync)]
fun active_members_cannot_be_paused() {
    let mut world = begin(true);
    let w = &mut world;
    w.claim(member(0));
    w.support(member(0), vector[1], vector[10]);
    w.skip(30);
    w.projects.sync(&w.members, member(0), &w.clock);
    abort
}

#[test]
fun a_closed_project_keeps_what_it_earned() {
    let mut world = begin(true);
    let w = &mut world;
    w.claim(member(0));
    w.support(member(0), vector[1], vector[144]);
    w.skip(2);
    w.as_user(owner(0));
    w.projects.close_project(1, &w.clock, w.scenario.ctx());
    w.skip(2);
    w.support(member(0), vector[], vector[]);
    assert_eq!(w.collect<SUM>(1), 288);
    world.end();
}

// === Community ===

fun area(w: &mut World, level: u8, parent: u32) {
    w.as_user(member(0));
    let id = w.community.propose_area(&w.members, level, parent, CHIEF, b"Area".to_string(), &w.clock, w.scenario.ctx());
    vector[1, 2, 3].do!(|i| {
        w.as_user(member(i));
        w.community.found_area(&w.members, id, w.scenario.ctx());
    });
}

/// Ids: 1 world, 2 nation, 3 state, 4 county, 5 city, 6 community, 7 another city
fun begin_with_areas(): World {
    let mut world = begin(true);
    let w = &mut world;
    w.area(4, 1);
    w.area(3, 2);
    w.area(2, 3);
    w.area(1, 4);
    w.area(0, 5);
    w.area(1, 3);
    w.claim(member(0));
    world
}

fun weights(w: &World): vector<u64> {
    vector::tabulate!(7, |i| w.community.flow().weight_of((i + 1) as u32))
}

#[test]
fun skipped_levels_move_up() {
    let mut world = begin_with_areas();
    let w = &mut world;
    w.choose(vector[6, 5, 4, 3, 2, 1], vector[]);
    assert_eq!(w.weights(), vector[6, 12, 18, 24, 36, 48, 0]);
    w.choose(vector[0, 0, 0, 0, 0, 0], vector[]); // Nothing set: all to the world
    assert_eq!(w.weights(), vector[144, 0, 0, 0, 0, 0, 0]);
    w.choose(vector[0, 0, 4, 3, 2, 1], vector[]); // No community or city: the county gets their share
    assert_eq!(w.weights(), vector[6, 12, 18, 108, 0, 0, 0]);
    w.choose(vector[6, 5, 0, 3, 2, 0], vector[]); // County skipped: the state gets its share
    assert_eq!(w.weights(), vector[6, 12, 42, 0, 36, 48, 0]);
    w.choose(vector[0, 7, 0, 3, 0, 0], vector[]); // A city outside any county, no nation
    assert_eq!(w.weights(), vector[18, 0, 42, 0, 0, 0, 84]);
    w.choose(vector[6, 5, 4, 3, 2, 1], vector[144, 0, 0, 0, 0, 0]); // Own weights
    assert_eq!(w.weights(), vector[0, 0, 0, 0, 0, 144, 0]);
    world.end();
}

#[test, expected_failure(abort_code = community::ENotInsideEachOther)]
fun nobody_supports_two_cities() {
    let mut world = begin_with_areas();
    let w = &mut world;
    w.choose(vector[6, 7, 0, 0, 0, 0], vector[]);
    abort
}

#[test, expected_failure(abort_code = community::ENotInsideEachOther)]
fun a_city_is_not_a_community() {
    let mut world = begin_with_areas();
    let w = &mut world;
    w.choose(vector[5, 0, 0, 0, 0, 0], vector[]);
    abort
}

#[test, expected_failure(abort_code = community::EMustWeigh144)]
fun own_weights_add_up_to_144() {
    let mut world = begin_with_areas();
    let w = &mut world;
    w.choose(vector[6, 5, 4, 3, 2, 1], vector[255, 145, 0, 0, 0, 0]);
    abort
}

#[test, expected_failure(abort_code = community::EAreaNotOpen)]
fun an_area_needs_four_founders() {
    let mut world = begin(true);
    let w = &mut world;
    w.claim(member(0));
    w.community.propose_area(&w.members, 4, 1, CHIEF, b"Nation".to_string(), &w.clock, w.scenario.ctx());
    w.choose(vector[0, 0, 0, 0, 2, 0], vector[]);
    abort
}

#[test, expected_failure(abort_code = community::EParentMustBeHigher)]
fun a_nation_is_not_inside_a_state() {
    let mut world = begin_with_areas();
    let w = &mut world;
    w.area(4, 3);
    abort
}

#[test]
fun leaders_pass_support_on() {
    let mut world = begin_with_areas();
    let w = &mut world;
    w.as_user(member(1));
    let id = w.community.add_leader(&w.members, 6, &w.clock, w.scenario.ctx());
    w.community.set_list(id, vector[1, 2], vector[100, 44], w.scenario.ctx());
    w.choose(vector[id, 5, 4, 3, 2, 1], vector[]);
    w.skip(7); // 336 owed: two whole multiples of 144 move, 48 waits
    w.community.route(&mut w.projects, id, &w.clock);
    let (left, _, _) = w.community.flow().owed(id, &w.clock);
    assert_eq!(left, 48);
    assert_eq!(w.collect<SUM>(1), 200);
    assert_eq!(w.collect<SUM>(2), 88);
    world.end();
}

// === Pot ===

fun pot(mints: bool) {
    let mut world = begin(mints);
    let w = &mut world;
    w.claim(member(0));
    w.claim(member(1));
    w.support(member(0), vector[1], vector[144]);
    w.support(member(1), vector[1, 2], vector[72, 72]);

    w.choose(vector[0, 0, 0, 0, 0, 0], vector[]);
    w.as_user(CHIEF);
    w.community.set_list(1, vector[1, 2], vector[96, 48], w.scenario.ctx());
    let coin = w.usd(1440);
    w.community.fund(coin);
    w.community.route(&mut w.projects, 1, &w.clock);
    assert_eq!(w.collect<USD>(1), 960);
    assert_eq!(w.collect<USD>(2), 480);

    let coin = w.usd(1_000_000);
    w.projects.fund(coin);
    w.skip(1);
    w.support(member(0), vector[], vector[]);
    let coin = w.usd(1_000_000);
    w.projects.fund(coin);
    // Rounds down by at most one unit per deposit, and never pays out more than came in
    let first = w.collect<USD>(1);
    let second = w.collect<USD>(2);
    assert!(first <= 1_250_000 && first >= 1_249_998);
    assert!(second <= 750_000 && second >= 749_998);
    assert_eq!(w.received<SUM>(owner(0)), if (mints) 216 else 0);
    world.end();
}

#[test]
fun pot_is_divided_by_weight() { pot(true) }

#[test]
fun pot_works_without_minting() { pot(false) }

#[test, expected_failure(abort_code = flow::ENothingHasSupport)]
fun a_pot_needs_support() {
    let mut world = begin(true);
    let w = &mut world;
    let coin = w.usd(1);
    w.projects.fund(coin);
    abort
}

// === Garden ===

#[test]
fun grants_need_enough_current_stewards() {
    let mut world = begin(true);
    let w = &mut world;
    let coin = w.usd(100);
    w.garden.deposit(coin);
    w.as_user(member(0));
    let id = w.garden.propose<USD>(EVE, 60, b"Trees".to_string(), w.scenario.ctx());
    garden::set_stewards(&w.cap, &mut w.garden, vector[member(1), member(2)], 2);
    w.as_user(member(1));
    w.garden.approve<USD>(id, w.scenario.ctx()); // The proposer left, so this is only the first
    assert_eq!(w.received<USD>(EVE), 0);
    w.as_user(member(2));
    w.garden.approve<USD>(id, w.scenario.ctx());
    assert_eq!(w.received<USD>(EVE), 60);
    world.end();
}

#[test]
fun the_garden_can_own_a_project() {
    let mut world = begin(true);
    let w = &mut world;
    let garden = object::id(&w.garden).to_address();
    w.as_user(owner(0));
    w.projects.set_project(1, garden, b"Garden".to_string(), b"".to_string(), w.scenario.ctx());
    w.claim(member(0));
    w.support(member(0), vector[1], vector[144]);
    w.skip(1);
    w.projects.collect(&mut w.treasury, 1, &w.clock, w.scenario.ctx());
    w.as_user(EVE);
    let sent = ts::most_recent_receiving_ticket<Coin<SUM>>(&object::id(&w.garden));
    w.garden.receive(sent);
    w.as_user(member(0));
    let id = w.garden.propose<SUM>(EVE, 144, b"Land".to_string(), w.scenario.ctx());
    w.as_user(member(1));
    w.garden.approve<SUM>(id, w.scenario.ctx());
    assert_eq!(w.received<SUM>(EVE), 144);
    world.end();
}

#[test, expected_failure(abort_code = garden::EWrongCoin)]
fun a_grant_pays_only_its_own_coin() {
    let mut world = begin(true);
    let w = &mut world;
    w.as_user(member(0));
    let id = w.garden.propose<USD>(EVE, 60, b"Trees".to_string(), w.scenario.ctx());
    w.as_user(member(1));
    w.garden.approve<SUM>(id, w.scenario.ctx());
    abort
}

#[test, expected_failure(abort_code = garden::EDuplicateSteward)]
fun stewards_are_different_people() {
    let mut world = begin(true);
    let w = &mut world;
    garden::set_stewards(&w.cap, &mut w.garden, vector[@0x1, @0x1], 2);
    abort
}

// === Ledger ===

use fun roll as u64.roll;

fun roll(seed: &mut u64, sides: u64): u64 {
    *seed = ((*seed as u256 * 6364136223846793005 + 1442695040888963407) % 18446744073709551616) as u64;
    (*seed >> 33) % sides
}

/// Compares the contracts with a plain ledger that pays every project every day
#[random_test]
fun random_activity_matches_a_daily_ledger(mut seed: u64) {
    let mut world = begin(true);
    let w = &mut world;
    let dice = &mut seed;
    let mut last = vector[0u64, 0, 0, 0];
    let mut live = vector[false, false, false, false];
    let mut lists = vector::tabulate!(4, |_| vector[0u64, 0, 0]);
    let mut expected = vector[0u64, 0, 0];
    let mut paid = vector[0u64, 0, 0];
    let mut day = 0u64;

    40u64.do!(|_| {
        let jump = if (dice.roll(10) == 0) 25 + dice.roll(30) else dice.roll(4);
        jump.do!(|_| {
            day = day + 1;
            4u64.do!(|m| if (live[m] && day <= last[m] + 30) {
                3u64.do!(|p| *&mut expected[p] = expected[p] + lists[m][p]);
            });
        });
        w.skip(jump);

        let m = dice.roll(4);
        let user = member(m);
        let (active, _) = w.members.activity(user, &w.clock);
        let action = dice.roll(100);
        if (action < 40) {
            if (w.members.last_claim(user) != verify::today(&w.clock)) {
                w.claim(user);
                *&mut last[m] = day;
            }
        } else if (action < 70) {
            if (active) {
                let (mut ids, mut weights) = (vector[], vector[]);
                3u64.do!(|p| {
                    let weight = dice.roll(49);
                    *&mut lists[m][p] = weight;
                    if (weight > 0) {
                        ids.push_back((p + 1) as u32);
                        weights.push_back(weight as u8);
                    }
                });
                w.support(user, ids, weights);
                *&mut live[m] = true;
            }
        } else if (action < 85) {
            if (live[m] && !active) {
                w.projects.sync(&w.members, user, &w.clock);
                *&mut live[m] = false;
            }
        } else {
            let p = dice.roll(3);
            let (owed, _, _) = w.projects.flow().owed((p + 1) as u32, &w.clock);
            if (owed > 0) *&mut paid[p] = paid[p] + w.collect<SUM>((p + 1) as u32);
        }
    });

    // Bring everyone in sync. A second break since the last sync still counts
    4u64.do!(|m| if (live[m]) {
        let (active, _) = w.members.activity(member(m), &w.clock);
        if (active) {
            let (mut ids, mut weights) = (vector[], vector[]);
            3u64.do!(|p| if (lists[m][p] > 0) {
                ids.push_back((p + 1) as u32);
                weights.push_back(lists[m][p] as u8);
            });
            w.support(member(m), ids, weights);
        } else w.projects.sync(&w.members, member(m), &w.clock);
    });
    3u64.do!(|p| {
        let (owed, debt, _) = w.projects.flow().owed((p + 1) as u32, &w.clock);
        assert_eq!(paid[p] + owed, expected[p] + debt);
    });
    world.end();
}
