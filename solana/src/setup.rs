//! Starts a collective, once.

use crate::{
    community::{FOUNDERS, WORLD, WORLD_ID},
    error::{ensure, Error},
    flow::NODES,
    members::check_operator,
    state::*,
};
use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};
use pinocchio_token::{
    instructions::{AuthorityType, SetAuthority},
    state::{Account as TokenAccount, Mint},
};

/// Creates the settings, the world, and the Garden Fund, and takes over the ∑ currency.
/// The program's own key signs, so nobody else can start it first. Whoever pays is the operator,
/// and keeps the world's list of projects until `set_owner` hands it over.
/// Accounts: `[s]` this program, `[s,w]` operator, `[w]` new config, `[w]` new world node,
/// `[w]` new garden, `[w]` ∑ currency, system program, token program, and to have a pot: a token
/// account that belongs to config. Data: 1 if support creates new ∑, 0 if it only divides the pot
pub fn start(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let [this, operator, config_account, world, garden, sum, _system_program, _token_program, pot @ ..] = accounts
    else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    signed(this)?;
    ensure(this.address() == program, Error::WrongAccount)?;
    let &[mints @ 0..=1] = data else {
        return Err(ProgramError::InvalidInstructionData);
    };

    let config_address = *config_account.address();
    let (config, bump) = create::<Config>(program, operator, config_account, &[])?;
    config.bump = bump;
    config.mints = mints;
    config.operator = *operator.address();
    config.sum = *sum.address();
    config.nodes = WORLD_ID;
    if let Some(pot) = pot.first() {
        let token = TokenAccount::from_account_view(pot)?;
        ensure(
            pot.owned_by(&pinocchio_token::ID)
                && *token.owner() == config_address
                && token.amount() == 0
                && !token.has_close_authority()
                && !token.has_delegate(),
            Error::WrongAccount,
        )?;
        config.pot = *pot.address();
        config.pot_mint = *token.mint();
    }

    let (node, _) = create::<Node>(program, operator, world, &WORLD_ID.to_le_bytes())?;
    node.stream.begin(WORLD_ID, operator.address(), config, NODES)?;
    node.area = WORLD_ID;
    node.level = WORLD;
    node.founders = FOUNDERS;

    let (garden, bump) = create::<Garden>(program, operator, garden, &[])?;
    garden.bump = bump;

    {
        let mint = Mint::from_account_view(sum)?;
        ensure(
            sum.owned_by(&pinocchio_token::ID)
                && mint.decimals() == 0
                && mint.supply() == 0
                && !mint.has_freeze_authority(),
            Error::BadCurrency,
        )?;
    }
    SetAuthority::new(sum, operator, AuthorityType::MintTokens, Some(&config_address)).invoke()
}

/// Hands the operator role to another account.
/// Accounts: `[s]` operator, `[w]` config. Data: new operator
pub fn set_operator(program: &Address, accounts: &mut [AccountView], mut data: &[u8]) -> ProgramResult {
    let [operator, config, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    check_operator(program, config, operator)?;
    load::<Config>(program, config)?.operator = Address::new_from_array(take(&mut data)?);
    Ok(())
}
