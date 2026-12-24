# Effective Collective on Stacks (Bitcoin)

Clarity contracts for [Effective Collective](..): people choose projects once, and projects claim everything that support has earned in one transaction.

[Stacks](https://docs.stacks.co) is a layer for contracts whose history is recorded on Bitcoin. The pot can hold sBTC, a token backed by bitcoin.

| Contract | What it does |
| --- | --- |
| [sum](contracts/sum.clar) | The ∑ token (SIP-010), and the daily claim |
| [verify](contracts/verify.clar) | One person, one account: three members vouch for each new one |
| [collective](contracts/collective.clar) | Projects, six levels of areas, leaders, support, and collecting |
| [garden](contracts/garden.clar) | Garden Fund: grants approved by stewards, and land registry |

## Cost

Fees on Stacks depend on demand and on how much of a block a transaction uses. Measured by `npm run costs`:

| Transaction | Records read | Records written | Share of one block |
| --- | --- | --- | --- |
| Daily claim | 12 | 3 | 0.08% |
| Support two projects, first time | 21 | 4 | 0.14% |
| Swap one of two projects | 20 | 3 | 0.13% |
| Collect, 1 supporter | 12 | 3 | 0.08% |
| Collect, 4 supporters | 12 | 3 | 0.08% |
| Pass social support on to two projects | 12 | 3 | 0.08% |
| Support 144 projects at once | 304 | 145 | 2.03% |

Collecting costs the same for any number of supporters.

## Differences from the Antelope version
- **One contract for projects and community:** calling another contract costs extra on Stacks, so both share `collective`. `social: true` means areas and leaders, `social: false` means projects
- **Collecting:** anyone can trigger `collect`, and the project's owner is always the one paid
- **Opening an area:** the four founders sign one after another, with `propose-area` and then `found-area`
- **No upgrades:** the contracts can't be changed after deployment. The operator can only manage members, stewards and the land registry

## Support lists
Each line is an id and a weight, sorted by id, without repeats. For 100 to project 1 and 44 to project 2:

```clarity
(contract-call? .collective support-projects (list { id: u1, weight: u100 } { id: u2, weight: u44 }))
```

For social support, send six ids, community first and world last, with `u0` for a skipped level. Its weight moves up to the next level that is set. An empty list of weights uses the default 48, 36, 24, 18, 12, 6.

## Inactive members
A claim keeps support active for 30 days. After that, anyone can call `sync` to pause it. A late `sync` deducts the exact days from what the projects earn next. A project that has already collected and never earns again keeps the difference, so run `sync` regularly.

The pot works differently: a deposit is divided between everyone counted at that moment. Run `sync` for inactive members before a large deposit.

## Build and test

Needs [Node.js](https://nodejs.org) 22 or newer.

```sh
npm install
npm test
```

The tests include random activity compared with a plain ledger that pays every project every day.

## Deploy
1. At the top of [collective.clar](contracts/collective.clar), choose `MINTS` (whether support creates new ∑) and `POT` (the token divided by weight). `.pot-token` is only for tests. Without a pot, use `.sum`
2. Remove `pot-token` from `Clarinet.toml`
3. Deploy in this order with [Clarinet](https://docs.stacks.co/clarinet): `sip-010-trait`, `verify`, `sum`, `collective`, `garden`
4. Call `seed` on `verify` with the first members. At least four are needed to open an area
5. Call `set-stewards` on `garden`

Whoever deploys is the operator, and keeps the world's project list until `set-owner` hands it over.

Deploy without a fixed Clarity version. Since Stacks 4.1, the network refuses contracts that ask for one.

These contracts run on the [Stacks testnet](../TESTNETS.md#stacks). They have not been audited or run with real money. Use testnet first.
