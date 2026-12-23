import assert from 'node:assert/strict'
import { test } from 'node:test'
import { divide, paymentFile, plan, toCents } from './payout.js'
import { combine } from './weights.js'

const payer = { name: 'Collective & Friends', town: 'Austin', country: 'US', account: '000123', bic: 'TESTUS33' }
const garden = { name: 'Garden', town: 'Berlin', country: 'DE', iban: 'DE89370400440532013000', bic: 'TESTDEFF' }

test('shares always add up to the exact amount', () => {
  for (const [cents, weights] of [[100n, [1, 1, 1]], [1n, [5, 5]], [999999n, [7, 11, 13, 144]], [5n, [1, 1, 1, 1, 1, 1, 1]]]) {
    const lines = divide(cents, weights.map((weight, i) => ({ id: i + 1, weight })))
    assert.equal(lines.reduce((s, l) => s + l.cents, 0n), cents)
  }
  assert.deepEqual(divide(100n, [{ id: 1, weight: 1 }, { id: 2, weight: 1 }, { id: 3, weight: 1 }]).map((l) => l.cents), [34n, 33n, 33n])
  assert.throws(() => divide(100n, []), /Nothing has support/)
})

test('amounts are read exactly', () => {
  assert.equal(toCents('1000.5'), 100050n)
  assert.throws(() => toCents('1,000'), /not an amount/)
  assert.throws(() => toCents('1.005'), /not an amount/)
})

test('a project without bank details is held, and others get no more for it', () => {
  const { pay, held } = plan({ amount: '100', weights: [{ id: 1, weight: 1 }, { id: 2, weight: 3 }], payees: { 1: garden } })
  assert.equal(pay[0].cents, 2500n)
  assert.deepEqual(held, [{ id: 2, cents: 7500n }])
})

test('bank details are checked before a file is written', () => {
  const run = (payee) => () => plan({ amount: '1', weights: [{ id: 1, weight: 1 }], payees: { 1: payee } })
  assert.throws(run({ ...garden, iban: 'DE89370400440532013001' }), /typing mistake/)
  assert.throws(run({ ...garden, town: undefined }), /town/)
  assert.throws(run({ ...garden, account: '1' }), /either/)
})

test('the payment file is complete and repeatable', () => {
  const { pay } = plan({ amount: '250.01', weights: [{ id: 7, weight: 2 }], payees: { 7: garden } })
  const make = () => paymentFile({ period: '2027-01', currency: 'EUR', date: '2027-01-31', payer, pay, created: new Date(0) })
  const xml = make()
  assert.equal(xml, make())
  assert.match(xml, /<CtrlSum>250\.01<\/CtrlSum>/)
  assert.match(xml, /Collective &#38; Friends/)
  assert.match(xml, /<EndToEndId>EC-2027-01-7<\/EndToEndId>/)
  assert.throws(() => paymentFile({ period: '2027-01', currency: 'JPY', date: '2027-01-31', payer, pay }), /two decimals/)
})

test('elective and social support combine as they do on-chain', () => {
  const f = (weight, open = true) => ({ weight, open })
  const { weights, unlisted } = combine({
    projects: [{ id: 1, f: f(100) }, { id: 2, f: f(0) }, { id: 3, f: f(50, false) }],
    nodes: [
      { id: 1, list: [{ id: 1, weight: 96 }, { id: 2, weight: 48 }], f: f(144) },
      { id: 2, list: [], f: f(10) },
    ],
  })
  // Project 1: 100 elective + 144 x 96/144 social = 196. Project 2: 144 x 48/144 = 48
  assert.deepEqual(weights, [{ id: 1, weight: String(196 * 144) }, { id: 2, weight: String(48 * 144) }])
  assert.deepEqual(unlisted, [2])
})
