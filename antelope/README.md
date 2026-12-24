# Effective Collective on Antelope

| Contract | What it does | Default account |
| --- | --- | --- |
| [sumtoken](sumtoken) | The ∑ token (`SUM`), and the daily claim | `effectivesum` |
| [verify](verify) | One person, one account: three members vouch for each new one | `effectiveids` |
| [projects](projects) | Project registry, elective support, and collecting | `effectiveprj` |
| [community](community) | Six levels of areas, leaders, and social support | `effectivecom` |
| [garden](garden) | Garden Fund: grants approved by stewards, and land registry | any |

[common](common) holds the shared settings and the weight accounting.

## How funding flows

```
member ── support (weights) ──────────────► project ── collect ──► ∑ minted to the owner
       └─ support (levels) ──► area/leader ── route ──▲
```

Nothing runs daily. A weight of 1 earns 1 ∑ per day, and each project works out what it is owed when it collects.

**Weights can also divide other tokens.** After `setpot`, transfer that token to `projects` or `community` with the memo `pot`, and it is divided by weight. Division rounds down to the token's smallest unit. Build with `CDT_FLAGS=-DEC_MINTS=0` to use weights only for this, without minting ∑ for projects.

**Inactive members.** A claim keeps support active for 30 days. After that, anyone can call `sync` to pause it. A late `sync` deducts the exact days from what the projects earn next. A project that has already collected and never earns again keeps the difference, so run `sync` regularly, for example from a daily script. `resume` restarts the saved list.

## Cost

| Action | Rows written |
| --- | --- |
| `claim` | 3, always |
| `support` | 2, plus 1 for each project that changed. Unchanged lines are skipped |
| `collect` | 1, plus the mint (2), for any number of supporters |
| `route` | 1, plus 1 per project on the list |

Settings are compiled in, so no action reads a config table.

## Build and test

Needs [Antelope CDT 4.1](https://github.com/AntelopeIO/cdt/releases) and Node.js 22.

```sh
npm install
npm run build
npm test
```

The tests run the compiled contracts in an emulator ([VeRT](https://www.npmjs.com/package/@vaulta/vert)). They include random activity compared with a plain ledger that pays every project every day. They don't measure CPU or RAM on a real chain.

## Deploy

1. Create the accounts. To use other names, set them when building: `CDT_FLAGS='-DEC_TOKEN="mytoken11111"'` (see [common/config.hpp](common/config.hpp)).
2. Deploy each contract, and add `eosio.code` to the active permission of `projects`, `community` and `garden`.
3. Call `create` on sumtoken, `seed` on verify with the founding members, and `addworld` on community.

The account that deploys a contract manages it, for example to remove false members with `revoke`. Use a multisig if several people share this. For elections and more accountability, see [Tetra](https://know.tetra.earth).

These contracts run on the [Telos testnet](../TESTNETS.md#antelope). They have not been audited or run with real money. Use a testnet first.

## Try it on a testnet
Make an account on the [Telos testnet](https://app.telos.net/testnet/developers), and save its private key as `{"key": "..."}` in `~/testnet/telos.json`. Put that account first in [testnet/accounts.js](testnet/accounts.js) and choose unused names for the others. It pays for everything. Build the contracts, then run:

```sh
node testnet/deploy.js        # Creates test accounts and deploys
node testnet/run.js           # Members join, claim and support
node testnet/run.js funds     # Divides a pot and pays a grant
node testnet/run.js collect   # A day or more later: collects the ∑ earned
```
