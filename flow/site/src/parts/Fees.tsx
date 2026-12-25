import { useEffect, useState } from 'preact/hooks'
import { formatAmount, formatUsd } from '../lib/format.ts'
import { ownCoin } from '../lib/chains.ts'
import { priceOf } from '../lib/prices.ts'
import type { Chain, Fee } from '../lib/types.ts'

/** Live fees. `load` is called again when `watch` changes, and every 30 seconds */
export function Fees({ chain, watch, load }: { chain: Chain; watch: string; load: () => Promise<Fee[]> }) {
  const [state, setState] = useState<{ fees?: Fee[]; price?: number; problem?: boolean; old?: boolean }>({})
  useEffect(() => {
    let current = true
    setState((s) => ({ ...s, old: true }))
    const read = () => Promise.all([load(), priceOf(chain)]).then(
      ([fees, price]) => { if (current) setState({ fees, price }) },
      (error) => { console.error(error); if (current) setState({ problem: true }) },
    )
    const wait = setTimeout(read, 500)
    const repeat = setInterval(read, 30_000)
    return () => { current = false; clearTimeout(wait); clearInterval(repeat) }
  }, [watch])
  const coin = ownCoin(chain)
  if (state.problem) return <p class="hint" role="status">Fees can’t be read right now. Your wallet still shows the exact fee before you confirm.</p>
  if (!state.fees) return <p class="busy" role="status">Reading the current fees</p>
  return (
    <dl class={`fees ${state.old ? 'old' : ''}`}>
      {state.fees.map((fee) => (
        <div key={fee.label}>
          <dt>{fee.label}<small>{fee.detail}</small></dt>
          <dd>{fee.amount === 0n ? 'Free' : <>{formatAmount(fee.amount, coin.decimals)} {coin.symbol}<small>{chain.testnet ? 'test coins, no value' : formatUsd(fee.amount, coin.decimals, state.price)}</small></>}</dd>
        </div>
      ))}
    </dl>
  )
}
