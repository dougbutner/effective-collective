// Presses Split for tokens that wait in your splitters. Made to run on a schedule.
//
//   FLOW_SPLITTERS  [{ "chain": "base", "splitter": "0x…", "tokens": ["0x…"], "minimum": "10" }]
//   KEEPER_KEY      private key of an account that holds only a little of the network's coin, for fees
//
// This account can't take or redirect anything: `split` is open to everyone and always pays the list
import { type Address, createPublicClient, createWalletClient, erc20Abi, fallback, formatUnits, getAddress, http, parseAbi, parseUnits } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { chains } from '../site/src/lib/chains.ts'

interface Job { chain: string; splitter: string; tokens: string[]; minimum?: string; rpc?: string }

const abi = parseAbi(['function waiting(address coin) view returns (uint256)', 'function split(address coin)'])
const { FLOW_SPLITTERS, KEEPER_KEY } = process.env
if (!FLOW_SPLITTERS || !KEEPER_KEY) throw new Error('Set FLOW_SPLITTERS and KEEPER_KEY first. See flow/docs/automatic.md')
const jobs = JSON.parse(FLOW_SPLITTERS) as Job[]
const account = privateKeyToAccount(KEEPER_KEY.startsWith('0x') ? KEEPER_KEY as Address : `0x${KEEPER_KEY}`)

let failed = false
for (const job of jobs) {
  const chain = chains.find((c) => c.key === job.chain)
  if (chain?.kind !== 'evm') {
    console.error(`"${job.chain}" isn't an EVM network from site/src/lib/chains.ts`)
    failed = true
    continue
  }
  const viemChain = { id: chain.id, name: chain.name, nativeCurrency: { ...chain.coin, decimals: 18 }, rpcUrls: { default: { http: chain.rpc } } }
  const transport = job.rpc ? http(job.rpc) : fallback(chain.rpc.map((url) => http(url)))
  const reader = createPublicClient({ chain: viemChain, transport })
  const wallet = createWalletClient({ account, chain: viemChain, transport })
  const splitter = getAddress(job.splitter)
  for (const text of job.tokens) {
    const token = getAddress(text)
    try {
      const [waiting, decimals, symbol] = await Promise.all([
        reader.readContract({ address: splitter, abi, functionName: 'waiting', args: [token] }),
        reader.readContract({ address: token, abi: erc20Abi, functionName: 'decimals' }),
        reader.readContract({ address: token, abi: erc20Abi, functionName: 'symbol' }),
      ])
      const amount = `${formatUnits(waiting, decimals)} ${symbol}`
      if (waiting === 0n || waiting < parseUnits(job.minimum ?? '0', decimals)) {
        console.log(`${chain.name} ${splitter}: ${amount} waiting, nothing to do`)
        continue
      }
      const { request } = await reader.simulateContract({ account, address: splitter, abi, functionName: 'split', args: [token] })
      const hash = await wallet.writeContract(request)
      const { status } = await reader.waitForTransactionReceipt({ hash })
      if (status !== 'success') throw new Error(`transaction ${hash} failed`)
      console.log(`${chain.name} ${splitter}: split ${amount} in ${hash}`)
    } catch (error) {
      failed = true
      console.error(`${chain.name} ${splitter}: ${(error as Error).message.split('\n')[0]}`)
    }
  }
}
if (failed) process.exit(1)
