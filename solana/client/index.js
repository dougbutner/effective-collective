// Builds the program's instructions, and reads its accounts.
// Wallets are signers from @solana/kit. Everyone else is an address.
import { AccountRole, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress } from "@solana/kit";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const SYSTEM_PROGRAM = "11111111111111111111111111111111";
export const PROJECTS = 0; // Elective support
export const NODES = 1; // Social support, for areas and leaders
export const WORLD = 1;

const text = new TextEncoder();
const key = (address) => getAddressEncoder().encode(address);
const u32 = (n) => new Uint8Array(new Uint32Array([n]).buffer);
const u64 = (n) => new Uint8Array(new BigUint64Array([BigInt(n)]).buffer);
/** A list is [[id, weight], ...] sorted by id */
const lines = (list) => list.map(([id, weight]) => [...u32(id), weight]).flat();
const string = (s) => [...u32(text.encode(s).length), ...text.encode(s)];

const read = (address) => ({ address, role: AccountRole.READONLY });
const write = (address) => ({ address, role: AccountRole.WRITABLE });
const sign = (signer) => ({ address: signer.address, role: AccountRole.READONLY_SIGNER, signer });
const pay = (signer) => ({ address: signer.address, role: AccountRole.WRITABLE_SIGNER, signer });

/** @param program The program's address */
export async function createClient(program) {
  const find = async (...seeds) => (await getProgramDerivedAddress({ programAddress: program, seeds }))[0];
  const config = await find("config");
  const garden = await find("garden");
  const member = (wallet) => find("member", key(wallet));
  const project = (id) => find("project", u32(id));
  const node = (id) => find("node", u32(id));
  const grant = (id) => find("grant", u32(id));
  /** Accounts of recipients, in the order the program reads them */
  const recipients = (layer, ids) =>
    Promise.all([...new Set(ids)].sort((a, b) => a - b).map(async (id) => write(await [project, node][layer](id))));
  const make = (number, accounts, ...data) => ({
    programAddress: program,
    accounts,
    data: new Uint8Array([number, ...data.flatMap((part) => (typeof part === "number" ? [part] : [...part]))]),
  });

  return {
    program, config, garden, member, project, node, grant,

    // Every day
    claim: async (wallet, sum, to) =>
      make(0, [sign(wallet), write(await member(wallet.address)), read(config), write(sum), write(to), read(TOKEN_PROGRAM)]),
    /** `current`: the member's account now, from `readMember` */
    supportProjects: async (wallet, current, list) =>
      make(1, [
        sign(wallet), write(await member(wallet.address)), write(config),
        ...(await recipients(PROJECTS, changed(current, PROJECTS, list))),
      ], lines(list)),
    /** `ids`: one per level, community first and world last, 0 to skip.
     *  `between`: ids of areas between the chosen ones, when a level is skipped */
    supportCommunity: async (wallet, current, ids, { weights = [], between = [] } = {}) =>
      make(2, [
        sign(wallet), write(await member(wallet.address)), write(config),
        ...(await recipients(NODES, [...changed(current, NODES, []), ...ids.filter(Boolean), WORLD, ...between])),
      ], ids.flatMap((id) => [...u32(id)]), weights),
    /** `pot` and `potTo` are optional, and also pay the project's share of the pot */
    collect: async (id, sum, to, pot, potTo) =>
      make(3, [
        write(await project(id)), read(config), write(sum), write(to), read(TOKEN_PROGRAM),
        ...(pot ? [write(pot), write(potTo)] : []),
      ]),
    /** `list`: the node's list of projects */
    route: async (id, list) =>
      make(4, [write(await node(id)), read(config), ...(await recipients(PROJECTS, list.map(([project]) => project)))]),
    resume: async (wallet, layer, current) =>
      make(5, [
        sign(wallet), write(await member(wallet.address)), write(config),
        ...(await recipients(layer, current.support[layer].list.map(([id]) => id))),
      ], layer),
    sync: async (layer, current) =>
      make(6, [
        write(await member(current.wallet)), write(config),
        ...(await recipients(layer, current.support[layer].list.map(([id]) => id))),
      ], layer),
    fund: async (giver, from, pot, layer, amount) =>
      make(7, [sign(giver), write(from), write(config), write(pot), read(TOKEN_PROGRAM)], layer, u64(amount)),

    // Members
    join: async (payer, wallet, is12OrOlder) =>
      make(10, [pay(payer), sign(wallet), write(await member(wallet.address)), read(SYSTEM_PROGRAM)], is12OrOlder ? 1 : 0),
    vouch: async (wallet, candidate) =>
      make(11, [sign(wallet), write(await member(wallet.address)), write(await member(candidate))]),
    seed: async (operator, wallets) =>
      make(12, [
        pay(operator), read(config), read(SYSTEM_PROGRAM),
        ...(await Promise.all(wallets.map(async (wallet) => [read(wallet), write(await member(wallet))]))).flat(),
      ]),
    /** `vouchers`: wallets of everyone who vouched for this member, in order */
    revoke: async (operator, wallet, vouchers) =>
      make(13, [
        sign(operator), read(config), write(await member(wallet)),
        ...(await Promise.all(vouchers.map(async (voucher) => write(await member(voucher))))),
      ]),

    // Projects, areas and leaders. `id` of something new is the counter in config plus one
    addProject: async (payer, owner, id, title, uri) =>
      make(20, [pay(payer), sign(owner), write(config), write(await project(id)), read(SYSTEM_PROGRAM)], string(title), string(uri)),
    closeProject: async (owner, id) => make(21, [sign(owner), write(await project(id)), write(config)]),
    describeProject: async (owner, id, title, uri) =>
      make(22, [sign(owner), read(await project(id))], string(title), string(uri)),
    setOwner: async (owner, layer, id, next) =>
      make(23, [sign(owner), write(await [project, node][layer](id))], key(next)),
    proposeArea: async (payer, wallet, id, level, parent, owner, title) =>
      make(24, [
        pay(payer), sign(wallet), read(await member(wallet.address)), write(config),
        read(await node(parent)), write(await node(id)), read(SYSTEM_PROGRAM),
      ], level, key(owner), string(title)),
    foundArea: async (wallet, id) =>
      make(25, [sign(wallet), read(await member(wallet.address)), write(await node(id))]),
    addLeader: async (payer, wallet, id, area) =>
      make(26, [
        pay(payer), sign(wallet), read(await member(wallet.address)), write(config),
        read(await node(area)), write(await node(id)), read(SYSTEM_PROGRAM),
      ]),
    setList: async (owner, id, list) => make(27, [sign(owner), write(await node(id))], lines(list)),

    // Garden Fund
    proposeGrant: async (steward, id, to, mint, amount, purpose) =>
      make(30, [pay(steward), read(garden), write(config), write(await grant(id)), read(SYSTEM_PROGRAM)],
        key(to), key(mint), u64(amount), string(purpose)),
    approveGrant: async (steward, id, from, to, proposer) =>
      make(31, [
        sign(steward), read(garden), write(await grant(id)), write(from), write(to), write(proposer), read(TOKEN_PROGRAM),
      ]),
    cancelGrant: async (caller, id, proposer) =>
      make(32, [sign(caller), read(config), write(await grant(id)), write(proposer)]),
    setStewards: async (operator, threshold, stewards) =>
      make(33, [sign(operator), read(config), write(garden)], threshold, ...stewards.map(key)),
    setPlot: async (operator, id, squareMeters, title, uri) =>
      make(34, [sign(operator), read(config)], u32(id), u64(squareMeters), string(title), string(uri)),

    // Setup
    /** `self`: the program's own key. `pot`: a token account that belongs to config, or nothing */
    start: async (self, operator, sum, mints, pot) =>
      make(40, [
        sign(self), pay(operator), write(config), write(await node(WORLD)), write(garden), write(sum),
        read(SYSTEM_PROGRAM), read(TOKEN_PROGRAM), ...(pot ? [read(pot)] : []),
      ], mints ? 1 : 0),
    setOperator: async (operator, next) => make(41, [sign(operator), write(config)], key(next)),
  };
}

/** Ids of the lines that change when a member gets a new list. Only their accounts are needed */
export function changed(member, layer, next) {
  const { live, missed, list } = member.support[layer];
  const weights = new Map(live ? list : []);
  // After a break of more than 30 days, days are taken back from every line
  const late = live && missed !== member.missed;
  for (const [id, weight] of next) weights.get(id) === weight && !late ? weights.delete(id) : weights.set(id, weight);
  return [...weights.keys()];
}

// Reading accounts

const view = (data) => new DataView(data.buffer, data.byteOffset, data.byteLength);
const keyAt = (data, at) => getAddressDecoder().decode(data.slice(at, at + 32));
const listAt = (data, at, count) =>
  Array.from({ length: count }, (_, i) => [view(data).getUint32(at + i * 5, true), data[at + i * 5 + 4]]);

export function readConfig(data) {
  const v = view(data);
  return {
    mints: data[2] === 1,
    projects: v.getUint32(4, true), nodes: v.getUint32(8, true), grants: v.getUint32(12, true),
    operator: keyAt(data, 16), sum: keyAt(data, 48), pot: keyAt(data, 80), potMint: keyAt(data, 112),
    totals: [v.getBigUint64(144, true), v.getBigUint64(168, true)],
  };
}

export function readMember(data) {
  const v = view(data);
  const support = (at, list) => ({ live: data[at] === 1, missed: v.getUint32(at + 4, true), list: listAt(data, list, data[at + 1]) });
  return {
    status: ["none", "pending", "verified", "revoked"][data[1]],
    strikes: data[3], vouched: v.getUint32(4, true), claimed: v.getUint32(8, true), missed: v.getUint32(12, true),
    wallet: keyAt(data, 16),
    vouchers: Array.from({ length: data[2] }, (_, i) => keyAt(data, 48 + 32 * i)),
    support: [support(144, 160), support(152, 260)],
  };
}

/** A project, area or leader. What it is owed was last counted on `day` */
export function readRecipient(data) {
  const v = view(data);
  const stream = {
    open: data[1] === 1, id: v.getUint32(4, true), owner: keyAt(data, 8),
    weight: v.getBigUint64(40, true), owed: v.getBigInt64(48, true), pot: v.getBigUint64(56, true), day: v.getUint32(80, true),
  };
  if (data.length === 88) return stream;
  return {
    ...stream,
    area: v.getUint32(88, true), parent: v.getUint32(92, true), level: data[96], founders: data[97],
    list: listAt(data, 100, data[98]),
  };
}
