//! Six levels of areas, the leaders in them, and the social support members give.

use crate::{
    error::{ensure, Error},
    flow::{check_owner, load_own, read_list, set_support, NODES},
    state::*,
};
use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};

pub const WORLD: u8 = 5;
pub const WORLD_ID: u32 = 1;
/// Verified members needed to open an area
pub const FOUNDERS: u8 = 4;
/// Highest where people live: community, city, county, state, nation, world
const DEFAULT_WEIGHTS: [u8; LEVELS] = [48, 36, 24, 18, 12, 6];

/// Sets where your social support goes. The weight of a skipped level goes up to the next level
/// that is set, and in the end to the world.
/// Accounts: `[s]` wallet, `[w]` member, `[w]` config, then by id: `[w]` every node that changes,
/// every node chosen, and the areas between chosen ones.
/// Data: one node id (u32) per level, community first and world last, 0 to skip a level. Then
/// one weight (u8) per level adding up to 144, or nothing for the default
pub fn support(program: &Address, accounts: &mut [AccountView], mut data: &[u8]) -> ProgramResult {
    let [wallet, member, config, nodes @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let mut ids = [0; LEVELS];
    for id in &mut ids {
        *id = u32::from_le_bytes(take(&mut data)?);
    }
    let weights = if data.is_empty() { DEFAULT_WEIGHTS } else { take(&mut data)? };
    ensure(
        weights.iter().map(|&weight| weight as u64).sum::<u64>() == SQUARE,
        Error::MustWeigh144,
    )?;

    let mut list = [Share::EMPTY; LEVELS];
    let mut lines = 0;
    let mut carry = 0; // Weight of skipped levels
    let mut up = 0; // Area directly above the last one chosen
    for (level, (mut id, weight)) in ids.into_iter().zip(weights).enumerate() {
        carry += weight;
        let level = level as u8;
        if id == 0 {
            if level != WORLD {
                continue;
            }
            id = WORLD_ID;
        }
        // Areas must contain each other, so nobody supports two cities at once.
        // Everything is inside the world
        if id != WORLD_ID || level != WORLD {
            let (area, parent, at) = place(program, nodes, id)?;
            ensure(at == level, Error::NotInsideEachOther)?;
            while up != 0 && up != area && area != WORLD_ID {
                let (_, next, at) = place(program, nodes, up)?;
                ensure(at < level, Error::NotInsideEachOther)?;
                up = next;
            }
            up = parent;
        }
        if carry > 0 {
            // Lists are stored by id
            let mut spot = lines;
            while spot > 0 && list[spot - 1].id() > id {
                list[spot] = list[spot - 1];
                spot -= 1;
            }
            list[spot] = Share::new(id, carry);
            lines += 1;
            carry = 0;
        }
    }
    let member = load_own(program, member, wallet)?;
    set_support(program, member, load(program, config)?, nodes, NODES, &list[..lines])
}

/// Passes everything a node received on to its projects. Anyone can call it.
/// Only whole multiples of 144 move and the rest waits, so nothing is lost to rounding.
/// Accounts: `[w]` node, config, `[w]` every project on its list, in order
pub fn route(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [node, config, projects @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let config = load::<Config>(program, config)?;
    let node = load::<Node>(program, node)?;
    let lines = node.lines as usize;
    ensure(lines > 0, Error::NoList)?;
    ensure(projects.len() >= lines, Error::MissingRecipient)?;

    let stream = &mut node.stream;
    stream.settle(config.mints == 1, config.pools[NODES].index(), today()?);
    let sum = stream.owed.max(0) as u64 / SQUARE;
    let pot = stream.pot / SQUARE;
    ensure(sum > 0 || pot > 0, Error::NothingToCollect)?;
    stream.owed -= (sum * SQUARE) as i64;
    stream.pot -= pot * SQUARE;

    for (share, project) in node.list[..lines].iter().zip(projects) {
        let project = &mut load::<Project>(program, project)?.stream;
        ensure(project.id == share.id(), Error::MissingRecipient)?;
        ensure(project.open == 1, Error::RecipientClosed)?;
        project.owed += (sum * share.weight as u64) as i64;
        project.pot += pot * share.weight as u64;
    }
    Ok(())
}

/// Proposes a community, city, county, state or nation. It opens when four verified members found it.
/// Accounts: `[s,w]` payer, `[s]` wallet, member, `[w]` config, parent area, `[w]` new node, system program.
/// Data: level (u8), owner, then a title as text
pub fn propose_area(program: &Address, accounts: &mut [AccountView], mut data: &[u8]) -> ProgramResult {
    let [payer, wallet, member, config, parent, node, _system_program, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    ensure(load_own(program, member, wallet)?.is_verified(), Error::NotVerified)?;
    let level = take::<1>(&mut data)?[0];
    let owner = Address::new_from_array(take(&mut data)?);
    let up = load::<Node>(program, parent)?;
    ensure(up.founders == FOUNDERS, Error::AreaNotOpen)?;
    ensure(up.area == up.stream.id && level < up.level, Error::ParentMustBeHigher)?;

    let node = add(program, payer, config, node, &owner)?;
    node.area = node.stream.id;
    node.parent = up.area;
    node.level = level;
    node.founders = 1;
    node.founded_by[0] = *wallet.address();
    Ok(())
}

/// Joins as a founder of a proposed area.
/// Accounts: `[s]` wallet, member, `[w]` node
pub fn found_area(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [wallet, member, node, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    ensure(load_own(program, member, wallet)?.is_verified(), Error::NotVerified)?;
    let node = load::<Node>(program, node)?;
    ensure(node.founders < FOUNDERS, Error::AreaAlreadyOpen)?;
    let count = node.founders as usize;
    ensure(!node.founded_by[..count].contains(wallet.address()), Error::AlreadyFounder)?;
    if let Some(spot) = node.founded_by.get_mut(count) {
        *spot = *wallet.address();
    }
    node.founders += 1;
    Ok(())
}

/// Stands as a leader in an area.
/// Accounts: `[s,w]` payer, `[s]` wallet, member, `[w]` config, area, `[w]` new node, system program
pub fn add_leader(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [payer, wallet, member, config, area, node, _system_program, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    ensure(load_own(program, member, wallet)?.is_verified(), Error::NotVerified)?;
    let up = load::<Node>(program, area)?;
    ensure(up.founders == FOUNDERS && up.area == up.stream.id, Error::AreaNotOpen)?;

    let node = add(program, payer, config, node, wallet.address())?;
    node.area = up.area;
    node.parent = up.parent;
    node.level = up.level;
    node.founders = FOUNDERS;
    Ok(())
}

/// Publishes the projects a node funds, with weights that add up to 144.
/// Anyone can call `route` before a change, so earlier support follows the earlier list.
/// Accounts: `[s]` owner, `[w]` node. Data: lines of project id (u32) and weight (u8), sorted by id
pub fn set_list(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let [owner, node, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let node = load::<Node>(program, node)?;
    check_owner(&node.stream, owner)?;
    let (list, lines, total) = read_list(data)?;
    ensure(total == SQUARE, Error::MustWeigh144)?;
    node.list = list;
    node.lines = lines as u8;
    Ok(())
}

fn add<'a>(
    program: &Address,
    payer: &AccountView,
    config: &mut AccountView,
    node: &'a mut AccountView,
    owner: &Address,
) -> Result<&'a mut Node, ProgramError> {
    let config = load::<Config>(program, config)?;
    config.nodes += 1;
    let id = config.nodes;
    let (node, _) = create::<Node>(program, payer, node, &id.to_le_bytes())?;
    node.stream.begin(id, owner, config, NODES)?;
    Ok(node)
}

/// Finds an open node among the accounts, and returns its area, the area above it, and its level
fn place(program: &Address, nodes: &mut [AccountView], id: u32) -> Result<(u32, u32, u8), ProgramError> {
    for account in nodes {
        let node = load::<Node>(program, account)?;
        if node.stream.id == id {
            ensure(node.founders == FOUNDERS, Error::AreaNotOpen)?;
            return Ok((node.area, node.parent, node.level));
        }
    }
    Err(Error::MissingRecipient.into())
}
