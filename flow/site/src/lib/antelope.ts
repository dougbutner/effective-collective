import type { Session, SessionKit } from '@wharfkit/session'
import artifact from '../contracts/antelope.json'
import { ownCoin } from './chains.ts'
import type { AntelopeChain, Coin, Fee, Recipient, SplitRecord } from './types.ts'

export const NAME = /^[a-z1-5][a-z1-5.]{0,11}$/
const EMPTY_CODE = '0'.repeat(64)

// --- Reading ---

async function api<T>(chain: AntelopeChain, path: string, body: object): Promise<T> {
  let problem: unknown
  for (const url of chain.rpc) {
    try {
      const response = await fetch(`${url}/v1/chain/${path}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(12_000) })
      const json = await response.json()
      if (response.ok) return json
      problem = new Error(json?.error?.details?.[0]?.message ?? json?.message ?? `Error ${response.status}`)
      if (json?.error) break // The chain answered. Another server would say the same
    } catch (error) { problem = error }
  }
  throw problem
}

export interface AccountInfo {
  ram_quota: number
  ram_usage: number
  core_liquid_balance?: string
  permissions: { perm_name: string; required_auth: Auth }[]
}
interface Auth {
  threshold: number
  keys: { key: string; weight: number }[]
  accounts: { permission: { actor: string; permission: string }; weight: number }[]
  waits: { wait_sec: number; weight: number }[]
}

export const getAccount = (chain: AntelopeChain, name: string) => api<AccountInfo>(chain, 'get_account', { account_name: name })
export const accountExists = (chain: AntelopeChain, name: string) => getAccount(chain, name).then(() => true, (e) => {
  if (/unknown key|does not exist|not found/i.test(String(e?.message))) return false
  throw e
})

const toBase = (text: string) => {
  const [number = '0', symbol = ''] = text.split(' ')
  const [whole = '0', part = ''] = number.split('.')
  return { amount: BigInt(whole + part), symbol, decimals: part.length }
}
export const quantity = (amount: bigint, coin: Coin) => {
  const digits = String(amount).padStart(coin.decimals + 1, '0')
  const cut = digits.length - coin.decimals
  return `${digits.slice(0, cut)}${coin.decimals ? '.' : ''}${digits.slice(cut)} ${coin.symbol}`
}

export async function balanceOf(chain: AntelopeChain, coin: Coin, who: string): Promise<bigint> {
  const rows = await api<string[]>(chain, 'get_currency_balance', { code: coin.contract, account: who, symbol: coin.symbol })
  return rows[0] ? toBase(rows[0]).amount : 0n
}

export async function readToken(chain: AntelopeChain, contract: string, symbol: string): Promise<Coin> {
  const stats = await api<Record<string, { supply: string }>>(chain, 'get_currency_stats', { code: contract, symbol })
  const row = stats[symbol]
  if (!row) throw new Error(`${contract} has no token called ${symbol}.`)
  return { contract, symbol, decimals: toBase(row.supply).decimals }
}

export interface AntelopeSplitter { account: string; recipients: Recipient[]; all: boolean; coins: { contract: string; code: string }[] }

export type AccountState = { kind: 'empty' } | { kind: 'splitter'; splitter: AntelopeSplitter; current: boolean } | { kind: 'other' }

async function wasm() {
  return Uint8Array.from(atob(artifact.wasm), (c) => c.charCodeAt(0))
}
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

/** Whether an account is free to use, already splits, or holds someone's other contract */
export async function readAccountState(chain: AntelopeChain, account: string): Promise<AccountState> {
  const { code_hash } = await api<{ code_hash: string }>(chain, 'get_code_hash', { account_name: account })
  if (code_hash === EMPTY_CODE) return { kind: 'empty' }
  const ours = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', await wasm())))
  const { abi } = await api<{ abi?: { actions: { name: string }[] } }>(chain, 'get_abi', { account_name: account })
  const actions = new Set(abi?.actions.map((a) => a.name))
  if (code_hash !== ours && !['setsplit', 'setcoins', 'split'].every((a) => actions.has(a))) return { kind: 'other' }
  const { rows } = await api<{ rows: { recipients: Recipient[]; all: boolean | number; coins: { contract: string; code: string }[] }[] }>(
    chain, 'get_table_rows', { json: true, code: account, scope: account, table: 'config', limit: 1 })
  const row = rows[0]
  return {
    kind: 'splitter', current: code_hash === ours,
    splitter: { account, recipients: row?.recipients ?? [], all: Boolean(row?.all), coins: row?.coins ?? [] },
  }
}

// --- Fees: on these chains you buy storage once, and payments are free for you ---

export interface Plan { bytes: number; price: bigint }

export async function planStorage(chain: AntelopeChain, account: string | undefined, recipients: Recipient[], coins: Coin[]): Promise<Plan> {
  const [code, info, market] = await Promise.all([
    wasm(),
    account ? getAccount(chain, account) : undefined,
    api<{ rows: { base: { balance: string }; quote: { balance: string } }[] }>(chain, 'get_table_rows', { json: true, code: 'eosio', scope: 'eosio', table: 'rammarket', limit: 1 }),
  ])
  const settings = 400 + recipients.reduce((sum, r) => sum + 14 + (r.memo?.length ?? 0), 0) + coins.length * 16
  // Tokens charge the sender 240 bytes for each recipient that never held them
  const rows = 240 * recipients.length * Math.max(coins.length, 1)
  const needed = code.length * 10 + JSON.stringify(artifact.abi).length + 2_000 + settings + rows
  const bytes = info && info.ram_quota >= 0 ? Math.max(0, needed - (info.ram_quota - info.ram_usage)) : needed
  const row = market.rows[0]!
  const ram = toBase(row.base.balance).amount
  const pool = toBase(row.quote.balance).amount
  // The market's own formula, plus its 0.5% fee
  const price = bytes ? (BigInt(bytes) * pool * 1005n) / ((ram - BigInt(bytes)) * 1000n) + 1n : 0n
  return { bytes, price }
}

export async function previewFees(chain: AntelopeChain, account: string | undefined, recipients: Recipient[], coins: Coin[]): Promise<Fee[]> {
  const { bytes, price } = await planStorage(chain, account, recipients, coins)
  return [
    { label: 'Storage for the contract, once', amount: price, detail: bytes ? `${Math.ceil(bytes / 1000)} KB, paid by you. You can sell it back later` : 'This account already has enough' },
    { label: 'Each payment, split included', amount: 0n, detail: 'No fee. It uses a little of the sender’s CPU and network allowance' },
  ]
}

// --- Wallets ---

let kit: Promise<SessionKit> | undefined

async function sessionKit(chains: AntelopeChain[]): Promise<SessionKit> {
  kit ??= (async () => {
    const [{ SessionKit }, { WebRenderer }, { WalletPluginAnchor }, { WalletPluginCloudWallet }] = await Promise.all([
      import('@wharfkit/session'), import('@wharfkit/web-renderer'), import('@wharfkit/wallet-plugin-anchor'), import('@wharfkit/wallet-plugin-cloudwallet'),
    ])
    return new SessionKit({
      appName: 'Flow funding', chains: chains.map(({ id, rpc }) => ({ id, url: rpc[0]! })), ui: new WebRenderer(),
      walletPlugins: [new WalletPluginAnchor(), new WalletPluginCloudWallet()],
    })
  })()
  return kit
}

export async function login(all: AntelopeChain[], chain: AntelopeChain): Promise<Session> {
  const { session } = await (await sessionKit(all)).login({ chain: chain.id })
  return session
}
export async function restore(all: AntelopeChain[], chain: AntelopeChain): Promise<Session | undefined> {
  return (await sessionKit(all)).restore({ chain: chain.id })
}
export async function logout(all: AntelopeChain[], session: Session) {
  await (await sessionKit(all)).logout(session)
}

// --- Transactions ---

type Row = { account: string; name: string; data: object }

/** Adds the permission that lets the contract send what it receives. Everything already in the list stays */
export function withCodePermission(active: Auth, account: string): Auth | null {
  if (active.accounts.some(({ permission: p }) => p.actor === account && p.permission === 'eosio.code')) return null
  const accounts = [...active.accounts, { permission: { actor: account, permission: 'eosio.code' }, weight: active.threshold }]
  accounts.sort((a, b) => (order(a.permission.actor) < order(b.permission.actor) ? -1 : order(a.permission.actor) > order(b.permission.actor) ? 1
    : order(a.permission.permission) < order(b.permission.permission) ? -1 : 1))
  return { ...active, accounts }
}
// The chain wants this list sorted by a name's number, in which "." is lowest, then 1-5, then a-z
const order = (name: string) => [...name.padEnd(13, '.')].map((c) => String.fromCharCode('.12345abcdefghijklmnopqrstuvwxyz'.indexOf(c) + 65)).join('')

export function settingRows(account: string, recipients: Recipient[], allCoins: boolean, coins: Coin[]): Row[] {
  return [
    { account, name: 'setsplit', data: { recipients: recipients.map(({ to, share, memo }) => ({ to, share, memo: memo ?? '' })) } },
    { account, name: 'setcoins', data: { all: allCoins, coins: allCoins ? [] : coins.map((c) => ({ contract: c.contract, code: c.symbol })) } },
  ]
}

export async function deployRows(chain: AntelopeChain, account: string, recipients: Recipient[], allCoins: boolean, coins: Coin[]): Promise<Row[]> {
  const { ABI, Serializer } = await import('@wharfkit/antelope')
  const [info, plan, code] = await Promise.all([getAccount(chain, account), planStorage(chain, account, recipients, coins), wasm()])
  const auth = withCodePermission(info.permissions.find((p) => p.perm_name === 'active')!.required_auth, account)
  return [
    ...(plan.bytes ? [{ account: chain.system, name: 'buyrambytes', data: { payer: account, receiver: account, bytes: plan.bytes } }] : []),
    { account: 'eosio', name: 'setcode', data: { account, vmtype: 0, vmversion: 0, code: hex(code) } },
    { account: 'eosio', name: 'setabi', data: { account, abi: Serializer.encode({ object: ABI.from(artifact.abi as never) }).hexString } },
    ...(auth ? [{ account: 'eosio', name: 'updateauth', data: { account, permission: 'active', parent: 'owner', auth } }] : []),
    ...settingRows(account, recipients, allCoins, coins),
  ]
}

/** Takes the contract off the account. The RAM it used can then be sold in a wallet */
export const removeRows = (account: string): Row[] => [
  { account, name: 'clear', data: {} },
  { account: 'eosio', name: 'setcode', data: { account, vmtype: 0, vmversion: 0, code: '' } },
  { account: 'eosio', name: 'setabi', data: { account, abi: '' } },
]

export async function transact(session: Session, rows: Row[]): Promise<string> {
  const authorization = [session.permissionLevel]
  const result = await session.transact(
    { actions: rows.map((row) => ({ ...row, authorization })) },
    // The contract isn't on the chain yet when the wallet first needs its ABI. Paying fees from
    // another account would change what is signed, so the kit may not alter the transaction
    { abis: [{ account: String(session.actor), abi: artifact.abi as never }], allowModify: false },
  )
  const id = result.resolved?.transaction.id ?? result.response?.transaction_id
  return String(id ?? '')
}

export const splitRow = (account: string, coin: Coin, amount: bigint): Row => ({ account, name: 'split', data: { contract: coin.contract, quantity: quantity(amount, coin) } })
export const transferRow = (from: string, to: string, coin: Coin, amount: bigint): Row => ({
  account: coin.contract, name: 'transfer', data: { from, to, quantity: quantity(amount, coin), memo: 'Flow funding test' },
})

// --- History ---

interface HyperionAction {
  trx_id: string; '@timestamp': string; global_sequence: number
  act: { account: string; data: { from?: string; to?: string; quantity?: string; memo?: string } }
}

/** Groups an account's transfers by transaction. A split is a transaction that pays more than one share out of it */
export function groupSplits(account: string, actions: HyperionAction[], recipients: Recipient[]): SplitRecord[] {
  const groups = new Map<string, HyperionAction[]>()
  for (const action of actions) {
    if (!action.act.data?.quantity) continue
    const key = `${action.trx_id}:${action.act.account}:${action.act.data.quantity.split(' ')[1]}`
    groups.set(key, [...(groups.get(key) ?? []), action])
  }
  const names = new Set(recipients.map((r) => r.to))
  const records: SplitRecord[] = []
  for (const group of groups.values()) {
    const out = group.filter((a) => a.act.data.from === account).sort((a, b) => a.global_sequence - b.global_sequence)
    const paid = group.find((a) => a.act.data.to === account)
    if (!out.length) continue
    // Without a payment in the same transaction it counts only as a manual split, not the owner's own transfer
    if (!paid && !(out.length === names.size && out.every((a) => names.has(a.act.data.to!)))) continue
    const first = toBase(out[0]!.act.data.quantity!)
    const parts = out.map((a) => ({ to: a.act.data.to!, amount: toBase(a.act.data.quantity!).amount }))
    records.push({
      tx: group[0]!.trx_id, time: new Date(`${group[0]!['@timestamp']}Z`), from: paid?.act.data.from,
      coin: { contract: group[0]!.act.account, symbol: first.symbol, decimals: first.decimals },
      amount: parts.reduce((sum, p) => sum + p.amount, 0n), parts,
    })
  }
  return records
}

export async function readSplits(chain: AntelopeChain, splitter: AntelopeSplitter): Promise<SplitRecord[]> {
  const response = await fetch(`${chain.hyperion}/v2/history/get_actions?account=${splitter.account}&filter=*:transfer&limit=100&sort=desc`, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error('The history server isn’t answering. Try again in a minute, or open the explorer.')
  return groupSplits(splitter.account, (await response.json()).actions ?? [], splitter.recipients).slice(0, 15)
}

/** Tokens the account holds, to choose from */
export async function heldTokens(chain: AntelopeChain, account: string): Promise<Coin[]> {
  const response = await fetch(`${chain.hyperion}/v2/state/get_tokens?account=${account}`, { signal: AbortSignal.timeout(10_000) })
  const { tokens = [] } = await response.json() as { tokens?: { symbol: string; precision: number; contract: string; amount: number }[] }
  const known = new Set([ownCoin(chain), ...chain.tokens].map((t) => `${t.contract}:${t.symbol}`))
  return tokens.filter((t) => t.amount > 0 && !known.has(`${t.contract}:${t.symbol}`)).slice(0, 30)
    .map((t) => ({ contract: t.contract, symbol: t.symbol, decimals: Number(t.precision) }))
}
