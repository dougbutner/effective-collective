import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import vert from '@vaulta/vert'
import { Name } from '@wharfkit/antelope'

const { Blockchain, nameToBigInt } = vert
const scope = (n) => nameToBigInt(Name.from(n))
let bc, flow, token, other, nft

beforeEach(async () => {
  bc = new Blockchain()
  flow = bc.createContract('flowaccount', 'build/splitter')
  token = bc.createContract('eosio.token', 'build/testtoken')
  other = bc.createContract('othertoken', 'build/testtoken')
  nft = bc.createContract('testnft', 'build/testnft')
  bc.createAccounts('payer', 'ana', 'ben', 'cam', 'eosio.stake', 'eosio')
  await new Promise((r) => setTimeout(r, 50)) // Contracts load asynchronously
  for (const c of [flow, token, other, nft]) await c.vm?.ready
  for (const c of [token, other]) {
    await c.actions.issue(['payer', '1000.0000 TLOS']).send()
    await c.actions.issue(['payer', '1000 USD']).send()
  }
})

const balance = (who, contract = token, code = 'TLOS') => {
  const row = contract.tables.accounts(scope(who)).getTableRows().find((r) => r.balance.endsWith(` ${code}`))
  return row ? Number(row.balance.split(' ')[0]) : 0
}
const three = [['ana', 500_000, ''], ['ben', 333_333, 'deposit 42'], ['cam', 166_667, '']]
const list = (rows) => rows.map(([to, share, memo = '']) => ({ to, share, memo }))
const setup = async (rows = three, all = true, coins = []) => {
  await flow.actions.setsplit([list(rows)]).send()
  await flow.actions.setcoins([all, coins]).send()
}
const pay = (quantity, contract = token, from = 'payer') =>
  contract.actions.transfer([from, 'flowaccount', quantity, 'hi']).send(from)

test('a payment goes on in exact shares, in the same transaction', async () => {
  await setup()
  await pay('100.0001 TLOS')
  assert.equal(balance('ana'), 50)
  assert.equal(balance('ben'), 33.3333)
  assert.equal(balance('cam'), 16.6668) // The last one gets what rounding leaves
  assert.equal(balance('flowaccount'), 0)
})

test('memos are kept, or name the payer', async () => {
  await setup()
  await pay('10.0000 TLOS')
  const sent = bc.actionTraces.map((t) => t.decodedData).filter((d) => String(d?.from) === 'flowaccount')
  const memos = Object.fromEntries(sent.map((d) => [String(d.to), String(d.memo)]))
  assert.deepEqual(memos, { ana: 'Flow split, paid by payer', ben: 'deposit 42', cam: 'Flow split, paid by payer' })
})

test('random lists and amounts lose nothing', async () => {
  await setup()
  let seed = 7
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n
  for (let i = 0; i < 40; i++) {
    const a = 1 + random(999_998)
    const b = 1 + random(999_999 - a)
    const shares = [['ana', a], ['ben', b], ...(a + b < 1_000_000 ? [['cam', 1_000_000 - a - b]] : [])]
    await flow.actions.setsplit([list(shares)]).send()
    const before = ['ana', 'ben', 'cam'].map((n) => BigInt(Math.round(balance(n) * 1e4)))
    const amount = 1 + random(90_000)
    await pay(`${(amount / 1e4).toFixed(4)} TLOS`)
    const got = ['ana', 'ben', 'cam'].map((n, k) => BigInt(Math.round(balance(n) * 1e4)) - before[k])
    const exact = shares.map(([, share]) => (BigInt(amount) * BigInt(share)) / 1_000_000n)
    exact.slice(0, -1).forEach((e, k) => assert.equal(got[k], e))
    assert.equal(got.reduce((x, y) => x + y), BigInt(amount))
    assert.equal(balance('flowaccount'), 0)
  }
})

test('only chosen coins are split, and the contract counts, not just the name', async () => {
  await setup(three, false, [{ contract: 'eosio.token', code: 'TLOS' }])
  await pay('10.0000 TLOS')
  await pay('10 USD')
  await pay('10.0000 TLOS', other) // Same name, another contract
  assert.equal(balance('flowaccount'), 0)
  assert.equal(balance('flowaccount', token, 'USD'), 10)
  assert.equal(balance('flowaccount', other), 10)

  await flow.actions.setcoins([true, []]).send()
  await flow.actions.split(['othertoken', '10.0000 TLOS']).send()
  assert.equal(balance('ana', other), 5)
})

test('all coins', async () => {
  await setup()
  await pay('10 USD')
  await pay('10.0000 TLOS', other)
  assert.equal(balance('ana', token, 'USD'), 5)
  assert.equal(balance('ana', other), 5)
})

test('NFTs can still be received', async () => {
  await setup()
  for (const ids of [[], [1], [1, 2, 3], [1099511627776, 2, 3, 4, 5]]) {
    await nft.actions.transfer(['payer', 'flowaccount', ids, 'x'.repeat(40)]).send('payer')
  }
})

test("the account's own money is left alone", async () => {
  await setup()
  await token.actions.issue(['eosio.stake', '5.0000 TLOS']).send()
  await token.actions.issue(['flowaccount', '20.0000 TLOS']).send()
  await pay('5.0000 TLOS', token, 'eosio.stake') // An unstake
  await pay('10.0000 TLOS') // Only the payment is split, not the balance
  assert.equal(balance('flowaccount'), 25)
  await token.actions.transfer(['flowaccount', 'payer', '1.0000 TLOS', '']).send('flowaccount')
  assert.equal(balance('flowaccount'), 24)
})

test('nothing is split before setup, or after clear', async () => {
  await pay('1.0000 TLOS')
  await setup()
  await flow.actions.clear([]).send()
  await pay('1.0000 TLOS')
  assert.equal(balance('flowaccount'), 2)
})

test('bad lists are refused', async () => {
  const bad = (rows, text) => assert.rejects(flow.actions.setsplit([list(rows)]).send(), (e) => e.message.includes(text))
  await bad([], '1 to 50')
  await bad([['ana', 500_000], ['ben', 499_999]], '1000000')
  await bad([['ana', 1_000_000], ['ben', 0]], 'above zero')
  await bad([['ana', 500_000], ['ana', 500_000]], 'twice')
  await bad([['nobody', 1_000_000]], 'no account')
  await bad([['flowaccount', 1_000_000]], "can't pay itself")
  await assert.rejects(flow.actions.setsplit([list(three)]).send('payer'))
  await assert.rejects(flow.actions.setcoins([true, []]).send('payer'))
})
