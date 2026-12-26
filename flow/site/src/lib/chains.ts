import type { AntelopeChain, Chain, Coin, EvmChain } from './types.ts'

export const NATIVE = '0x0000000000000000000000000000000000000000'
const token = (symbol: string, contract: string, decimals = 6): Coin => ({ symbol, contract, decimals })
const node = (name: string) => `https://${name}-rpc.publicnode.com`
const tenderly = (name: string) => `https://${name}.gateway.tenderly.co`
const drpc = (name: string) => `https://${name}.drpc.org`
const ETH = { name: 'Ether', symbol: 'ETH' }

const evm: Omit<EvmChain, 'kind'>[] = [
  {
    id: 8453, key: 'base', name: 'Base', rpc: [node('base'), tenderly('base')], logs: [tenderly('base'), drpc('base')],
    explorer: 'https://basescan.org', coin: ETH, price: 'ethereum', opStack: true,
    tokens: [token('USDC', '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'), token('EURC', '0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42')],
  },
  {
    id: 10, key: 'optimism', name: 'OP Mainnet', rpc: [node('optimism'), 'https://mainnet.optimism.io'], logs: ['https://mainnet.optimism.io', tenderly('optimism')],
    explorer: 'https://optimistic.etherscan.io', coin: ETH, price: 'ethereum', opStack: true,
    tokens: [token('USDC', '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85'), token('USDT', '0x94b008aA00579c1307B0EF2c499aD98a8ce58e58')],
  },
  {
    id: 42161, key: 'arbitrum', name: 'Arbitrum One', rpc: ['https://arb1.arbitrum.io/rpc', node('arbitrum-one')], logs: ['https://arb1.arbitrum.io/rpc'], history: 'range',
    explorer: 'https://arbiscan.io', coin: ETH, price: 'ethereum',
    tokens: [token('USDC', '0xaf88d065e77c8cC2239327C5EDb3A432268e5831'), token('USDT', '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9')],
  },
  {
    id: 137, key: 'polygon', name: 'Polygon', rpc: [node('polygon-bor'), tenderly('polygon')], logs: [tenderly('polygon'), drpc('polygon')],
    explorer: 'https://polygonscan.com', coin: { name: 'POL', symbol: 'POL' }, price: 'polygon-ecosystem-token',
    tokens: [token('USDC', '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359'), token('USDT', '0xc2132D05D31c914a87C6611C10748AEb04B58e8F')],
  },
  {
    id: 1, key: 'ethereum', name: 'Ethereum', rpc: [node('ethereum'), tenderly('mainnet')], logs: [tenderly('mainnet'), drpc('eth')],
    explorer: 'https://etherscan.io', coin: ETH, price: 'ethereum', note: 'Fees can be many times higher than on the other networks.',
    tokens: [token('USDC', '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'), token('USDT', '0xdAC17F958D2ee523a2206206994597C13D831ec7'), token('DAI', '0x6B175474E89094C44Da98b954EedeAC495271d0F', 18)],
  },
  {
    id: 56, key: 'bnb', name: 'BNB Smart Chain', rpc: [node('bsc'), 'https://bsc-dataseed1.bnbchain.org'], logs: [drpc('bsc'), node('bsc')],
    explorer: 'https://bscscan.com', coin: { name: 'BNB', symbol: 'BNB' }, price: 'binancecoin',
    tokens: [token('USDC', '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', 18), token('USDT', '0x55d398326f99059fF775485246999027B3197955', 18)],
  },
  {
    id: 43114, key: 'avalanche', name: 'Avalanche', rpc: [node('avalanche-c-chain'), 'https://api.avax.network/ext/bc/C/rpc'], logs: ['https://api.avax.network/ext/bc/C/rpc', tenderly('avalanche')],
    explorer: 'https://snowtrace.io', coin: { name: 'Avalanche', symbol: 'AVAX' }, price: 'avalanche-2',
    tokens: [token('USDC', '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E'), token('USDT', '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7')],
  },
  {
    id: 100, key: 'gnosis', name: 'Gnosis', rpc: ['https://rpc.gnosischain.com', drpc('gnosis')],
    explorer: 'https://gnosisscan.io', coin: { name: 'xDAI', symbol: 'XDAI' }, price: 'xdai',
    tokens: [token('USDC.e', '0x2a22f9c3b484c3629090FeED35F17Ff8F88f76F0')],
  },
  {
    id: 42220, key: 'celo', name: 'Celo', rpc: ['https://forno.celo.org', drpc('celo')],
    explorer: 'https://celoscan.io', coin: { name: 'CELO', symbol: 'CELO' }, price: 'celo',
    tokens: [token('USDC', '0xcebA9300f2b948710d2653dD7B07f33A8B32118C'), token('USDT', '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e')],
  },
  {
    id: 40, key: 'telos-evm', name: 'Telos EVM', rpc: ['https://rpc.telos.net', drpc('telos')],
    explorer: 'https://www.teloscan.io', coin: { name: 'Telos', symbol: 'TLOS' }, price: 'telos', tokens: [],
  },
  {
    id: 1440000, key: 'xrpl-evm', name: 'XRPL EVM', rpc: ['https://rpc.xrplevm.org'],
    explorer: 'https://explorer.xrplevm.org', coin: { name: 'XRP', symbol: 'XRP' }, price: 'ripple', tokens: [],
    note: 'A sidechain that uses XRP. The main XRP Ledger can’t run contracts like this one.',
  },
  {
    id: 30, key: 'rootstock', name: 'Rootstock', rpc: ['https://public-node.rsk.co', drpc('rootstock')], history: 'none',
    explorer: 'https://rootstock.blockscout.com', coin: { name: 'Smart Bitcoin', symbol: 'RBTC' }, price: 'rootstock', tokens: [],
    note: 'A sidechain that uses bitcoin. Bitcoin itself can’t run contracts like this one.',
  },
  {
    id: 84532, key: 'base-sepolia', name: 'Base Sepolia', testnet: true, rpc: [node('base-sepolia'), 'https://sepolia.base.org'], logs: ['https://sepolia.base.org', tenderly('base-sepolia')],
    explorer: 'https://sepolia.basescan.org', coin: ETH, opStack: true, faucet: 'https://docs.base.org/base-chain/tools/network-faucets',
    tokens: [token('USDC', '0x036CbD53842c5426634e7929541eC2318f3dCF7e')],
  },
  {
    id: 11155111, key: 'sepolia', name: 'Ethereum Sepolia', testnet: true, rpc: [node('ethereum-sepolia'), 'https://rpc.sepolia.ethpandaops.io'], logs: ['https://rpc.sepolia.ethpandaops.io', tenderly('sepolia')],
    explorer: 'https://sepolia.etherscan.io', coin: ETH, faucet: 'https://ethereum.org/en/developers/docs/networks/#sepolia',
    tokens: [token('USDC', '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238')],
  },
  {
    id: 11155420, key: 'op-sepolia', name: 'OP Sepolia', testnet: true, rpc: [node('optimism-sepolia'), 'https://sepolia.optimism.io'], logs: ['https://sepolia.optimism.io'],
    explorer: 'https://sepolia-optimism.etherscan.io', coin: ETH, opStack: true, faucet: 'https://console.optimism.io/faucet',
    tokens: [token('USDC', '0x5fd84259d66Cd46123540766Be93DFE6D43130D7')],
  },
  {
    id: 41, key: 'telos-evm-testnet', name: 'Telos EVM testnet', testnet: true, rpc: ['https://rpc.testnet.telos.net'],
    explorer: 'https://testnet.teloscan.io', coin: { name: 'Telos', symbol: 'TLOS' }, faucet: 'https://app.telos.net/testnet/evm-faucet', tokens: [],
  },
  {
    id: 1449000, key: 'xrpl-evm-testnet', name: 'XRPL EVM testnet', testnet: true, rpc: ['https://rpc.testnet.xrplevm.org'],
    explorer: 'https://explorer.testnet.xrplevm.org', coin: { name: 'XRP', symbol: 'XRP' }, faucet: 'https://faucet.xrplevm.org/', tokens: [],
  },
]

const antelope: Omit<AntelopeChain, 'kind'>[] = [
  {
    id: '4667b205c6838ef70ff7988f6e8257e8be0e1284a2f59699054a018f743b1d11', key: 'telos', name: 'Telos',
    rpc: ['https://mainnet.telos.net', 'https://telos.eosusa.io'], hyperion: 'https://mainnet.telos.net',
    explorer: 'https://explorer.telos.net/account/', explorerTx: 'https://explorer.telos.net/transaction/',
    coin: { name: 'Telos', symbol: 'TLOS' }, price: 'telos', system: 'eosio', tokens: [token('TLOS', 'eosio.token', 4)],
  },
  {
    id: 'aca376f206b8fc25a6ed44dbdc66547c36c6c33e3a119ffbeaef943642f0e906', key: 'vaulta', name: 'Vaulta (EOS)',
    rpc: ['https://eos.greymass.com', 'https://eos.eosusa.io'], hyperion: 'https://eos.hyperion.eosrio.io',
    explorer: 'https://unicove.com/en/vaulta/account/', explorerTx: 'https://unicove.com/en/vaulta/transaction/',
    coin: { name: 'Vaulta', symbol: 'A' }, price: 'vaulta', system: 'core.vaulta',
    tokens: [token('A', 'core.vaulta', 4), token('EOS', 'eosio.token', 4), token('USDT', 'tethertether', 4)],
  },
  {
    id: '1064487b3cd1a897ce03ae5b6a865651747e2e152090f99c1d19d44e01aea5a4', key: 'wax', name: 'WAX',
    rpc: ['https://wax.greymass.com', 'https://wax.eosusa.io'], hyperion: 'https://wax.eosusa.io',
    explorer: 'https://waxblock.io/account/', explorerTx: 'https://waxblock.io/transaction/',
    coin: { name: 'WAX', symbol: 'WAX' }, price: 'wax', system: 'eosio', tokens: [token('WAX', 'eosio.token', 8)],
  },
  {
    id: '1eaa0824707c8c16bd25145493bf062aecddfeb56c736f6ba6397f3195f33c9f', key: 'telos-testnet', name: 'Telos testnet', testnet: true,
    rpc: ['https://testnet.telos.net'], hyperion: 'https://testnet.telos.net',
    explorer: 'https://explorer-test.telos.net/account/', explorerTx: 'https://explorer-test.telos.net/transaction/',
    coin: { name: 'Telos', symbol: 'TLOS' }, system: 'eosio', tokens: [token('TLOS', 'eosio.token', 4)],
    faucet: 'https://app.telos.net/testnet/developers',
  },
  {
    id: '73e4385a2708e6d7048834fbc1079f2fabb17b3c125b146af438971e90716c4d', key: 'jungle', name: 'Jungle testnet', testnet: true,
    rpc: ['https://jungle4.greymass.com', 'https://jungle.eosusa.io'], hyperion: 'https://jungle.eosusa.io',
    explorer: 'https://unicove.com/en/jungle4/account/', explorerTx: 'https://unicove.com/en/jungle4/transaction/',
    coin: { name: 'EOS', symbol: 'EOS' }, system: 'eosio', tokens: [token('EOS', 'eosio.token', 4)],
    faucet: 'https://monitor.jungletestnet.io/',
  },
]

export const chains: Chain[] = [
  ...evm.map((c) => ({ kind: 'evm' as const, ...c })),
  ...antelope.map((c) => ({ kind: 'antelope' as const, ...c })),
]

// A chain on this computer, for the browser test and for development
if (import.meta.env?.VITE_LOCAL_RPC) {
  chains.push({
    kind: 'evm', id: 31337, key: 'local', name: 'Local chain', testnet: true, rpc: [import.meta.env.VITE_LOCAL_RPC], explorer: 'http://localhost',
    coin: ETH, tokens: [],
  })
}

export const chainByKey = (key: string | null) => chains.find((c) => c.key === key)
export const ownCoin = (chain: Chain): Coin =>
  chain.kind === 'evm' ? { contract: NATIVE, symbol: chain.coin.symbol, decimals: 18 } : chain.tokens[0]!
export const coinId = (coin: Coin) => `${coin.contract.toLowerCase()}:${coin.symbol}`
export const addressLink = (chain: Chain, address: string) =>
  chain.kind === 'evm' ? `${chain.explorer}/address/${address}` : chain.explorer + address
/** A page of this site that shows one splitter, to share with recipients */
export const splitterLink = (chain: Chain, address: string) => `#/splits/${chain.key}/${address}`
export const txLink = (chain: Chain, tx: string) => (chain.kind === 'evm' ? `${chain.explorer}/tx/${tx}` : chain.explorerTx + tx)
