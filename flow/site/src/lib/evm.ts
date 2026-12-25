import {
  type Abi, type Address, type EIP1193Provider, type Hex, type PublicClient, createPublicClient, createWalletClient, custom,
  decodeAbiParameters, encodeDeployData, encodeFunctionData, erc20Abi, fallback, getAddress, getContractAddress, http, isAddress, parseAbi, serializeTransaction,
} from 'viem'
import artifact from '../contracts/evm.json'
import { NATIVE } from './chains.ts'
import { divide } from './shares.ts'
import type { Coin, EvmChain, Fee, Recipient, SplitRecord } from './types.ts'

export const abi = artifact.abi as Abi
const bytecode = artifact.bytecode as Hex
const VERSION = 'flow-splitter-1'
const MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11'

// --- Connections ---

const clients = new Map<string, PublicClient>()

export const viemChain = (chain: EvmChain) => ({
  id: chain.id, name: chain.name, nativeCurrency: { ...chain.coin, decimals: 18 },
  rpcUrls: { default: { http: chain.rpc } }, blockExplorers: { default: { name: 'Explorer', url: chain.explorer } },
})

export function reader(chain: EvmChain, use: 'rpc' | 'logs' = 'rpc'): PublicClient {
  const key = chain.key + use
  if (!clients.has(key)) {
    const urls = (use === 'logs' && chain.logs) || chain.rpc
    clients.set(key, createPublicClient({
      chain: viemChain(chain), transport: fallback(urls.map((url) => http(url, { timeout: 12_000, retryCount: 1 }))),
    }) as PublicClient)
  }
  return clients.get(key)!
}

// --- Wallets: every browser wallet announces itself (EIP-6963) ---

export interface BrowserWallet { id: string; name: string; icon?: string; provider: EIP1193Provider }
const found = new Map<string, BrowserWallet>()

export function watchWallets(onChange: (wallets: BrowserWallet[]) => void): () => void {
  const add = (event: Event) => {
    const { info, provider } = (event as CustomEvent).detail
    found.set(info.rdns, { id: info.rdns, name: info.name, icon: /^data:image\//.test(info.icon) ? info.icon : undefined, provider })
    onChange([...found.values()])
  }
  window.addEventListener('eip6963:announceProvider', add)
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  // Older wallets only leave a global
  const timer = setTimeout(() => {
    const provider = (window as { ethereum?: EIP1193Provider }).ethereum
    if (!found.size && provider) onChange([{ id: 'injected', name: 'Browser wallet', provider }])
  }, 400)
  return () => { window.removeEventListener('eip6963:announceProvider', add); clearTimeout(timer) }
}

export async function connect(wallet: BrowserWallet, silent = false): Promise<Address | undefined> {
  const accounts = await wallet.provider.request({ method: silent ? 'eth_accounts' : 'eth_requestAccounts' })
  return accounts[0] && getAddress(accounts[0])
}

async function signer(chain: EvmChain, wallet: BrowserWallet, account: Address) {
  const client = createWalletClient({ account, chain: viemChain(chain), transport: custom(wallet.provider) })
  if ((await client.getChainId()) !== chain.id) {
    try {
      await client.switchChain({ id: chain.id })
    } catch (error) {
      if (/reject|denied/i.test(String((error as Error).message))) throw error
      await client.addChain({ chain: viemChain(chain) })
      await client.switchChain({ id: chain.id })
    }
  }
  return client
}

async function mined(chain: EvmChain, hash: Hex) {
  const receipt = await reader(chain).waitForTransactionReceipt({ hash, timeout: 180_000 })
  if (receipt.status !== 'success') throw new Error('The network refused this transaction. Nothing was divided, and only the fee was spent.')
  return receipt
}

// --- Checking input ---

/** The address in its standard form, or what is wrong with it */
export function checkAddress(chain: EvmChain, text: string): { address?: Address; error?: string } {
  const to = text.trim()
  if (!isAddress(to, { strict: false })) return { error: 'Not a full address. It should be 0x and 40 more characters' }
  // Mixed capitals are a checksum. Rootstock has its own version of it
  const mixed = /[a-f]/.test(to.slice(2)) && /[A-F]/.test(to.slice(2))
  if (mixed && !isAddress(to) && chain.id !== 30 && chain.id !== 31) return { error: 'There is a typing mistake in this address. Copy it again' }
  const address = getAddress(to.toLowerCase())
  if (address === NATIVE) return { error: 'Coins sent to the zero address are lost' }
  return { address }
}

export async function readToken(chain: EvmChain, address: Address): Promise<Coin> {
  const client = reader(chain)
  const [symbol, decimals] = await Promise.all([
    client.readContract({ address, abi: erc20Abi, functionName: 'symbol' }),
    client.readContract({ address, abi: erc20Abi, functionName: 'decimals' }),
  ])
  return { contract: address, symbol: symbol.slice(0, 12), decimals }
}

export async function balanceOf(chain: EvmChain, coin: Coin, who: Address): Promise<bigint> {
  const client = reader(chain)
  return coin.contract === NATIVE
    ? client.getBalance({ address: who })
    : client.readContract({ address: coin.contract as Address, abi: erc20Abi, functionName: 'balanceOf', args: [who] })
}

// --- Fees ---

export interface Settings { owner: Address; recipients: Recipient[]; allCoins: boolean; coins: Coin[] }

const settingsArgs = (s: Settings) => [
  s.owner, s.recipients.map(({ to, share }) => ({ to: to as Address, share })), s.allCoins, s.allCoins ? [] : s.coins.map((c) => c.contract as Address),
]
const deployData = (s: Settings) => encodeDeployData({ abi, bytecode, args: settingsArgs(s) })

/** What layer 2s built with the OP Stack add for storing the transaction on Ethereum */
async function storageFee(chain: EvmChain, data: Hex): Promise<bigint> {
  if (!chain.opStack) return 0n
  const size = (serializeTransaction({ chainId: chain.id, type: 'eip1559', data, gas: 1_000_000n, maxFeePerGas: 10n ** 9n }).length - 2) / 2
  return reader(chain).readContract({
    address: '0x420000000000000000000000000000000000000F', abi: parseAbi(['function getL1FeeUpperBound(uint256) view returns (uint256)']),
    functionName: 'getL1FeeUpperBound', args: [BigInt(size)],
  }).catch(() => 0n)
}

// Measured by `forge test` in flow/evm/snapshots, plus the 21,000 every transaction pays
export const paymentGas = (recipients: number, empty: number) => BigInt(31_000 + 7_900 * recipients + 25_000 * empty)
// Real tokens cost more than the test token, for example USDC with its proxy and block list
export const tokenGas = (recipients: number) => BigInt(40_000 + 22_000 * recipients)

export async function previewFees(chain: EvmChain, settings: Settings): Promise<{ fees: Fee[]; gasPrice: bigint }> {
  const client = reader(chain)
  const data = deployData(settings)
  const [gasPrice, gas, storage, smallStorage, ...balances] = await Promise.all([
    client.getGasPrice(),
    client.estimateGas({ account: '0x000000000000000000000000000000000000dEaD', data }),
    storageFee(chain, data), storageFee(chain, '0x'),
    ...settings.recipients.map((r) => client.getBalance({ address: r.to as Address }).catch(() => 1n)),
  ])
  const n = settings.recipients.length
  const empty = balances.filter((b) => b === 0n).length
  const coinOn = settings.allCoins || settings.coins.some((c) => c.contract === NATIVE)
  const tokensOn = settings.allCoins || settings.coins.some((c) => c.contract !== NATIVE)
  const count = (g: bigint) => `${Number(g).toLocaleString('en')} gas`
  const fees: Fee[] = [{ label: 'Create the splitter, once', amount: gas * gasPrice + storage, detail: `${count(gas)}, paid by you` }]
  if (coinOn) {
    const g = paymentGas(n, empty)
    fees.push({
      label: `Each ${chain.coin.symbol} payment, split included`, amount: g * gasPrice + smallStorage,
      detail: `about ${count(g)}, paid by the sender${empty ? `. ${empty} empty ${empty === 1 ? 'address makes' : 'addresses make'} the first payment dearer` : ''}`,
    })
  }
  if (tokensOn) {
    const g = tokenGas(n)
    fees.push({ label: 'Each token split', amount: g * gasPrice + smallStorage, detail: `about ${count(g)}, paid by whoever presses Split` })
  }
  return { fees, gasPrice }
}

/** The exact estimate for paying a splitter that exists, or for splitting a token it holds */
export async function estimatePayment(chain: EvmChain, from: Address, splitter: Address, coin: Coin, amount: bigint): Promise<bigint> {
  const client = reader(chain)
  const [gasPrice, gas, storage] = await Promise.all([
    client.getGasPrice(),
    coin.contract === NATIVE
      ? client.estimateGas({ account: from, to: splitter, value: amount })
      : client.estimateContractGas({ account: from, address: coin.contract as Address, abi: erc20Abi, functionName: 'transfer', args: [splitter, amount] })
        .then(async (g) => g + tokenGas((await readSplitter(chain, splitter)).recipients.length)),
    storageFee(chain, '0x'),
  ])
  return gas * gasPrice + storage
}

// --- Transactions ---

export async function deploy(chain: EvmChain, wallet: BrowserWallet, account: Address, settings: Settings, sent: (hash: Hex) => void): Promise<Address> {
  const client = await signer(chain, wallet, account)
  const hash = await client.sendTransaction({ data: deployData(settings) })
  sent(hash)
  const receipt = await mined(chain, hash)
  if (!receipt.contractAddress) throw new Error('The transaction worked, but the network returned no address. Look it up in the explorer.')
  return getAddress(receipt.contractAddress)
}

export async function pay(chain: EvmChain, wallet: BrowserWallet, account: Address, splitter: Address, coin: Coin, amount: bigint, sent: (hash: Hex, step: string) => void) {
  const client = await signer(chain, wallet, account)
  if (coin.contract === NATIVE) {
    // The site asks for the exact gas itself, with some room, because a few wallets assume 21,000
    const gas = await reader(chain).estimateGas({ account, to: splitter, value: amount })
    const hash = await client.sendTransaction({ to: splitter, value: amount, gas: (gas * 12n) / 10n })
    sent(hash, 'Paying the splitter')
    await mined(chain, hash)
    return hash
  }
  const hash = await client.writeContract({ address: coin.contract as Address, abi: erc20Abi, functionName: 'transfer', args: [splitter, amount] })
  sent(hash, 'Paying the splitter')
  await mined(chain, hash)
  return send(chain, wallet, account, splitter, 'split', [coin.contract], (h) => sent(h, 'Splitting'))
}

/** Calls one of the splitter's functions */
export async function send(chain: EvmChain, wallet: BrowserWallet, account: Address, splitter: Address, functionName: string, args: unknown[], sent?: (hash: Hex) => void) {
  const client = await signer(chain, wallet, account)
  const data = encodeFunctionData({ abi, functionName, args })
  const gas = await reader(chain).estimateGas({ account, to: splitter, data })
  const hash = await client.sendTransaction({ to: splitter, data, gas: (gas * 12n) / 10n })
  sent?.(hash)
  await mined(chain, hash)
  return hash
}

// --- Reading splitters ---

export interface EvmSplitter {
  address: Address
  owner: Address
  allCoins: boolean
  recipients: Recipient[]
  lastBlock: bigint
}

type Read = (functionName: string, args?: unknown[]) => Promise<unknown>

export async function readSplitter(chain: EvmChain, address: Address): Promise<EvmSplitter> {
  const read = ((functionName, args = []) => reader(chain).readContract({ address, abi, functionName, args })) as Read
  const [version, settings, recipients] = await Promise.all([read('VERSION'), read('settings'), read('recipients')])
  if (version !== VERSION) throw new Error('This address isn’t one of our splitters.')
  const [owner, allCoins, lastBlock] = settings as [Address, boolean, bigint]
  return { address, owner, allCoins, lastBlock, recipients: (recipients as { to: Address; share: number }[]).map(({ to, share }) => ({ to, share })) }
}

export interface Holding { coin: Coin; waiting: bigint; on: boolean; setAside: bigint }

export async function readHoldings(chain: EvmChain, splitter: EvmSplitter, coins: Coin[]): Promise<Holding[]> {
  const read = ((functionName, args = []) => reader(chain).readContract({ address: splitter.address, abi, functionName, args })) as Read
  return Promise.all(coins.map(async (coin) => {
    const [waiting, chosen, setAside] = await Promise.all([
      read('waiting', [coin.contract]), read('chosen', [coin.contract]), read('setAside', [coin.contract]),
    ])
    return { coin, waiting: waiting as bigint, on: splitter.allCoins || (chosen as boolean), setAside: setAside as bigint }
  }))
}

export const readOwed = (chain: EvmChain, splitter: Address, coin: Coin, to: string) =>
  reader(chain).readContract({ address: splitter, abi, functionName: 'owed', args: [coin.contract, to] }) as Promise<bigint>

/**
 * Finds the splitters an address created. A new contract's address follows from its creator's
 * address and transaction number, so this works everywhere, without an indexer
 */
export async function findSplitters(chain: EvmChain, creator: Address): Promise<Address[]> {
  const client = reader(chain)
  const count = await client.getTransactionCount({ address: creator })
  const LOOK_BACK = 1500
  const addresses = Array.from({ length: Math.min(count, LOOK_BACK) }, (_, i) => getContractAddress({ from: creator, nonce: BigInt(count - 1 - i) }))
  const hasMulticall = (await client.getCode({ address: MULTICALL }).catch(() => undefined)) !== undefined
  const result: Address[] = []
  for (let i = 0; i < addresses.length; i += 300) {
    const page = addresses.slice(i, i + 300)
    if (hasMulticall) {
      const versions = await client.multicall({
        multicallAddress: MULTICALL, allowFailure: true, batchSize: 0,
        contracts: page.map((address) => ({ address, abi, functionName: 'VERSION' })),
      })
      versions.forEach((v, k) => { if (v.result === VERSION) result.push(page[k]!) })
    } else {
      for (let k = 0; k < Math.min(page.length, 60); k += 10) {
        const codes = await Promise.all(page.slice(k, k + 10).map((address) => client.getCode({ address }).catch(() => undefined)))
        await Promise.all(codes.map(async (code, m) => {
          const address = page[k + m]!
          if (code && await readSplitter(chain, address).then(() => true, () => false)) result.push(address)
        }))
      }
      break
    }
  }
  return result
}

// --- History ---

const splitEvent = parseAbi(['event Split(address indexed coin, uint256 amount, address list, uint256 previousBlock)'])[0]
type SplitLog = { args: { coin?: Address; amount?: bigint; list?: Address; previousBlock?: bigint }; transactionHash: Hex | null; blockNumber: bigint | null; logIndex: number | null }

/** The latest splits, newest first. Each event names the block of the one before, so this only reads blocks that hold one */
export async function readSplits(chain: EvmChain, splitter: EvmSplitter, known: Coin[], limit = 10): Promise<SplitRecord[]> {
  if (chain.history === 'none') return []
  const client = reader(chain, 'logs')
  const logs: SplitLog[] = []
  if (chain.history === 'range') {
    let to = await client.getBlockNumber()
    for (let i = 0; i < 4 && logs.length < limit && splitter.lastBlock > 0n; i++) {
      const from = to > 9_900_000n ? to - 9_900_000n : 0n
      logs.push(...(await client.getLogs({ address: splitter.address, event: splitEvent, fromBlock: from, toBlock: to })).reverse())
      if (from === 0n) break
      to = from - 1n
    }
  } else {
    let block = splitter.lastBlock
    while (block > 0n && logs.length < limit) {
      const page = await client.getLogs({ address: splitter.address, event: splitEvent, fromBlock: block, toBlock: block })
      if (!page.length) break
      logs.push(...[...page].reverse())
      block = page[0]!.args.previousBlock ?? 0n // The first event in this block names the earlier block
    }
  }
  const lists = new Map<string, Promise<Recipient[]>>()
  const listOf = (at: Address) => {
    if (!lists.has(at)) {
      lists.set(at, reader(chain).getCode({ address: at }).then((code) => {
        const [rows] = decodeAbiParameters([{ type: 'tuple[]', components: [{ name: 'to', type: 'address' }, { name: 'share', type: 'uint32' }] }], `0x${code!.slice(4)}`)
        return rows.map(({ to, share }) => ({ to, share }))
      }))
    }
    return lists.get(at)!
  }
  return Promise.all(logs.slice(0, limit).map(async ({ args, transactionHash, blockNumber }) => {
    const [list, tx, block] = await Promise.all([
      listOf(args.list!),
      client.getTransaction({ hash: transactionHash! }).catch(() => undefined),
      client.getBlock({ blockNumber: blockNumber! }).catch(() => undefined),
    ])
    const contract = getAddress(args.coin!)
    const coin = known.find((c) => c.contract.toLowerCase() === contract.toLowerCase())
      ?? await readToken(chain, contract).catch(() => ({ contract, symbol: 'units', decimals: 0 }))
    const amounts = divide(args.amount!, list.map((r) => r.share))
    return {
      tx: transactionHash!, coin, amount: args.amount!, from: tx?.from, time: block && new Date(Number(block.timestamp) * 1000),
      parts: list.map((r, i) => ({ ...r, amount: amounts[i]! })),
    }
  }))
}
