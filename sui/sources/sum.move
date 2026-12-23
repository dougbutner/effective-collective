/// Sum (∑), the Effective Collective currency.
/// A standard Sui coin. One ∑ cannot be divided. Every verified member can claim 144 per day.
module effective_collective::sum;

use effective_collective::verify::Members;
use sui::clock::Clock;
use sui::coin::{Coin, TreasuryCap};
use sui::coin_registry;

const SQUARE: u64 = 144;

#[error]
const EAlreadyStarted: vector<u8> = b"This collective already started";

public struct SUM has drop {}

/// Only this package can create ∑, through a claim or a project collecting
public struct Treasury has key {
    id: UID,
    cap: TreasuryCap<SUM>,
    started: bool,
}

fun init(witness: SUM, ctx: &mut TxContext) {
    let (currency, cap) = coin_registry::new_currency_with_otw(
        witness,
        0,
        b"SUM".to_string(),
        b"Effective Collective Sum".to_string(),
        b"144 a day for every person".to_string(),
        b"".to_string(),
        ctx,
    );
    transfer::public_transfer(currency.finalize(ctx), ctx.sender());
    transfer::share_object(Treasury { id: object::new(ctx), cap, started: false });
}

/// Returns 144 ∑ for each day since your last claim, up to 30 days. Also keeps your support active
public fun claim(treasury: &mut Treasury, members: &mut Members, clock: &Clock, ctx: &mut TxContext): Coin<SUM> {
    let days = members.claim_days(ctx.sender(), clock);
    treasury.mint(days as u64 * SQUARE, ctx)
}

public fun burn(treasury: &mut Treasury, coin: Coin<SUM>) {
    treasury.cap.burn(coin);
}

public fun total_supply(treasury: &Treasury): u64 {
    treasury.cap.total_supply()
}

public(package) fun mint(treasury: &mut Treasury, amount: u64, ctx: &mut TxContext): Coin<SUM> {
    treasury.cap.mint(amount, ctx)
}

/// Each treasury serves one registry of projects, or ∑ could be created twice for the same support
public(package) fun start(treasury: &mut Treasury) {
    assert!(!treasury.started, EAlreadyStarted);
    treasury.started = true;
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(SUM {}, ctx) }
