// Turns the support stored on an Antelope chain into one weight per project.

async function rows(rpc, code, table) {
  const all = []
  let lower_bound = ''
  for (;;) {
    const res = await fetch(`${rpc}/v1/chain/get_table_rows`, {
      method: 'POST',
      body: JSON.stringify({ json: true, code, scope: code, table, limit: 500, lower_bound }),
    })
    if (!res.ok) throw new Error(`${rpc} answered ${res.status} for ${code}/${table}`)
    const page = await res.json()
    all.push(...page.rows)
    if (!page.more) return all
    lower_bound = page.next_key
  }
}

export const readChain = async (rpc, { projects = 'effectiveprj', community = 'effectivecom' } = {}) => ({
  projects: await rows(rpc, projects, 'projects'),
  nodes: await rows(rpc, community, 'nodes'),
})

// Elective weight counts directly. Social weight follows each area's or leader's list.
// Everything is multiplied by 144, so the shares of a list stay whole numbers.
export function combine({ projects, nodes }) {
  const weights = new Map(projects.filter((p) => p.f.open).map((p) => [p.id, BigInt(p.f.weight) * 144n]))
  const unlisted = []
  for (const node of nodes) {
    if (!node.f.weight) continue
    if (!node.list.length) unlisted.push(node.id)
    for (const { id, weight } of node.list) {
      if (weights.has(id)) weights.set(id, weights.get(id) + BigInt(node.f.weight) * BigInt(weight))
    }
  }
  return {
    weights: [...weights].filter(([, w]) => w > 0n).map(([id, w]) => ({ id, weight: w.toString() })).sort((a, b) => a.id - b.id),
    unlisted,
  }
}
