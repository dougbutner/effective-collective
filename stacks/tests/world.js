// A simulated chain with the contracts on it, and four founding members
import { readFileSync } from "node:fs";
import { initSimnet } from "@stacks/clarinet-sdk";
import { Cl, cvToValue, getAddressFromPrivateKey } from "@stacks/transactions";

const account = (n) => getAddressFromPrivateKey(n.toString(16).padStart(64, "0") + "01", "testnet");

export const members = [1, 2, 3, 4].map(account);
export const owners = [11, 12, 13].map(account);
export const chief = account(21);
export const eve = account(22);
export { account, Cl };

export const id = Cl.uint;
export const shares = (...lines) => Cl.list(lines.map(([to, weight]) => Cl.tuple({ id: id(to), weight: id(weight) })));

export async function start({ mints = true } = {}) {
  const net = await initSimnet("./Clarinet.toml", true, { trackCosts: true, trackCoverage: false });
  const operator = net.deployer;
  let collective = "collective";
  if (!mints) {
    collective = "collective-pot-only";
    const code = readFileSync("contracts/collective.clar", "utf8").replace("(define-constant MINTS true)", "(define-constant MINTS false)");
    net.deployContract(collective, code, { clarityVersion: 7 }, operator);
  }

  /** Calls a function, and returns its value. Contract errors are thrown as `u300` */
  const call = (contract, fn, args, from) => {
    const { result, costs } = net.callPublicFn(contract, fn, args, from);
    world.costs = costs;
    if (result.type === "err") throw new Error(`u${result.value.value}`);
    return cvToValue(result.value, true);
  };
  const read = (contract, fn, args) => cvToValue(net.callReadOnlyFn(contract, fn, args, operator).result, true);

  const world = {
    net, operator, call, read, collective,
    do: (from, fn, ...args) => call(collective, fn, args, from),
    skip: (days) => days && net.mineEmptyBurnBlocks(144 * days),
    today: () => Number(read("sum", "today", [])),
    claim: (who) => call("sum", "claim", [], who),
    sum: (who) => Number(read("sum", "get-balance", [Cl.principal(who)]).value),
    pot: (who) => Number(read("pot-token", "get-balance", [Cl.principal(who)]).value),
    support: (who, ...lines) => call(collective, "support-projects", [shares(...lines)], who),
    choose: (who, ids, weights = []) => call(collective, "support-community", [Cl.list(ids.map(id)), Cl.list(weights.map(id))], who),
    collect: (project) => call(collective, "collect", [id(project)], eve), // Anyone can, and the owner is paid
    fund(social, amount) {
      call("pot-token", "faucet", [id(amount)], eve);
      return call(collective, "fund", [Cl.bool(social), id(amount)], eve);
    },
    stream(social, node) {
      const s = read(collective, "get-stream", [Cl.bool(social), id(node)]).value;
      return Object.fromEntries(["weight", "owed", "pot"].map((k) => [k, Number(s[k].value)]));
    },
    /** Opens an area with all four members as founders, and returns its id */
    area(level, parent) {
      const area = Number(world.do(members[0], "propose-area", id(level), id(parent), Cl.principal(chief), Cl.stringUtf8("Area")));
      for (const member of members.slice(1)) world.do(member, "found-area", id(area));
      return area;
    },
  };

  call("verify", "seed", [Cl.list(members.map(Cl.principal))], operator);
  for (const owner of owners) world.do(owner, "add-project", Cl.stringUtf8("Project"), Cl.stringAscii("ipfs://x"));
  return world;
}
