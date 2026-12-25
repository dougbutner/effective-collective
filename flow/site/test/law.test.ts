import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const { countries, sources } = read('../src/data/countries.json')
const world = read('../node_modules/world-atlas/countries-50m.json')
const onMap = new Set<string>(world.objects.countries.geometries.map((g: { properties: { name: string } }) => g.properties.name))

test('every nation is well formed, and has a source unless it says it has none', () => {
  const names = new Set<string>()
  for (const c of countries) {
    assert.ok(!names.has(c.name), `${c.name} is listed twice`)
    names.add(c.name)
    if (c.map !== null) assert.ok(onMap.has(c.map ?? c.name), `${c.name} isn't on the map`)
    for (const e of c.evidence) assert.ok(sources[e.source], `${c.name} names an unknown source, ${e.source}`)
    if (c.follows) assert.ok(countries.some((p: { name: string }) => p.name === c.follows))
    else {
      assert.ok(['allowed', 'restricted', 'banned', 'unknown'].includes(c.status), c.name)
      if (c.status !== 'unknown') assert.ok(c.evidence.length, `${c.name} has no source`)
    }
  }
})

test('sources have a date and a link', () => {
  for (const [id, s] of Object.entries(sources) as [string, { date: string; url: string }][]) {
    assert.match(s.date, /^\d{4}(-\d{2})?$/, id)
    assert.match(s.url, /^https:\/\//, id)
  }
})
