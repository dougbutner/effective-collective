import { useState } from 'preact/hooks'
import { heldTokens, readToken as readAntelopeToken } from '../lib/antelope.ts'
import { coinId, ownCoin } from '../lib/chains.ts'
import { type CoinChoice, offeredCoins } from '../lib/draft.ts'
import { checkAddress, readToken } from '../lib/evm.ts'
import { short } from '../lib/format.ts'
import type { Chain, Coin } from '../lib/types.ts'
import { Notice, useTask } from './bits.tsx'

export function Coins({ chain, choice, account, onChange }: { chain: Chain; choice: CoinChoice; account?: string; onChange: (choice: CoinChoice) => void }) {
  const [address, setAddress] = useState('')
  const [symbol, setSymbol] = useState('')
  const [held, setHeld] = useState<Coin[]>()
  const task = useTask()
  const toggle = (coin: Coin) => {
    const id = coinId(coin)
    onChange({ ...choice, on: choice.on.includes(id) ? choice.on.filter((x) => x !== id) : [...choice.on, id] })
  }
  const add = (coin: Coin) => onChange({ ...choice, added: [...choice.added, coin], on: [...choice.on, coinId(coin)] })
  const own = coinId(ownCoin(chain))

  return (
    <div class="coins">
      <fieldset class="choices">
        <legend class="hidden">Which coins to split</legend>
        <label><input type="radio" name="coins" checked={choice.all} onChange={() => onChange({ ...choice, all: true })} /> <span><b>All coins</b> Whatever arrives is divided</span></label>
        <label><input type="radio" name="coins" checked={!choice.all} onChange={() => onChange({ ...choice, all: false })} /> <span><b>Certain coins</b> Only the ones you turn on. {chain.kind === 'evm' ? 'Others wait until you take them out' : 'Others stay in the account'}</span></label>
      </fieldset>
      {chain.kind === 'antelope' && choice.all && (
        <Notice kind="warn">Anyone can create a token here, and a hostile one could use up this account’s storage. Choosing certain coins is safer.</Notice>
      )}
      {!choice.all && (
        <ul class="toggles">
          {offeredCoins(chain, choice).map((coin) => (
            <li key={coinId(coin)}>
              <label class="switch">
                <input type="checkbox" role="switch" checked={choice.on.includes(coinId(coin))} onChange={() => toggle(coin)} />
                <b>{coin.symbol}</b>
                <small>{coinId(coin) === own ? 'the network’s coin' : short(coin.contract)}</small>
              </label>
            </li>
          ))}
        </ul>
      )}
      {!choice.all && (
        <form
          class="add-coin"
          onSubmit={(e) => {
            e.preventDefault()
            task.run('Looking it up', async () => {
              if (chain.kind === 'evm') {
                const { address: at, error } = checkAddress(chain, address)
                if (!at) throw new Error(error)
                add(await readToken(chain, at).catch(() => { throw new Error('There is no token at this address on this network.') }))
              } else add(await readAntelopeToken(chain, address.trim(), symbol.trim().toUpperCase()))
              setAddress(''); setSymbol('')
            })
          }}
        >
          <div class="field"><label for="token">Add another token</label><input id="token" class="mono" value={address} placeholder={chain.kind === 'evm' ? 'Token address, 0x…' : 'Token contract'} onInput={(e) => setAddress(e.currentTarget.value)} /></div>
          {chain.kind === 'antelope' && <div class="field symbol"><label for="symbol">Symbol</label><input id="symbol" value={symbol} onInput={(e) => setSymbol(e.currentTarget.value)} /></div>}
          <button class="quiet" disabled={!address.trim() || (chain.kind === 'antelope' && !symbol.trim()) || !!task.busy}>Add</button>
          {chain.kind === 'antelope' && account && !held && (
            <button type="button" class="quiet" onClick={() => task.run('Reading your tokens', async () => setHeld(await heldTokens(chain, account)))}>Show tokens I hold</button>
          )}
        </form>
      )}
      {!choice.all && held && (
        <p class="held">{held.length ? 'Tokens in this account: ' : 'This account holds no other tokens.'}
          {held.map((coin) => <button type="button" class="link" key={coinId(coin)} onClick={() => { add(coin); setHeld(held.filter((h) => h !== coin)) }}>{coin.symbol} ({coin.contract})</button>)}
        </p>
      )}
      {task.busy && <p class="busy" role="status">{task.busy}</p>}
      {task.error && <Notice kind="error">{task.error}</Notice>}
      {chain.kind === 'evm' && (
        <p class="hint">
          {chain.coin.symbol} is divided the moment it arrives. Tokens such as USDC can’t trigger a contract when they arrive, so someone presses Split afterwards.
          This site has a button for it, and the <a href="#/docs/automatic">docs show how to automate it</a>.
        </p>
      )}
    </div>
  )
}
