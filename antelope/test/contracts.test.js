import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setup, list, FOUNDERS, PROJECTS, COMMUNITY, GARDEN, TOKEN } from './setup.js'

const fails = (promise, text) => assert.rejects(promise, (e) => {
  assert.match(e.message, text)
  return true
})

test('claim pays 144 a day, once a day, up to 30 days', async () => {
  const t = await setup()
  await t.claim('ana')
  assert.equal(t.balance('ana'), 144)
  await fails(t.claim('ana'), /Already claimed/)
  t.days(1); await t.claim('ana')
  assert.equal(t.balance('ana'), 288)
  t.days(5); await t.claim('ana')
  assert.equal(t.balance('ana'), 288 + 5 * 144)
  t.days(45); await t.claim('ana')
  assert.equal(t.balance('ana'), 288 + 35 * 144)
  assert.equal(t.supply(), t.balance('ana'))
  await fails(t.claim('eve'), /Only verified/)
  await fails(t.token.actions.claim(['ben']).send('ana'), /missing required authority/)
})

test('transfer and burn behave like eosio.token, and only projects can mint', async () => {
  const t = await setup()
  await t.claim('ana')
  await t.token.actions.transfer(['ana', 'eve', '44 SUM', 'hi']).send('ana')
  assert.equal(t.balance('eve'), 44)
  await fails(t.token.actions.transfer(['ana', 'eve', '101 SUM', '']).send('ana'), /overdrawn/)
  await fails(t.token.actions.transfer(['ana', 'eve', '1.0 SUM', '']).send('ana'), /precision/)
  await fails(t.token.actions.transfer(['ana', 'eve', '-1 SUM', '']).send('ana'), /positive/)
  await t.token.actions.burn(['ana', '100 SUM', '']).send('ana')
  assert.equal(t.supply(), 44)
  await fails(t.token.actions.mint(['ana', '1 SUM']).send('ana'), /missing required authority/)
  await fails(t.token.actions.mint(['ana', '1 SUM']).send(TOKEN), /missing required authority/)
})

test('three vouches verify a member, and revoking gives the vouchers a strike', async () => {
  const t = await setup()
  const vouch = (a, b) => t.ids.actions.vouch([a, b]).send(a)
  const member = (n) => t.ids.tables.members().getTableRows().find((m) => m.account === n)
  await fails(t.ids.actions.join(['eve', false]).send('eve'), /12 or older/)
  await t.ids.actions.join(['eve', true]).send('eve')
  await fails(vouch('eve', 'eve'), /Only verified/)
  await vouch('ana', 'eve')
  await fails(vouch('ana', 'eve'), /once per day/)
  t.days(1)
  await fails(vouch('ana', 'eve'), /already vouched/)
  await vouch('ben', 'eve')
  await fails(t.claim('eve'), /Only verified/)
  await vouch('cam', 'eve')
  await t.claim('eve')
  await fails(vouch('dee', 'eve'), /not waiting/)
  await fails(t.ids.actions.revoke(['eve']).send('ana'), /missing required authority/)
  await t.ids.actions.revoke(['eve']).send()
  assert.equal(member('ana').strikes, 1)
  assert.equal(member('dee').strikes, 0)
  t.days(1)
  await fails(t.claim('eve'), /Only verified/)
})

test('a project collects support from everyone in one action', async () => {
  const t = await setup()
  await t.addProject('owner1'); await t.addProject('owner2')
  await fails(t.projects.actions.support(['ana', list([1, 144])]).send('ana'), /Claim your/)
  for (const m of FOUNDERS) {
    await t.claim(m)
    await t.projects.actions.support([m, list([1, 100], [2, 44])]).send(m)
  }
  await fails(t.projects.actions.collect([1]).send('owner1'), /Nothing to collect/)
  t.days(10)
  await t.projects.actions.collect([1]).send('owner1')
  assert.equal(t.balance('owner1'), 4 * 100 * 10)
  await fails(t.projects.actions.collect([1]).send('owner1'), /Nothing to collect/)
  await fails(t.projects.actions.collect([2]).send('owner1'), /missing required authority/)
  await t.projects.actions.support(['ana', []]).send('ana')
  t.days(1)
  await t.projects.actions.collect([1]).send('owner1')
  assert.equal(t.balance('owner1'), 4000 + 300)
})

test('support lists are checked', async () => {
  const t = await setup()
  await t.addProject('owner1'); await t.addProject('owner2'); await t.claim('ana')
  const s = (l) => t.projects.actions.support(['ana', l]).send('ana')
  await fails(s(list([1, 100], [2, 45])), /more than 144/)
  await fails(s(list([1, 72], [1, 72])), /ascending/)
  await fails(s(list([2, 72], [1, 72])), /ascending/)
  await fails(s(list([1, 0])), /needs a weight/)
  await fails(s(list([9, 1])), /No such recipient/)
})

test('late sync takes back exactly the inactive days', async () => {
  const t = await setup()
  await t.addProject('owner1')
  await t.claim('ana')
  await t.projects.actions.support(['ana', list([1, 10])]).send('ana')
  await fails(t.projects.actions.sync(['ana']).send('eve'), /Already in sync/)
  t.days(40) // Active for 30 of them
  await t.projects.actions.collect([1]).send('owner1')
  assert.equal(t.balance('owner1'), 400)
  await t.projects.actions.sync(['ana']).send('eve')
  assert.equal(Number(t.project(1).f.owed), -100)
  assert.equal(t.project(1).f.weight, 0)
  await t.claim('ana')
  await t.projects.actions.resume(['ana']).send('ana')
  t.days(15)
  await t.projects.actions.collect([1]).send('owner1')
  assert.equal(t.balance('owner1'), (30 + 15) * 10)
})

test('claiming after a break without a sync still deducts the break', async () => {
  const t = await setup()
  await t.addProject('owner1')
  await t.claim('ana')
  await t.projects.actions.support(['ana', list([1, 10])]).send('ana')
  t.days(40); await t.claim('ana')
  t.days(35); await t.claim('ana')
  await t.projects.actions.sync(['ana']).send('eve')
  assert.equal(Number(t.project(1).f.owed), 60 * 10)
  assert.equal(t.project(1).f.weight, 10)
})

test('a closed project keeps what it earned and stops earning', async () => {
  const t = await setup()
  await t.addProject('owner1'); await t.claim('ana')
  await t.projects.actions.support(['ana', list([1, 144])]).send('ana')
  t.days(2); await t.projects.actions.closeproject([1]).send('owner1')
  t.days(2)
  await fails(t.projects.actions.support(['ben', list([1, 1])]).send('ben'), /Claim/)
  await t.claim('ben')
  await fails(t.projects.actions.support(['ben', list([1, 1])]).send('ben'), /closed/)
  await t.projects.actions.support(['ana', []]).send('ana')
  await t.projects.actions.collect([1]).send('owner1')
  assert.equal(t.balance('owner1'), 288)
})

// Ids: 1 world, 2 nation, 3 state, 4 county, 5 city, 6 community, 7 another city
async function world() {
  const t = await setup()
  const add = (level, parent, title) => t.community.actions.addarea([FOUNDERS, 'chief', level, parent, title]).send(FOUNDERS.map((f) => `${f}@active`).map((s) => ({ actor: s.split('@')[0], permission: 'active' })))
  await add(4, 1, 'Nation'); await add(3, 2, 'State'); await add(2, 3, 'County')
  await add(1, 4, 'City'); await add(0, 5, 'Community'); await add(1, 3, 'Independent city')
  await t.claim('ana')
  t.add = add
  t.choose = (nodes, weights = []) => t.community.actions.support(['ana', nodes, weights]).send('ana')
  t.weights = () => [1, 2, 3, 4, 5, 6, 7].map((id) => t.node(id).f.weight)
  return t
}

test('social support is highest at the community, and skipped levels move up', async () => {
  const t = await world()
  await t.choose([6, 5, 4, 3, 2, 1])
  assert.deepEqual(t.weights(), [6, 12, 18, 24, 36, 48, 0])
  await t.choose([0, 0, 0, 0, 0, 0])               // Nothing set: all to the world
  assert.deepEqual(t.weights(), [144, 0, 0, 0, 0, 0, 0])
  await t.choose([0, 0, 4, 3, 2, 1])               // No community or city: the county gets their share
  assert.deepEqual(t.weights(), [6, 12, 18, 108, 0, 0, 0])
  await t.choose([6, 5, 0, 3, 2, 0])               // County skipped: the state gets its share
  assert.deepEqual(t.weights(), [6, 12, 42, 0, 36, 48, 0])
  await t.choose([0, 7, 0, 3, 0, 0])               // A city outside any county, no nation
  assert.deepEqual(t.weights(), [18, 0, 42, 0, 0, 0, 84])
  await t.choose([6, 5, 4, 3, 2, 1], [144, 0, 0, 0, 0, 0]) // Own weights
  assert.deepEqual(t.weights(), [0, 0, 0, 0, 0, 144, 0])
})

test('social choices and areas are checked', async () => {
  const t = await world()
  await fails(t.choose([6, 7, 0, 0, 0, 0]), /not inside/)
  await fails(t.choose([5, 0, 0, 0, 0, 0]), /not inside/)
  await fails(t.choose([0, 7, 4, 0, 0, 0]), /not inside/)
  await fails(t.choose([6, 5, 4, 3, 2, 1], [48, 36, 24, 18, 12, 7]), /add up to 144/)
  await fails(t.choose([6, 5, 4, 3, 2, 1], [255, 145, 0, 0, 0, 0]), /add up to 144/)
  await fails(t.add(4, 3, 'Upside down'), /higher level/)
  await fails(t.community.actions.addarea([FOUNDERS, 'chief', 0, 5, 'x']).send('ana'), /missing required authority/)
  await fails(t.community.actions.addarea([['ana', 'ana', 'ben', 'cam'], 'chief', 0, 5, 'x']).send('ana'), /four different/)
  await fails(t.community.actions.addworld(['chief', 'Mars']).send(), /already exists/)
})

test('leaders pass social support to their list, and can never hold it', async () => {
  const t = await world()
  for (const o of ['owner1', 'owner2', 'owner3']) await t.addProject(o)
  await t.community.actions.addleader(['ben', 6]).send('ben') // Node 8
  await fails(t.community.actions.addleader(['eve', 6]).send('eve'), /Only verified/)
  await t.choose([8, 5, 4, 3, 2, 1])
  assert.equal(t.node(8).f.weight, 48)
  t.days(7) // 336 owed: two whole multiples of 144 move, 48 waits
  await fails(t.community.actions.route([8]).send('eve'), /no project list/)
  await fails(t.community.actions.setlist([8, list([1, 143])]).send('ben'), /add up to 144/)
  await fails(t.community.actions.setlist([8, list([1, 144])]).send('ana'), /missing required authority/)
  await t.community.actions.setlist([8, list([1, 100], [2, 43], [3, 1])]).send('ben')
  await t.community.actions.route([8]).send('eve')
  assert.deepEqual([1, 2, 3].map((id) => Number(t.project(id).f.owed)), [200, 86, 2])
  assert.equal(Number(t.node(8).f.owed), 48)
  await t.projects.actions.collect([1]).send('owner1')
  assert.equal(t.balance('owner1'), 200)
  await fails(t.projects.actions.credit([[{ id: 1, sum: 1, pot: 0 }]]).send('ben'), /missing required authority/)
})

test('social support of an inactive member is paused too', async () => {
  const t = await world()
  await t.choose([0, 0, 0, 0, 0, 0])
  t.days(33)
  await t.community.actions.sync(['ana']).send('eve')
  assert.equal(Number(t.node(1).f.owed), 30 * 144)
  assert.equal(t.node(1).f.weight, 0)
})

async function withPot(options) {
  const t = await setup(options)
  await t.addProject('owner1'); await t.addProject('owner2')
  await t.gems.actions.create([]).send()
  // The foreign token reuses the SUM contract, so give its owner a balance directly
  t.fund = async (to, amount, memo = 'pot') => t.gems.actions.transfer(['ana', to, `${amount} SUM`, memo]).send('ana')
  await t.gems.actions.mint(['ana', '1000000 SUM']).send(PROJECTS)
  await t.projects.actions.setpot(['gems', '0,SUM']).send()
  await t.community.actions.setpot([]).send()
  await t.claim('ana'); await t.claim('ben')
  return t
}

for (const mints of [true, false]) {
  test(`the pot is divided by weight, with minting ${mints ? 'on' : 'off'}`, async () => {
    const t = await withPot({ mints })
    await fails(t.fund(PROJECTS, 100), /Nothing has support/)
    await t.projects.actions.support(['ana', list([1, 144])]).send('ana')
    await t.projects.actions.support(['ben', list([1, 72], [2, 72])]).send('ben')
    await fails(t.fund(PROJECTS, 100, 'oops'), /Use the memo/)
    await fails(t.token.actions.transfer(['ana', PROJECTS, '1 SUM', 'pot']).send('ana'), /can't be used here/)
    await t.fund(PROJECTS, 1000)
    t.days(1)
    await t.projects.actions.support(['ana', []]).send('ana')
    await t.fund(PROJECTS, 1000)
    await t.projects.actions.collect([1]).send('owner1')
    await t.projects.actions.collect([2]).send('owner2')
    // Division rounds down by at most one unit per deposit, and never pays out more than came in
    const paid = [t.balance('owner1', t.gems), t.balance('owner2', t.gems)]
    assert.ok(paid[0] <= 1250 && paid[0] >= 1248, `owner1 got ${paid[0]}`)
    assert.ok(paid[1] <= 750 && paid[1] >= 748, `owner2 got ${paid[1]}`)
    assert.equal(t.balance('owner1'), mints ? 216 : 0)
  })

  test(`leaders divide their part of the pot too, with minting ${mints ? 'on' : 'off'}`, async () => {
    const t = await withPot({ mints })
    await t.community.actions.support(['ana', [0, 0, 0, 0, 0, 0], []]).send('ana')
    await t.community.actions.setlist([1, list([1, 96], [2, 48])]).send('chief')
    await t.fund(COMMUNITY, 1440)
    await t.community.actions.route([1]).send('eve')
    await t.projects.actions.collect([1]).send('owner1')
    await t.projects.actions.collect([2]).send('owner2')
    assert.equal(t.balance('owner1', t.gems), 960)
    assert.equal(t.balance('owner2', t.gems), 480)
    assert.equal(t.balance(PROJECTS, t.gems) + t.balance(COMMUNITY, t.gems), 0)
  })
}

test('garden grants need enough current stewards', async () => {
  const t = await setup()
  const g = t.garden.actions
  await fails(g.setstewards([['ana'], 1]).send(), /at least two/)
  await g.setstewards([['ana', 'ben', 'cam'], 2]).send()
  await t.claim('ana')
  await t.token.actions.transfer(['ana', GARDEN, '100 SUM', 'gift']).send('ana')
  const propose = (who, amount) => g.propose([who, 'owner1', TOKEN, `${amount} SUM`, 'Trees']).send(who)
  await fails(propose('dee', 1), /Only stewards/)
  await propose('ana', 60)
  await fails(g.approve(['ana', 1]).send('ana'), /already approved/)
  await g.setstewards([['ben', 'cam', 'dee'], 2]).send()
  await g.approve(['ben', 1]).send('ben') // Ana left, so this is only the first
  assert.equal(t.balance('owner1'), 0)
  await g.approve(['cam', 1]).send('cam')
  assert.equal(t.balance('owner1'), 60)
  await propose('ben', 1)
  await fails(g.approve(['dee', 1]).send('dee'), /No such grant/) // Ids are never used again
  await fails(g.cancel(['cam', 2]).send('cam'), /Only the proposer/)
  await g.cancel(['ben', 2]).send('ben')
  await g.setplot([1, 'First garden', 'ipfs://y', 5000]).send()
  assert.equal(t.garden.tables.plots().getTableRows().length, 1)
})
