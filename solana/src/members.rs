//! One person, one account, by social verification. Three verified members vouch for each new
//! one. No name, birth date, government ID or biometric data is stored.
//! Every verified member can claim 144 ∑ per day.

use crate::{
    error::{ensure, Error},
    flow::load_own,
    state::*,
};
use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};
use pinocchio_token::instructions::MintTo;

const PENDING: u8 = 1;
const VERIFIED: u8 = 2;
const REVOKED: u8 = 3;
const VOUCHES_NEEDED: u8 = 3;
const MAX_STRIKES: u8 = 3;
/// Days a claim keeps a member active, and the most days one claim can pay
const ACTIVE_WINDOW: u32 = 30;

impl Member {
    pub fn is_verified(&self) -> bool {
        self.status == VERIFIED
    }

    /// Whether a member is verified and claimed within the window, and their inactive days so far
    pub fn activity(&self, day: u32) -> (bool, u32) {
        if self.claimed == 0 {
            return (false, 0);
        }
        let late = day.saturating_sub(self.claimed + ACTIVE_WINDOW);
        (late == 0 && self.is_verified(), self.missed + late)
    }
}

/// Pays 144 ∑ for each day since your last claim, up to 30 days. Also keeps your support active.
/// Accounts: `[s]` wallet, `[w]` member, config, `[w]` ∑ currency, `[w]` any ∑ account, token program
pub fn claim(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [wallet, member, config_account, sum, to, _token_program, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let member = load_own(program, member, wallet)?;
    ensure(member.is_verified(), Error::NotVerified)?;
    let day = today()?;
    // The first claim pays one day
    let days = if member.claimed == 0 { 1 } else { day - member.claimed };
    ensure(days > 0, Error::AlreadyClaimed)?;
    let paid = days.min(ACTIVE_WINDOW);
    member.missed += days - paid;
    member.claimed = day;
    mint(program, config_account, sum, to, paid as u64 * SQUARE)
}

/// Asks to become a member.
/// Accounts: `[s,w]` payer, `[s]` wallet, `[w]` new member, system program. Data: 1 if 12 or older
pub fn join(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let [payer, wallet, member, _system_program, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    signed(wallet)?;
    ensure(data == [1], Error::TooYoung)?;
    add(program, payer, wallet, member, PENDING)
}

/// States that you know the candidate, and that this is their only account.
/// One vouch per day slows down anyone building a ring of fake accounts.
/// Accounts: `[s]` wallet, `[w]` own member, `[w]` candidate's member
pub fn vouch(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [wallet, from, to, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let day = today()?;
    {
        let from = load_own(program, from, wallet)?;
        ensure(from.is_verified(), Error::NotVerified)?;
        ensure(from.strikes < MAX_STRIKES, Error::TooManyStrikes)?;
        ensure(from.vouched < day, Error::OneVouchPerDay)?;
        from.vouched = day;
    }
    let to = load::<Member>(program, to)?;
    ensure(to.status == PENDING, Error::NotPending)?;
    let vouches = to.vouches as usize;
    ensure(!to.vouchers[..vouches].contains(wallet.address()), Error::AlreadyVouched)?;
    to.vouchers[vouches] = *wallet.address();
    to.vouches += 1;
    if to.vouches == VOUCHES_NEEDED {
        to.status = VERIFIED;
    }
    Ok(())
}

/// Verifies founding members without vouches.
/// Accounts: `[s,w]` operator, config, system program, then for each one: wallet, `[w]` new member
pub fn seed(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [operator, config, _system_program, pairs @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    check_operator(program, config, operator)?;
    for pair in pairs.chunks_exact_mut(2) {
        let [wallet, member] = pair else { unreachable!() };
        add(program, operator, wallet, member, VERIFIED)?;
    }
    Ok(())
}

/// Removes a duplicate or false account, and gives a strike to everyone who vouched for it.
/// Accounts: `[s]` operator, config, `[w]` member, then `[w]` the member of each voucher, in order
pub fn revoke(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [operator, config, member, vouchers @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    check_operator(program, config, operator)?;
    let member = load::<Member>(program, member)?;
    ensure(member.status != REVOKED, Error::NotAMember)?;
    member.status = REVOKED;
    let vouches = member.vouches as usize;
    ensure(vouchers.len() >= vouches, Error::WrongAccount)?;
    for (wallet, account) in member.vouchers[..vouches].iter().zip(vouchers) {
        let voucher = load::<Member>(program, account)?;
        ensure(voucher.wallet == *wallet, Error::WrongAccount)?;
        voucher.strikes = voucher.strikes.saturating_add(1);
    }
    Ok(())
}

/// Creates new ∑. Whoever calls this has checked who receives it
pub fn mint(
    program: &Address,
    config_account: &mut AccountView,
    sum: &AccountView,
    to: &AccountView,
    amount: u64,
) -> ProgramResult {
    let config = load::<Config>(program, config_account)?;
    ensure(*sum.address() == config.sum, Error::WrongAccount)?;
    let bump = config.bump;
    Config::sign_as(bump, |signer| {
        MintTo::new(sum, to, config_account, amount).invoke_signed(signer)
    })
}

pub fn check_operator(program: &Address, config: &mut AccountView, operator: &AccountView) -> ProgramResult {
    signed(operator)?;
    ensure(load::<Config>(program, config)?.operator == *operator.address(), Error::NotOperator)
}

fn add(
    program: &Address,
    payer: &AccountView,
    wallet: &AccountView,
    member: &mut AccountView,
    status: u8,
) -> ProgramResult {
    ensure(member.is_data_empty(), Error::AlreadyJoined)?;
    let (member, _) = create::<Member>(program, payer, member, wallet.address().as_ref())?;
    member.wallet = *wallet.address();
    member.status = status;
    Ok(())
}
