// Sends signed actions to a real chain
import { readFileSync } from 'node:fs'
import { ABI, APIClient, Action, PrivateKey, SignedTransaction, Transaction } from '@wharfkit/antelope'

const URL = process.env.API ?? 'https://testnet.telos.net'
const KEY = process.env.KEY_FILE ?? `${process.env.HOME}/testnet/telos.json`

const secret = JSON.parse(readFileSync(KEY, 'utf8'))
export const key = PrivateKey.from(secret.key)
export const client = new APIClient({ url: URL })
const abis = {}
export const setAbi = (contract, abi) => (abis[contract] = ABI.from(abi))
const abiOf = async (contract) => (abis[contract] ??= ABI.from((await client.v1.chain.get_abi(contract)).abi))

/** Sends [contract, action, data, signers] in one transaction. Contract errors are thrown as text */
export async function send(...actions) {
  const { chain_id, ...info } = await client.v1.chain.get_info()
  const header = info.getTransactionHeader ? info.getTransactionHeader(60) : (await client.v1.chain.get_info()).getTransactionHeader(60)
  const transaction = Transaction.from({
    ...header,
    actions: await Promise.all(actions.map(async ([account, name, data, ...signers]) => Action.from({
      account, name, data, authorization: signers.map((actor) => ({ actor, permission: 'active' })),
    }, await abiOf(account)))),
  })
  const signature = key.signDigest(transaction.signingDigest(chain_id))
  try {
    const { transaction_id: id, processed } = await client.v1.chain.send_transaction(SignedTransaction.from({ ...transaction, signatures: [signature] }))
    return { id, cpu: processed.receipt.cpu_usage_us, net: processed.receipt.net_usage_words * 8 }
  } catch (error) {
    throw new Error(error.error?.details?.[0]?.message ?? error.message)
  }
}

export const rows = async (code, table, scope = code, limit = 100) =>
  (await client.v1.chain.get_table_rows({ json: true, code, scope, table, limit })).rows
