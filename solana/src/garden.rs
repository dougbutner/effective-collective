//! Garden Fund: buys, conserves and regenerates land.
//! Holds any SPL token sent to the garden's address. Money leaves only through a grant that
//! enough stewards approve. To receive daily support, hand a project over to the garden.

use crate::{
    error::{ensure, Error},
    members::check_operator,
    state::*,
};
use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};
use pinocchio_token::instructions::Transfer;

/// Proposes a payment, with your approval.
/// Accounts: `[s,w]` steward, garden, `[w]` config, `[w]` new grant, system program.
/// Data: receiver, token mint, amount (u64), then a purpose as text
pub fn propose(program: &Address, accounts: &mut [AccountView], mut data: &[u8]) -> ProgramResult {
    let [steward, garden, config, grant, _system_program, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    check_steward(load(program, garden)?, steward)?;
    let to = Address::new_from_array(take(&mut data)?);
    let mint = Address::new_from_array(take(&mut data)?);
    let amount = u64::from_le_bytes(take(&mut data)?);
    ensure(amount > 0, Error::BadGrant)?;

    let config = load::<Config>(program, config)?;
    config.grants += 1;
    let (grant, _) = create::<Grant>(program, steward, grant, &config.grants.to_le_bytes())?;
    grant.to = to;
    grant.mint = mint;
    grant.amount = amount;
    grant.count = 1;
    grant.approvals[0] = *steward.address();
    Ok(())
}

/// Approves a grant, and pays it when it has enough approvals. Approvals from stewards who have
/// since left don't count.
/// Accounts: `[s]` steward, garden, `[w]` grant, `[w]` garden's token account,
/// `[w]` receiver's token account, `[w]` proposer, token program
pub fn approve(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [steward, garden_account, grant_account, from, to, proposer, _token_program, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let garden = load::<Garden>(program, garden_account)?;
    check_steward(garden, steward)?;
    let grant = load::<Grant>(program, grant_account)?;
    let approvals = &grant.approvals[..grant.count as usize];
    ensure(!approvals.contains(steward.address()), Error::AlreadyApproved)?;

    let valid = 1 + approvals.iter().filter(|account| garden.has_steward(account)).count();
    if valid < garden.threshold as usize {
        let count = grant.count as usize;
        *grant.approvals.get_mut(count).ok_or(Error::BadGrant)? = *steward.address();
        grant.count += 1;
        return Ok(());
    }

    check_token(to, &grant.mint, &grant.to)?;
    ensure(*proposer.address() == grant.approvals[0], Error::WrongAccount)?;
    let (amount, bump) = (grant.amount, garden.bump);
    Garden::sign_as(bump, |signer| {
        Transfer::new(from, to, garden_account, amount).invoke_signed(signer)
    })?;
    delete(grant_account, proposer)
}

/// Withdraws a grant. For the steward who proposed it, or the operator.
/// Accounts: `[s]` proposer or operator, config, `[w]` grant, `[w]` proposer
pub fn cancel(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [caller, config, grant_account, proposer, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    signed(caller)?;
    let operator = load::<Config>(program, config)?.operator;
    let first = load::<Grant>(program, grant_account)?.approvals[0];
    ensure(*caller.address() == first || *caller.address() == operator, Error::NotProposer)?;
    ensure(*proposer.address() == first, Error::WrongAccount)?;
    delete(grant_account, proposer)
}

/// Chooses who approves grants, and how many approvals one needs. At least two.
/// Accounts: `[s]` operator, config, `[w]` garden. Data: threshold (u8), then up to 10 stewards
pub fn set_stewards(program: &Address, accounts: &mut [AccountView], mut data: &[u8]) -> ProgramResult {
    let [operator, config, garden, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    check_operator(program, config, operator)?;
    let garden = load::<Garden>(program, garden)?;
    let threshold = take::<1>(&mut data)?[0];
    garden.count = 0;
    while !data.is_empty() {
        let steward = Address::new_from_array(take(&mut data)?);
        ensure(!garden.has_steward(&steward), Error::DuplicateSteward)?;
        *garden.stewards.get_mut(garden.count as usize).ok_or(Error::BadThreshold)? = steward;
        garden.count += 1;
    }
    ensure(threshold >= 2 && threshold <= garden.count, Error::BadThreshold)?;
    garden.threshold = threshold;
    Ok(())
}

/// Adds or updates a plot of land in the public registry. The chain's history is the registry:
/// the latest one for an id is its current state.
/// Accounts: `[s]` operator, config. Data: id (u32), square meters (u64), then title and link as text
pub fn set_plot(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [operator, config, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    check_operator(program, config, operator)
}

fn check_steward(garden: &Garden, steward: &AccountView) -> ProgramResult {
    signed(steward)?;
    ensure(garden.has_steward(steward.address()), Error::NotSteward)
}

/// Closes a grant, and returns its storage deposit to whoever paid it
fn delete(grant: &mut AccountView, proposer: &mut AccountView) -> ProgramResult {
    proposer.set_lamports(proposer.lamports() + grant.lamports());
    grant.set_lamports(0);
    grant.close()
}
