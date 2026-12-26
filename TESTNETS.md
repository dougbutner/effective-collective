# Testnet results
The contracts run on public test networks, where coins have no value. On every network marked "Works", each feature below was used with real transactions, by five test members and two test projects.

| Technology | Network | Result |
| --- | --- | --- |
| **Antelope** | Telos testnet | Works |
| **Sui** | Sui testnet | Works |
| **Stacks** | Stacks testnet | Works |
| **EVM** | XRPL EVM testnet | Passes on a local network. Paused, because the bridge for test coins is stuck |
| **Solana** | Solana devnet | Works |

## What was tested
- **Membership:** the first four members are added, and the fifth joins with three vouches
- **Daily claim:** works once a day. A second claim and a claim by someone unverified are refused
- **Support:** two members choose projects with weights. More than 144 is refused
- **Nations:** four members found a nation inside the world, and one of them sends social support to it
- **The pot:** two deposits are divided by weight. Projects received exactly the expected amounts: 4,280 and 1,360 of every 5,760, minus rounding and what waits in the world's node
- **Collecting twice:** refused
- **Garden Fund:** a grant is paid after two stewards approve it
- **Collecting ∑:** support earns ∑ once per day, so this ran after midnight UTC. After one day, the projects collected exactly the 244 and 44 ∑ that their supporters had assigned
- **Passing on ∑ from a nation:** the test nation earns 138 ∑ a day, and only whole multiples of 144 move. On the second day it passed on 144, so the projects collected exactly 340 and 92 ∑

## Found and fixed
On Antelope, a finished Garden Fund grant could pass its number on to the next one. An approval meant for the first grant could then have counted for the second. Numbers are now never used again.

## Addresses

### Antelope
Look up accounts on the [Telos testnet explorer](https://explorer-test.telos.net).

| Contract | Account |
| --- | --- |
| sumtoken | [effectivesum](https://explorer-test.telos.net/account/effectivesum) |
| verify | [effectiveids](https://explorer-test.telos.net/account/effectiveids) |
| projects | [effectiveprj](https://explorer-test.telos.net/account/effectiveprj) |
| community | [effectivecom](https://explorer-test.telos.net/account/effectivecom) |
| garden | [effectivegdn](https://explorer-test.telos.net/account/effectivegdn) |

A daily claim used 160 to 410 µs of CPU. To repeat the test, see [antelope/testnet](antelope/testnet).

### EVM
The [test script](evm/script/Trial.s.sol) passes on a local network. It has not run on a public one yet.

### Sui
Package [`0x7e7bf63c46236f2c20be2a8e696764d69ba06b208efa60d3b9ab2868f13265ac`](https://suiscan.xyz/testnet/object/0x7e7bf63c46236f2c20be2a8e696764d69ba06b208efa60d3b9ab2868f13265ac)

| Action | Fee |
| --- | --- |
| Publish | 1.25 SUI |
| Claim | 0.0023 SUI |
| Support two projects | 0.0031 SUI |
| Collect | 0.0020 SUI |

### Solana
Program [`Hezf46svb3kFdqDoHkDop7X2wEonW4WmeLFa4zvmUa1T`](https://explorer.solana.com/address/Hezf46svb3kFdqDoHkDop7X2wEonW4WmeLFa4zvmUa1T?cluster=devnet)

| Action | Compute units |
| --- | --- |
| Claim | 1,718 |
| Support two projects | 1,304 |
| Collect, with a pot | 2,039 |

Deploying cost 0.17 SOL, almost all of it a deposit for storage. To repeat the test, see [solana/testnet](solana/testnet).

### Stacks
Deployed by [`ST3SWWKRMKBG5Q2HJK3GZ0C2WEP77PDYJHJG6VW3F`](https://explorer.hiro.so/address/ST3SWWKRMKBG5Q2HJK3GZ0C2WEP77PDYJHJG6VW3F?chain=testnet), under the names `sip-010-trait`, `pot-token`, `verify`, `sum`, `collective` and `garden`.

Since Stacks 4.1, the network refuses contracts that ask for a specific Clarity version. Deploy without one.
