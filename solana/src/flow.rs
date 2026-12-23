//! The weight accounting that projects and community share.
//!
//! A weight pays out in two ways:
//!   1. Minting: 1 weight = 1 new ∑ per day (when `mints` is on)
//!   2. Pot: deposited tokens are divided by weight
//!
//! There are two layers. Layer 0 is elective support, for projects. Layer 1 is social support,
//! for areas and leaders.

use crate::{
    error::{ensure, Error},
    state::*,
};
use core::mem::size_of;
use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};
use pinocchio_token::instructions::Transfer;

pub const PROJECTS: usize = 0;
pub const NODES: usize = 1;
/// Fixed-point bits of the pot index
const INDEX_SHIFT: u32 = 32;

type List = [Share; MAX_LINES];

/// Restarts your saved list after a pause.
/// Accounts: `[s]` wallet, `[w]` member, `[w]` config, `[w]` every recipient on the list, by id.
/// Data: layer
pub fn resume(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let layer = read_layer(data)?;
    let [wallet, member, config, recipients @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let member = load_own(program, member, wallet)?;
    let support = member.support[layer];
    ensure(support.live == 0 && support.lines > 0, Error::NothingToResume)?;
    let (list, lines) = member.list(layer);
    set_support(program, member, load(program, config)?, recipients, layer, &list[..lines])
}

/// Takes back what flowed while a member was inactive, and pauses them if they still are.
/// Anyone can call this. Being late loses nothing, the exact days are deducted.
/// Accounts: `[w]` member, `[w]` config, `[w]` every recipient on the list, by id. Data: layer
pub fn sync(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let layer = read_layer(data)?;
    let [member, config, recipients @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let member = load::<Member>(program, member)?;
    let day = today()?;
    let (active, total) = member.activity(day);
    let support = member.support[layer];
    let missed = total - support.missed;
    ensure(support.live == 1, Error::AlreadyPaused)?;
    ensure(!active || missed > 0, Error::AlreadyInSync)?;

    let (list, lines) = member.list(layer);
    let next = if active { &list[..lines] } else { &[] };
    retarget(program, load(program, config)?, recipients, layer, &list[..lines], next, missed, day)?;
    member.support[layer].live = active as u8;
    member.support[layer].missed = total;
    Ok(())
}

/// Divides pot tokens between all recipients of a layer, by weight.
/// Accounts: `[s]` giver, `[w]` giver's token account, `[w]` config, `[w]` pot, token program.
/// Data: layer, amount (u64)
pub fn fund(program: &Address, accounts: &mut [AccountView], mut data: &[u8]) -> ProgramResult {
    let layer = read_layer(&take::<1>(&mut data)?)?;
    let amount = u64::from_le_bytes(take(&mut data)?);
    let [giver, from, config, pot, _token_program, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let config = load::<Config>(program, config)?;
    ensure(*pot.address() == config.pot, Error::WrongAccount)?;
    let pool = &mut config.pools[layer];
    ensure(pool.total > 0, Error::NothingHasSupport)?;
    pool.set_index(pool.index() + ((amount as u128) << INDEX_SHIFT) / pool.total as u128);
    Transfer::new(from, pot, giver, amount).invoke()
}

/// Hands over a project, area or leader, for example to newly elected leaders.
/// Accounts: `[s]` owner, `[w]` recipient. Data: new owner
pub fn set_owner(program: &Address, accounts: &mut [AccountView], mut data: &[u8]) -> ProgramResult {
    let [owner, recipient, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let layer = if recipient.data_len() == size_of::<Project>() { PROJECTS } else { NODES };
    let stream = load_stream(program, recipient, layer)?;
    check_owner(stream, owner)?;
    stream.owner = Address::new_from_array(take(&mut data)?);
    Ok(())
}

/// Replaces a member's list
pub fn set_support(
    program: &Address,
    member: &mut Member,
    config: &mut Config,
    recipients: &mut [AccountView],
    layer: usize,
    next: &[Share],
) -> ProgramResult {
    let day = today()?;
    let (active, total) = member.activity(day);
    ensure(active, Error::ClaimFirst)?;

    let (list, lines) = member.list(layer);
    let live = member.support[layer].live == 1;
    let (before, missed) = if live { (&list[..lines], total - member.support[layer].missed) } else { (&[][..], 0) };
    retarget(program, config, recipients, layer, before, next, missed, day)?;

    let support = &mut member.support[layer];
    support.live = 1;
    support.lines = next.len() as u8;
    support.missed = total;
    let saved = if layer == PROJECTS { &mut member.projects[..] } else { &mut member.nodes[..] };
    saved[..next.len()].copy_from_slice(next);
    Ok(())
}

/// Moves a supporter from one list to another. Both are sorted, so one pass finds the
/// differences, and unchanged lines don't need their account.
/// `missed`: days the supporter was inactive while still counted, taken back from each recipient
#[allow(clippy::too_many_arguments)]
fn retarget(
    program: &Address,
    config: &mut Config,
    recipients: &mut [AccountView],
    layer: usize,
    before: &[Share],
    next: &[Share],
    missed: u32,
    day: u32,
) -> ProgramResult {
    let mints = config.mints == 1;
    let pool = &mut config.pools[layer];
    let mut accounts = recipients.iter_mut();
    let (mut b, mut n) = (0, 0);
    while b < before.len() || n < next.len() {
        let id_b = before.get(b).map_or(u32::MAX, Share::id);
        let id_n = next.get(n).map_or(u32::MAX, Share::id);
        let id = id_b.min(id_n);
        let (mut weight_b, mut weight_n) = (0, 0);
        if id_b == id {
            weight_b = before[b].weight as u64;
            b += 1;
        }
        if id_n == id {
            weight_n = next[n].weight as u64;
            n += 1;
        }
        if weight_b == weight_n && missed == 0 {
            continue;
        }

        // Accounts come in order of id. Others in between are skipped
        let stream = loop {
            let account = accounts.next().ok_or(Error::MissingRecipient)?;
            let stream = load_stream(program, account, layer)?;
            if stream.id == id {
                break stream;
            }
        };
        ensure(stream.open == 1 || weight_n <= weight_b, Error::RecipientClosed)?;
        if stream.open == 1 {
            stream.settle(mints, pool.index(), day);
            if mints {
                stream.owed -= (missed as u64 * weight_b) as i64;
            }
            pool.total = pool.total + weight_n - weight_b;
        }
        stream.weight = stream.weight + weight_n - weight_b;
    }
    Ok(())
}

impl Stream {
    /// Starts a new recipient
    pub fn begin(&mut self, id: u32, owner: &Address, config: &Config, layer: usize) -> ProgramResult {
        self.id = id;
        self.owner = *owner;
        self.open = 1;
        self.day = today()?;
        self.set_paid(config.pools[layer].index());
        Ok(())
    }

    /// Brings a stream up to date
    pub fn settle(&mut self, mints: bool, index: u128, day: u32) {
        if self.open == 0 {
            return;
        }
        if mints {
            self.owed += (self.weight * (day - self.day) as u64) as i64;
        }
        self.day = day;
        let paid = self.paid();
        if index != paid {
            self.pot += ((index - paid) * self.weight as u128 >> INDEX_SHIFT) as u64;
            self.set_paid(index);
        }
    }
}

impl Member {
    /// A copy of a saved list, and how many lines it has
    fn list(&self, layer: usize) -> (List, usize) {
        let mut list = [Share::EMPTY; MAX_LINES];
        let saved = if layer == PROJECTS { &self.projects[..] } else { &self.nodes[..] };
        list[..saved.len()].copy_from_slice(saved);
        (list, self.support[layer].lines as usize)
    }
}

/// Reads a list of lines, each an id (u32) and a weight (u8). Returns it with its total weight
pub fn read_list(mut data: &[u8]) -> Result<(List, usize, u64), ProgramError> {
    let lines = data.len() / size_of::<Share>();
    ensure(lines <= MAX_LINES, Error::TooManyLines)?;
    let mut list = [Share::EMPTY; MAX_LINES];
    let mut last = 0;
    let mut total = 0;
    for line in &mut list[..lines] {
        *line = Share::new(u32::from_le_bytes(take(&mut data)?), take::<1>(&mut data)?[0]);
        ensure(line.id() > last, Error::NotAscending)?;
        ensure(line.weight > 0, Error::EmptyWeight)?;
        last = line.id();
        total += line.weight as u64;
    }
    if !data.is_empty() {
        return Err(ProgramError::InvalidInstructionData);
    }
    Ok((list, lines, total))
}

/// Opens a member's account for the wallet that owns it
pub fn load_own<'a>(
    program: &Address,
    member: &'a mut AccountView,
    wallet: &AccountView,
) -> Result<&'a mut Member, ProgramError> {
    signed(wallet)?;
    let member = load::<Member>(program, member)?;
    ensure(member.wallet == *wallet.address(), Error::WrongAccount)?;
    Ok(member)
}

pub fn load_stream<'a>(
    program: &Address,
    account: &'a mut AccountView,
    layer: usize,
) -> Result<&'a mut Stream, ProgramError> {
    if layer == PROJECTS {
        Ok(&mut load::<Project>(program, account)?.stream)
    } else {
        Ok(&mut load::<Node>(program, account)?.stream)
    }
}

pub fn check_owner(stream: &Stream, owner: &AccountView) -> ProgramResult {
    signed(owner)?;
    ensure(stream.owner == *owner.address(), Error::NotOwner)
}

fn read_layer(data: &[u8]) -> Result<usize, ProgramError> {
    match data {
        [layer @ 0..=1] => Ok(*layer as usize),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}
