// Prints the compute units of each transaction
import { WORLD, start } from "./world.js";

const w = await start();
const [ana, ben] = w.members;
const rows = [];
async function measure(transaction, action) {
  await action();
  rows.push({ transaction, "compute units": w.units });
}

while (w.config().projects < 20) await w.addProject(w.owners[0]);
await measure("Daily claim", () => w.claim(ana));
await measure("Support two projects, first time", () => w.support(ana, [1, 100], [2, 44]));
await measure("Swap one of two projects", () => w.support(ana, [1, 100], [3, 44]));
await measure("Social support, all to the world", () => w.choose(ana, [0, 0, 0, 0, 0, 0]));
w.skip(1);
await measure("Collect, 1 supporter", () => w.collect(1));
for (const member of w.members.slice(1)) await w.claim(member), await w.support(member, [1, 144]);
w.skip(1);
await measure("Collect, 4 supporters", () => w.collect(1));
await w.send(w.client.setList(w.operator, WORLD, [[1, 100], [2, 44]]));
await measure("Pass social support on to two projects", () => w.route(WORLD));
await measure("Support 20 projects at once", () => w.support(ben, ...Array.from({ length: 20 }, (_, i) => [i + 1, 7])));
await w.area(4, WORLD);
await measure("Social support for a nation", () => w.choose(ana, [0, 0, 0, 0, 2, 0]));
console.table(rows);
