# Flow funding

One address gets paid, and every payment is sent on to the addresses you list, in exact percentages.

**[Open the site](https://dougbutner.github.io/effective-collective/)** to list addresses, see the fees, create a splitter, send a test payment and watch recent splits. It also has a map of where crypto payments are allowed.

This is one part of [Effective Collective](../README.md), made to be used alone. It has no members, voting or currency of its own.

| | Networks | Tokens such as USDC | Fee per payment |
| --- | --- | --- | --- |
| [evm](evm) | Base, Ethereum, Polygon and others | Wait until someone, or the [keeper](keeper), presses Split. The network's own coin splits at once | Gas |
| [antelope](antelope) | Telos, Vaulta, WAX | Split inside the payment | None |

## Documentation

- [Getting started](docs/start.md)
- [How it works](docs/how-it-works.md)
- [Automatic token splits](docs/automatic.md)
- [Networks compared](docs/networks.md)
- [Fees](docs/fees.md)
- [Compliance](docs/compliance.md)
- [Safety](docs/safety.md)
- [Solving problems](docs/problems.md)
- [For developers](docs/contracts.md)

The contracts are tested but **not audited**. Start on a test network, then with small amounts.

## Publishing the site

[flow.yml](../.github/workflows/flow.yml) tests everything on each pull request, and publishes the site after a push to `master`. Do this once first: open **Settings → Pages** and choose **GitHub Actions** as the source.
