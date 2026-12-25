# Fees

This site and the contracts charge nothing. You only pay the network.

## EVM networks

A fee is the gas a transaction uses, times the gas price at that moment.

| Transaction | Gas with 2 recipients | With 5 | With 20 | Who pays |
| --- | --- | --- | --- | --- |
| Create the splitter | 1.4 million | 1.7 million | 2.3 million | You, once |
| Pay the network's coin, split included | 46,000 | 70,000 | 187,000 | The payer |
| Split a waiting token | 59,000 | 92,000 | 260,000 | Whoever presses Split |

These come from the [gas tests](../evm/snapshots/GasTest.json), plus the 21,000 gas every transaction pays. Creating one also includes the cost of its data, so that row is rounded up. Two things add to them:

- **Empty addresses:** the first payment of the network's coin to an address that never held any costs 25,000 gas more. The preview counts these for you.
- **Real tokens:** USDC and similar tokens check a block list on every transfer, so splitting them costs roughly 40,000 gas plus 22,000 per recipient.

On Base and OP networks, the preview also includes the fee for storing your transaction on Ethereum.

### How good is the preview?

- **Creating:** the network itself calculates the gas for your exact list. Only the price can still change.
- **Payments before you create it:** worked out from the measurements above.
- **Payments afterwards:** the network calculates the exact transaction.

Your wallet may show a higher maximum. That is a limit, and you get the difference back.

## Telos, Vaulta and WAX

Payments are free. Each account gets an allowance of CPU and network use by staking coins, and the payer's allowance covers the split.

Creating the splitter needs about 225 KB of storage, called RAM, which you buy at the market price. When you remove the contract you can sell the RAM again, at that day's price.

Keep a little RAM free. Each recipient who never held a token before takes 240 bytes, which your account pays for.
