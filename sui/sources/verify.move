/// One person, one account, by social verification.
/// Three verified members vouch for each new one. No name, birth date, government ID or
/// biometric data is stored. Whoever holds the `OperatorCap` manages the members.
module effective_collective::verify;

use sui::clock::Clock;
use sui::event;
use sui::table::{Self, Table};

const PENDING: u8 = 0;
const VERIFIED: u8 = 1;
const REVOKED: u8 = 2;

const VOUCHES_NEEDED: u64 = 3;
/// Revoked vouchees before a member can't vouch
const MAX_STRIKES: u8 = 3;
/// Days a claim keeps a member active, and the most days one claim can pay
const ACTIVE_WINDOW: u32 = 30;
const DAY_MS: u64 = 86_400_000;

#[error]
const ETooYoung: vector<u8> = b"Members must be 12 or older";
#[error]
const EAlreadyJoined: vector<u8> = b"This account already joined";
#[error]
const ENotVerified: vector<u8> = b"Only verified members can do this";
#[error]
const ENotPending: vector<u8> = b"The candidate is not waiting for vouches";
#[error]
const EAlreadyVouched: vector<u8> = b"You already vouched for this person";
#[error]
const EOneVouchPerDay: vector<u8> = b"You can vouch once per day";
#[error]
const ETooManyStrikes: vector<u8> = b"Too many people you vouched for were revoked";
#[error]
const EAlreadyRevoked: vector<u8> = b"Already revoked";
#[error]
const EAlreadyClaimed: vector<u8> = b"Already claimed today, come back tomorrow";

/// Held by whoever set up the contracts. Send it to a multisig address to share it
public struct OperatorCap has key, store { id: UID }

/// Claims are kept with the member, so a claim or a support change loads one record, not two
public struct Member has store {
    status: u8,
    strikes: u8,
    vouched: u32, // Day this member last vouched for someone
    vouchers: vector<address>, // Who vouched for this member
    last: u32, // Day of the last claim, 0 for never
    missed: u32, // Total days spent inactive before the last claim
}

public struct Members has key {
    id: UID,
    table: Table<address, Member>,
}

public struct Joined has copy, drop { account: address }
public struct Vouched has copy, drop { voucher: address, candidate: address }
public struct Verified has copy, drop { account: address }
public struct Revoked has copy, drop { account: address }

fun init(ctx: &mut TxContext) {
    transfer::share_object(Members { id: object::new(ctx), table: table::new(ctx) });
    transfer::public_transfer(OperatorCap { id: object::new(ctx) }, ctx.sender());
}

/// Asks to become a member
public fun join(members: &mut Members, is_12_or_older: bool, ctx: &TxContext) {
    assert!(is_12_or_older, ETooYoung);
    let account = ctx.sender();
    assert!(!members.table.contains(account), EAlreadyJoined);
    members.table.add(account, new_member(PENDING));
    event::emit(Joined { account });
}

/// States that you know the candidate, and that this is their only account.
/// One vouch per day slows down anyone building a ring of fake accounts
public fun vouch(members: &mut Members, candidate: address, clock: &Clock, ctx: &TxContext) {
    let voucher = ctx.sender();
    let day = today(clock);
    assert!(members.is_verified(voucher), ENotVerified);
    let from = &mut members.table[voucher];
    assert!(from.strikes < MAX_STRIKES, ETooManyStrikes);
    assert!(from.vouched < day, EOneVouchPerDay);
    from.vouched = day;

    assert!(members.table.contains(candidate), ENotPending);
    let to = &mut members.table[candidate];
    assert!(to.status == PENDING, ENotPending);
    assert!(!to.vouchers.contains(&voucher), EAlreadyVouched);
    to.vouchers.push_back(voucher);
    event::emit(Vouched { voucher, candidate });
    if (to.vouchers.length() == VOUCHES_NEEDED) {
        to.status = VERIFIED;
        event::emit(Verified { account: candidate });
    }
}

/// Verifies founding members, who can then vouch for everyone else
public fun seed(_: &OperatorCap, members: &mut Members, accounts: vector<address>) {
    accounts.do!(|account| {
        assert!(!members.table.contains(account), EAlreadyJoined);
        members.table.add(account, new_member(VERIFIED));
        event::emit(Verified { account });
    });
}

/// Removes a duplicate or false account, and gives a strike to everyone who vouched for it
public fun revoke(_: &OperatorCap, members: &mut Members, account: address) {
    let member = &mut members.table[account];
    assert!(member.status != REVOKED, EAlreadyRevoked);
    member.status = REVOKED;
    let vouchers = member.vouchers;
    vouchers.do!(|voucher| {
        let from = &mut members.table[voucher];
        if (from.strikes < MAX_STRIKES) from.strikes = from.strikes + 1;
    });
    event::emit(Revoked { account });
}

public fun is_verified(members: &Members, account: address): bool {
    members.table.contains(account) && members.table[account].status == VERIFIED
}

/// Whether a member is verified and claimed within the window, and their total inactive days up to today
public fun activity(members: &Members, account: address, clock: &Clock): (bool, u32) {
    if (!members.table.contains(account)) return (false, 0);
    let member = &members.table[account];
    if (member.last == 0) return (false, 0);
    let day = today(clock);
    let end = member.last + ACTIVE_WINDOW;
    let late = if (day > end) day - end else 0;
    (late == 0 && member.status == VERIFIED, member.missed + late)
}

/// Days since the unix epoch, UTC
public fun today(clock: &Clock): u32 {
    (clock.timestamp_ms() / DAY_MS) as u32
}

/// Records a claim, and returns the number of days it pays
public(package) fun claim_days(members: &mut Members, account: address, clock: &Clock): u32 {
    assert!(members.is_verified(account), ENotVerified);
    let member = &mut members.table[account];
    let day = today(clock);
    let mut days = 1;
    if (member.last != 0) {
        days = day - member.last;
        assert!(days > 0, EAlreadyClaimed);
        if (days > ACTIVE_WINDOW) {
            member.missed = member.missed + days - ACTIVE_WINDOW;
            days = ACTIVE_WINDOW;
        }
    };
    member.last = day;
    days
}

fun new_member(status: u8): Member {
    Member { status, strikes: 0, vouched: 0, vouchers: vector[], last: 0, missed: 0 }
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(ctx) }

#[test_only]
public fun last_claim(members: &Members, account: address): u32 { members.table[account].last }

#[test_only]
public fun strikes(members: &Members, account: address): u8 { members.table[account].strikes }
