# Automatic token splits

On EVM networks, a token such as USDC keeps its balances in its own contract. When someone sends you USDC, only the token's contract runs. Your splitter isn't told, so it can't act. This is true for every splitter on these networks, not just this one.

The tokens wait safely in the splitter until someone calls `split`. **Anyone** can do that, and the money always goes to the list. There are four ways to get it done.

## Press the button

Open [your splits](https://dougbutner.github.io/effective-collective/#/splits). Waiting tokens are listed with a **Split now** button.

## Let a recipient do it

Recipients want to be paid, so they can open the splitter on this site and press the button themselves. They pay the fee, often less than a cent on a layer 2.

## Let GitHub press it for you

This repository includes a small robot, the keeper. It runs on a schedule in GitHub Actions and splits whatever is waiting.

1. Fork this repository.
2. Make a **new** wallet account and send it a little of the network's coin for fees. Don't use an account that holds anything else.
3. In your fork, open **Settings → Secrets and variables → Actions**.
4. Add a **secret** named `KEEPER_KEY` with that account's private key.
5. Add a **variable** named `FLOW_SPLITTERS`:

```json
[
  {
    "chain": "base",
    "splitter": "0xYourSplitter",
    "tokens": ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"],
    "minimum": "10"
  }
]
```

6. Open the **Actions** tab, turn on workflows, and run **Flow keeper** once to check it.

It then runs every hour. `minimum` skips small amounts, so that fees stay low compared to what is split. The names for `chain` are the `key` values in [chains.ts](../site/src/lib/chains.ts).

If the key leaks, a thief gets the fee money in that account and nothing else. GitHub starts scheduled runs late when it is busy, and stops them after 60 days without activity in a public repository, until you turn them on again.

## Use a network where every token is automatic

On Telos, Vaulta and WAX, a token does tell the account it pays. There, the split happens inside the payment for every token, with no fee and no robot.
