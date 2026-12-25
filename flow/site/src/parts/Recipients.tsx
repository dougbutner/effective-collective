import { useState } from 'preact/hooks'
import { type Checked, type Row, newRow } from '../lib/draft.ts'
import { WHOLE, evenShares, formatPercent, parseList, parsePercent } from '../lib/shares.ts'
import type { Chain } from '../lib/types.ts'

export function Recipients({ chain, rows, checked, onChange }: { chain: Chain; rows: Row[]; checked: Checked; onChange: (rows: Row[]) => void }) {
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const edit = (key: number, change: Partial<Row>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...change } : r)))
  const left = WHOLE - checked.total
  const antelope = chain.kind === 'antelope'

  const fill = (key: number) => {
    const row = rows.find((r) => r.key === key)!
    const share = (parsePercent(row.percent) ?? 0) + left
    if (share > 0) edit(key, { percent: formatPercent(share) })
  }

  return (
    <div class="recipients">
      {rows.map((row, i) => {
        const problem = checked.problems.get(row.key)
        return (
          <div class="recipient" key={row.key}>
            <div class="field to">
              <label for={`to${row.key}`}>{antelope ? 'Account' : 'Address'} {i + 1}</label>
              <input
                id={`to${row.key}`} value={row.to} spellcheck={false} autocomplete="off" autocapitalize="off" class="mono"
                placeholder={antelope ? 'account name' : '0x…'} aria-invalid={!!problem} aria-describedby={problem ? `p${row.key}` : undefined}
                onInput={(e) => edit(row.key, { to: e.currentTarget.value })}
              />
            </div>
            <div class="field label">
              <label for={`l${row.key}`}>Name <small>optional</small></label>
              <input id={`l${row.key}`} value={row.label} maxLength={40} placeholder="Rent" onInput={(e) => edit(row.key, { label: e.currentTarget.value })} />
            </div>
            <div class="field percent">
              <label for={`s${row.key}`}>Share</label>
              <span class="suffix"><input id={`s${row.key}`} value={row.percent} inputMode="decimal" onInput={(e) => edit(row.key, { percent: e.currentTarget.value })} />%</span>
            </div>
            <button type="button" class="link remove" disabled={rows.length === 1} aria-label={`Remove recipient ${i + 1}`} onClick={() => onChange(rows.filter((r) => r.key !== row.key))}>Remove</button>
            {antelope && (
              <div class="field memo">
                <label for={`m${row.key}`}>Memo <small>only if the recipient needs one, such as an exchange</small></label>
                <input id={`m${row.key}`} value={row.memo} maxLength={60} onInput={(e) => edit(row.key, { memo: e.currentTarget.value })} />
              </div>
            )}
            {problem && <p class="problem" id={`p${row.key}`}>{problem}</p>}
            {left !== 0 && i === rows.length - 1 && (parsePercent(row.percent) ?? 0) + left > 0 && (
              <button type="button" class="link fill" onClick={() => fill(row.key)}>Make this {formatPercent((parsePercent(row.percent) ?? 0) + left)}% to reach 100%</button>
            )}
          </div>
        )
      })}
      <div class="row-actions">
        <button type="button" class="quiet" disabled={rows.length >= 50} onClick={() => onChange([...rows, newRow({ percent: left > 0 ? formatPercent(left) : '' })])}>Add recipient</button>
        <button type="button" class="quiet" onClick={() => { const even = evenShares(rows.length); onChange(rows.map((r, i) => ({ ...r, percent: formatPercent(even[i]!) }))) }}>Split evenly</button>
        <button type="button" class="quiet" aria-expanded={pasting} onClick={() => setPasting(!pasting)}>Paste a list</button>
        <p class={`total ${left === 0 ? 'ok' : ''}`} role="status">
          <b>{formatPercent(checked.total)}%</b> {left === 0 ? 'assigned' : left > 0 ? `assigned, ${formatPercent(left)}% left` : `assigned, ${formatPercent(-left)}% too much`}
        </p>
      </div>
      {pasting && (
        <div class="field paste">
          <label for="paste">One recipient per line: {antelope ? 'account' : 'address'}, share, name</label>
          <textarea id="paste" rows={4} class="mono" value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={antelope ? 'alice, 60, Rent\nbob, 40' : '0x…, 60, Rent\n0x…, 40'} />
          <button type="button" class="quiet" disabled={!text.trim()} onClick={() => { onChange(parseList(text).slice(0, 50).map(newRow)); setPasting(false); setText('') }}>Replace the list with this</button>
        </div>
      )}
    </div>
  )
}
