import assert from "node:assert/strict";
import { test } from "node:test";
import { getMintToInstruction } from "@solana-program/token";
import { NODES, PROJECTS, WORLD, start } from "./world.js";

const fails = (code, action) => assert.rejects(action, { message: `#${code}` });
const sums = (w) => Promise.all(w.owners.map(w.sumOf));
const pots = (w) => Promise.all(w.owners.map(w.potOf));

test("a claim pays 144 a day, up to 30 days", async () => {
  const w = await start();
  const [ana] = w.members;
  await w.claim(ana);
  assert.equal(await w.sumOf(ana), 144);
  await fails(17, () => w.claim(ana));
  w.skip(5);
  await w.claim(ana);
  assert.equal(await w.sumOf(ana), 6 * 144);
  w.skip(45);
  await w.claim(ana);
  assert.equal(await w.sumOf(ana), 36 * 144);
  await w.send(w.client.join(w.operator, w.eve, true));
  await fails(12, () => w.claim(w.eve));
});

test("only the program's key can start it, once", async () => {
  const w = await start();
  await assert.rejects(() => w.send(w.client.start(w.self, w.eve, w.sum, true)));
  await fails(1, () => w.send(w.client.start(w.eve, w.eve, w.sum, true)));
  const unsigned = await w.client.start(w.self, w.eve, w.sum, true);
  unsigned.accounts[0] = { address: w.self.address, role: 0 };
  await fails(0, () => w.send(unsigned));
});

test("three vouches verify a member, and revoking gives strikes", async () => {
  const w = await start();
  const { client, send, eve, chief, operator } = w;
  const [ana, ben, cat, dan] = w.members;
  const vouch = (from, to) => send(client.vouch(from, to.address));
  const status = async () => (await w.member(eve)).status;
  await fails(11, () => send(client.join(operator, eve, false)));
  await send(client.join(operator, eve, true));
  await fails(10, () => send(client.join(operator, eve, true)));
  await send(client.join(operator, chief, true));
  await vouch(ana, eve);
  await fails(15, () => vouch(ana, chief));
  w.skip(1);
  await fails(14, () => vouch(ana, eve));
  await fails(12, () => vouch(chief, eve));
  await fails(13, () => vouch(ana, ben));
  await vouch(ben, eve);
  assert.equal(await status(), "pending");
  await vouch(cat, eve);
  assert.equal(await status(), "verified");

  const vouchers = (await w.member(eve)).vouchers;
  await fails(2, () => send(client.revoke(ana, eve.address, vouchers)));
  await fails(1, () => send(client.revoke(operator, eve.address, [])));
  await fails(1, () => send(client.revoke(operator, eve.address, [ana.address, ben.address, dan.address])));
  await send(client.revoke(operator, eve.address, vouchers));
  assert.equal(await status(), "revoked");
  const strikes = await Promise.all(w.members.map(async (who) => (await w.member(who)).strikes));
  assert.deepEqual(strikes, [1, 1, 1, 0]);
});

test("collecting pays everyone's support at once", async () => {
  const w = await start();
  for (const member of w.members) {
    await w.claim(member);
    await w.support(member, [1, 100], [2, 44]);
  }
  w.skip(10);
  await w.collect(1);
  assert.equal(await w.sumOf(w.owners[0]), 4000);
  await fails(31, () => w.collect(1));
  await w.support(w.members[0]);
  w.skip(1);
  await w.collect(1);
  assert.equal(await w.sumOf(w.owners[0]), 4300);
});

test("only the owner can be paid, in the real currency", async () => {
  const w = await start();
  const [ana] = w.members;
  await w.claim(ana);
  await w.support(ana, [1, 144]);
  await w.fund(PROJECTS, 1440);
  w.skip(1);
  const [owner] = w.owners;
  const fake = await w.createMint(0);
  await w.send(w.openWallet(owner.address, fake), w.openWallet(w.client.config, fake));
  const [mine, theirs, forged] = [await w.wallet(owner.address, w.sum), await w.wallet(w.eve.address, w.sum), await w.wallet(owner.address, fake)];
  const pot = await w.wallet(owner.address, w.potMint);
  await fails(1, () => w.send(w.client.collect(1, w.sum, theirs)));
  await fails(1, () => w.send(w.client.collect(1, w.sum, forged)));
  await fails(1, () => w.send(w.client.collect(1, fake, mine)));
  const evePot = await w.wallet(w.eve.address, w.potMint);
  await fails(1, () => w.send(w.client.collect(1, w.sum, mine, w.pot, evePot)));
  await fails(1, () => w.send(w.client.collect(1, w.sum, mine, evePot, pot)));
  // Without the pot's accounts, the pot's share waits
  await w.send(w.client.collect(1, w.sum, mine));
  assert.deepEqual([await w.sumOf(owner), await w.potOf(owner)], [144, 0]);
  await w.collect(1);
  assert.deepEqual([await w.sumOf(owner), await w.potOf(owner)], [144, 1440]);
});

test("accounts of others, and of the wrong kind, are refused", async () => {
  const w = await start();
  const { client } = w;
  const [ana, ben] = w.members;
  await w.claim(ana);
  await w.claim(ben);
  const swap = async (instruction, at, address) => {
    const built = await instruction;
    const accounts = built.accounts.map((account, i) => (i === at ? { ...account, address } : account));
    return w.send({ ...built, accounts });
  };
  const support = async () => client.supportProjects(ana, await w.member(ana), [[1, 10]]);
  await fails(1, async () => swap(support(), 1, await client.member(ben.address)));
  await fails(1, () => swap(support(), 2, client.garden));
  await fails(1, async () => swap(support(), 3, await client.node(1)));
  await fails(1, async () => swap(support(), 3, await client.member(ana.address)));
  await fails(25, async () => swap(support(), 3, await client.project(2)));
  await fails(1, () => swap(support(), 3, w.sum));
  // A signature is needed
  const unsigned = await support();
  unsigned.accounts[0] = { address: ana.address, role: 0 };
  await fails(0, () => w.send(unsigned));
  // The same account twice doesn't count twice
  const twice = await client.supportProjects(ana, await w.member(ana), [[1, 10], [2, 10]]);
  twice.accounts[4] = twice.accounts[3];
  await fails(25, () => w.send(twice));
});

test("support lists are checked", async () => {
  const w = await start();
  const [ana] = w.members;
  await fails(20, () => w.support(ana, [1, 1]));
  await w.claim(ana);
  await fails(23, () => w.support(ana, [1, 100], [2, 45]));
  await fails(21, () => w.support(ana, [2, 1], [1, 1]));
  await fails(21, () => w.support(ana, [1, 1], [1, 1]));
  await fails(22, () => w.support(ana, [1, 0]));
  await w.support(ana, [1, 10]);
  await fails(3, () => w.send(w.client.closeProject(w.eve, 1)));
  w.skip(2);
  await w.send(w.client.closeProject(w.owners[0], 1));
  w.skip(2);
  await fails(26, () => w.support(ana, [1, 11]));
  await w.support(ana);
  await w.collect(1);
  assert.equal(await w.sumOf(w.owners[0]), 20);
  assert.equal(w.config().totals[PROJECTS], 0n);
});

test("twenty projects fit in one transaction", async () => {
  const w = await start();
  const [ana] = w.members;
  while (w.config().projects < 21) await w.addProject(w.owners[0]);
  await w.claim(ana);
  const list = (count) => Array.from({ length: count }, (_, i) => [i + 1, 7]);
  await fails(32, () => w.support(ana, ...list(21)));
  await w.support(ana, ...list(20));
  assert.equal((await w.recipient(PROJECTS, 20)).weight, 7n);
});

test("a late sync takes back exactly the inactive days", async () => {
  const w = await start();
  const [ana] = w.members;
  await w.claim(ana);
  await w.support(ana, [1, 10]);
  w.skip(30);
  await fails(29, () => w.sync(ana));
  w.skip(10); // Active for 30 of the 40 days
  await w.collect(1);
  await w.sync(ana);
  const { weight, owed } = await w.recipient(PROJECTS, 1);
  assert.deepEqual([weight, owed], [0n, -100n]);
  await fails(28, () => w.sync(ana));
  await w.claim(ana);
  const resume = async () => w.send(w.client.resume(ana, PROJECTS, await w.member(ana)));
  await resume();
  await fails(27, resume);
  w.skip(15);
  await w.collect(1);
  assert.equal(await w.sumOf(w.owners[0]), 450);
});

/** Ids: 1 world, 2 nation, 3 state, 4 county, 5 city, 6 community, 7 another city */
async function startWithAreas() {
  const w = await start();
  for (const [level, parent] of [[4, 1], [3, 2], [2, 3], [1, 4], [0, 5], [1, 3]]) await w.area(level, parent);
  await w.claim(w.members[0]);
  return w;
}

test("the weight of skipped levels moves up", async () => {
  const w = await startWithAreas();
  const [ana] = w.members;
  const gives = async (ids, own, expected, others) => {
    await w.choose(ana, ids, own, others);
    const nodes = await Promise.all([1, 2, 3, 4, 5, 6, 7].map((id) => w.recipient(NODES, id)));
    assert.deepEqual(nodes.map(({ weight }) => Number(weight)), expected);
  };
  await gives([6, 5, 4, 3, 2, 1], [], [6, 12, 18, 24, 36, 48, 0]);
  await gives([0, 0, 0, 0, 0, 0], [], [144, 0, 0, 0, 0, 0, 0]);
  await gives([0, 0, 4, 3, 2, 1], [], [6, 12, 18, 108, 0, 0, 0]);
  await gives([6, 5, 0, 3, 2, 0], [], [6, 12, 42, 0, 36, 48, 0], [4]);
  await gives([0, 7, 0, 3, 0, 0], [], [18, 0, 42, 0, 0, 0, 84]);
  await gives([6, 0, 0, 0, 0, 0], [], [96, 0, 0, 0, 0, 48, 0]);
  await gives([6, 5, 4, 3, 2, 1], [144, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 144, 0]);
});

test("areas on a social list contain each other", async () => {
  const w = await startWithAreas();
  const [ana] = w.members;
  await fails(44, () => w.choose(ana, [6, 7, 0, 0, 0, 0], [], [5]));
  await fails(44, () => w.choose(ana, [5, 0, 0, 0, 0, 0]));
  await fails(25, () => w.choose(ana, [6, 0, 4, 0, 0, 0])); // The city in between wasn't sent
  await w.choose(ana, [6, 0, 4, 0, 0, 0], [], [5]);
  await fails(24, () => w.choose(ana, [6, 5, 4, 3, 2, 1], [255, 145, 0, 0, 0, 0]));
  await fails(43, () => w.area(4, 3));
  const nation = await w.area(4, WORLD);
  await fails(44, () => w.choose(ana, [6, 0, 0, 0, nation, 0], [], [2, 3, 4, 5]));
});

test("an area opens when four members found it", async () => {
  const w = await start();
  const [ana, ben, cat, dan] = w.members;
  await w.claim(ana);
  const found = (who) => w.send(w.client.foundArea(who, 2));
  await w.propose(4, WORLD);
  await fails(42, () => found(ana));
  await found(ben);
  await found(cat);
  await fails(42, () => found(cat));
  await fails(40, () => w.choose(ana, [0, 0, 0, 0, 2, 0]));
  await found(dan);
  await fails(41, () => found(ana));
  await w.choose(ana, [0, 0, 0, 0, 2, 0]);
});

test("leaders pass support on", async () => {
  const w = await startWithAreas();
  const { client, send } = w;
  const [ana, ben] = w.members;
  const id = w.config().nodes + 1;
  await send(client.addLeader(w.operator, ben, id, 6));
  await fails(3, () => send(client.setList(ana, id, [[1, 144]])));
  await fails(24, () => send(client.setList(ben, id, [[1, 100]])));
  await fails(45, () => w.route(id));
  await send(client.setList(ben, id, [[1, 100], [2, 44]]));
  await w.choose(ana, [id, 5, 4, 3, 2, 1]);
  w.skip(7); // 336 owed: two whole multiples of 144 move, 48 waits
  await fails(25, () => send(client.route(id, [[1, 100], [3, 44]])));
  await w.route(id);
  assert.equal((await w.recipient(NODES, id)).owed, 48n);
  await w.collect(1);
  await w.collect(2);
  assert.deepEqual(await sums(w), [200, 88, 0]);
  // Handing over
  await send(client.setOwner(ben, NODES, id, ana.address));
  await fails(3, () => send(client.setOwner(ben, NODES, id, ben.address)));
  await send(client.setList(ana, id, [[1, 144]]));
});

for (const mints of [true, false]) {
  test(`the pot is divided by weight, ${mints ? "with" : "without"} minting`, async () => {
    const w = await start({ mints });
    const [ana, ben] = w.members;
    await fails(30, () => w.fund(PROJECTS, 1));
    await w.claim(ana);
    await w.claim(ben);
    await w.support(ana, [1, 144]);
    await w.support(ben, [1, 72], [2, 72]);
    await w.choose(ana, [0, 0, 0, 0, 0, 0]);
    await w.send(w.client.setList(w.operator, WORLD, [[1, 96], [2, 48]]));
    await w.fund(NODES, 1440);
    await w.route(WORLD);
    await w.collect(1);
    await w.collect(2);
    assert.deepEqual(await pots(w), [960, 480, 0]);

    await w.fund(PROJECTS, 1_000_000);
    w.skip(1);
    await w.support(ana);
    await w.fund(PROJECTS, 1_000_000);
    await w.collect(1);
    await w.collect(2);
    // Rounds down by at most one unit per deposit, and never pays out more than came in
    const [first, second] = await pots(w);
    assert.ok(first <= 1_250_960 && first >= 1_250_958);
    assert.ok(second <= 750_480 && second >= 750_478);
    assert.equal(await w.sumOf(w.owners[0]), mints ? 216 : 0);
  });
}

test("a collective works without a pot", async () => {
  const w = await start({ pot: false });
  await w.claim(w.members[0]);
  await w.support(w.members[0], [1, 144]);
  w.skip(1);
  await w.collect(1);
  assert.equal(await w.sumOf(w.owners[0]), 144);
});

test("grants need enough current stewards", async () => {
  const w = await start();
  const { client, send, eve, operator, potMint } = w;
  const [ana, ben, cat] = w.members;
  const set = (list, threshold, from = operator) => send(client.setStewards(from, threshold, list.map((s) => s.address)));
  await fails(2, () => set([ana, ben], 2, ana));
  await fails(51, () => set([ana, ben], 1));
  await fails(51, () => set([ana, ben], 3));
  await fails(52, () => set([ana, ana], 2));
  await set([ana, ben], 2);

  await send(w.openWallet(client.garden, potMint));
  const vault = await w.wallet(client.garden, potMint);
  await send(getMintToInstruction({ mint: potMint, token: vault, mintAuthority: operator, amount: 100 }));
  const to = await w.wallet(eve.address, potMint);
  const propose = async (from) => {
    const id = w.config().grants + 1;
    await send(client.proposeGrant(from, id, eve.address, potMint, 60, "Trees"));
    return id;
  };
  const approve = (from, id, target = to, proposer = ana) => send(client.approveGrant(from, id, vault, target, proposer.address));

  await fails(50, () => propose(eve));
  const deposit = w.svm.getBalance(ana.address);
  const grant = await propose(ana);
  await fails(53, () => approve(ana, grant));
  await fails(50, () => approve(eve, grant));
  await set([ben, cat], 2);
  await approve(ben, grant); // The proposer left, so this is only the first
  assert.equal(await w.potOf(eve), 0);
  await fails(1, async () => approve(cat, grant, await w.wallet(ben.address, potMint)));
  await fails(1, () => approve(cat, grant, to, cat));
  await approve(cat, grant);
  assert.equal(await w.potOf(eve), 60);
  assert.equal(w.svm.getBalance(ana.address), deposit); // The storage deposit came back
  await assert.rejects(() => approve(ben, grant));

  const last = await propose(ben);
  await fails(55, () => send(client.cancelGrant(cat, last, ben.address)));
  await fails(1, () => send(client.cancelGrant(operator, last, operator.address)));
  await send(client.cancelGrant(operator, last, ben.address));
});

test("the garden can own a project", async () => {
  const w = await start();
  const [ana] = w.members;
  await w.send(w.client.setOwner(w.owners[0], PROJECTS, 1, w.client.garden));
  await w.send(w.openWallet(w.client.garden, w.sum), w.openWallet(w.client.garden, w.potMint));
  await w.claim(ana);
  await w.support(ana, [1, 144]);
  w.skip(1);
  await w.collect(1);
  assert.equal(await w.sumOf(w.client.garden), 144);
});

// Compares the program with a plain ledger that pays every project every day
for (const seed of [1, 2, 3]) {
  test(`random activity matches a daily ledger, seed ${seed}`, async () => {
    const w = await start();
    let state = seed;
    const roll = (sides) => {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      return (state >>> 8) % sides;
    };
    const people = w.members.map((who) => ({ who, last: -99, live: false, list: [0, 0, 0] }));
    const expected = [0, 0, 0];
    const lines = (list) => list.map((weight, i) => [i + 1, weight]).filter(([, weight]) => weight);
    let day = w.today();
    const active = (p) => day <= p.last + 30;

    for (let step = 0; step < 250; step++) {
      const jump = roll(12) ? roll(4) : 20 + roll(30);
      w.skip(jump);
      for (const end = day + jump; day < end; ) {
        day++;
        for (const p of people) if (p.live && active(p)) p.list.forEach((weight, i) => (expected[i] += weight));
      }
      const p = people[roll(4)];
      const dice = roll(100);
      if (dice < 40) {
        if (p.last !== day) await w.claim(p.who), (p.last = day);
      } else if (dice < 70) {
        if (active(p)) {
          p.list = [roll(49), roll(49), roll(49)];
          await w.support(p.who, ...lines(p.list));
          p.live = true;
        }
      } else if (dice < 85) {
        if (p.live && !active(p)) await w.sync(p.who), (p.live = false);
      } else {
        await w.collect(roll(3) + 1).catch((error) => assert.equal(error.message, "#31"));
      }
    }

    // Bring everyone in sync
    for (const p of people.filter((p) => p.live)) await (active(p) ? w.support(p.who, ...lines(p.list)) : w.sync(p.who));
    const got = [];
    for (const [i, owner] of w.owners.entries()) {
      const { weight, owed, day: settled } = await w.recipient(PROJECTS, i + 1);
      got.push((await w.sumOf(owner)) + Number(owed) + Number(weight) * (day - settled));
    }
    assert.deepEqual(got, expected);
    assert.ok(expected.every((sum) => sum > 0));
  });
}
