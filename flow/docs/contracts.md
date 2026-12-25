# For developers

| Folder | What it holds |
| --- | --- |
| [evm](../evm) | `Splitter.sol`, its tests and gas measurements |
| [antelope](../antelope) | `splitter.cpp` for Telos, Vaulta, WAX and similar chains |
| [site](../site) | This site, built with Vite and Preact |
| [keeper](../keeper) | The robot that splits waiting tokens |
| [docs](../docs) | These pages |

## EVM

```solidity
constructor(address owner, Recipient[] recipients, bool allCoins, address[] coins)
struct Recipient { address to; uint32 share; }   // Shares total 1,000,000
```

| Function | Who | What it does |
| --- | --- | --- |
| *(send the coin)* | Anyone | Divides it |
| `split(coin)`, `splitMany(coins)` | Anyone | Divides everything held. The zero address is the network's coin |
| `claim(coin, to)` | Anyone | Delivers a share that was set aside |
| `setRecipients(list)` | Owner | Replaces the list |
| `setCoins(all, coins, on)` | Owner | Chooses the coins |
| `withdraw(coin, to, amount)` | Owner | Takes out a coin that isn't split |
| `transferOwner(next)`, `acceptOwner()` | Owner, then the next one | Hands over in two steps |
| `lock()` | Owner | Removes the owner for good |
| `recipients()`, `settings()`, `waiting(coin)`, `owed(coin, to)` | Reading | |

Choices worth knowing:

- **The list is stored as contract code**, not in storage slots. Reading 20 recipients costs one code read instead of 20 storage reads. Each change makes a new list, and old ones stay readable with `recipientsAt`.
- **`Split` events form a chain.** Each names its list and the block of the split before it. A page can walk back through the history with single-block queries, which free servers allow. On Arbitrum, contracts see Ethereum's block number, so the site searches a range there instead.
- **Low gas never skips a split silently.** With 2,300 gas or less, which old contracts send, the payment waits. With any other shortage it fails. Otherwise wallets would estimate the cheaper path and nobody would be paid.
- **One bad recipient can't block the rest.** Each transfer has a gas limit, and a failed one is set aside.
- **Tokens that take a fee on transfer** work. Recipients get their share minus that fee.

```sh
cd flow/evm && forge test
```

## Antelope

| Action | Parameters |
| --- | --- |
| `setsplit` | `recipients`: list of `{to, share, memo}`, shares totalling 1,000,000 |
| `setcoins` | `all`, `coins`: list of `{contract, code}` |
| `split` | `contract`, `quantity`: divides coins the account already holds |
| `clear` | Deletes the settings |

All of them need the account's own permission. The contract answers `*::transfer`, and needs `eosio.code` on the account's active permission. It divides the payment, not the account's whole balance. It ignores money from system accounts, such as an unstake.

```sh
cd flow/antelope && npm install && ./build.sh test && npm test
```

XPR Network and other Antelope chains can use the same contract with their own tools. The site doesn't list them yet.

## The site

```sh
cd flow/site && npm install && npm run dev
```

After changing a contract, build it and run `npm run contracts` to copy it into the site. The checks on GitHub compile both contracts again and fail if the site holds anything else.

To run the site on your own fork, open **Settings → Pages**, choose **GitHub Actions** as the source, and push to `master`.
