import { useEffect, useMemo, useState } from 'preact/hooks'
import type { Address as EvmAddress } from 'viem'
import { type AccountState, deployRows, previewFees as antelopeFees, readAccountState, settingRows, transact } from '../lib/antelope.ts'
import { NATIVE } from '../lib/chains.ts'
import { type CoinChoice, type Row, checkRows, chosenCoins, labels, missingAccounts, startCoins, startRows, useSaved } from '../lib/draft.ts'
import { deploy, previewFees as evmFees } from '../lib/evm.ts'
import { short } from '../lib/format.ts'
import { remember, useLogin } from '../lib/session.tsx'
import { savedSplitters, saveSplitter } from '../lib/splitters.ts'
import { ChainPicker, LoginBox, Notice, useTask } from '../parts/bits.tsx'
import { AntelopeSplitterView } from '../parts/AntelopeSplitterView.tsx'
import { Coins } from '../parts/Coins.tsx'
import { EvmSplitterView } from '../parts/EvmSplitterView.tsx'
import { Fees } from '../parts/Fees.tsx'
import { Recipients } from '../parts/Recipients.tsx'
import { Stream } from '../parts/Stream.tsx'

export function Setup() {
  const login = useLogin()
  const { chain, account } = login
  const [rows, setRows] = useSaved<Row[]>(`rows:${chain.kind}`, startRows())
  const [choice, setChoice] = useSaved<CoinChoice>(`coins:${chain.key}`, startCoins(chain))
  const [locked, setLocked] = useState(false)
  const [made, setMade] = useState<string>()
  const [state, setState] = useState<AccountState>()
  const task = useTask()

  const checked = useMemo(() => checkRows(chain, rows, account), [chain, rows, account])
  const coins = chosenCoins(chain, choice)
  const allCoins = choice.all || (locked && chain.kind === 'evm')
  const coinsReady = allCoins || coins.length > 0
  const testnet = !!chain.testnet

  useEffect(() => { setMade(undefined) }, [chain, account])
  useEffect(() => {
    setState(undefined)
    if (chain.kind !== 'antelope' || !account) return
    let current = true
    readAccountState(chain, account).then((s) => { if (current) setState(s) }, () => {})
    return () => { current = false }
  }, [chain, account, made])

  const create = () => task.run('Checking the addresses', async () => {
    labels.save(chain, rows, checked.recipients)
    if (chain.kind === 'evm') {
      const { wallet, account: from } = login.evm!
      task.step('Confirm in your wallet')
      const address = await deploy(chain, wallet, from, { owner: locked ? NATIVE : from, recipients: checked.recipients, allCoins, coins },
        () => task.step('Creating your splitter. This can take a minute'))
      saveSplitter(chain, from, address)
      if (choice.added.length) remember.set(`tokens:${chain.key}`, JSON.stringify(choice.added))
      setMade(address)
    } else {
      const missing = await missingAccounts(chain, checked.recipients)
      if (missing.length) throw new Error(`These accounts don’t exist on ${chain.name}: ${missing.join(', ')}`)
      task.step('Confirm in your wallet')
      const upToDate = state?.kind === 'splitter' && state.current
      await transact(login.antelope!, upToDate
        ? settingRows(account!, checked.recipients, choice.all, coins)
        : await deployRows(chain, account!, checked.recipients, choice.all, coins))
      task.step('Waiting for the network')
      await new Promise((r) => setTimeout(r, 2500))
      setMade(account!)
    }
  })

  const feeKey = JSON.stringify([chain.key, chain.kind === 'antelope' && account, checked.recipients, allCoins, coins, locked])
  const names = rows.map((r, i) => r.label.trim() || (checked.recipients[i]!.to ? short(checked.recipients[i]!.to) : `Recipient ${i + 1}`))
  const blocker = !account ? 'Log in first'
    : state?.kind === 'other' ? 'This account already runs another contract'
      : !checked.ready ? (checked.total !== 1_000_000 ? 'Shares must total 100%' : 'Fill in every address')
        : !coinsReady ? 'Turn on at least one coin' : undefined

  return (
    <div class="setup">
      <header class="page-head">
        <h1>Set up a splitter</h1>
        <p>List who should be paid. You get one address to share, and every payment to it is divided.</p>
      </header>

      <div class="setup-grid">
        <div class="steps">
          <section class="step">
            <h2>Network</h2>
            <ChainPicker />
            {chain.note && <p class="hint">{chain.note}</p>}
            {chain.faucet && <p class="hint">Test coins are free. <a href={chain.faucet} target="_blank" rel="noreferrer">Get some for {chain.name}</a></p>}
            {!testnet && <Notice kind="warn">This network uses real money, and these contracts haven’t been audited. Try a test network first, then start with small amounts.</Notice>}
          </section>

          <section class="step">
            <h2>Log in</h2>
            {chain.kind === 'antelope' && <p class="hint">Log in with the account that should receive the payments. The contract goes on that account, so use one you keep just for this.</p>}
            <LoginBox />
            {state?.kind === 'other' && <Notice kind="error">{account} already runs another contract, and continuing would replace it. Log in with a different account.</Notice>}
            {state?.kind === 'splitter' && !made && <Notice>{account} already splits payments. Saving here replaces its list. <a href="#/splits">See its recent splits</a></Notice>}
          </section>

          <section class="step">
            <h2>Recipients</h2>
            <Recipients chain={chain} rows={rows} checked={checked} onChange={setRows} />
          </section>

          <section class="step">
            <h2>Coins</h2>
            {locked && chain.kind === 'evm' ? <p>A locked splitter always divides all coins, so that none can get stuck.</p> : <Coins chain={chain} choice={choice} account={account} onChange={setChoice} />}
          </section>

          {chain.kind === 'evm' && (
            <section class="step">
              <h2>Changes later</h2>
              <fieldset class="choices">
                <legend class="hidden">Who can change the list later</legend>
                <label><input type="radio" name="lock" checked={!locked} onChange={() => setLocked(false)} /> <span><b>I can change the list</b> Recipients need to trust you, but mistakes can be fixed</span></label>
                <label><input type="radio" name="lock" checked={locked} onChange={() => setLocked(true)} /> <span><b>Nobody can, ever</b> Recipients can rely on it. A wrong address can never be fixed</span></label>
              </fieldset>
            </section>
          )}
        </div>

        <aside class="summary">
          <h2>Preview</h2>
          <Stream compact from="Payment" branches={checked.recipients.map((r, i) => ({ name: names[i]!, share: r.share }))} />
          <h2>Fees</h2>
          {checked.ready && coinsReady
            ? <Fees chain={chain} watch={feeKey} load={() => (chain.kind === 'evm'
              ? evmFees(chain, { owner: (locked ? NATIVE : account ?? '0x000000000000000000000000000000000000dEaD') as EvmAddress, recipients: checked.recipients, allCoins, coins }).then((r) => r.fees)
              : antelopeFees(chain, account, checked.recipients, choice.all ? [] : coins))} />
            : <p class="hint">Fees appear here when the list is complete. You don’t need to log in to see them.</p>}
          <p class="hint">Check <a href="#/law">where this is allowed</a> for you and the people you pay.</p>
          {made && chain.kind === 'evm'
            ? <><p class="hint">Your splitter is ready, below.</p><button type="button" class="quiet" onClick={() => setMade(undefined)}>Make another one</button></>
            : <button type="button" class="big" disabled={!!blocker || !!task.busy} onClick={create}>{state?.kind === 'splitter' ? 'Save this split' : 'Create splitter'}</button>}
          {blocker && <p class="hint">{blocker}</p>}
          {task.busy && <p class="busy" role="status">{task.busy}</p>}
          {task.error && <Notice kind="error">{task.error}</Notice>}
        </aside>
      </div>

      {made && (
        <section class="made" ref={(node) => { if (node && !node.dataset.seen) { node.dataset.seen = '1'; node.scrollIntoView({ behavior: 'smooth' }) } }}>
          <h2>Your splitter is ready</h2>
          <p>Share this address. {chain.kind === 'evm' ? `It only works on ${chain.name}, so tell people which network to use.` : 'Payments to it are divided from now on.'} Send a small test payment first.</p>
          {chain.kind === 'evm' ? <EvmSplitterView chain={chain} address={made as EvmAddress} extraCoins={choice.added} /> : <AntelopeSplitterView chain={chain} account={made} />}
        </section>
      )}
      {!made && account && savedSplitters(chain, account).length > 0 && <p class="hint">You already have splitters on {chain.name}. <a href="#/splits">See your splits</a></p>}
    </div>
  )
}
