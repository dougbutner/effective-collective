import { formatAmount, formatTime, short } from '../lib/format.ts'
import type { Chain, SplitRecord } from '../lib/types.ts'
import { TxLink } from './bits.tsx'

export function History({ chain, records, names }: { chain: Chain; records: SplitRecord[]; names: Record<string, string> }) {
  return (
    <ol class="history">
      {records.map((r) => (
        <li key={r.tx + r.coin.contract + r.amount}>
          <div class="history-head">
            <b>{formatAmount(r.amount, r.coin.decimals)} {r.coin.symbol}</b>
            <span>{r.from ? `sent by ${names[r.from] ?? short(r.from)}` : 'divided by hand'}{r.time ? `, ${formatTime(r.time)}` : ''}</span>
            <TxLink chain={chain} tx={r.tx} />
          </div>
          <ul>
            {r.parts.map((p, i) => <li key={p.to + i}><span title={p.to}>{names[p.to] ?? short(p.to)}</span><b>{formatAmount(p.amount, r.coin.decimals)}</b></li>)}
          </ul>
        </li>
      ))}
    </ol>
  )
}
