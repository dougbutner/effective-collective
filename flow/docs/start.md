# Getting started

A splitter is one address that divides every payment it receives. You list who should be paid and what share each one gets. After that, people pay the splitter, and the shares go out in exact percentages.

You need a browser wallet and a little of the network's coin for fees. On a test network both are free, so start there.

## 1. Choose a network

On the [setup page](https://dougbutner.github.io/effective-collective/#/setup), pick a network where the people who pay you already have accounts. [Networks compared](networks.md) helps you choose. To practise, use the **Telos testnet** or **Telos EVM testnet**. Their free coins need no sign-up. **Base Sepolia** works too, but its faucets ask you to sign in.

## 2. Log in

Logging in connects your wallet. It shows this site your address and nothing more. The site can't move anything until you approve it in the wallet.

- **EVM networks:** any browser wallet, such as MetaMask or Rabby. On a phone, open the site in your wallet app's own browser.
- **Telos, Vaulta and WAX:** Anchor. The splitter goes on the account you log in with, so use an account you keep just for this.

## 3. List the recipients

Give each one an address and a share. Shares can have up to four decimals and must reach exactly 100%. Names are only for you, and stay in your browser.

You can also paste a list, one recipient per line:

```
0xTheFirstAddress, 60, Rent
0xTheSecondAddress, 40, Food garden
```

> Copy addresses, never type them. A payment to a wrong address can't be called back.

## 4. Choose the coins

- **All coins** divides whatever arrives.
- **Certain coins** divides only the ones you turn on.

## 5. Decide about later changes

On EVM networks you choose between keeping control of the list and locking it for good. On Telos, Vaulta and WAX, whoever holds the account's keys always keeps control.

## 6. Check the fees and create it

The preview shows what it costs to create the splitter, and what each payment will cost. Your wallet then asks you to confirm.

## 7. Test it

Send a small payment with the test form. The recent splits below it show who received what. When the amounts are right, share the address.

**Copy a link for recipients**, next to the address, gives you a page for your recipients. It shows who is paid and the recent splits, and they don't need to log in.

**Tell people which network to use.** An EVM splitter exists on one network only. The same address on another network is not yours to use, and coins sent there may be lost.
