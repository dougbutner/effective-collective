# Solving problems

## The payment arrived, but nobody was paid

- **It was a token on an EVM network.** Open [your splits](https://dougbutner.github.io/effective-collective/#/splits) and press **Split now**. See [Automatic token splits](automatic.md).
- **It came from another contract that sends very little gas.** It waits in the splitter too. Press **Split now**.
- **The coin is turned off.** Turn it on under **Change this splitter**, then split.

## One recipient got nothing

Their address refused the payment, for example because the token's issuer blocked it. The share is set aside for them. When the problem is solved, press **Try again**. The owner can't take this money or send it elsewhere.

## The payment fails

- **From an exchange:** withdraw to your own wallet first, then pay the splitter.
- **"CoinNotSplit":** this splitter only takes certain coins, and refuses the network's coin.
- **On Telos, Vaulta or WAX:** one recipient refuses payments, or an account is out of RAM. Buy a little RAM for the splitter's account, or change the list.

## My splitter isn't in the list

The site looks through your account's latest 1,500 transactions, or 60 on a few networks. Paste the splitter's address under **Or open any splitter**. Also check that the right network is selected. The link from **Copy a link for recipients** always opens it. If you made it with a multisig, it always has to be opened by its address.

## The history is empty

- Public servers sometimes refuse requests when they're busy. Press **Refresh** after a minute.
- On Rootstock, public servers don't offer past events. Use the explorer link.
- On Arbitrum, the site looks back about four months.

## The wallet doesn't appear

Unlock it and reload the page. On a phone, use the browser inside your wallet app. On Telos, Vaulta and WAX, install [Anchor](https://www.greymass.com/anchor).

## The WAX Cloud Wallet refuses to create the splitter

Cloud Wallet may not allow contracts on its accounts. Create a separate WAX account and use it with Anchor. Anyone can still **pay** the splitter from Cloud Wallet.
