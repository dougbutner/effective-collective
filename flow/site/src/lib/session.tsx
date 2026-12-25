import { type ComponentChildren, createContext } from 'preact'
import { useContext, useEffect, useMemo, useState } from 'preact/hooks'
import type { Session } from '@wharfkit/session'
import type { Address } from 'viem'
import { login, logout, restore } from './antelope.ts'
import { chainByKey, chains } from './chains.ts'
import { type BrowserWallet, connect, watchWallets } from './evm.ts'
import type { AntelopeChain, Chain } from './types.ts'

export const remember = {
  get(key: string): string | null { try { return localStorage.getItem(`flow:${key}`) } catch { return null } },
  set(key: string, value: string | null) {
    try { value === null ? localStorage.removeItem(`flow:${key}`) : localStorage.setItem(`flow:${key}`, value) } catch { /* Private mode */ }
  },
}

export interface Login {
  chain: Chain
  setChain: (chain: Chain) => void
  wallets: BrowserWallet[]
  /** The connected address or account name */
  account?: string
  evm?: { wallet: BrowserWallet; account: Address }
  antelope?: Session
  signIn: (wallet?: BrowserWallet) => Promise<void>
  signOut: () => Promise<void>
}

const Context = createContext<Login | null>(null)
export const useLogin = () => useContext(Context)!
const antelopeChains = chains.filter((c): c is AntelopeChain => c.kind === 'antelope')

export function LoginProvider({ children }: { children: ComponentChildren }) {
  const [chain, setChainState] = useState<Chain>(() => chainByKey(remember.get('chain')) ?? chainByKey('base-sepolia')!)
  const [wallets, setWallets] = useState<BrowserWallet[]>([])
  const [evm, setEvm] = useState<{ wallet: BrowserWallet; account: Address }>()
  const [antelope, setAntelope] = useState<Session>()

  useEffect(() => watchWallets((list) => setWallets([...list])), [])

  // Reconnects the wallet used last time, without asking
  useEffect(() => {
    const wallet = wallets.find((w) => w.id === remember.get('wallet'))
    if (!wallet || evm) return
    connect(wallet, true).then((account) => account && setEvm({ wallet, account }), () => {})
  }, [wallets])

  useEffect(() => {
    if (!evm) return
    const changed = (accounts: Address[]) => connect(evm.wallet, true).then((account) =>
      setEvm(accounts.length && account ? { wallet: evm.wallet, account } : undefined), () => setEvm(undefined))
    evm.wallet.provider.on?.('accountsChanged', changed)
    return () => evm.wallet.provider.removeListener?.('accountsChanged', changed)
  }, [evm])

  useEffect(() => {
    setAntelope(undefined)
    if (chain.kind !== 'antelope' || remember.get('antelope') !== chain.key) return
    let current = true
    restore(antelopeChains, chain).then((session) => { if (current) setAntelope(session) }, () => {})
    return () => { current = false }
  }, [chain])

  const value = useMemo<Login>(() => ({
    chain, wallets,
    setChain(next) { remember.set('chain', next.key); setChainState(next) },
    account: chain.kind === 'evm' ? evm?.account : antelope && String(antelope.actor),
    evm: chain.kind === 'evm' ? evm : undefined,
    antelope: chain.kind === 'antelope' ? antelope : undefined,
    async signIn(wallet) {
      if (chain.kind === 'antelope') {
        setAntelope(await login(antelopeChains, chain))
        remember.set('antelope', chain.key)
      } else if (wallet) {
        const account = await connect(wallet)
        if (account) { setEvm({ wallet, account }); remember.set('wallet', wallet.id) }
      }
    },
    async signOut() {
      if (chain.kind === 'antelope') {
        if (antelope) await logout(antelopeChains, antelope)
        remember.set('antelope', null)
        setAntelope(undefined)
      } else {
        remember.set('wallet', null)
        setEvm(undefined)
      }
    },
  }), [chain, wallets, evm, antelope])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
