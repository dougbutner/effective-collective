# Fiat layer

Uses the same weights to divide money in a normal bank account.

People choose projects on-chain as usual. Someone holds the money in a bank account, and this tool turns the weights into a payment file. The bank then pays every project, over SWIFT when the payment crosses borders.

```
weights on-chain ──► weights.json ──┐
                                    ├──► payments.xml ──► your bank ──► projects
bank.json (private) ────────────────┘
```

## Use it

Needs Node.js 22, with nothing to install.

```sh
# 1. Read the weights from an Antelope chain
node cli.js weights --rpc https://your-node --out weights.json

# 2. Write the payment file
node cli.js pay --weights weights.json --bank bank.json \
  --amount 5000.00 --currency EUR --period 2027-01 --date 2027-01-31 --out payments.xml
```

Try step 2 with the files in [example](example). The tool never moves money: a person checks the file and approves it at the bank.

`weights.json` is a plain list of project ids and weights, so any other chain can supply it.

## What it takes care of
- The payments add up to exactly the amount, to the cent
- A project without bank details is **held**: its share stays in the account and is listed, and nobody else receives it
- Bank details stay in `bank.json` on your computer, and never go on-chain
- IBANs are checked for typing mistakes, and town and country are required, as they now are for [cross-border payments](https://www.swift.com/news-events/news/iso-20022-bytes-payments-call-action-november-2026)
- The same period always gives the same payment references, and an existing file is never replaced

## What to know first
- **Ask your bank.** The file is ISO 20022 `pain.001.001.09`. Many banks accept it from business accounts, but each has its own extra rules, so send a test file first
- **Someone is trusted.** On-chain, projects claim and nobody can stop them. Here, whoever holds the account must approve the payments. Anyone can compare the payments with the public weights, but only after the fact
- **The law applies.** Holding and paying out other people's money can need a license or a registered organization, depending on the country
- Only currencies with two decimals are supported

## Other ways to connect to fiat

| Way | Possible today | What it needs |
| --- | --- | --- |
| **Payment file to a bank** (this tool) | Yes | A business bank account that accepts bulk payment files |
| **Stablecoin in the pot** | Yes, on chains that have one | Nothing new: the contracts already divide any token, and projects claim it themselves. Each project exchanges it for local money |
| **Payment company** such as Wise or Stripe | Yes, not built | A business account, and a small program that sends the same plan to their service |
| **Connecting to SWIFT directly** | Not realistic | SWIFT serves banks, and companies reach it [through their bank](https://www.swift.com/our-solutions/corporates/corporates-frequently-asked-questions-answered) |
| **SWIFT's own blockchain ledger** | Not open | A [pilot between 17 banks](https://www.theblock.co/post/407687/swift-launches-blockchain-ledger-for-tokenized-deposit-pilot-with-17-banks) since July 2026 |

The stablecoin pot is the closest to true flow funding, because nobody stands between the weights and the money. The payment file is for people and projects who only use banks.
