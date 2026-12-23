import vert from '@vaulta/vert'
import { Asset, Name, TimePoint } from '@wharfkit/antelope'

export const { Blockchain, nameToBigInt, symbolCodeToBigInt } = vert
export const DAY = 86_400_000

export const TOKEN = 'effectivesum'
export const IDS = 'effectiveids'
export const PROJECTS = 'effectiveprj'
export const COMMUNITY = 'effectivecom'
export const GARDEN = 'effectivegdn'
export const FOUNDERS = ['ana', 'ben', 'cam', 'dee']

const scope = (n) => nameToBigInt(Name.from(n))

// A chain with all contracts deployed, four verified founders and the world
export async function setup({ mints = true } = {}) {
  const bc = new Blockchain()
  bc.setTime(TimePoint.fromMilliseconds(20_000 * DAY + 3_600_000))
  const flowBuild = mints ? 'build' : 'build-weights'
  const c = {
    token: bc.createContract(TOKEN, 'build/sumtoken'),
    ids: bc.createContract(IDS, 'build/verify'),
    projects: bc.createContract(PROJECTS, `${flowBuild}/projects`),
    community: bc.createContract(COMMUNITY, `${flowBuild}/community`),
    garden: bc.createContract(GARDEN, 'build/garden'),
    gems: bc.createContract('gems', 'build/sumtoken'), // A foreign token, for the pot
  }
  bc.createAccounts(...FOUNDERS, 'eve', 'fay', 'gus', 'chief', 'chief2', 'owner1', 'owner2', 'owner3')
  await new Promise((r) => setTimeout(r, 100)) // Contracts load asynchronously
  for (const contract of Object.values(c)) await contract.vm?.ready

  await c.token.actions.create([]).send()
  await c.ids.actions.seed([FOUNDERS]).send()
  await c.community.actions.addworld(['chief', 'Earth']).send()

  return {
    bc,
    ...c,
    days: (n) => bc.addTime(TimePoint.fromMilliseconds(n * DAY)),
    claim: (m) => c.token.actions.claim([m]).send(m),
    addProject: (owner) => c.projects.actions.addproject([owner, `Project of ${owner}`, 'ipfs://x']).send(owner),
    balance: (owner, contract = c.token) => {
      const row = contract.tables.accounts(scope(owner)).getTableRows()[0]
      return row ? Number(row.balance.split(' ')[0]) : 0
    },
    supply: () => Number(c.token.tables.stat(symbolCodeToBigInt(Asset.SymbolCode.from('SUM'))).getTableRows()[0].supply.split(' ')[0]),
    project: (id) => c.projects.tables.projects().getTableRows().find((p) => p.id === id),
    node: (id) => c.community.tables.nodes().getTableRows().find((n) => n.id === id),
  }
}

// [[project, weight], ...] to the contract's format
export const list = (...lines) => lines.map(([id, weight]) => ({ id, weight }))
