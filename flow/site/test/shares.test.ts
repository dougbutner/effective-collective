import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatAmount, formatUsd, parseAmount } from '../src/lib/format.ts'
import { WHOLE, divide, evenShares, formatPercent, parseList, parsePercent } from '../src/lib/shares.ts'

test('percentages are exact', () => {
  assert.equal(parsePercent('33.3333'), 333_333)
  assert.equal(parsePercent('0.0001'), 1)
  assert.equal(parsePercent('12,5'), 125_000)
  assert.equal(parsePercent('.5'), 5_000)
  assert.equal(parsePercent('100'), WHOLE)
  for (const bad of ['', '0', '100.0001', '1.00001', '-1', '1e2', 'abc', '.', '101']) assert.equal(parsePercent(bad), null, bad)
  for (let share = 1; share <= WHOLE; share += 997) assert.equal(parsePercent(formatPercent(share)), share)
})

test('even shares always total 100%', () => {
  for (let n = 1; n <= 50; n++) assert.equal(evenShares(n).reduce((a, b) => a + b), WHOLE)
})

test('dividing follows the contract', () => {
  assert.deepEqual(divide(1_000_001n, [500_000, 333_333, 166_667]), [500_000n, 333_333n, 166_668n])
  assert.deepEqual(divide(1n, [500_000, 500_000]), [0n, 1n])
})

test('pasted lists', () => {
  assert.deepEqual(parseList('0xabc, 60%, Food garden\n\n bob\t40 '), [
    { to: '0xabc', percent: '60', label: 'Food garden' }, { to: 'bob', percent: '40', label: '' },
  ])
})

test('amounts', () => {
  assert.equal(parseAmount('1.5', 6), 1_500_000n)
  assert.equal(parseAmount('.01', 2), 1n)
  for (const bad of ['', '0', '1.234', 'x', '.', '-1']) assert.equal(parseAmount(bad, 2), null, bad)
  assert.equal(formatAmount(1_234_567_890n, 6), '1,234.56789')
  assert.equal(formatAmount(123n, 18), '0.000000000000000123')
  assert.equal(formatAmount(5n, 0), '5')
  assert.equal(formatUsd(10n ** 15n, 18, 2000), '$2.00')
})
