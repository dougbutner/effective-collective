# Safety

> The contracts pass their tests, but nobody independent has audited them. Use a test network first, and then only amounts you can afford to lose.

They have divided payments correctly on two public test networks, where anyone can check:

| Network | Payment | Shares |
| --- | --- | --- |
| Telos testnet | [3 TLOS](https://explorer-test.telos.net/transaction/e4b4052aacb893ac34a525b567820a2cc52781a03df168bf034ccba5b5658464) | 1.5, 0.9 and 0.6 |
| Telos EVM testnet | [3 TLOS](https://testnet.teloscan.io/tx/0xabe4f7c3e35ac014cc3d6751920e2a226bbcd86b4f975d4f456bc90358569af4) | 1.5, 0.9 and 0.6 |
| Telos EVM testnet | [100 of a test token](https://testnet.teloscan.io/tx/0xcd28f40f24cc630838cb116028207af92af172b82aae25f3b9ca3df9b3e64831) | 50, 30 and 20 |

## Before you create a splitter

- Copy every address from its owner, and compare the first and last six characters.
- Ask recipients for an address on **this** network. An exchange deposit address may not work.
- Send a small test payment, and ask each recipient whether it arrived.

## Protect the owner account

On EVM networks, the owner can change the list. A thief with the owner's key could send the next payments to themselves. For larger amounts:

- make a multisig, such as [Safe](https://safe.global/), the owner, or
- lock the list when you're sure of it.

On Telos, Vaulta and WAX, the account's keys control everything. For a list that others rely on, let several people share the active and owner permissions.

## Coins on Telos, Vaulta and WAX

Anyone can create a token there and send it to you. A split runs with your account's permission, so a hostile token could use up your account's free storage. It can't take your coins. Choose **certain coins** unless you need all of them.

## What the contract can't do

- It can't take back a payment.
- It can't tell who someone is, or check sanctions.
- It can't split NFTs. On Telos, Vaulta and WAX they stay in the account. On EVM networks **never send an NFT to a splitter**, because it can't come out again.
- The EVM contract can't be upgraded, by anyone.

## What this site can see

There is no server. Your browser talks directly to the network's public servers, to [DefiLlama](https://defillama.com/) for coin prices, and to your wallet. Those servers can see your internet address and which accounts you look up. Your list and names are stored only in your browser.
