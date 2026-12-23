//! Effective Collective: claimable flow funding.
//!
//! Support is stored as a weight on the recipient, never as a stream of transfers. Each
//! recipient works out what it is owed when it collects, so the cost is the same for one
//! supporter or one million, and nothing runs daily.
//!
//! The first byte of an instruction chooses the function. Each function lists its accounts
//! in order. `[w]` is writable, `[s]` has signed.
#![no_std]

mod community;
mod error;
mod flow;
mod garden;
mod members;
mod projects;
mod setup;
mod state;

use pinocchio::{
    error::ProgramError, no_allocator, nostd_panic_handler, program_entrypoint, AccountView, Address, ProgramResult,
};

program_entrypoint!(process);
no_allocator!();
nostd_panic_handler!();

pub fn process(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let (instruction, data) = data.split_first().ok_or(ProgramError::InvalidInstructionData)?;
    match instruction {
        // Every day
        0 => members::claim(program, accounts),
        1 => projects::support(program, accounts, data),
        2 => community::support(program, accounts, data),
        3 => projects::collect(program, accounts),
        4 => community::route(program, accounts),
        5 => flow::resume(program, accounts, data),
        6 => flow::sync(program, accounts, data),
        7 => flow::fund(program, accounts, data),

        // Members
        10 => members::join(program, accounts, data),
        11 => members::vouch(program, accounts),
        12 => members::seed(program, accounts),
        13 => members::revoke(program, accounts),

        // Projects, areas and leaders
        20 => projects::add(program, accounts),
        21 => projects::close(program, accounts),
        22 => projects::describe(program, accounts),
        23 => flow::set_owner(program, accounts, data),
        24 => community::propose_area(program, accounts, data),
        25 => community::found_area(program, accounts),
        26 => community::add_leader(program, accounts),
        27 => community::set_list(program, accounts, data),

        // Garden Fund
        30 => garden::propose(program, accounts, data),
        31 => garden::approve(program, accounts),
        32 => garden::cancel(program, accounts),
        33 => garden::set_stewards(program, accounts, data),
        34 => garden::set_plot(program, accounts),

        // Setup
        40 => setup::start(program, accounts, data),
        41 => setup::set_operator(program, accounts, data),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}
