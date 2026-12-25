// Uses the deployed contracts the way people would. The first run needs a fresh deployment.
//   node testnet/run.js          members join, claim, and support
//   node testnet/run.js funds    then: divides a pot, and pays a grant
//   node testnet/run.js collect  a day or more later: claims again, and collects the ∑ earned
import assert from 'node:assert/strict'
import { rows, send } from './chain.js'
import { CHIEF, CONTRACTS, MEMBERS, OWNERS } from './accounts.js'

const [TOKEN, IDS, PROJECTS, COMMUNITY, GARDEN] = CONTRACTS.map(([account]) => account)
const [ana, ben] = MEMBERS
const list = (...lines) => lines.map(([id, weight]) => ({ id, weight }))

async function step(name, ...actions) {
  const { id, cpu } = await send(...actions)
  await settle()
  console.log(`ok    ${name.padEnd(42)} ${String(cpu).padStart(5)} µs  ${id}`)
}
async function refused(name, reason, ...actions) {
  await assert.rejects(send(...actions), reason)
  console.log(`ok    ${name.padEnd(42)} refused`)
}
const balance = async (owner, contract, symbol) =>
  Number((await rows(contract, 'accounts', owner)).find((row) => row.balance.endsWith(` ${symbol}`))?.balance.split(' ')[0] ?? 0)
const sum = (owner) => balance(owner, TOKEN, 'SUM')
const tlos = (owner) => balance(owner, 'eosio.token', 'TLOS')

const settle = () => new Promise((done) => setTimeout(done, 2000)) // Until every server has the last block

if (process.argv[2] === 'collect') {
  const [before, after] = [await Promise.all(OWNERS.map(sum)), []]
  const projects = await rows(PROJECTS, 'projects')
  console.log('projects before', JSON.stringify(projects))
  await step('claim, a day later', [TOKEN, 'claim', { member: ana }, ana])
  // An area passes on whole multiples of 144. The nation earns 138 a day, so it takes two days
  await step('route from the nation', [COMMUNITY, 'route', { id: 2 }, ana]).catch((error) => {
    assert.match(error.message, /Nothing/)
    console.log('      nothing to route yet')
  })
  for (const [i, owner] of OWNERS.entries()) await step(`collect project ${i + 1}`, [PROJECTS, 'collect', { id: i + 1 }, owner])
  for (const [i, owner] of OWNERS.entries()) after[i] = (await sum(owner)) - before[i]
  console.log('∑ collected', after, 'claimed by the first member', await sum(ana))
  process.exit()
}

if (process.argv[2] === 'funds') {
  const nodes = await rows(COMMUNITY, 'nodes')
  assert.deepEqual(nodes.map((node) => node.f.weight), [6, 138])
  for (const id of [1, 2]) await step('publish a list of projects', [COMMUNITY, 'setlist', { id, shares: list([1, 96], [2, 48]) }, CHIEF])

  await step('fund projects with 0.2880 TLOS', ['eosio.token', 'transfer', { from: TOKEN, to: PROJECTS, quantity: '0.2880 TLOS', memo: 'pot' }, TOKEN])
  await step('fund the community with 0.2880 TLOS', ['eosio.token', 'transfer', { from: TOKEN, to: COMMUNITY, quantity: '0.2880 TLOS', memo: 'pot' }, TOKEN])
  await step('route from the nation', [COMMUNITY, 'route', { id: 2 }, ana])
  const before = await Promise.all(OWNERS.map(tlos))
  for (const [i, owner] of OWNERS.entries()) await step(`collect project ${i + 1}`, [PROJECTS, 'collect', { id: i + 1 }, owner])
  await refused('collect twice', /Nothing to collect/, [PROJECTS, 'collect', { id: 1 }, OWNERS[0]])
  const after = await Promise.all(OWNERS.map(tlos))
  console.log('TLOS collected', after.map((amount, i) => (amount - before[i]).toFixed(4)))

  await step('choose garden stewards', [GARDEN, 'setstewards', { stewards: [ana, ben], threshold: 2 }, GARDEN])
  await step('give the garden 0.1000 TLOS', ['eosio.token', 'transfer', { from: TOKEN, to: GARDEN, quantity: '0.1000 TLOS', memo: '' }, TOKEN])
  await step('propose a grant', [GARDEN, 'propose', { steward: ana, to: CHIEF, token_contract: 'eosio.token', quantity: '0.0500 TLOS', purpose: 'Trees' }, ana])
  await step('approve and pay the grant', [GARDEN, 'approve', { steward: ben, id: 1 }, ben])
  console.log('TLOS granted', await tlos(CHIEF))
  process.exit()
}

await step('create ∑', [TOKEN, 'create', {}, TOKEN])
await step('verify four founding members', [IDS, 'seed', { accounts: MEMBERS }, IDS])
await step('create the world', [COMMUNITY, 'addworld', { chief: CHIEF, title: 'Earth' }, COMMUNITY])
await step('divide TLOS as the pot', [PROJECTS, 'setpot', { token_contract: 'eosio.token', token_symbol: '4,TLOS' }, PROJECTS])
await step('same pot for the community', [COMMUNITY, 'setpot', {}, COMMUNITY])
for (const owner of OWNERS) await step('add a project', [PROJECTS, 'addproject', { owner, title: 'Test garden', uri: 'ipfs://test' }, owner])

await step('ask to join', [IDS, 'join', { account: CHIEF, is_12_or_older: true }, CHIEF])
await refused('claim before being verified', /verified/i, [TOKEN, 'claim', { member: CHIEF }, CHIEF])
for (const voucher of MEMBERS.slice(0, 3)) await step('vouch', [IDS, 'vouch', { voucher, candidate: CHIEF }, voucher])
for (const member of [...MEMBERS, CHIEF]) await step('claim', [TOKEN, 'claim', { member }, member])
await refused('claim twice in a day', /claim/i, [TOKEN, 'claim', { member: ana }, ana])

await step('support two projects', [PROJECTS, 'support', { member: ana, shares: list([1, 100], [2, 44]) }, ana])
await step('support one project', [PROJECTS, 'support', { member: ben, shares: list([1, 144]) }, ben])
await refused('support with too much weight', /144/, [PROJECTS, 'support', { member: ana, shares: list([1, 144], [2, 1]) }, ana])
await step('open a nation, with four founders',
  [COMMUNITY, 'addarea', { founders: MEMBERS, chief: CHIEF, level: 4, parent: 1, title: 'Test nation' }, ...MEMBERS])
await step('social support for the nation', [COMMUNITY, 'support', { member: ana, nodes: [0, 0, 0, 0, 2, 0], weights: [] }, ana])
