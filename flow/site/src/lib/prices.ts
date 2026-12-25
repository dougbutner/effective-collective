import type { Chain } from './types.ts'

const cache = new Map<string, Promise<number | undefined>>()

/** Dollar price of a chain's coin, only to make fees easier to read. Undefined when nobody knows */
export function priceOf(chain: Chain): Promise<number | undefined> {
  const id = chain.price
  if (!id) return Promise.resolve(undefined)
  if (!cache.has(id)) {
    cache.set(id, fetch(`https://coins.llama.fi/prices/current/coingecko:${id}`, { signal: AbortSignal.timeout(8_000) })
      .then((r) => r.json()).then((json) => json.coins?.[`coingecko:${id}`]?.price as number | undefined).catch(() => undefined))
  }
  return cache.get(id)!
}
