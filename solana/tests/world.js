// A simulated chain with the program on it, and four founding members
import { existsSync } from "node:fs";
import {
  appendTransactionMessageInstructions, createTransactionMessage, generateKeyPairSigner, lamports, pipe,
  setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import {
  findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction, getInitializeMint2Instruction,
  getMintToInstruction, getTokenDecoder,
} from "@solana-program/token";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";
import { NODES, PROJECTS, TOKEN_PROGRAM, WORLD, createClient, readConfig, readMember, readRecipient } from "../client/index.js";

const PROGRAM = process.env.PROGRAM ?? "target/deploy/effective_collective.so";
if (!existsSync(PROGRAM)) throw new Error("Build the program first: npm run build");
const DAY = 86_400n;

export async function start({ mints = true, pot = true } = {}) {
  const svm = new LiteSVM();
  const person = async () => {
    const signer = await generateKeyPairSigner();
    svm.airdrop(signer.address, lamports(100_000_000_000n));
    return signer;
  };
  const people = (count) => Promise.all(Array.from({ length: count }, person));

  const self = await generateKeyPairSigner();
  const [operator, chief, eve] = await people(3);
  const members = await people(4);
  const owners = await people(3);
  const client = await createClient(self.address);
  svm.addProgramFromFile(self.address, PROGRAM);
  const setDay = (day) => {
    const clock = svm.getClock();
    clock.unixTimestamp = day * DAY + 3600n;
    svm.setClock(clock);
  };
  setDay(20_000n);

  /** Sends instructions in one transaction. A program error is thrown as its number */
  async function send(...instructions) {
    svm.expireBlockhash();
    const transaction = await pipe(
      createTransactionMessage({ version: 0 }),
      (tx) => setTransactionMessageFeePayerSigner(operator, tx),
      (tx) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(tx),
      async (tx) => signTransactionMessageWithSigners(appendTransactionMessageInstructions(await Promise.all(instructions), tx)),
    );
    const result = svm.sendTransaction(transaction);
    if (result instanceof FailedTransactionMetadata) {
      const error = result.err();
      const code = typeof error.err === "function" ? error.err()?.code : undefined;
      throw Object.assign(new Error(code === undefined ? `${error}\n${result.meta().logs().join("\n")}` : `#${code}`));
    }
    world.units = Number(result.computeUnitsConsumed());
    return result;
  }

  const data = (address) => {
    const account = svm.getAccount(address);
    if (!account.exists) throw new Error(`No account ${address}`);
    return account.data;
  };
  const wallet = async (owner, mint) => (await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM }))[0];
  const openWallet = async (owner, mint) =>
    getCreateAssociatedTokenIdempotentInstruction({ payer: operator, ata: await wallet(owner, mint), owner, mint });
  async function createMint(decimals) {
    const mint = await generateKeyPairSigner();
    await send(
      getCreateAccountInstruction({
        payer: operator, newAccount: mint, space: 82, lamports: svm.minimumBalanceForRentExemption(82n), programAddress: TOKEN_PROGRAM,
      }),
      getInitializeMint2Instruction({ mint: mint.address, decimals, mintAuthority: operator.address }),
    );
    return mint.address;
  }

  const world = {
    svm, client, send, person, self, operator, chief, eve, members, owners, createMint, wallet, openWallet,
    skip: (days) => setDay(svm.getClock().unixTimestamp / DAY + BigInt(days)),
    today: () => Number(svm.getClock().unixTimestamp / DAY),
    config: () => readConfig(data(client.config)),
    member: async (who) => readMember(data(await client.member(who.address))),
    recipient: async (layer, id) => readRecipient(data(await [client.project, client.node][layer](id))),
    balance: async (owner, mint) => {
      const account = svm.getAccount(await wallet(owner.address ?? owner, mint));
      return account.exists ? Number(getTokenDecoder().decode(account.data).amount) : 0;
    },
    sumOf: (who) => world.balance(who, world.sum),
    potOf: (who) => world.balance(who, world.potMint),
    claim: async (who) => send(client.claim(who, world.sum, await wallet(who.address, world.sum))),
    support: async (who, ...list) => send(client.supportProjects(who, await world.member(who), list)),
    choose: async (who, ids, weights, between) =>
      send(client.supportCommunity(who, await world.member(who), ids, { weights, between })),
    async collect(id) {
      const { owner } = await world.recipient(PROJECTS, id);
      const accounts = [world.sum, await wallet(owner, world.sum)];
      if (world.potMint) accounts.push(world.pot, await wallet(owner, world.potMint));
      return send(client.collect(id, ...accounts));
    },
    route: async (id) => send(client.route(id, (await world.recipient(NODES, id)).list)),
    sync: async (who, layer = PROJECTS) => send(client.sync(layer, await world.member(who))),
    async fund(layer, amount) {
      const from = await wallet(eve.address, world.potMint);
      await send(getMintToInstruction({ mint: world.potMint, token: from, mintAuthority: operator, amount }));
      return send(client.fund(eve, from, world.pot, layer, amount));
    },
    async addProject(owner) {
      const id = world.config().projects + 1;
      await send(client.addProject(operator, owner, id, "Project", "ipfs://x"));
      return id;
    },
    async propose(level, parent, who = members[0]) {
      const id = world.config().nodes + 1;
      await send(client.proposeArea(operator, who, id, level, parent, chief.address, "Area"));
      return id;
    },
    /** Opens an area with all four members as founders, and returns its id */
    async area(level, parent) {
      const id = await world.propose(level, parent);
      for (const member of members.slice(1)) await send(client.foundArea(member, id));
      return id;
    },
  };

  world.sum = await createMint(0);
  if (pot) {
    world.potMint = await createMint(6);
    world.pot = await wallet(client.config, world.potMint);
    await send(openWallet(client.config, world.potMint));
  }
  await send(client.start(self, operator, world.sum, mints, world.pot));
  await send(client.seed(operator, members.map((member) => member.address)));
  for (const who of [...members, ...owners, eve]) await send(openWallet(who.address, world.sum), ...(pot ? [openWallet(who.address, world.potMint)] : []));
  for (const owner of owners) await world.addProject(owner);
  return world;
}

export { NODES, PROJECTS, WORLD };
