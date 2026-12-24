# Effective Collective on Sui

Move contracts for [Effective Collective](..): people choose projects once, and projects claim everything that support has earned in one transaction.

| Module | What it does |
| --- | --- |
| [sum](sources/sum.move) | The ∑ coin, and the daily claim |
| [verify](sources/verify.move) | One person, one account: three members vouch for each new one |
| [projects](sources/projects.move) | Project registry, elective support, and collecting |
| [community](sources/community.move) | Six levels of areas, leaders, and social support |
| [garden](sources/garden.move) | Garden Fund: grants approved by stewards, and land registry |
| [setup](sources/setup.move) | Starts a collective after publishing |

[flow](sources/flow.move) holds the weight accounting that projects and community share.

## Cost

Measured on a local Sui network at its reference price. Every transaction below used 1,000 units of computation, which is the least Sui charges for. The rest of the fee is a storage deposit for new records, and most of it returns when a record is deleted.

| Transaction | Total fee in SUI |
| --- | --- |
| Daily claim, including the new coin | 0.0023 |
| Support two projects, first time | 0.0031 |
| Swap one of two projects | 0.0010 |
| Collect, including the new coins | 0.0020 |
| Pass social support on to two projects | 0.0010 |

Collecting reads one record, so the number of supporters doesn't change its cost. The fee depends on the price validators set, which is different on each network.

An app can pay these fees for its users with [sponsored transactions](https://docs.sui.io/concepts/transactions/sponsored-transactions).

## Differences from the Antelope version
- **Collecting:** anyone can trigger `collect`, and the project's owner is always the one paid
- **Opening an area:** the four founders sign one after another, with `propose_area` and then `found_area`
- **Operator:** whoever holds the `OperatorCap` object. Send it to another account to hand over the role
- **Upgrades:** the account that publishes holds an `UpgradeCap`. Destroy it to make the contracts permanent
- **Pot coin:** chosen as `P` when calling `setup::start`

## Support lists
Send ids and weights as two lists of the same length. Ids are sorted, without repeats. For 100 to project 1 and 44 to project 2, send `[1, 2]` and `[100, 44]`.

For social support, send six ids, community first and world last, with `0` for a skipped level. Its weight moves up to the next level that is set. An empty list of weights uses the default 48, 36, 24, 18, 12, 6.

## Inactive members
A claim keeps support active for 30 days. After that, anyone can call `sync` to pause it. A late `sync` deducts the exact days from what the projects earn next. A project that has already collected and never earns again keeps the difference, so run `sync` regularly.

The pot works differently: a deposit is divided between everyone counted at that moment. Run `sync` for inactive members before a large deposit.

## Build and test

Needs the [Sui CLI](https://docs.sui.io/guides/developer/getting-started/sui-install).

```sh
sui move test
```

The tests include random activity compared with a plain ledger that pays every project every day.

## Deploy

```sh
sui client publish
```

Then call, with the ids that publishing prints:
1. `0x2::coin_registry::finalize_registration<PACKAGE::sum::SUM>` with `0xc` and the `Currency` id, so wallets recognize ∑
2. `verify::seed` with the first members. At least four are needed to open an area
3. `setup::start<P>` with the pot coin's type, whether support creates new ∑, the owner of the world area, and the garden's stewards

These contracts run on the [Sui testnet](../TESTNETS.md#sui). They have not been audited or run with real money. Use testnet first.
