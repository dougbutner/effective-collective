import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { addressLink, splitterLink, chains, txLink } from '../lib/chains.ts'
import { explain, short } from '../lib/format.ts'
import { useLogin } from '../lib/session.tsx'
import type { Chain } from '../lib/types.ts'

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error' | 'done'; children: ComponentChildren }) {
  return <div class={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>
}

/** Runs one task at a time, and keeps its progress or problem to show beside the button */
export function useTask() {
  const [state, setState] = useState<{ busy?: string; error?: string }>({})
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])
  const set = (next: { busy?: string; error?: string }) => { if (alive.current) setState(next) }
  return {
    ...state,
    step: (busy: string) => set({ busy }),
    async run(busy: string, task: () => Promise<unknown>) {
      set({ busy })
      try { await task(); set({}) } catch (error) { console.error(error); set({ error: explain(error) }) }
    },
  }
}

export function Address({ chain, value, label }: { chain: Chain; value: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <span class="address">
      {label && <b>{label}</b>}
      <a href={addressLink(chain, value)} target="_blank" rel="noreferrer" title={value}>{short(value)}</a>
      <button type="button" class="link" onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  )
}

/** Copies a link to this splitter's own page */
export function ShareLink({ chain, address }: { chain: Chain; address: string }) {
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}${location.pathname}${splitterLink(chain, address)}`
  return (
    <button type="button" class="link" onClick={() => navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}>
      {copied ? 'Link copied' : 'Copy a link for recipients'}
    </button>
  )
}

export const TxLink = ({ chain, tx, children = 'Transaction' }: { chain: Chain; tx: string; children?: ComponentChildren }) =>
  <a href={txLink(chain, tx)} target="_blank" rel="noreferrer">{children}</a>

export function ChainPicker() {
  const { chain, setChain } = useLogin()
  const group = (label: string, test: (c: Chain) => boolean) => (
    <optgroup label={label}>{chains.filter(test).map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</optgroup>
  )
  return (
    <div class="field">
      <label for="chain">Network</label>
      <select id="chain" value={chain.key} onChange={(e) => setChain(chains.find((c) => c.key === e.currentTarget.value)!)}>
        {group('Test networks, free to try', (c) => !!c.testnet)}
        {group('Every token splits automatically', (c) => !c.testnet && c.kind === 'antelope')}
        {group('The network’s coin splits automatically', (c) => !c.testnet && c.kind === 'evm')}
      </select>
    </div>
  )
}

export function LoginBox() {
  const { chain, account, wallets, signIn, signOut } = useLogin()
  const task = useTask()
  if (account) {
    return (
      <div class="login">
        <p>Logged in as <Address chain={chain} value={account} /></p>
        <button type="button" class="quiet" onClick={() => signOut()}>Log out</button>
      </div>
    )
  }
  return (
    <div class="login-options">
      {chain.kind === 'antelope'
        ? <button type="button" onClick={() => task.run('Waiting for your wallet', () => signIn())}>Log in with a {chain.name.replace(' testnet', '')} wallet</button>
        : wallets.map((w) => (
          <button type="button" key={w.id} class="wallet" onClick={() => task.run(`Waiting for ${w.name}`, () => signIn(w))}>
            {w.icon && <img src={w.icon} alt="" width="20" height="20" />}Log in with {w.name}
          </button>
        ))}
      {chain.kind === 'evm' && !wallets.length && (
        <Notice>
          No wallet found in this browser. Install one, such as <a href="https://metamask.io/download/" target="_blank" rel="noreferrer">MetaMask</a> or{' '}
          <a href="https://rabby.io/" target="_blank" rel="noreferrer">Rabby</a>, and reload this page. On a phone, open this page in your wallet app’s own browser.
        </Notice>
      )}
      {task.busy && <p class="busy" role="status">{task.busy}</p>}
      {task.error && <Notice kind="error">{task.error}</Notice>}
    </div>
  )
}
