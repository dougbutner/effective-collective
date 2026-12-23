//! Project registry, and the elective support members give.

use crate::{
    error::{ensure, Error},
    flow::{check_owner, load_own, read_list, set_support, PROJECTS},
    members::mint,
    state::*,
};
use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};
use pinocchio_token::instructions::Transfer;

/// Sets your elective list: up to 144 weight in total, each unit worth 1 ∑ per day.
/// Accounts: `[s]` wallet, `[w]` member, `[w]` config, `[w]` every project that changes, by id.
/// Data: lines of id (u32) and weight (u8), sorted by id. Empty withdraws all support
pub fn support(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let [wallet, member, config, projects @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let (list, lines, total) = read_list(data)?;
    ensure(total <= SQUARE, Error::TooHeavy)?;
    let member = load_own(program, member, wallet)?;
    set_support(program, member, load(program, config)?, projects, PROJECTS, &list[..lines])
}

/// Pays a project's owner everything it is owed, elective and social. Anyone can call it.
/// Accounts: `[w]` project, config, `[w]` ∑ currency, `[w]` owner's ∑ account, token program,
/// and to also pay the pot: `[w]` pot, `[w]` owner's pot token account
pub fn collect(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [project, config_account, sum, to, _token_program, pot @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let config = load::<Config>(program, config_account)?;
    let stream = &mut load::<Project>(program, project)?.stream;
    stream.settle(config.mints == 1, config.pools[PROJECTS].index(), today()?);

    let owed = stream.owed.max(0);
    stream.owed -= owed;
    let mut pot_owed = 0;
    if let ([_, pot_to, ..], 1..) = (&*pot, stream.pot) {
        check_token(pot_to, &config.pot_mint, &stream.owner)?;
        pot_owed = stream.pot;
        stream.pot = 0;
    }
    ensure(owed > 0 || pot_owed > 0, Error::NothingToCollect)?;

    let (bump, sum_mint, pot_address) = (config.bump, config.sum, config.pot);
    if owed > 0 {
        check_token(to, &sum_mint, &stream.owner)?;
        mint(program, config_account, sum, to, owed as u64)?;
    }
    if pot_owed > 0 {
        ensure(*pot[0].address() == pot_address, Error::WrongAccount)?;
        Config::sign_as(bump, |signer| {
            Transfer::new(&pot[0], &pot[1], config_account, pot_owed).invoke_signed(signer)
        })?;
    }
    Ok(())
}

/// Adds a project. Its id is one more than the counter in config.
/// Accounts: `[s,w]` payer, `[s]` owner, `[w]` config, `[w]` new project, system program.
/// Data: title and link to the proposal, as text. They stay in the chain's history, which costs
/// far less than storage
pub fn add(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [payer, owner, config, project, _system_program, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    signed(owner)?;
    let config = load::<Config>(program, config)?;
    config.projects += 1;
    let id = config.projects;
    let (project, _) = create::<Project>(program, payer, project, &id.to_le_bytes())?;
    project.stream.begin(id, owner.address(), config, PROJECTS)
}

/// Updates the title or link.
/// Accounts: `[s]` owner, project. Data: title and link, as text
pub fn describe(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [owner, project, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    check_owner(&load::<Project>(program, project)?.stream, owner)
}

/// Stops earning for good. What was already earned can still be collected.
/// Accounts: `[s]` owner, `[w]` project, `[w]` config
pub fn close(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [owner, project, config, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let config = load::<Config>(program, config)?;
    let stream = &mut load::<Project>(program, project)?.stream;
    check_owner(stream, owner)?;
    ensure(stream.open == 1, Error::RecipientClosed)?;
    let pool = &mut config.pools[PROJECTS];
    stream.settle(config.mints == 1, pool.index(), today()?);
    stream.open = 0;
    pool.total -= stream.weight;
    Ok(())
}
