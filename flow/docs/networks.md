# Networks compared

| Network | Splits by itself | Fee for creating it | Fee per payment |
| --- | --- | --- | --- |
| Telos, Vaulta, WAX | Every coin and token | Storage, bought once and partly refundable | None |
| Base, OP Mainnet, Arbitrum | ETH | Usually cents | Usually below a cent |
| Polygon, Gnosis, Celo, Avalanche, BNB Smart Chain | The network's coin | Usually cents | Usually below a cent |
| Telos EVM | TLOS | Usually cents | Usually below a cent |
| XRPL EVM | XRP | Usually cents | Usually below a cent |
| Rootstock | Bitcoin, as RBTC | Up to a few dollars | Cents |
| Ethereum | ETH | From cents to tens of dollars | From cents to several dollars |

Fees move with demand. The setup page reads the current ones from the network.

## Which one to choose

- **You're paid in many different tokens:** Telos, Vaulta or WAX.
- **You're paid in USDC:** Base, with the [keeper](automatic.md).
- **You're paid in ETH:** Base, OP Mainnet or Arbitrum.
- **You're paid in XRP or bitcoin:** XRPL EVM or Rootstock. Payers first have to move their coins there. The main XRP Ledger and Bitcoin can't run a contract like this.

## Paying from an exchange

An exchange may send with a fixed amount of gas that is too small for a split. The payment then fails, and the exchange returns or holds it. Withdraw to your own wallet first, and pay the splitter from there. Tokens such as USDC don't have this problem.

On Telos, Vaulta and WAX, a recipient can be an exchange account. Enter the memo the exchange gave you, or it won't know whose money it is.

## Why Solana, Sui and Stacks aren't here

On those networks, no contract is told when coins arrive, not even the network's own coin. Every single payment would need someone to press Split. The [wider Effective Collective contracts](../README.md) do cover them.
