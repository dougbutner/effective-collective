import assert from "node:assert/strict";
import { test } from "node:test";
import { Cl, chief, eve, id, members, owners, shares, start } from "./world.js";

const fails = (code, action) => assert.throws(action, { message: `u${code}` });
const [ana, ben, cat, dan] = members;

test("a claim pays 144 a day, up to 30 days", async () => {
  const w = await start();
  w.claim(ana);
  assert.equal(w.sum(ana), 144);
  fails(201, () => w.claim(ana));
  w.skip(5);
  w.claim(ana);
  assert.equal(w.sum(ana), 6 * 144);
  w.skip(45);
  w.claim(ana);
  assert.equal(w.sum(ana), 36 * 144);
  fails(200, () => w.claim(eve));
  fails(202, () => w.call("sum", "mint", [id(1), Cl.principal(ana)], ana));
});

test("three vouches verify a member, and revoking gives strikes", async () => {
  const w = await start();
  const vouch = (from, to) => w.call("verify", "vouch", [Cl.principal(to)], from);
  const verified = () => w.read("verify", "is-verified", [Cl.principal(eve)]);
  fails(102, () => w.call("verify", "join", [Cl.bool(false)], eve));
  w.call("verify", "join", [Cl.bool(true)], eve);
  w.call("verify", "join", [Cl.bool(true)], chief);
  vouch(ana, eve);
  fails(106, () => vouch(ana, chief));
  w.skip(1);
  fails(105, () => vouch(ana, eve));
  fails(103, () => vouch(chief, eve));
  vouch(ben, eve);
  assert.equal(verified(), false);
  vouch(cat, eve);
  assert.equal(verified(), true);
  fails(100, () => w.call("verify", "revoke", [Cl.principal(eve)], ana));
  w.call("verify", "revoke", [Cl.principal(eve)], w.operator);
  assert.equal(verified(), false);
  const strikes = (who) => w.read("verify", "get-member", [Cl.principal(who)]).value.strikes.value;
  assert.deepEqual(members.map(strikes).map(Number), [1, 1, 1, 0]);
  fails(101, () => w.call("verify", "join", [Cl.bool(true)], eve));
});

test("collecting pays everyone's support at once", async () => {
  const w = await start();
  for (const member of members) {
    w.claim(member);
    w.support(member, [1, 100], [2, 44]);
  }
  w.skip(10);
  w.collect(1);
  assert.equal(w.sum(owners[0]), 4000);
  fails(313, () => w.collect(1));
  w.support(ana);
  w.skip(1);
  w.collect(1);
  assert.equal(w.sum(owners[0]), 4300);
});

test("support lists are checked", async () => {
  const w = await start();
  fails(300, () => w.support(ana, [1, 1]));
  w.claim(ana);
  fails(305, () => w.support(ana, [1, 100], [2, 45]));
  fails(303, () => w.support(ana, [1, 1], [1, 1]));
  fails(303, () => w.support(ana, [2, 1], [1, 1]));
  fails(304, () => w.support(ana, [1, 0]));
  fails(307, () => w.support(ana, [9, 1]));
  w.support(ana, [1, 10]);
  fails(302, () => w.do(eve, "close-project", id(1)));
  w.skip(2);
  w.do(owners[0], "close-project", id(1));
  w.skip(2);
  fails(308, () => w.support(ana, [1, 11]));
  w.support(ana);
  w.collect(1);
  assert.equal(w.sum(owners[0]), 20);
});

test("a late sync takes back exactly the inactive days", async () => {
  const w = await start();
  w.claim(ana);
  w.support(ana, [1, 10]);
  const sync = () => w.do(eve, "sync", Cl.bool(false), Cl.principal(ana));
  w.skip(30);
  fails(311, sync);
  w.skip(10); // Active for 30 of the 40 days
  w.collect(1);
  sync();
  assert.deepEqual(w.stream(false, 1), { weight: 0, owed: -100, pot: 0 });
  fails(310, sync);
  w.claim(ana);
  w.do(ana, "resume", Cl.bool(false));
  fails(309, () => w.do(ana, "resume", Cl.bool(false)));
  w.skip(15);
  w.collect(1);
  assert.equal(w.sum(owners[0]), 450);
});

/** Ids: 1 world, 2 nation, 3 state, 4 county, 5 city, 6 community, 7 another city */
async function startWithAreas() {
  const w = await start();
  for (const [level, parent] of [[4, 1], [3, 2], [2, 3], [1, 4], [0, 5], [1, 3]]) w.area(level, parent);
  w.claim(ana);
  return w;
}

test("the weight of skipped levels moves up", async () => {
  const w = await startWithAreas();
  const weights = () => [1, 2, 3, 4, 5, 6, 7].map((node) => w.stream(true, node).weight);
  const gives = (ids, own, expected) => {
    w.choose(ana, ids, own);
    assert.deepEqual(weights(), expected);
  };
  gives([6, 5, 4, 3, 2, 1], [], [6, 12, 18, 24, 36, 48, 0]);
  gives([0, 0, 0, 0, 0, 0], [], [144, 0, 0, 0, 0, 0, 0]);
  gives([0, 0, 4, 3, 2, 1], [], [6, 12, 18, 108, 0, 0, 0]);
  gives([6, 5, 0, 3, 2, 0], [], [6, 12, 42, 0, 36, 48, 0]);
  gives([0, 7, 0, 3, 0, 0], [], [18, 0, 42, 0, 0, 0, 84]);
  gives([6, 0, 0, 0, 0, 0], [], [96, 0, 0, 0, 0, 48, 0]);
  gives([6, 5, 4, 3, 2, 1], [144, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 144, 0]);
});

test("areas on a social list contain each other", async () => {
  const w = await startWithAreas();
  fails(318, () => w.choose(ana, [6, 7, 0, 0, 0, 0]));
  fails(318, () => w.choose(ana, [5, 0, 0, 0, 0, 0]));
  fails(314, () => w.choose(ana, [99, 0, 0, 0, 0, 0]));
  fails(320, () => w.choose(ana, [6, 5]));
  fails(306, () => w.choose(ana, [6, 5, 4, 3, 2, 1], [255, 145, 0, 0, 0, 0]));
  fails(317, () => w.area(4, 3));
  const nation = w.area(4, 1);
  fails(318, () => w.choose(ana, [6, 0, 0, 0, nation, 0]));
});

test("an area opens when four members found it", async () => {
  const w = await start();
  w.claim(ana);
  const propose = (from) => w.do(from, "propose-area", id(4), id(1), Cl.principal(chief), Cl.stringUtf8("Nation"));
  const found = (from) => w.do(from, "found-area", id(2));
  fails(301, () => propose(eve));
  propose(ana);
  fails(316, () => found(ana));
  fails(301, () => found(eve));
  found(ben);
  found(cat);
  fails(314, () => w.choose(ana, [0, 0, 0, 0, 2, 0]));
  assert.equal(found(dan), true);
  fails(315, () => found(ana));
  w.choose(ana, [0, 0, 0, 0, 2, 0]);
});

test("leaders pass support on", async () => {
  const w = await startWithAreas();
  const leader = Number(w.do(ben, "add-leader", id(6)));
  fails(302, () => w.do(ana, "set-list", id(leader), shares([1, 144])));
  fails(306, () => w.do(ben, "set-list", id(leader), shares([1, 100])));
  fails(319, () => w.do(eve, "route", id(leader)));
  w.do(ben, "set-list", id(leader), shares([1, 100], [2, 44]));
  w.choose(ana, [leader, 5, 4, 3, 2, 1]);
  w.skip(7); // 336 owed: two whole multiples of 144 move, 48 waits
  w.do(eve, "route", id(leader));
  assert.equal(w.stream(true, leader).owed, 48);
  w.collect(1);
  w.collect(2);
  assert.deepEqual(owners.map(w.sum), [200, 88, 0]);
});

for (const mints of [true, false]) {
  test(`the pot is divided by weight, ${mints ? "with" : "without"} minting`, async () => {
    const w = await start({ mints });
    fails(312, () => w.fund(false, 1));
    w.claim(ana);
    w.claim(ben);
    w.support(ana, [1, 144]);
    w.support(ben, [1, 72], [2, 72]);
    w.choose(ana, [0, 0, 0, 0, 0, 0]);
    w.do(w.operator, "set-list", id(1), shares([1, 96], [2, 48]));
    w.fund(true, 1440);
    w.do(eve, "route", id(1));
    w.collect(1);
    w.collect(2);
    assert.deepEqual(owners.map(w.pot), [960, 480, 0]);

    w.fund(false, 1_000_000);
    if (mints) w.skip(1);
    w.support(ana);
    w.fund(false, 1_000_000);
    w.collect(1);
    w.collect(2);
    // Rounds down by at most one unit per deposit, and never pays out more than came in
    const [first, second] = owners.map(w.pot);
    assert.ok(first <= 1_250_960 && first >= 1_250_958);
    assert.ok(second <= 750_480 && second >= 750_478);
    assert.equal(w.sum(owners[0]), mints ? 216 : 0);
  });
}

test("grants need enough current stewards", async () => {
  const w = await start();
  const garden = `${w.operator}.garden`;
  const token = Cl.contractPrincipal(w.operator, "pot-token");
  const set = (list, threshold, from = w.operator) =>
    w.call("garden", "set-stewards", [Cl.list(list.map(Cl.principal)), id(threshold)], from);
  const propose = (from, coin) =>
    Number(w.call("garden", "propose", [Cl.principal(eve), coin, id(60), Cl.stringUtf8("Trees")], from));
  const approve = (from, grant, coin = token) => w.call("garden", "approve", [id(grant), coin], from);

  fails(400, () => set([ana, ben], 2, ana));
  fails(402, () => set([ana, ben], 1));
  fails(402, () => set([ana, ben], 3));
  fails(403, () => set([ana, ana], 2));
  set([ana, ben], 2);
  w.call("pot-token", "faucet", [id(100)], chief);
  w.call("pot-token", "transfer", [id(100), Cl.principal(chief), Cl.principal(garden), Cl.none()], chief);

  fails(401, () => propose(eve, Cl.some(token)));
  const grant = propose(ana, Cl.some(token));
  fails(404, () => approve(ana, grant));
  fails(407, () => approve(ben, grant, Cl.contractPrincipal(w.operator, "sum")));
  fails(407, () => w.call("garden", "approve-stx", [id(grant)], ben));
  set([ben, cat], 2);
  assert.equal(approve(ben, grant), false); // The proposer left, so this is only the first
  assert.equal(w.pot(eve), 0);
  assert.equal(approve(cat, grant), true);
  assert.equal(w.pot(eve), 60);
  fails(405, () => approve(ben, grant));

  const stx = propose(ben, Cl.none());
  w.net.transferSTX(60, garden, w.operator);
  assert.equal(w.call("garden", "approve-stx", [id(stx)], cat), true);
  assert.equal(Number(w.net.getAssetsMap().get("STX").get(eve)), 60);

  const last = propose(ben, Cl.none());
  fails(408, () => w.call("garden", "cancel", [id(last)], cat));
  w.call("garden", "cancel", [id(last)], w.operator);
});

test("the garden can own a project", async () => {
  const w = await start();
  const garden = `${w.operator}.garden`;
  w.do(owners[0], "set-project", id(1), Cl.principal(garden), Cl.stringUtf8("Garden"), Cl.stringAscii(""));
  w.claim(ana);
  w.support(ana, [1, 144]);
  w.skip(1);
  w.collect(1);
  assert.equal(w.sum(garden), 144);
});

// Compares the contracts with a plain ledger that pays every project every day
for (const seed of [1, 2, 3]) {
  test(`random activity matches a daily ledger, seed ${seed}`, async () => {
    const w = await start();
    let state = seed;
    const roll = (sides) => {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      return (state >>> 8) % sides;
    };
    const people = members.map((who) => ({ who, last: -99, live: false, list: [0, 0, 0] }));
    const expected = [0, 0, 0];
    const lines = (list) => list.map((weight, i) => [i + 1, weight]).filter(([, weight]) => weight);
    let day = w.today();
    const active = (p) => day <= p.last + 30;

    for (let step = 0; step < 120; step++) {
      w.skip(roll(12) ? roll(4) : 20 + roll(30));
      for (const now = w.today(); day < now;) {
        day++;
        for (const p of people) if (p.live && active(p)) p.list.forEach((weight, i) => (expected[i] += weight));
      }
      const p = people[roll(4)];
      const dice = roll(100);
      if (dice < 40) {
        if (p.last !== day) w.claim(p.who), (p.last = day);
      } else if (dice < 70) {
        if (active(p)) {
          p.list = [roll(49), roll(49), roll(49)];
          w.support(p.who, ...lines(p.list));
          p.live = true;
        }
      } else if (dice < 85) {
        if (p.live && !active(p)) w.do(eve, "sync", Cl.bool(false), Cl.principal(p.who)), (p.live = false);
      } else {
        const project = roll(3) + 1;
        if (w.stream(false, project).owed > 0) w.collect(project);
      }
    }
    // Bring everyone in sync
    for (const p of people.filter((p) => p.live)) {
      if (active(p)) w.support(p.who, ...lines(p.list));
      else w.do(eve, "sync", Cl.bool(false), Cl.principal(p.who));
    }
    const got = owners.map((owner, i) => w.sum(owner) + w.stream(false, i + 1).owed);
    assert.deepEqual(got, expected);
    assert.ok(expected.every((sum) => sum > 0));
  });
}
