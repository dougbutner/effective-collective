// Creates the test accounts, and deploys every contract that changed. Safe to run again
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { ABI, Serializer } from '@wharfkit/antelope'
import { client, key, send, setAbi } from './chain.js'
import { ACCOUNTS, CONTRACTS } from './accounts.js'

const [payer] = CONTRACTS[0]
const pub = String(key.toPublic())
const auth = (accounts = []) => ({ threshold: 1, keys: [{ key: pub, weight: 1 }], accounts, waits: [] })
const account = (name) => client.v1.chain.get_account(name).catch(() => null)

for (const name of [...CONTRACTS.map(([name]) => name), ...ACCOUNTS]) {
  if (await account(name)) continue
  await send(
    ['eosio', 'newaccount', { creator: payer, name, owner: auth(), active: auth() }, payer],
    ['eosio', 'buyrambytes', { payer, receiver: name, bytes: 3500 }, payer],
    ['eosio', 'delegatebw', { from: payer, receiver: name, stake_net_quantity: '0.0100 TLOS', stake_cpu_quantity: '0.2000 TLOS', transfer: false }, payer],
  )
  console.log('created', name)
}

for (const [name, contract] of CONTRACTS) {
  const wasm = readFileSync(`build/${contract}.wasm`)
  const json = JSON.parse(readFileSync(`build/${contract}.abi`))
  setAbi(name, json)
  const { code_hash } = await client.v1.chain.get_raw_abi(name).catch(() => ({}))
  if (String(code_hash) === createHash('sha256').update(wasm).digest('hex')) continue
  const abi = Serializer.encode({ object: ABI.from(json) }).hexString
  const info = await account(name)
  const free = Number(info.ram_quota) - Number(info.ram_usage)
  const bytes = wasm.length * 10 + abi.length * 5 + 12_000 - free
  const { id } = await send(
    ...(bytes > 0 ? [['eosio', 'buyrambytes', { payer, receiver: name, bytes }, payer]] : []),
    ['eosio', 'setcode', { account: name, vmtype: 0, vmversion: 0, code: wasm.toString('hex') }, name],
    ['eosio', 'setabi', { account: name, abi }, name],
    // Lets the contract send actions of its own
    ['eosio', 'updateauth', { account: name, permission: 'active', parent: 'owner', auth: auth([{ permission: { actor: name, permission: 'eosio.code' }, weight: 1 }]) }, name],
  )
  console.log('deployed', contract, 'to', name, String(id))
}
console.log('left', String((await account(payer)).core_liquid_balance))
