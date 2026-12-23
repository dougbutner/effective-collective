/// Starts a collective after the package is published.
module effective_collective::setup;

use effective_collective::community;
use effective_collective::garden;
use effective_collective::projects;
use effective_collective::sum::Treasury;
use effective_collective::verify::OperatorCap;
use sui::clock::Clock;

/// Creates the project registry, the world, and the Garden Fund. Can only be called once.
/// `P` is the coin divided by weight, such as a stablecoin.
/// `mints`: whether support creates new ∑. When false, weights only divide the pot
public fun start<P>(
    _: &OperatorCap,
    treasury: &mut Treasury,
    mints: bool,
    world_owner: address,
    stewards: vector<address>,
    threshold: u64,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    treasury.start();
    projects::create<P>(mints, ctx);
    community::create<P>(mints, world_owner, clock, ctx);
    garden::create(stewards, threshold, ctx);
}
