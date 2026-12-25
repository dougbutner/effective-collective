import data from '../data/countries.json'

export type Status = 'allowed' | 'restricted' | 'banned' | 'unknown'
export interface Country {
  name: string
  map?: string | null  // Name on the map, when it differs. Null: too small to be on it
  status: Status
  follows?: string
  sanctions?: 'embargo' | 'lists'
  taxed?: boolean
  note?: string
  evidence: { source: string; says: string }[]
}

type Raw = Omit<Country, 'status'> & { status?: Status }
const raw = data.countries as Raw[]
export const countries: Country[] = raw.map((c) => {
  const parent = c.follows ? raw.find((p) => p.name === c.follows) : undefined
  const own = c.status ?? parent?.status ?? 'unknown'
  // Under a broad embargo "allowed" would mislead, whatever the local law says
  const status = c.sanctions === 'embargo' && own !== 'banned' ? 'restricted' : own
  return { ...c, status, evidence: parent ? parent.evidence : c.evidence }
})
export const byName = new Map(countries.map((c) => [c.name, c]))
export const byMapName = new Map(countries.filter((c) => c.map !== null).map((c) => [c.map ?? c.name, c]))
export const sources = data.sources as Record<string, { title: string; date: string; url: string }>
export const checkedOn = data.checked

export const statusText: Record<Status, { mark: string; label: string; meaning: string }> = {
  allowed: { mark: '✓', label: 'Allowed', meaning: 'Crypto payments aren’t banned. Splitting your own income between people you owe or choose to support is normally fine. Running it as a service for others usually needs a licence.' },
  restricted: { mark: '!', label: 'Restricted', meaning: 'Some uses are banned, most often paying for goods, or banks dealing with crypto. Get local advice before you use a splitter here.' },
  banned: { mark: '✕', label: 'Banned', meaning: 'Dealing in crypto is generally prohibited. Don’t use a splitter here, and don’t list recipients here.' },
  unknown: { mark: '?', label: 'No record', meaning: 'None of our sources covers this place. That doesn’t mean it’s allowed. Ask a local adviser.' },
}
const order: Status[] = ['allowed', 'unknown', 'restricted', 'banned']
/** The most careful answer for everyone involved */
export const strictest = (list: Country[]): Status => list.reduce<Status>((s, c) => (order.indexOf(c.status) > order.indexOf(s) ? c.status : s), 'allowed')
export const formatSourceDate = (date: string) => {
  const [year, month] = date.split('-')
  return month ? new Date(Number(year), Number(month) - 1).toLocaleDateString('en', { month: 'long', year: 'numeric' }) : year
}
