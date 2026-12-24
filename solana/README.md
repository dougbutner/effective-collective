# Effective Collective on Solana

A Rust program for [Effective Collective](..): people choose projects once, and projects claim everything that support has earned in one transaction.

It is written with [Pinocchio](https://github.com/anza-xyz/pinocchio), which uses far less of the network's computation than common frameworks.

| File | What it does |
| --- | --- |
| [members.rs](src/members.rs) | One person, one account: three members vouch for each new one. Also the daily ∑ claim |
| [projects.rs](src/projects.rs) | Project registry, elective support, and collecting |
| [community.rs](src/community.rs) | Six levels of areas, leaders, and social support |
| [garden.rs](src/garden.rs) | Garden Fund: grants approved by stewards, and land registry |
| [flow.rs](src/flow.rs) | The weight accounting that projects and community share |
| [setup.rs](src/setup.rs) | Starts a collective |
| [client](client/index.js) | JavaScript that builds every instruction and reads every account |

## Cost

Measured by `npm run costs`. A transaction can use up to 1,400,000 compute units.

| Transaction | Compute units |
| --- | --- |
| Daily claim | 1,713 |
| Support two projects, first time | 1,300 |
| Swap one of two projects | 1,361 |
| Collect, 1 supporter | 1,944 |
| Collect, 4 supporters | 1,944 |
| Pass social support on to two projects | 835 |
| Support 20 projects at once | 6,018 |

Collecting costs the same for any number of supporters.

The larger cost is the deposit Solana asks for storage, paid once: about 0.0011 SOL for a member, 0.0006 SOL for a project, and 0.0011 SOL for an area (December 2026). Someone else can pay the deposit and the fees for a member. Titles and links are only kept in the transaction history, so they need no deposit.

## Differences from the Antelope version
- **Collecting:** anyone can trigger it, and the project's owner is always the one paid
- **Lists:** up to 20 projects each, because every project that changes takes space in the transaction
- **Accounts:** a transaction names every account it touches. The client works them out
- **Opening an area:** the four founders sign one after another
- **Upgrades:** whoever deploys can upgrade the program. Make it permanent with `solana program set-upgrade-authority --final`

## Support lists
Lists are sorted by id, without repeats. For 100 to project 1 and 44 to project 2:

```js
const client = await createClient(program);
const instruction = await client.supportProjects(wallet, member, [[1, 100], [2, 44]]);
```

`member` is the member's account now, from `readMember`.

For social support, give six ids, community first and world last, with `0` for a skipped level. Its weight moves up to the next level that is set. Without weights, it uses the default 48, 36, 24, 18, 12, 6.

## Inactive members
A claim keeps support active for 30 days. After that, anyone can call `sync` to pause it. A late `sync` deducts the exact days from what the projects earn next. A project that has already collected and never earns again keeps the difference, so run `sync` regularly.

The pot works differently: a deposit is divided between everyone counted at that moment. Run `sync` for inactive members before a large deposit.

## Build and test

Needs [Rust](https://rustup.rs), [Node.js](https://nodejs.org) 22 or newer, and `cargo install solana-cargo-build-sbf`.

```sh
npm install
npm run build
npm test
```

The tests include random activity compared with a plain ledger that pays every project every day.

## Deploy
1. `solana program deploy target/deploy/effective_collective.so`
2. Create the ∑ currency: `spl-token create-token --decimals 0`. Add its name and logo now, because the program takes over the currency in step 4
3. For a pot, create a token account that belongs to `client.config`. Use the original token program: Token-2022 is not supported
4. Send `client.start`, signed by the program's own key in `target/deploy` and by the operator. Choose here whether support creates new ∑
5. Send `client.seed` with the first members. At least four are needed to open an area
6. Send `client.setStewards` for the garden

The operator keeps the world's project list until `client.setOwner` hands it over.

## Try it on devnet
After step 1, this starts the program with a test pot, and uses every main feature with five test members. `OPERATOR` is a key file with about 0.1 test SOL. It pays for everything:

```sh
export OPERATOR=~/.config/solana/id.json
node testnet/run.js
node testnet/run.js collect   # A day or more later: collects the ∑ earned
```

The program runs on [Solana devnet](../TESTNETS.md#solana). It has not been audited or run with real money. Use devnet first.
