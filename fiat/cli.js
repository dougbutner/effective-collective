#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fromCents, paymentFile, plan } from './payout.js'
import { combine, readChain } from './weights.js'

const usage = `Usage:
  node cli.js weights --rpc https://node.example --out weights.json
  node cli.js pay --weights weights.json --bank bank.json --amount 5000.00 --currency EUR --period 2027-01 --date 2027-01-31 --out payments.xml`

const { values: v, positionals } = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(['rpc', 'projects', 'community', 'weights', 'bank', 'amount', 'currency', 'period', 'date', 'out'].map((o) => [o, { type: 'string' }])),
})
const need = (...names) => {
  const missing = names.filter((n) => !v[n])
  if (missing.length) { console.error(`Missing: ${missing.map((m) => `--${m}`).join(', ')}\n\n${usage}`); process.exit(1) }
}
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))

try {
  if (positionals[0] === 'weights') {
    need('rpc', 'out')
    const { weights, unlisted } = combine(await readChain(v.rpc, { projects: v.projects, community: v.community }))
    writeFileSync(v.out, JSON.stringify(weights, null, 2) + '\n')
    console.log(`${weights.length} projects written to ${v.out}`)
    if (unlisted.length) console.log(`These areas or leaders have support but no project list, so it was left out: ${unlisted.join(', ')}`)
  } else if (positionals[0] === 'pay') {
    need('weights', 'bank', 'amount', 'currency', 'period', 'date', 'out')
    const { payer, payees } = json(v.bank)
    const { pay, held } = plan({ amount: v.amount, weights: json(v.weights), payees })
    // Never replaces an existing file, so a period can't be paid twice by mistake
    writeFileSync(v.out, paymentFile({ ...v, payer, pay }), { flag: 'wx' })
    for (const { id, cents, payee } of pay) console.log(`Project ${id}\t${fromCents(cents)} ${v.currency}\t${payee.name}`)
    for (const { id, cents } of held) console.log(`Project ${id}\t${fromCents(cents)} ${v.currency}\tHELD, no bank details`)
    console.log(`\nWrote ${v.out}. No money has moved. Check it, then upload it to your bank.`)
  } else {
    console.log(usage)
    process.exitCode = 1
  }
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
