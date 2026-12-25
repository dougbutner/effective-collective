export interface Coin {
  /** EVM: token address, or the zero address for the chain's own coin. Antelope: the token contract */
  contract: string
  symbol: string
  decimals: number
}

export interface Recipient {
  to: string
  share: number // Parts per million
  memo?: string // Antelope only
}

export interface EvmChain {
  kind: 'evm'
  id: number
  key: string
  name: string
  testnet?: boolean
  rpc: string[]
  /** Servers that keep old events. Defaults to rpc */
  logs?: string[]
  /** How past splits are found. "range": block numbers in the contract differ from the chain's own */
  history?: 'range' | 'none'
  explorer: string
  coin: { name: string; symbol: string }
  price?: string
  opStack?: boolean // Adds a fee for storing the transaction on Ethereum
  tokens: Coin[]
  faucet?: string
  note?: string
}

export interface AntelopeChain {
  kind: 'antelope'
  id: string
  key: string
  name: string
  testnet?: boolean
  rpc: string[]
  hyperion: string
  explorer: string
  explorerTx: string
  coin: { name: string; symbol: string }
  price?: string
  /** The contract that sells RAM for the chain's coin */
  system: string
  tokens: Coin[]
  faucet?: string
  note?: string
}

export type Chain = EvmChain | AntelopeChain

/** One payment that was divided */
export interface SplitRecord {
  tx: string
  time?: Date
  coin: Coin
  amount: bigint
  from?: string
  parts: { to: string; amount: bigint; share?: number }[]
}

export interface Fee {
  label: string
  amount: bigint // In the coin's smallest unit
  detail: string
}
