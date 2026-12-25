// Runs the keeper against a local chain that claims to be Base. Needs `forge build` in ../evm.  ANVIL=/path
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { createPublicClient, createWalletClient, http, parseUnits } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base } from 'viem/chains'

const PORT = 8546
const rpc = `http://127.0.0.1:${PORT}`
// Anvil's first account, which is public and the same everywhere
const KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'
const anvil = spawn(process.env.ANVIL ?? 'anvil', ['--silent', '--port', PORT, '--chain-id', base.id], { stdio: 'inherit' })
after(() => anvil.kill())

const artifact = (path) => JSON.parse(readFileSync(new URL(`../../evm/out/${path}`, import.meta.url)))
const run = (jobs) => spawnSync(process.execPath, [new URL('../keeper.ts', import.meta.url).pathname], {
  encoding: 'utf8', env: { ...process.env, KEEPER_KEY: KEY, FLOW_SPLITTERS: JSON.stringify(jobs) },
})

test('splits what waits, respects the minimum, and reports mistakes', async () => {
  const account = privateKeyToAccount(KEY)
  const chain = createPublicClient({ chain: base, transport: http(rpc) })
  const wallet = createWalletClient({ account, chain: base, transport: http(rpc) })
  for (let i = 0; i < 50; i++) if (await chain.getChainId().then(() => true, () => new Promise((r) => setTimeout(r, 100)))) break
  const mined = async (hash) => chain.waitForTransactionReceipt({ hash: await hash })
  const [Token, Splitter] = [artifact('Splitter.t.sol/Token.json'), artifact('Splitter.sol/Splitter.json')]
  const [a, b] = ['0x000000000000000000000000000000000000a001', '0x000000000000000000000000000000000000b002']
  const { contractAddress: token } = await mined(wallet.deployContract({ abi: Token.abi, bytecode: Token.bytecode.object }))
  const { contractAddress: splitter } = await mined(wallet.deployContract({
    abi: Splitter.abi, bytecode: Splitter.bytecode.object,
    args: [account.address, [{ to: a, share: 750_000 }, { to: b, share: 250_000 }], true, []],
  }))
  await mined(wallet.writeContract({ address: token, abi: Token.abi, functionName: 'mint', args: [splitter, parseUnits('8', 18)] }))
  const held = (who) => chain.readContract({ address: token, abi: Token.abi, functionName: 'balanceOf', args: [who] })
  const job = { chain: 'base', splitter, tokens: [token], rpc }

  const below = run([{ ...job, minimum: '10' }])
  assert.equal(below.status, 0, below.stderr)
  assert.equal(await held(splitter), parseUnits('8', 18))

  const wrong = run([{ ...job, chain: 'nowhere' }, job])
  assert.equal(wrong.status, 1)
  assert.match(wrong.stderr, /nowhere/)
  // The job after the mistake still ran
  assert.deepEqual([await held(a), await held(b), await held(splitter)], [parseUnits('6', 18), parseUnits('2', 18), 0n])
})
