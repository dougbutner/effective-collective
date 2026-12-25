import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// Vite reads JSON without the attribute that Node asks for
registerHooks({
  load: (url, context, next) => (url.endsWith('.json') ? next(url, { ...context, importAttributes: { type: 'json' } }) : next(url, context)),
})
const { groupSplits, quantity, withCodePermission } = await import('../src/lib/antelope.ts')

const action = (trx_id: string, n: number, from: string, to: string, amount: string, account = 'eosio.token') =>
  ({ trx_id, global_sequence: n, '@timestamp': '2026-12-25T00:00:00.000', act: { account, data: { from, to, quantity: amount, memo: '' } } })
const recipients = [{ to: 'ana', share: 600_000 }, { to: 'ben', share: 400_000 }]

test('payments are matched with the shares they caused', () => {
  const [split, ...rest] = groupSplits('flow', [
    action('b', 9, 'flow', 'shop', '1.0000 TLOS'),       // The owner's own payment
    action('a', 3, 'flow', 'ben', '4.0000 TLOS'),
    action('a', 2, 'flow', 'ana', '6.0000 TLOS'),
    action('a', 1, 'payer', 'flow', '10.0000 TLOS'),
    action('c', 5, 'payer', 'flow', '7.0000 TLOS'),      // Not split
  ], recipients)
  assert.equal(rest.length, 0)
  assert.equal(split!.from, 'payer')
  assert.equal(split!.amount, 100_000n)
  assert.deepEqual(split!.parts.map((p) => [p.to, p.amount]), [['ana', 60_000n], ['ben', 40_000n]])
})

test('a split by hand is found too', () => {
  const list = groupSplits('flow', [action('a', 2, 'flow', 'ana', '6.0000 TLOS'), action('a', 3, 'flow', 'ben', '4.0000 TLOS')], recipients)
  assert.equal(list.length, 1)
  assert.equal(list[0]!.from, undefined)
})

test('amounts keep their decimals', () => {
  assert.equal(quantity(5n, { contract: 'eosio.token', symbol: 'TLOS', decimals: 4 }), '0.0005 TLOS')
  assert.equal(quantity(12n, { contract: 'x', symbol: 'GEM', decimals: 0 }), '12 GEM')
})

test('the code permission is added in the order the chain wants, and only once', () => {
  const key = { key: 'EOS1', weight: 1 }
  const other = (actor: string, permission = 'active') => ({ permission: { actor, permission }, weight: 1 })
  const auth = { threshold: 2, keys: [key], accounts: [other('zed'), other('flow1')], waits: [] }
  const next = withCodePermission(auth, 'flow')!
  assert.deepEqual(next.accounts.map((a) => a.permission.actor), ['flow', 'flow1', 'zed'])
  assert.equal(next.accounts[0]!.weight, 2)
  assert.deepEqual(next.keys, [key])
  assert.equal(withCodePermission(next, 'flow'), null)
})
