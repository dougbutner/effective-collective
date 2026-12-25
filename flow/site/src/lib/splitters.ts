import { remember } from './session.tsx'
import type { Chain } from './types.ts'

/** Splitters this browser knows, by the account that made or opened them */
export function savedSplitters(chain: Chain, account: string): string[] {
  try { return JSON.parse(remember.get(`splitters:${chain.key}:${account}`) ?? '[]') } catch { return [] }
}
export function saveSplitter(chain: Chain, account: string, address: string) {
  remember.set(`splitters:${chain.key}:${account}`, JSON.stringify([address, ...savedSplitters(chain, account).filter((a) => a !== address)]))
}
