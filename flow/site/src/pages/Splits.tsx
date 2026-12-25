import { useEffect, useState } from 'preact/hooks'
import type { Address as EvmAddress } from 'viem'
import { NAME } from '../lib/antelope.ts'
import { chainByKey } from '../lib/chains.ts'
import { checkAddress, findSplitters, readSplitter } from '../lib/evm.ts'
import { short } from '../lib/format.ts'
import { remember, useLogin } from '../lib/session.tsx'
import { saveSplitter, savedSplitters } from '../lib/splitters.ts'
import type { Coin } from '../lib/types.ts'
import { AntelopeSplitterView } from '../parts/AntelopeSplitterView.tsx'
import { ChainPicker, LoginBox, Notice, useTask } from '../parts/bits.tsx'
import { EvmSplitterView } from '../parts/EvmSplitterView.tsx'

/** With a network and address, from a shared link, it opens that splitter. No login is needed to look */
export function Splits({ network, address: shared }: { network: string; address: string }) {
  const { chain, setChain, account } = useLogin()
  const [list, setList] = useState<string[]>([])
  const [open, setOpen] = useState<string>()
  const [text, setText] = useState('')
  const task = useTask()

  const linked = shared ? chainByKey(network) : undefined

  useEffect(() => { if (linked && linked !== chain) setChain(linked) }, [linked])
  useEffect(() => {
    setOpen(undefined)
    if (linked) {
      const address = linked.kind === 'antelope' ? (NAME.test(shared) ? shared : undefined) : checkAddress(linked, shared).address
      setList([])
      if (linked === chain) setOpen(address)
      return
    }
    if (!account) { setList([]); return }
    if (chain.kind === 'antelope') { setList([account]); setOpen(account); return }
    const known = savedSplitters(chain, account)
    setList(known)
    setOpen(known[0])
    task.run('Looking for splitters you made', async () => {
      const found = await findSplitters(chain, account as EvmAddress)
      const all = [...new Set([...known, ...found])]
      setList(all)
      setOpen((now) => now ?? all[0])
    })
  }, [chain, account, linked, shared])

  const show = (event: Event) => {
    event.preventDefault()
    task.run('Opening it', async () => {
      if (chain.kind === 'antelope') {
        if (!NAME.test(text.trim())) throw new Error('That isn’t an account name.')
        setList((l) => [...new Set([text.trim(), ...l])]); setOpen(text.trim())
      } else {
        const { address, error } = checkAddress(chain, text)
        if (!address) throw new Error(error)
        await readSplitter(chain, address).catch(() => { throw new Error(`This address isn’t a splitter on ${chain.name}. Check the network and the address.`) })
        if (account) saveSplitter(chain, account, address)
        setList((l) => [...new Set([address, ...l])]); setOpen(address)
      }
      setText('')
    })
  }
  const tokens = (): Coin[] => { try { return JSON.parse(remember.get(`tokens:${chain.key}`) ?? '[]') } catch { return [] } }

  return (
    <div class="splits">
      <header class="page-head">{linked ? <><h1>Splitter</h1><p>Who it pays, and its recent payments. <a href="#/splits">See your own splits</a></p></> : <><h1>Your splits</h1><p>Recent payments to your splitters, and who got what.</p></>}</header>
      <div class="splits-bar">
        {!linked && <ChainPicker />}
        <LoginBox />
        {!linked && <form class="add-coin" onSubmit={show}>
          <div class="field"><label for="open">Or open any splitter</label><input id="open" class="mono" value={text} placeholder={chain.kind === 'evm' ? '0x…' : 'account name'} onInput={(e) => setText(e.currentTarget.value)} /></div>
          <button class="quiet" disabled={!text.trim()}>Open</button>
        </form>}
      </div>
      {task.busy && <p class="busy" role="status">{task.busy}</p>}
      {task.error && <Notice kind="error">{task.error}</Notice>}
      {list.length > 1 && (
        <div class="tabs" role="group" aria-label="Splitters">
          {list.map((a) => <button type="button" key={a} class="tab mono" aria-pressed={a === open} onClick={() => setOpen(a)}>{short(a)}</button>)}
        </div>
      )}
      {open && (chain.kind === 'evm'
        ? <EvmSplitterView key={chain.key + open} chain={chain} address={open as EvmAddress} extraCoins={tokens()} />
        : <AntelopeSplitterView key={chain.key + open} chain={chain} account={open} />)}
      {!open && !task.busy && linked === chain && <Notice kind="error">This link has no valid address in it.</Notice>}
      {!open && !task.busy && !linked && <p class="hint">{account ? <>No splitters by this account on {chain.name} yet. <a href="#/setup">Set one up</a></> : 'Log in to see the splitters you made.'}</p>}
    </div>
  )
}
