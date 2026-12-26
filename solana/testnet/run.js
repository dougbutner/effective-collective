// Uses the program on devnet the way people would, with five test members.
//   node testnet/run.js          once, right after deploying: starts the program and uses every main feature
//   node testnet/run.js collect  a day or more later: collects the ∑ earned
// If the network fails halfway, set FROM to the number of the step to continue with
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  appendTransactionMessageInstructions, createKeyPairSignerFromBytes, createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc, createTransactionMessage, getBase64EncodedWireTransaction, getSignatureFromTransaction, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
} from "@solana/kit";
import { getCreateAccountInstruction, getTransferSolInstruction } from "@solana-program/system";
import {
  findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction, getInitializeMint2Instruction,
  getMintToInstruction, getTokenDecoder, getTransferInstruction,
} from "@solana-program/token";
import { NODES, PROJECTS, TOKEN_PROGRAM, createClient, readConfig, readMember, readRecipient } from "../client/index.js";

const rpc = createSolanaRpc(process.env.RPC_URL ?? "https://api.devnet.solana.com");
const load = (file) => new Uint8Array(JSON.parse(readFileSync(file, "utf8")));
const secret = load(process.env.OPERATOR ?? `${process.env.HOME}/.config/solana/id.json`); // Pays for everything
const operator = await createKeyPairSignerFromBytes(secret);
const self = await createKeyPairSignerFromBytes(load(process.env.PROGRAM_KEY ?? "target/deploy/effective_collective-keypair.json"));
// Test wallets follow from the operator's key, so later runs find them again
const wallet = (name) =>
  createKeyPairSignerFromPrivateKeyBytes(createHash("sha256").update(secret).update(name).digest());
const members = await Promise.all([1, 2, 3, 4, 5].map((i) => wallet(`member${i}`)));
const owners = await Promise.all([1, 2].map((i) => wallet(`owner${i}`)));
const [ana, ben, , , eve] = members;
const client = await createClient(self.address);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Asks the network at most twice a second, and waits longer when it is busy */
async function ask(request) {
  for (let pause = 10_000; ; pause *= 2) {
    await wait(500);
    try { return await request.send(); } catch (error) {
      if (error.context?.statusCode !== 429 || pause > 40_000) throw error;
      await wait(pause);
    }
  }
}

async function send(...instructions) {
  const { value: blockhash } = await ask(rpc.getLatestBlockhash());
  const transaction = await pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayerSigner(operator, tx),
    (tx) => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
    async (tx) => signTransactionMessageWithSigners(appendTransactionMessageInstructions(await Promise.all(instructions), tx)),
  );
  const wire = getBase64EncodedWireTransaction(transaction);
  const { value: { err, logs, unitsConsumed: units } } = await ask(rpc
    .simulateTransaction(wire, { encoding: "base64", commitment: "confirmed", sigVerify: true }));
  if (err) {
    const code = err.InstructionError?.[1]?.Custom;
    throw new Error(code === undefined ? `${JSON.stringify(err, (_, v) => (typeof v === "bigint" ? Number(v) : v))}\n${logs?.join("\n")}` : `#${code}`);
  }
  const signature = getSignatureFromTransaction(transaction);
  for (let i = 0; i < 40; i++) {
    if (i % 8 === 0) await ask(rpc.sendTransaction(wire, { encoding: "base64", skipPreflight: true }));
    await wait(1000);
    const { value: [status] } = await ask(rpc.getSignatureStatuses([signature]));
    if (status?.err) throw new Error(`Failed: ${signature}`);
    if (status && status.confirmationStatus !== "processed") return { signature, units };
  }
  throw new Error(`Not confirmed: ${signature}`);
}
const from = Number(process.env.FROM ?? 1);
let number = 0;
async function step(name, ...instructions) {
  if (++number < from) return;
  const { signature, units } = await send(...instructions);
  console.log(`${String(number).padStart(2)}  ${name.padEnd(34)} ${String(units).padStart(6)} units  ${signature}`);
}
async function refused(name, code, instruction) {
  if (number + 1 < from) return;
  await assert.rejects(send(instruction), { message: `#${code}` });
  console.log(`    ${name.padEnd(34)} refused`);
}

const data = async (at) => {
  const { value } = await ask(rpc.getAccountInfo(at, { encoding: "base64", commitment: "confirmed" }));
  return value && new Uint8Array(Buffer.from(value.data[0], "base64"));
};
const config = async () => readConfig(await data(client.config));
const member = async (who) => readMember(await data(await client.member(who.address)));
const project = async (id) => readRecipient(await data(await client.project(id)));
const tokens = async (owner, mint) => (await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM }))[0];
const open = async (owner, mint) =>
  getCreateAssociatedTokenIdempotentInstruction({ payer: operator, ata: await tokens(owner, mint), owner, mint });
const balance = async (owner, mint) => {
  const account = await data(await tokens(owner, mint));
  return account ? Number(getTokenDecoder().decode(account).amount) : 0;
};
const newMint = async (mint, decimals) => [
  getCreateAccountInstruction({
    payer: operator, newAccount: mint, space: 82, programAddress: TOKEN_PROGRAM,
    lamports: await ask(rpc.getMinimumBalanceForRentExemption(82n)),
  }),
  getInitializeMint2Instruction({ mint: mint.address, decimals, mintAuthority: operator.address }),
];
const [sumMint, potMint] = await Promise.all([wallet("sum"), wallet("pot")]);
const [sum, coin] = [sumMint.address, potMint.address];
const pot = await tokens(client.config, coin);
const collect = async (id) => {
  const { owner } = await project(id);
  return client.collect(id, sum, await tokens(owner, sum), pot, await tokens(owner, coin));
};
const LIST = [[1, 96], [2, 48]];
const NATION = 2;

if (process.argv[2] === "collect") {
  console.log("projects before", await project(1), await project(2));
  await step("claim again", client.claim(ana, sum, await tokens(ana.address, sum)));
  // An area passes on whole multiples of 144. The nation earns 138 a day, so it takes two days
  await step("route from the nation", client.route(NATION, LIST)).catch((error) => {
    assert.equal(error.message, "#31");
    console.log("    nothing to route yet");
  });
  for (const id of [1, 2]) await step(`collect project ${id}`, collect(id));
  console.log("∑ collected so far", await Promise.all(owners.map((owner) => balance(owner.address, sum))));
  process.exit();
}

// Setup
await step("create ∑ and a test pot token", ...(await newMint(sumMint, 0)), ...(await newMint(potMint, 6)), open(client.config, coin));
await step("start", client.start(self, operator, sum, true, pot));
await step("add four founding members", client.seed(operator, members.slice(0, 4).map((who) => who.address)));
await step("open member wallets", ...members.map((who) => open(who.address, sum)));
await step("open other wallets", ...owners.flatMap((who) => [open(who.address, sum), open(who.address, coin)]),
  open(operator.address, coin), open(client.garden, coin), open(eve.address, coin));
await step("choose garden stewards", client.setStewards(operator, 2, [ana.address, ben.address]),
  getTransferSolInstruction({ source: operator, destination: ana.address, amount: 10_000_000n }));

// Members
await step("ask to join", client.join(operator, eve, true));
await refused("claim before being verified", 12, client.claim(eve, sum, await tokens(eve.address, sum)));
for (const who of members.slice(0, 3)) await step("vouch", client.vouch(who, eve.address));
for (const who of members) await step("claim", client.claim(who, sum, await tokens(who.address, sum)));
await refused("claim twice in a day", 17, client.claim(ana, sum, await tokens(ana.address, sum)));

// Support
for (const [i, owner] of owners.entries()) await step("add a project", client.addProject(operator, owner, i + 1, "Test garden", "ipfs://test"));
await refused("support with too much weight", 23, client.supportProjects(ana, await member(ana), [[1, 144], [2, 1]]));
await step("support two projects", client.supportProjects(ana, await member(ana), [[1, 100], [2, 44]]));
await step("support one project", client.supportProjects(ben, await member(ben), [[1, 144]]));
await step("propose a nation", client.proposeArea(operator, ana, NATION, 4, 1, eve.address, "Test nation"));
for (const who of members.slice(1, 4)) await step("found the nation", client.foundArea(who, NATION));
await step("social support for the nation", client.supportCommunity(ana, await member(ana), [0, 0, 0, 0, NATION, 0]));
await step("publish the world's list", client.setList(operator, 1, LIST));
await step("publish the nation's list", client.setList(eve, NATION, LIST));

// The pot
const purse = await tokens(operator.address, coin);
await step("create test pot tokens", getMintToInstruction({ mint: coin, token: purse, mintAuthority: operator, amount: 10_000_000_000n }));
await step("fund projects with 2,880", client.fund(operator, purse, pot, PROJECTS, 2_880_000_000));
await step("fund the community with 2,880", client.fund(operator, purse, pot, NODES, 2_880_000_000));
await step("route from the nation", client.route(NATION, LIST));
for (const id of [1, 2]) await step(`collect project ${id}`, collect(id));
await refused("collect twice", 31, await collect(1));
const paid = await Promise.all(owners.map((owner) => balance(owner.address, coin)));
// Direct support is 244 and 44 of 288. The nation has 138 of 144, and passes on two thirds and one third
for (const [i, expected] of [4_280_000_000, 1_360_000_000].entries())
  assert(paid[i] <= expected && expected - paid[i] < 1000, `Wrong amount: ${paid}`);
console.log("pot paid", paid);

// The Garden Fund
const fund = await tokens(client.garden, coin);
await step("give the garden 100", getTransferInstruction({ source: purse, destination: fund, authority: operator, amount: 100_000_000 }));
const id = (await config()).grants + 1;
await step("propose a grant", client.proposeGrant(ana, id, eve.address, coin, 50_000_000, "Trees"));
await step("approve and pay the grant", client.approveGrant(ben, id, fund, await tokens(eve.address, coin), ana.address));
assert.equal(await balance(eve.address, coin), 50_000_000);
