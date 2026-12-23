# Where Effective Collective can run

The design needs four things from a blockchain: contracts that store data, a custom token, access to the current time, and low fees, because people claim often. Checked in December 2026.

| Target | Language | Fit | Covers |
| --- | --- | --- | --- |
| **Antelope** | C++ | Built, in [antelope](antelope) | Telos, XPR Network, Vaulta, WAX. Usually no fee per transaction for users |
| **EVM** | Solidity | Good | Ethereum and its layer 2s, Telos EVM, and the XRP and Bitcoin sidechains below |
| **Solana** | Rust | Good | Solana |
| **Sui** | Move | Good | Sui |
| **Stacks** | Clarity | Good, secured by Bitcoin | Bitcoin layer |

## XRP
- **XRP Ledger itself: not yet.** Mainnet has built-in features such as escrow, but doesn't run custom contracts. Smart Escrows are [still in development](https://xrpl.org/resources/known-amendments), and Hooks are a [test network preview](https://xora.finance/blog/xrp-smart-contracts-2026).
- **XRPL EVM Sidechain: yes.** It runs Solidity with XRP for fees, and has been [live since June 2025](https://ripple.com/insights/xrpl-evm-sidechain-mainnet-is-live/). Few people use it so far: it held [about $26,000 in July 2026](https://crypto.news/xrpl-evm-sidechain-one-year-tvl-reality/).
- **XPR Network** is a different chain with a similar name. It is an Antelope chain, and the one Tetra's documentation uses.

## Bitcoin
- **Bitcoin itself: no.** Its scripts can lock and unlock coins, but can't keep the shared, changing records that weights need.
- **Rootstock: yes.** It runs Solidity with bitcoin for fees, and is [merge-mined with Bitcoin](https://www.spark.money/tools/bitcoin-sidechain-comparison).
- **Stacks: yes.** It uses its own language, Clarity, so it needs its own version. Its transactions [settle on Bitcoin](https://www.spark.money/tools/bitcoin-sidechain-comparison).
- Both rely on a group of signers to move bitcoin in and out. That is a trust that Bitcoin itself doesn't ask for.

## Banks and SWIFT
Money in a bank account can follow the same weights through a payment file. See [fiat](fiat).

## Repositories
One per technology, not one per chain, because the same contract runs on every chain of its kind:

1. **EVM.** Reaches the most chains, including the ones for XRP and Bitcoin
2. **Solana**
3. **Sui**
4. **Stacks**

Fees change the design outside of Antelope. A claim that is free on Telos may cost more than it is worth on Ethereum mainnet, so layer 2s are the realistic choice there.
