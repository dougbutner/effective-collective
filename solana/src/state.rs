//! What the accounts hold. Every account is created by this program at an address made from
//! its kind and id, so a kind and an id found inside an account can be trusted.

use crate::error::{ensure, Error};
use core::mem::size_of;
use pinocchio::{
    cpi::{Seed, Signer},
    error::ProgramError,
    sysvars::{clock::Clock, Sysvar},
    AccountView, Address, ProgramResult,
};
use pinocchio_system::instructions::CreateAccountAllowPrefund;
use pinocchio_token::state::Account as TokenAccount;

/// Total weight of a full list
pub const SQUARE: u64 = 144;
/// Most lines on a list. More would not fit in one transaction
pub const MAX_LINES: usize = 20;
pub const LEVELS: usize = 6;
pub const MAX_STEWARDS: usize = 10;

/// An account type. `KIND` is its first byte
///
/// # Safety
/// The type must be `repr(C)`, without padding, and accept any bytes
pub unsafe trait Record: Sized {
    const KIND: u8;
    const SEED: &'static [u8];
}

/// One line of a support list
#[derive(Clone, Copy)]
#[repr(C)]
pub struct Share {
    id: [u8; 4],
    pub weight: u8,
}

impl Share {
    pub const EMPTY: Self = Self { id: [0; 4], weight: 0 };

    pub fn new(id: u32, weight: u8) -> Self {
        Self { id: id.to_le_bytes(), weight }
    }

    pub fn id(&self) -> u32 {
        u32::from_le_bytes(self.id)
    }
}

/// Weight of all open recipients, and pot tokens per unit of weight, all time, fixed-point
#[repr(C)]
pub struct Pool {
    pub total: u64,
    index: [u64; 2],
}

impl Pool {
    pub fn index(&self) -> u128 {
        join(self.index)
    }

    pub fn set_index(&mut self, index: u128) {
        self.index = split(index);
    }
}

#[repr(C)]
pub struct Config {
    kind: u8,
    pub bump: u8,
    pub mints: u8, // Whether support creates new ∑. When 0, weights only divide the pot
    _space: u8,
    pub projects: u32, // Counters, also the last id
    pub nodes: u32,
    pub grants: u32,
    pub operator: Address, // Whoever set up the contracts
    pub sum: Address,      // The ∑ currency
    pub pot: Address,      // Token account that holds the pot. Zero without a pot
    pub pot_mint: Address,
    pub pools: [Pool; 2], // For projects, and for areas and leaders
}

/// Support given by a member: the list itself is stored next to it
#[derive(Clone, Copy)]
#[repr(C)]
pub struct Support {
    pub live: u8, // Counted in the recipients' weights
    pub lines: u8,
    _space: [u8; 2],
    pub missed: u32, // Inactive days already accounted for
}

#[repr(C)]
pub struct Member {
    kind: u8,
    pub status: u8,
    pub vouches: u8,  // Received
    pub strikes: u8,  // People this member vouched for who were later revoked
    pub vouched: u32, // Day this member last vouched for someone
    pub claimed: u32, // Day of the last claim
    pub missed: u32,  // Total days spent inactive before the last claim
    pub wallet: Address,
    pub vouchers: [Address; 3],
    pub support: [Support; 2], // For projects, and for areas and leaders
    pub projects: [Share; MAX_LINES],
    pub nodes: [Share; LEVELS],
    _space: [u8; 6],
}

/// What a recipient has been given and has not collected
#[repr(C)]
pub struct Stream {
    kind: u8,
    pub open: u8, // Closed streams stop earning
    _space: [u8; 2],
    pub id: u32,
    pub owner: Address,
    pub weight: u64, // Sum of all supporters' weights
    pub owed: i64,   // Uncollected ∑. Below zero after late syncs, repaid by later flow
    pub pot: u64,    // Uncollected pot tokens
    paid: [u64; 2],  // Pot index already settled
    pub day: u32,    // Last day ∑ was settled
    _more: [u8; 4],
}

impl Stream {
    pub fn paid(&self) -> u128 {
        join(self.paid)
    }

    pub fn set_paid(&mut self, index: u128) {
        self.paid = split(index);
    }
}

#[repr(C)]
pub struct Project {
    pub stream: Stream,
}

/// Anything that can receive social support: an area itself, or a leader standing in it.
/// It passes everything on to its list of projects, and can never spend it
#[repr(C)]
pub struct Node {
    pub stream: Stream,
    pub area: u32,    // An area's own id, or the area a leader stands in
    pub parent: u32,  // Next area up. Can skip levels, for places without a county for example
    pub level: u8,    // 0 community, 1 city, 2 county, 3 state, 4 nation, 5 world
    pub founders: u8, // Open at four
    pub lines: u8,
    _space: u8,
    pub list: [Share; MAX_LINES],
    pub founded_by: [Address; 3], // The fourth founder opens the area
}

#[repr(C)]
pub struct Garden {
    kind: u8,
    pub bump: u8,
    pub threshold: u8,
    pub count: u8,
    pub stewards: [Address; MAX_STEWARDS],
}

#[repr(C)]
pub struct Grant {
    kind: u8,
    pub count: u8,
    _space: [u8; 6],
    pub amount: u64,
    pub to: Address,
    pub mint: Address,
    pub approvals: [Address; MAX_STEWARDS], // The first is the steward who proposed it
}

unsafe impl Record for Config {
    const KIND: u8 = 1;
    const SEED: &'static [u8] = b"config";
}
unsafe impl Record for Member {
    const KIND: u8 = 2;
    const SEED: &'static [u8] = b"member";
}
unsafe impl Record for Project {
    const KIND: u8 = 3;
    const SEED: &'static [u8] = b"project";
}
unsafe impl Record for Node {
    const KIND: u8 = 4;
    const SEED: &'static [u8] = b"node";
}
unsafe impl Record for Garden {
    const KIND: u8 = 5;
    const SEED: &'static [u8] = b"garden";
}
unsafe impl Record for Grant {
    const KIND: u8 = 6;
    const SEED: &'static [u8] = b"grant";
}

impl Config {
    /// Signs for the ∑ currency and the pot
    pub fn sign_as(bump: u8, run: impl FnOnce(&[Signer]) -> ProgramResult) -> ProgramResult {
        sign(Self::SEED, bump, run)
    }
}

impl Garden {
    pub fn sign_as(bump: u8, run: impl FnOnce(&[Signer]) -> ProgramResult) -> ProgramResult {
        sign(Self::SEED, bump, run)
    }

    pub fn has_steward(&self, account: &Address) -> bool {
        self.stewards[..self.count as usize].contains(account)
    }
}

/// Opens an account of this program, after checking what kind it is.
/// Accounts of one kind must be opened one at a time, because the same one can be sent twice
pub fn load<'a, T: Record>(program: &Address, account: &'a mut AccountView) -> Result<&'a mut T, ProgramError> {
    ensure(
        account.owned_by(program) && account.data_len() == size_of::<T>(),
        Error::WrongAccount,
    )?;
    // SAFETY: The length matches, `Record` types accept any bytes, and account data is aligned to 8
    let data = unsafe { account.borrow_unchecked_mut() };
    ensure(data[0] == T::KIND, Error::WrongAccount)?;
    Ok(unsafe { &mut *data.as_mut_ptr().cast::<T>() })
}

/// Creates an account of this program at its only possible address. New accounts are all zeros
pub fn create<'a, T: Record>(
    program: &Address,
    payer: &AccountView,
    account: &'a mut AccountView,
    seed: &[u8],
) -> Result<(&'a mut T, u8), ProgramError> {
    let (address, bump) = Address::find_program_address(&[T::SEED, seed], program);
    ensure(address == *account.address(), Error::WrongAccount)?;
    let bump_seed = [bump];
    let seeds = [Seed::from(T::SEED), Seed::from(seed), Seed::from(&bump_seed)];
    CreateAccountAllowPrefund::with_minimum_balance(payer, account, size_of::<T>() as u64, program, None)?
        .invoke_signed(&[Signer::from(&seeds)])?;
    // SAFETY: The account was just created with this size, and nothing else has it open
    let data = unsafe { account.borrow_unchecked_mut() };
    data[0] = T::KIND;
    Ok((unsafe { &mut *data.as_mut_ptr().cast::<T>() }, bump))
}

/// Checks that a token account holds one currency for one owner
pub fn check_token(account: &AccountView, mint: &Address, owner: &Address) -> ProgramResult {
    let token = TokenAccount::from_account_view(account)?;
    ensure(
        account.owned_by(&pinocchio_token::ID) && token.mint() == mint && token.owner() == owner,
        Error::WrongAccount,
    )
}

pub fn signed(account: &AccountView) -> ProgramResult {
    ensure(account.is_signer(), Error::NotSigned)
}

pub fn today() -> Result<u32, ProgramError> {
    Ok((Clock::get()?.unix_timestamp / 86_400) as u32)
}

/// Reads the next `N` bytes of an instruction
pub fn take<const N: usize>(data: &mut &[u8]) -> Result<[u8; N], ProgramError> {
    let (value, rest) = data.split_first_chunk().ok_or(ProgramError::InvalidInstructionData)?;
    *data = rest;
    Ok(*value)
}

fn sign(seed: &[u8], bump: u8, run: impl FnOnce(&[Signer]) -> ProgramResult) -> ProgramResult {
    let bump = [bump];
    let seeds = [Seed::from(seed), Seed::from(&bump)];
    run(&[Signer::from(&seeds)])
}

fn join(halves: [u64; 2]) -> u128 {
    (halves[1] as u128) << 64 | halves[0] as u128
}

fn split(value: u128) -> [u64; 2] {
    [value as u64, (value >> 64) as u64]
}

// Any padding would change these sizes
const _: () = assert!(size_of::<Config>() == 16 + 4 * 32 + 2 * 24);
const _: () = assert!(size_of::<Member>() == 16 + 4 * 32 + 2 * 8 + 26 * 5 + 6);
const _: () = assert!(size_of::<Stream>() == 88);
const _: () = assert!(size_of::<Node>() == 88 + 12 + 100 + 96);
const _: () = assert!(size_of::<Garden>() == 4 + 320);
const _: () = assert!(size_of::<Grant>() == 16 + 12 * 32);
