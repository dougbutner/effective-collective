# How it works

```
payer ──► splitter ──┬── 50%      ──► Food garden
                     ├── 33.3333% ──► Clean water
                     └── 16.6667% ──► School
```

The splitter is a small contract. It holds a list of addresses and shares, and it follows one rule: divide what arrives, by the list.

## Exact shares

Shares are stored as parts per million, so 33.3333% is 333,333. Each recipient gets the amount times their share, rounded down to the coin's smallest unit. The last recipient gets everything that is left. So:

- the parts always add up to the payment
- nothing stays in the splitter
- rounding moves less than one smallest unit per recipient, for example less than 0.000001 USDC

## Three ways a payment arrives

| What is paid | What happens |
| --- | --- |
| Any coin on Telos, Vaulta or WAX | Divided inside the payment |
| The network's own coin on an EVM network, such as ETH, POL or XRP | Divided inside the payment |
| A token on an EVM network, such as USDC | Waits until someone calls `split`. See [Automatic token splits](automatic.md) |

## When a recipient can't be paid

- **EVM networks:** the others are still paid. The missing share is set aside for that recipient alone, and anyone can press **Try again** to deliver it later.
- **Telos, Vaulta and WAX:** the whole payment is refused, and the payer keeps their money.

## One splitter can pay another

A recipient can itself be a splitter, so money can flow through several levels: a region divides between towns, and each town between projects. Keep it to a few levels, because each one uses more gas. On Telos, Vaulta and WAX the network stops a chain that goes too deep and refuses the payment.

## Who controls it

| | EVM networks | Telos, Vaulta and WAX |
| --- | --- | --- |
| Where it lives | A new address | On your own account |
| Who can change the list | The owner, or nobody once locked | Whoever holds the account's keys |
| Who can replace the contract | Nobody | Whoever holds the account's keys |
| Who can take coins out | The owner, but only coins that are turned off | Whoever holds the account's keys |

The owner of an unlocked splitter can change the list before the next payment. Recipients who need certainty should ask for a locked one.

## Part of Effective Collective

[Effective Collective](../README.md) also has daily income, support by weight and community levels. This splitter is the simplest part of that idea, and works without the rest.
