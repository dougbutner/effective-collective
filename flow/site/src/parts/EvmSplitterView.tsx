import { useCallback, useEffect, useMemo, useState } from 'preact/hooks'
import type { Address as EvmAddress } from 'viem'
import { NATIVE, coinId, ownCoin } from '../lib/chains.ts'
import { type Checked, checkRows, labels, newRow } from '../lib/draft.ts'
import { type EvmSplitter, type Holding, estimatePayment, pay, readHoldings, readOwed, readSplits, readSplitter, readToken, send } from '../lib/evm.ts'
import { formatAmount, parseAmount, short } from '../lib/format.ts'
import { useLogin } from '../lib/session.tsx'
import { formatPercent } from '../lib/shares.ts'
import type { Coin, EvmChain, SplitRecord } from '../lib/types.ts'
import { Address, Notice, ShareLink, TxLink, useTask } from './bits.tsx'
import { Fees } from './Fees.tsx'
import { History } from './History.tsx'
import { Recipients } from './Recipients.tsx'
import { Stream } from './Stream.tsx'

export function EvmSplitterView({ chain, address, extraCoins = [] }: { chain: EvmChain; address: EvmAddress; extraCoins?: Coin[] }) {
  const { evm } = useLogin()
  const [splitter, setSplitter] = useState<EvmSplitter>()
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [records, setRecords] = useState<SplitRecord[]>()
  const [historyProblem, setHistoryProblem] = useState(false)
  const [added, setAdded] = useState<Coin[]>(extraCoins)
  const [stuck, setStuck] = useState<{ coin: Coin; to: string; amount: bigint }[]>([])
  const [last, setLast] = useState<string>()
  const task = useTask()
  const names = labels.all(chain)
  const coins = useMemo(() => {
    const all = [ownCoin(chain), ...chain.tokens, ...added]
    return all.filter((c, i) => all.findIndex((d) => coinId(d) === coinId(c)) === i)
  }, [chain, added])

  const load = useCallback(async () => {
    const next = await readSplitter(chain, address)
    setSplitter(next)
    const held = await readHoldings(chain, next, coins)
    setHoldings(held)
    const aside = held.filter((h) => h.setAside > 0n)
    setStuck((await Promise.all(aside.flatMap((h) => next.recipients.map(async (r) => ({ coin: h.coin, to: r.to, amount: await readOwed(chain, address, h.coin, r.to) })))))
      .filter((s) => s.amount > 0n))
    setHistoryProblem(false)
    await readSplits(chain, next, coins).then(setRecords, (error) => { console.error(error); setHistoryProblem(true) })
  }, [chain, address, coins])
  useEffect(() => { task.run('Reading the splitter', load) }, [load])

  if (!splitter) return task.error ? <Notice kind="error">{task.error}</Notice> : <p class="busy" role="status">Reading the splitter</p>
  const isOwner = evm?.account === splitter.owner
  const call = (busy: string, name: string, args: unknown[]) => task.run(busy, async () => {
    setLast(undefined)
    setLast(await send(chain, evm!.wallet, evm!.account, address, name, args))
    await load()
  })

  return (
    <div class="splitter">
      <div class="splitter-head">
        <h3><Address chain={chain} value={address} /> <ShareLink chain={chain} address={address} /></h3>
        <p class="hint">
          {splitter.owner === NATIVE ? 'Locked. Nobody can change this list.' : isOwner ? 'You own this splitter and can change its list.' : <>Owned by {short(splitter.owner)}.</>}
          {' '}{splitter.allCoins ? 'Splits all coins.' : `Splits ${holdings.filter((h) => h.on).map((h) => h.coin.symbol).join(', ') || 'only chosen coins'}.`}
        </p>
      </div>
      <Stream compact from="Payment" branches={splitter.recipients.map((r) => ({ name: names[r.to] ?? short(r.to), share: r.share }))} />

      <Holdings {...{ chain, holdings, canSend: !!evm, busy: !!task.busy }} onSplit={(c) => call(`Splitting ${c.symbol}`, 'split', [c.contract])} onAdd={(c) => setAdded([...added, c])} />
      {stuck.map((s) => (
        <Notice kind="warn" key={s.coin.contract + s.to}>
          {formatAmount(s.amount, s.coin.decimals)} {s.coin.symbol} couldn’t be delivered to {names[s.to] ?? short(s.to)}, so it is set aside for them.{' '}
          <button type="button" class="link" disabled={!evm || !!task.busy} onClick={() => call('Trying again', 'claim', [s.coin.contract, s.to])}>Try again</button>
        </Notice>
      ))}

      {evm && <TestPayment {...{ chain, address, splitter, busy: !!task.busy }} coins={holdings.filter((h) => h.on).map((h) => h.coin)} onPay={(coin, amount) => task.run('Confirm in your wallet', async () => {
        setLast(undefined)
        const hash = await pay(chain, evm.wallet, evm.account, address, coin, amount, (_, step) => task.step(`${step}. Waiting for the network`))
        setLast(hash)
        await load()
      })} />}
      {task.busy && <p class="busy" role="status">{task.busy}</p>}
      {task.error && <Notice kind="error">{task.error}</Notice>}
      {last && <Notice kind="done">Done. <TxLink chain={chain} tx={last}>See the transaction</TxLink></Notice>}

      <section>
        <div class="section-head"><h4>Recent splits</h4><button type="button" class="link" disabled={!!task.busy} onClick={() => task.run('Reading the latest splits', load)}>Refresh</button></div>
        {chain.history === 'none' ? <p class="hint">{chain.name} servers don’t offer past events. <a href={`${chain.explorer}/address/${address}`} target="_blank" rel="noreferrer">See them in the explorer</a>.</p>
          : historyProblem ? <p class="hint">The history can’t be read right now. <a href={`${chain.explorer}/address/${address}`} target="_blank" rel="noreferrer">See it in the explorer</a>, or refresh in a minute.</p>
            : !records ? <p class="busy">Reading</p>
              : records.length ? <History chain={chain} records={records} names={names} />
                : <p class="hint">No payments yet. {evm ? 'Send a test payment above to see the first one.' : 'Log in to send a test payment.'}</p>}
      </section>

      {isOwner && <OwnerSettings {...{ chain, splitter, holdings, busy: !!task.busy, call }} />}
    </div>
  )
}

function Holdings({ chain, holdings, canSend, busy, onSplit, onAdd }: {
  chain: EvmChain; holdings: Holding[]; canSend: boolean; busy: boolean; onSplit: (coin: Coin) => void; onAdd: (coin: Coin) => void
}) {
  const [address, setAddress] = useState('')
  const task = useTask()
  const waiting = holdings.filter((h) => h.waiting > 0n)
  return (
    <section>
      <h4>Waiting to be split</h4>
      {waiting.length ? (
        <ul class="waiting">
          {waiting.map((h) => (
            <li key={h.coin.contract}>
              <b>{formatAmount(h.waiting, h.coin.decimals)} {h.coin.symbol}</b>
              {h.on ? <button type="button" class="quiet" disabled={!canSend || busy} onClick={() => onSplit(h.coin)}>Split now</button> : <span class="hint">This coin is turned off here</span>}
            </li>
          ))}
        </ul>
      ) : <p class="hint">Nothing is waiting in {holdings.map((h) => h.coin.symbol).join(', ')}.</p>}
      <form class="add-coin" onSubmit={(e) => { e.preventDefault(); task.run('Looking it up', async () => { onAdd(await readToken(chain, address.trim() as EvmAddress)); setAddress('') }) }}>
        <div class="field"><label for={`check${chain.key}`}>Check another token</label><input id={`check${chain.key}`} class="mono" placeholder="Token address, 0x…" value={address} onInput={(e) => setAddress(e.currentTarget.value)} /></div>
        <button class="quiet" disabled={!/^0x[0-9a-fA-F]{40}$/.test(address.trim())}>Check</button>
      </form>
      {task.error && <Notice kind="error">{task.error}</Notice>}
    </section>
  )
}

function TestPayment({ chain, address, splitter, coins, busy, onPay }: {
  chain: EvmChain; address: EvmAddress; splitter: EvmSplitter; coins: Coin[]; busy: boolean; onPay: (coin: Coin, amount: bigint) => void
}) {
  const { evm } = useLogin()
  const [picked, setPicked] = useState(0)
  const [text, setText] = useState('0.0001')
  const coin = coins[picked] ?? coins[0]
  if (!coin || !evm) return null
  const amount = parseAmount(text, coin.decimals)
  return (
    <section>
      <h4>Send a test payment</h4>
      <form class="pay" onSubmit={(e) => { e.preventDefault(); if (amount) onPay(coin, amount) }}>
        <div class="field"><label for="amount">Amount</label><input id="amount" inputMode="decimal" value={text} aria-invalid={!amount} onInput={(e) => setText(e.currentTarget.value)} /></div>
        <div class="field"><label for="paycoin">Coin</label>
          <select id="paycoin" value={picked} onChange={(e) => setPicked(Number(e.currentTarget.value))}>{coins.map((c, i) => <option key={c.contract} value={i}>{c.symbol}</option>)}</select>
        </div>
        <button disabled={!amount || busy}>Send</button>
      </form>
      {amount && (
        <Fees chain={chain} watch={`${coinId(coin)}${text}${splitter.lastBlock}`} load={async () => [{
          label: 'Network fee', detail: coin.contract === NATIVE ? 'one transaction' : 'two transactions, one to pay and one to split',
          amount: await estimatePayment(chain, evm.account, address, coin, amount),
        }]} />
      )}
    </section>
  )
}

function OwnerSettings({ chain, splitter, holdings, busy, call }: {
  chain: EvmChain; splitter: EvmSplitter; holdings: Holding[]; busy: boolean; call: (busy: string, name: string, args: unknown[]) => void
}) {
  const names = labels.all(chain)
  const start = () => splitter.recipients.map((r) => newRow({ to: r.to, label: names[r.to] ?? '', percent: formatPercent(r.share) }))
  const [rows, setRows] = useState(start)
  const [sure, setSure] = useState(false)
  const checked: Checked = checkRows(chain, rows)
  const same = JSON.stringify(checked.recipients.map(({ to, share }) => [to, share])) === JSON.stringify(splitter.recipients.map(({ to, share }) => [to, share]))
  return (
    <details class="owner">
      <summary>Change this splitter</summary>
      <h4>Recipients</h4>
      <Recipients chain={chain} rows={rows} checked={checked} onChange={setRows} />
      <button type="button" disabled={!checked.ready || same || busy} onClick={() => { labels.save(chain, rows, checked.recipients); call('Saving the new list', 'setRecipients', [checked.recipients.map(({ to, share }) => ({ to, share }))]) }}>Save the new list</button>
      <h4>Coins</h4>
      <div class="row-actions">
        {splitter.allCoins
          ? <button type="button" class="quiet" disabled={busy} onClick={() => call('Saving', 'setCoins', [false, holdings.map((h) => h.coin.contract), true])}>Split only {holdings.map((h) => h.coin.symbol).join(', ')}</button>
          : <button type="button" class="quiet" disabled={busy} onClick={() => call('Saving', 'setCoins', [true, [], true])}>Split all coins</button>}
        {!splitter.allCoins && holdings.map((h) => (
          <button type="button" class="quiet" key={h.coin.contract} disabled={busy} onClick={() => call('Saving', 'setCoins', [false, [h.coin.contract], !h.on])}>Turn {h.coin.symbol} {h.on ? 'off' : 'on'}</button>
        ))}
        {holdings.filter((h) => !h.on && h.waiting > 0n).map((h) => (
          <button type="button" class="quiet" key={`w${h.coin.contract}`} disabled={busy} onClick={() => call('Taking it out', 'withdraw', [h.coin.contract, splitter.owner, h.waiting])}>Take out {formatAmount(h.waiting, h.coin.decimals)} {h.coin.symbol}</button>
        ))}
      </div>
      <h4>Lock for good</h4>
      <p class="hint">After this nobody can change the list, not even you. {splitter.allCoins ? '' : 'It first needs to split all coins, so that none can get stuck.'}</p>
      <label class="check"><input type="checkbox" checked={sure} disabled={!splitter.allCoins} onChange={(e) => setSure(e.currentTarget.checked)} /> I checked every address, and I understand this can’t be undone</label>
      <button type="button" class="danger" disabled={!sure || busy} onClick={() => call('Locking', 'lock', [])}>Lock this splitter</button>
    </details>
  )
}
