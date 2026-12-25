import { useEffect, useState } from 'preact/hooks'
import { NAME, accountExists } from './antelope.ts'
import { coinId, ownCoin } from './chains.ts'
import { checkAddress } from './evm.ts'
import { remember } from './session.tsx'
import { WHOLE, evenShares, formatPercent, parsePercent } from './shares.ts'
import type { Chain, Coin, Recipient } from './types.ts'

export interface Row { key: number; to: string; label: string; percent: string; memo: string }

let nextKey = Date.now() // Rows from an earlier visit keep their keys, so new ones must not repeat them
export const newRow = (row: Partial<Row> = {}): Row => ({ to: '', label: '', percent: '', memo: '', ...row, key: nextKey++ })

const saved = <T,>(key: string, fallback: T): T => {
  try { return JSON.parse(remember.get(key) ?? '') as T } catch { return fallback }
}

/** Keeps what was typed when the page is left */
export function useSaved<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => saved(key, initial))
  useEffect(() => { setValue(saved(key, initial)) }, [key])
  return [value, (next) => { remember.set(key, JSON.stringify(next)); setValue(next) }]
}

export const startRows = () => evenShares(2).map((share) => newRow({ percent: formatPercent(share) }))

export interface Checked {
  recipients: Recipient[]
  problems: Map<number, string>  // By row key
  total: number
  ready: boolean
}

/** Checks every row. `self` is the account that will be paid, which can't be on its own list */
export function checkRows(chain: Chain, rows: Row[], self?: string): Checked {
  const problems = new Map<number, string>()
  const seen = new Set<string>()
  const recipients: Recipient[] = []
  let total = 0
  for (const row of rows) {
    const share = parsePercent(row.percent)
    total += share ?? 0
    let to = row.to.trim()
    if (chain.kind === 'evm') {
      const { address, error } = checkAddress(chain, to)
      if (address) to = address
      else if (to) problems.set(row.key, error!)
    } else if (to && !NAME.test(to)) problems.set(row.key, 'Account names have up to 12 characters: a to z, 1 to 5 and dots')
    if (to && !problems.has(row.key)) {
      if (seen.has(to)) problems.set(row.key, 'This one is already on the list')
      else if (chain.kind === 'antelope' && to === self) problems.set(row.key, 'This is the account that gets paid. It can’t pay itself')
      seen.add(to)
    }
    if (!problems.has(row.key) && row.percent && share === null) problems.set(row.key, 'Use a number up to 100, with at most 4 decimals')
    recipients.push({ to, share: share ?? 0, ...(chain.kind === 'antelope' ? { memo: row.memo } : {}) })
  }
  const ready = !problems.size && total === WHOLE && rows.length > 0 && rows.length <= 50 && recipients.every((r) => r.to && r.share)
  return { recipients, problems, total, ready }
}

/** Antelope accounts must exist before a contract may list them */
export async function missingAccounts(chain: Chain, recipients: Recipient[]): Promise<string[]> {
  if (chain.kind !== 'antelope') return []
  const exists = await Promise.all(recipients.map((r) => accountExists(chain, r.to)))
  return recipients.filter((_, i) => !exists[i]).map((r) => r.to)
}

export interface CoinChoice { all: boolean; on: string[]; added: Coin[] }
export const startCoins = (chain: Chain): CoinChoice => ({
  // On Antelope anyone can make a token, and a hostile one could use up the account's storage
  all: chain.kind === 'evm', on: [ownCoin(chain), ...chain.tokens].map(coinId), added: [],
})
export const offeredCoins = (chain: Chain, choice: CoinChoice): Coin[] => {
  const list = [ownCoin(chain), ...chain.tokens, ...choice.added]
  return list.filter((c, i) => list.findIndex((d) => coinId(d) === coinId(c)) === i)
}
export const chosenCoins = (chain: Chain, choice: CoinChoice) => offeredCoins(chain, choice).filter((c) => choice.on.includes(coinId(c)))

/** Labels are only for the reader, and stay in this browser */
export const labels = {
  all: (chain: Chain) => saved<Record<string, string>>(`labels:${chain.key}`, {}),
  save(chain: Chain, rows: Row[], recipients: Recipient[]) {
    const next = labels.all(chain)
    rows.forEach((row, i) => { if (row.label.trim()) next[recipients[i]!.to] = row.label.trim() })
    remember.set(`labels:${chain.key}`, JSON.stringify(next))
  },
}
