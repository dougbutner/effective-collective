use pinocchio::error::ProgramError;

/// Shown by wallets and explorers as a custom error number
#[derive(Clone, Copy)]
#[repr(u32)]
pub enum Error {
    NotSigned = 0,
    WrongAccount = 1,
    NotOperator = 2,
    NotOwner = 3,

    AlreadyJoined = 10,
    TooYoung = 11,
    NotVerified = 12,
    NotPending = 13,
    AlreadyVouched = 14,
    OneVouchPerDay = 15,
    TooManyStrikes = 16,
    AlreadyClaimed = 17,
    NotAMember = 18,

    ClaimFirst = 20,
    NotAscending = 21,
    EmptyWeight = 22,
    TooHeavy = 23,
    MustWeigh144 = 24,
    /// The account of a project, area or leader that changes wasn't sent, or not in order of id
    MissingRecipient = 25,
    RecipientClosed = 26,
    NothingToResume = 27,
    AlreadyPaused = 28,
    AlreadyInSync = 29,
    NothingHasSupport = 30,
    NothingToCollect = 31,
    TooManyLines = 32,

    AreaNotOpen = 40,
    AreaAlreadyOpen = 41,
    AlreadyFounder = 42,
    ParentMustBeHigher = 43,
    NotInsideEachOther = 44,
    NoList = 45,

    NotSteward = 50,
    BadThreshold = 51,
    DuplicateSteward = 52,
    AlreadyApproved = 53,
    BadGrant = 54,
    NotProposer = 55,

    /// The new currency needs no decimals, no supply, and no freeze authority
    BadCurrency = 60,
}

impl From<Error> for ProgramError {
    fn from(error: Error) -> Self {
        ProgramError::Custom(error as u32)
    }
}

/// Stops with an error unless something is true
pub fn ensure(ok: bool, error: Error) -> Result<(), ProgramError> {
    if ok {
        Ok(())
    } else {
        Err(error.into())
    }
}
