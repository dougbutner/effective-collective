import { useCallback, useEffect, useMemo, useState } from 'preact/hooks'
import { type AccountState, balanceOf, readAccountState, readSplits, removeRows, settingRows, splitRow, transact, transferRow } from '../lib/antelope.ts'
import { coinId } from '../lib/chains.ts'
import { type CoinChoice, checkRows, chosenCoins, labels, missingAccounts, newRow, startCoins } from '../lib/draft.ts'
import { formatAmount, parseAmount } from '../lib/format.ts'
import { useLogin } from '../lib/session.tsx'
import { formatPercent } from '../lib/shares.ts'
import type { AntelopeChain, Coin, SplitRecord } from '../lib/types.ts'
import { Address, Notice, ShareLink, TxLink, useTask } from './bits.tsx'
import { Coins } from './Coins.tsx'
import { History } from './History.tsx'
import { Recipients } from './Recipients.tsx'
import { Stream } from './Stream.tsx'

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function AntelopeSplitterView({ chain, account }: { chain: AntelopeChain; account: string }) {
  const { antelope: session } = useLogin()
  const [state, setState] = useState<AccountState>()
  const [records, setRecords] = useState<SplitRecord[]>()
  const [historyProblem, setHistoryProblem] = useState(false)
  const [picked, setPicked] = useState(0)
  const [text, setText] = useState('0.0100')
  const [last, setLast] = useState<string>()
  const task = useTask()
  const names = labels.all(chain)
  const me = session && String(session.actor)

  const load = useCallback(async () => {
    const next = await readAccountState(chain, account)
    setState(next)
    if (next.kind !== 'splitter') return
    setHistoryProblem(false)
    await readSplits(chain, next.splitter).then(setRecords, (error) => { console.error(error); setHistoryProblem(true) })
  }, [chain, account])
  useEffect(() => { task.run('Reading the account', load) }, [load])

  const splitter = state?.kind === 'splitter' ? state.splitter : undefined
  const coins = useMemo(() => {
    if (!splitter) return []
    const known: Coin[] = [...chain.tokens]
    return splitter.all ? known : known.filter((k) => splitter.coins.some((c) => c.contract === k.contract && c.code === k.symbol))
  }, [splitter, chain])

  if (!state) return task.error ? <Notice kind="error">{task.error}</Notice> : <p class="busy" role="status">Reading the account</p>
  if (!splitter) return <p class="hint">{account} doesn’t split payments yet. <a href="#/setup">Set it up</a></p>

  const act = (busy: string, rows: () => Parameters<typeof transact>[1]) => task.run(busy, async () => {
    setLast(undefined)
    setLast(await transact(session!, rows()))
    task.step('Waiting for the network')
    await pause(2500) // The servers that read the chain run a second or two behind
    await load()
  })
  const coin = coins[picked] ?? coins[0]
  const amount = coin && parseAmount(text, coin.decimals)
  const mine = me === account

  return (
    <div class="splitter">
      <div class="splitter-head">
        <h3><Address chain={chain} value={account} /> <ShareLink chain={chain} address={account} /></h3>
        <p class="hint">{splitter.all ? 'Splits all coins.' : splitter.coins.length ? `Splits ${splitter.coins.map((c) => c.code).join(', ')}.` : 'Paused, no coins are turned on.'}</p>
      </div>
      <Stream compact from={account} branches={splitter.recipients.map((r) => ({ name: names[r.to] ?? r.to, share: r.share }))} />
      {session && coin && (
        <section>
          <h4>Send a test payment</h4>
          <p class="hint">{mine
            ? 'You’re logged in as the splitter itself, so this divides coins it already holds. For the full test, log in with another account and pay this one.'
            : `This pays ${account} from ${me}, and the shares go out in the same transaction. There is no fee.`}</p>
          <form class="pay" onSubmit={(e) => {
            e.preventDefault()
            if (!amount) return
            act('Confirm in your wallet', () => [mine ? splitRow(account, coin, amount) : transferRow(me!, account, coin, amount)])
          }}>
            <div class="field"><label for="amount">Amount</label><input id="amount" inputMode="decimal" value={text} aria-invalid={!amount} onInput={(e) => setText(e.currentTarget.value)} /></div>
            <div class="field"><label for="paycoin">Coin</label><select id="paycoin" value={picked} onChange={(e) => setPicked(Number(e.currentTarget.value))}>{coins.map((c, i) => <option key={coinId(c)} value={i}>{c.symbol}</option>)}</select></div>
            <button disabled={!amount || !!task.busy}>{mine ? 'Split' : 'Send'}</button>
          </form>
          <Balance chain={chain} coin={coin} who={me!} watch={last} />
        </section>
      )}
      {task.busy && <p class="busy" role="status">{task.busy}</p>}
      {task.error && <Notice kind="error">{task.error}</Notice>}
      {last && <Notice kind="done">Done. <TxLink chain={chain} tx={last}>See the transaction</TxLink></Notice>}
      <section>
        <div class="section-head"><h4>Recent splits</h4><button type="button" class="link" disabled={!!task.busy} onClick={() => task.run('Reading the latest splits', load)}>Refresh</button></div>
        {historyProblem ? <p class="hint">The history server isn’t answering. Refresh in a minute, or open the account in the explorer.</p>
          : !records ? <p class="busy">Reading</p>
            : records.length ? <History chain={chain} records={records} names={names} /> : <p class="hint">No splits yet.</p>}
      </section>
      {mine && <OwnerSettings key={JSON.stringify(splitter)} {...{ chain, account, splitter, busy: !!task.busy, act }} />}
    </div>
  )
}

function Balance({ chain, coin, who, watch }: { chain: AntelopeChain; coin: Coin; who: string; watch?: string }) {
  const [amount, setAmount] = useState<bigint>()
  useEffect(() => { balanceOf(chain, coin, who).then(setAmount, () => setAmount(undefined)) }, [chain, coin, who, watch])
  return amount === undefined ? null : <p class="hint">{who} holds {formatAmount(amount, coin.decimals)} {coin.symbol}.</p>
}

function OwnerSettings({ chain, account, splitter, busy, act }: {
  chain: AntelopeChain; account: string; splitter: { recipients: { to: string; share: number; memo?: string }[]; all: boolean; coins: { contract: string; code: string }[] }
  busy: boolean; act: (busy: string, rows: () => Parameters<typeof transact>[1]) => Promise<void>
}) {
  const names = labels.all(chain)
  const [rows, setRows] = useState(() => splitter.recipients.map((r) => newRow({ to: r.to, label: names[r.to] ?? '', percent: formatPercent(r.share), memo: r.memo ?? '' })))
  const [choice, setChoice] = useState<CoinChoice>(() => {
    const known = new Set(chain.tokens.map(coinId))
    const saved = splitter.coins.map((c) => ({ contract: c.contract, symbol: c.code, decimals: chain.tokens.find((t) => t.symbol === c.code)?.decimals ?? 4 }))
    return { ...startCoins(chain), all: splitter.all, on: saved.map(coinId), added: saved.filter((c) => !known.has(coinId(c))) }
  })
  const [problem, setProblem] = useState<string>()
  const checked = checkRows(chain, rows, account)
  const save = async () => {
    const missing = await missingAccounts(chain, checked.recipients)
    setProblem(missing.length ? `These accounts don’t exist on ${chain.name}: ${missing.join(', ')}` : undefined)
    if (missing.length) return
    labels.save(chain, rows, checked.recipients)
    await act('Confirm in your wallet', () => settingRows(account, checked.recipients, choice.all, chosenCoins(chain, choice)))
  }
  return (
    <details class="owner">
      <summary>Change this splitter</summary>
      <h4>Recipients</h4>
      <Recipients chain={chain} rows={rows} checked={checked} onChange={setRows} />
      <h4>Coins</h4>
      <Coins chain={chain} choice={choice} account={account} onChange={setChoice} />
      {problem && <Notice kind="error">{problem}</Notice>}
      <button type="button" disabled={!checked.ready || busy} onClick={save}>Save changes</button>
      <h4>Stop splitting</h4>
      <p class="hint">This takes the contract off the account. The account and its coins stay yours.</p>
      <button type="button" class="danger" disabled={busy} onClick={() => act('Confirm in your wallet', () => removeRows(account))}>Remove the contract</button>
    </details>
  )
}
