// Prints what each transaction uses, as a share of what one block allows
import { Cl, eve, id, members, owners, shares, start } from "./world.js";

const w = await start();
const [ana, ben] = members;
const rows = [];
async function measure(name, action) {
  action();
  const { total, limit } = w.costs;
  const part = Math.max(...Object.keys(limit).map((k) => Number(total[k]) / Number(limit[k])));
  rows.push({ transaction: name, reads: Number(total.readCount), writes: Number(total.writeCount), "% of a block": (part * 100).toFixed(3) });
}

for (let i = 3; i < 144; i++) w.do(owners[0], "add-project", Cl.stringUtf8("P"), Cl.stringAscii(""));
const full = Array.from({ length: 144 }, (_, i) => [i + 1, 1]);

measure("Daily claim", () => w.claim(ana));
measure("Support two projects, first time", () => w.support(ana, [1, 100], [2, 44]));
measure("Swap one of two projects", () => w.support(ana, [1, 100], [3, 44]));
measure("Social support, six levels to the world", () => w.choose(ana, [0, 0, 0, 0, 0, 0]));
w.skip(1);
measure("Collect, 1 supporter", () => w.collect(1));
for (const member of members.slice(1)) w.claim(member), w.support(member, [1, 144]);
w.skip(1);
measure("Collect, 4 supporters", () => w.collect(1));
w.do(w.operator, "set-list", id(1), shares([1, 100], [2, 44]));
measure("Pass social support on to two projects", () => w.do(eve, "route", id(1)));
measure("Support 144 projects at once", () => w.support(ben, ...full));
console.table(rows);
