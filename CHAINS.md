# Where Effective Collective can run

The design needs four things from a blockchain: contracts that store data, a custom token, access to the current time, and low fees, because people claim often. Checked in December 2026.

| Target | Language | Fit | Covers |
| --- | --- | --- | --- |
| **Antelope** | C++ | Built, in [antelope](antelope) | Telos, XPR Network, Vaulta, WAX. Usually no fee per transaction for users |
| **EVM** | Solidity | Built, in [evm](evm) | Ethereum and its layer 2s, Telos EVM, and the XRP and Bitcoin sidechains below |
| **Solana** | Rust | Built, in [solana](solana) | Solana |
| **Sui** | Move | Built, in [sui](sui) | Sui |
| **Stacks** | Clarity | Built, in [stacks](stacks) | Bitcoin layer |

## XRP
- **XRP Ledger itself: not yet.** Mainnet has built-in features such as escrow, but doesn't run custom contracts. Smart Escrows are [still in development](https://xrpl.org/resources/known-amendments), and Hooks are a [test network preview](https://xora.finance/blog/xrp-smart-contracts-2026).
- **XRPL EVM Sidechain: yes.** It runs the [evm](evm) contracts with XRP for fees, and has been [live since June 2025](https://ripple.com/insights/xrpl-evm-sidechain-mainnet-is-live/). Few people use it so far: it held [about $26,000 in July 2026](https://crypto.news/xrpl-evm-sidechain-one-year-tvl-reality/).
- **XPR Network** is a different chain with a similar name. It is an Antelope chain, and the one Tetra's documentation uses.

## Bitcoin
- **Bitcoin itself: no.** Its scripts can lock and unlock coins, but can't keep the shared, changing records that weights need.
- **Rootstock: yes.** It runs the [evm](evm) contracts with bitcoin for fees, and is [merge-mined with Bitcoin](https://www.spark.money/tools/bitcoin-sidechain-comparison).
- **Stacks: yes.** It uses its own language, Clarity, so it has its own version in [stacks](stacks). Its transactions [settle on Bitcoin](https://www.spark.money/tools/bitcoin-sidechain-comparison).
- Both rely on a group of signers to move bitcoin in and out. That is a trust that Bitcoin itself doesn't ask for.

## Banks and SWIFT
Money in a bank account can follow the same weights through a payment file. See [fiat](fiat).

## Folders
Everything is in this repository, with one folder and one README per technology. There isn't one per chain, because the same contracts run on every chain of a kind.

The contracts have been tried on public test networks, see [TESTNETS.md](TESTNETS.md). None have been audited or run with real money yet.

## Which one to choose

| Chain | One daily claim | Best for |
| --- | --- | --- |
| **Antelope** | Usually no fee | Daily claims by many people |
| **Solana** | 1,713 compute units | Low fees, after a storage deposit of about 0.0011 SOL per member |
| **Sui** | About 0.0023 SUI | Low fees, and apps that pay fees for their users |
| **Stacks** | 0.08% of a block | Holding the pot in bitcoin, as sBTC |
| **EVM** | 44,472 gas | Layer 2s. Too expensive on Ethereum mainnet for most people |

These were measured on local networks. Fees change with demand on each chain.
