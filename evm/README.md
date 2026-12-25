# Effective Collective on EVM chains

Solidity contracts for [Effective Collective](..): people choose projects once, and projects claim everything that support has earned in one transaction.

They run on Ethereum and its layer 2s, Telos EVM, the XRPL EVM Sidechain (fees in XRP), Rootstock (fees in bitcoin), and other EVM chains.

| Contract | What it does |
| --- | --- |
| [Sum](src/Sum.sol) | The ∑ token (ERC-20), and the daily claim |
| [Verify](src/Verify.sol) | One person, one account: three members vouch for each new one |
| [Projects](src/Projects.sol) | Project registry, elective support, and collecting |
| [Community](src/Community.sol) | Six levels of areas, leaders, and social support |
| [Garden](src/Garden.sol) | Garden Fund: grants approved by stewards, and land registry |

[Flow](src/Flow.sol) holds the weight accounting that Projects and Community share.

## Cost

Measured by `forge test`, including the 21,000 gas every transaction pays:

| Transaction | Gas |
| --- | --- |
| Daily claim | 44,472 |
| Support two projects, first time | 147,553 |
| Swap one of two projects | 72,181 |
| Collect, 1 supporter | 51,540 |
| Collect, 501 supporters | 51,540 |
| Pass social support on to two projects | 56,486 |

Collecting costs the same for any number of supporters. Unchanged lines of a list cost nothing, titles and links are kept in events instead of storage, and the contracts have no settings to read.

A daily claim is still too expensive on Ethereum mainnet for most people. Use a layer 2 or a low-fee chain, or claim once a month: one claim covers up to 30 days.

## Differences from the Antelope version
- **Collecting:** anyone can trigger `collect`, and the project's owner is always the one paid. A project can have its fees paid by someone else
- **Opening an area:** the four founders sign one after another, with `proposeArea` and then `foundArea`
- **No upgrades:** the contracts can't be changed after deployment. The operator can only manage members, stewards and the land registry
- **Pot token:** chosen at deployment

## Support lists
Each line is one number: `id * 256 + weight`. Lists are sorted by id, without repeats. For 100 to project 1 and 44 to project 2, send `[356, 556]`.

For social support, send six ids, community first and world last, with `0` for a skipped level. Its weight moves up to the next level that is set. Six zeros as weights use the default 48, 36, 24, 18, 12, 6.

## Inactive members
A claim keeps support active for 30 days. After that, anyone can call `sync` to pause it. A late `sync` deducts the exact days from what the projects earn next. A project that has already collected and never earns again keeps the difference, so run `sync` regularly.

The pot works differently: a deposit is divided between everyone counted at that moment. Run `sync` for inactive members before a large deposit.

## Build and test

Needs [Foundry](https://getfoundry.sh). The libraries (forge-std and [Solady](https://github.com/Vectorized/solady)) are included.

```sh
forge test
```

The tests include random activity compared with a plain ledger that pays every project every day.

## Deploy

```sh
cp .env.example .env   # Fill it in, then
source .env            # or export each value
forge script script/Deploy.s.sol:Deploy --rpc-url $RPC_URL --broadcast --interactives 1
```

## Try it on a testnet
This deploys everything with a test token, and uses every main feature with five test members. Use a new key that only holds test coins:

```sh
export TRIAL_KEY=0x...                 # Pays for everything
export MEMBER_GAS=300000000000000000   # Coins for each member's gas, in wei
forge script script/Trial.s.sol:Trial --rpc-url $RPC_URL --broadcast --slow
```

These contracts have not been audited or run with real money. Use a testnet first. Results are in [TESTNETS.md](../TESTNETS.md#evm).
