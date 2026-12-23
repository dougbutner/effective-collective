import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setup, list, FOUNDERS } from './setup.js'

// Repeatable random numbers
const random = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 32
}

// Compares the lazy accounting with a plain ledger that pays every project every day
for (const seed of [1, 2, 3]) {
  test(`random activity matches a day-by-day ledger (seed ${seed})`, async () => {
    const t = await setup()
    const r = random(seed)
    const owners = ['owner1', 'owner2', 'owner3']
    for (const o of owners) await t.addProject(o)
    const expected = [0, 0, 0]
    const members = Object.fromEntries(FOUNDERS.map((m) => [m, { last: null, live: false, saved: [] }]))
    let day = 0

    for (let step = 0; step < 150; step++) {
      const jump = r() < 0.1 ? 25 + Math.floor(r() * 30) : Math.floor(r() * 4)
      for (let i = 0; i < jump; i++) {
        day++
        for (const m of Object.values(members)) {
          if (m.live && day <= m.last + 30) for (const { id, weight } of m.saved) expected[id - 1] += weight
        }
      }
      if (jump) t.days(jump)

      const name = FOUNDERS[Math.floor(r() * 4)]
      const m = members[name]
      const active = m.last !== null && day <= m.last + 30
      const dice = r()
      if (dice < 0.4) {
        if (m.last !== day) { await t.claim(name); m.last = day }
      } else if (dice < 0.65 && active) {
        const next = [1, 2, 3].filter(() => r() < 0.6).map((id) => [id, 1 + Math.floor(r() * 48)])
        await t.projects.actions.support([name, list(...next)]).send(name)
        m.saved = list(...next); m.live = true
      } else if (dice < 0.8) {
        const synced = await t.projects.actions.sync([name]).send('eve').then(() => true, () => false)
        if (synced && !active) m.live = false
      } else if (dice < 0.9 && active && !m.live && m.saved.length) {
        await t.projects.actions.resume([name]).send(name)
        m.live = true
      } else {
        const id = 1 + Math.floor(r() * 3)
        await t.projects.actions.collect([id]).send(owners[id - 1]).catch(() => {})
      }
    }

    // Settle everything: bring members in sync, then touch each project
    for (const name of FOUNDERS) await t.projects.actions.sync([name]).send('eve').catch(() => {})
    for (const id of [1, 2, 3]) {
      await t.projects.actions.collect([id]).send(owners[id - 1]).catch(() => {})
      const p = t.project(id)
      const today = 20_000 + day
      const unsettled = p.f.weight * (today - p.f.day)
      assert.equal(t.balance(owners[id - 1]) + Number(p.f.owed) + unsettled, expected[id - 1])
    }
  })
}
