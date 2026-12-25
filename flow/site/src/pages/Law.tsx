import { geoNaturalEarth1, geoPath } from 'd3-geo'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { feature, mesh } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import { type Country, type Status, byMapName, byName, checkedOn, countries, formatSourceDate, sources, statusText, strictest } from '../lib/law.ts'
import { Notice } from '../parts/bits.tsx'

const WIDTH = 960
const HEIGHT = 500
type World = Topology<{ countries: GeometryCollection<{ name: string }> }>
interface Shape { name: string; d: string; country?: Country; center: [number, number]; small: boolean }

function useWorld() {
  const [world, setWorld] = useState<{ shapes: Shape[]; borders: string }>()
  useEffect(() => {
    let current = true
    import('world-atlas/countries-50m.json').then(({ default: json }) => {
      if (!current) return
      const topology = json as unknown as World
      const land = feature(topology, topology.objects.countries)
      const shown = land.features.filter((f) => f.properties.name !== 'Antarctica')
      const path = geoPath(geoNaturalEarth1().fitExtent([[4, 4], [WIDTH - 4, HEIGHT - 4]], { type: 'FeatureCollection', features: shown }))
      setWorld({
        shapes: shown.map((f) => {
          const [[x0, y0], [x1, y1]] = path.bounds(f)
          return { name: f.properties.name, d: path(f) ?? '', country: byMapName.get(f.properties.name), center: path.centroid(f), small: Math.max(x1 - x0, y1 - y0) < 5 }
        }),
        borders: path(mesh(topology, topology.objects.countries, (a, b) => a !== b)) ?? '',
      })
    })
    return () => { current = false }
  }, [])
  return world
}

export function Law() {
  const world = useWorld()
  const [picked, setPicked] = useState<string[]>([])
  const [text, setText] = useState('')
  const [hover, setHover] = useState<{ name: string; x: number; y: number; status: Status }>()
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })
  const [filter, setFilter] = useState<Status>()
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const chosen = picked.map((n) => byName.get(n)!).filter(Boolean)
  const counts = useMemo(() => countries.reduce((all, c) => ({ ...all, [c.status]: (all[c.status] ?? 0) + 1 }), {} as Record<Status, number>), [])

  const toggle = (name: string) => setPicked((list) => (list.includes(name) ? list.filter((n) => n !== name) : [...list, name]))
  const clamp = (v: { x: number; y: number; k: number }) => ({ k: v.k, x: Math.min(0, Math.max(WIDTH * (1 - v.k), v.x)), y: Math.min(0, Math.max(HEIGHT * (1 - v.k), v.y)) })
  const zoom = (factor: number) => setView((v) => {
    const k = Math.min(12, Math.max(1, v.k * factor))
    return clamp({ k, x: WIDTH / 2 - ((WIDTH / 2 - v.x) * k) / v.k, y: HEIGHT / 2 - ((HEIGHT / 2 - v.y) * k) / v.k })
  })
  const over = (event: PointerEvent, country?: Country) => {
    if (!country || drag.current?.moved) { setHover(undefined); return }
    const rect = box.current!.getBoundingClientRect()
    setHover({ name: country.name, status: country.status, x: event.clientX - rect.left, y: event.clientY - rect.top })
  }
  const add = (event: Event) => {
    event.preventDefault()
    const query = text.trim().toLowerCase()
    const match = countries.find((c) => c.name.toLowerCase() === query) ?? countries.find((c) => query && c.name.toLowerCase().startsWith(query))
    if (match) { if (!picked.includes(match.name)) toggle(match.name); setText('') }
  }

  return (
    <div class="law">
      <header class="page-head">
        <h1>Where you can use it</h1>
        <p>Pick your nation and the nations of the people you pay. This shows how each one treats crypto payments, and where we got it from.</p>
      </header>

      <form class="law-search" onSubmit={add}>
        <div class="field">
          <label for="nation">Nation or territory</label>
          <input id="nation" list="nations" value={text} autocomplete="off" onInput={(e) => setText(e.currentTarget.value)} />
          <datalist id="nations">{countries.map((c) => <option key={c.name} value={c.name} />)}</datalist>
        </div>
        <button class="quiet" disabled={!text.trim()}>Add</button>
        {picked.length > 0 && <button type="button" class="link" onClick={() => setPicked([])}>Clear all</button>}
      </form>

      <div
        class="map" ref={box}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false } }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || view.k === 1) return
          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return
          const scale = WIDTH / box.current!.clientWidth
          setView((v) => clamp({ ...v, x: v.x + (e.clientX - d.x) * scale, y: v.y + (e.clientY - d.y) * scale }))
          drag.current = { x: e.clientX, y: e.clientY, moved: true }
        }}
        onPointerLeave={() => { drag.current = null; setHover(undefined) }}
      >
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} class={view.k > 1 ? 'zoomed' : ''} role="group" aria-label="World map of crypto rules. The search field and the table below hold the same information">
          <defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" class="hatch-ground" /><path d="M0 0V5" class="hatch-line" /></pattern></defs>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {world?.shapes.map((s) => (
              <path
                key={s.name} d={s.d} class={`nation ${s.country?.status ?? 'unknown'} ${filter && s.country?.status !== filter ? 'dim' : ''}`}
                onPointerMove={(e) => over(e, s.country)}
                onPointerUp={() => { if (s.country && !drag.current?.moved) toggle(s.country.name); drag.current = null }}
              />
            ))}
            {world && <path d={world.borders} class="borders" stroke-width={0.6 / view.k} />}
            {/* A larger target for nations too small to hit */}
            {world?.shapes.filter((s) => s.small && s.country).map((s) => (
              <circle
                key={s.name} cx={s.center[0]} cy={s.center[1]} r={3.2 / Math.sqrt(view.k)} stroke-width={0.8 / view.k}
                class={`nation dot ${s.country!.status} ${filter && s.country!.status !== filter ? 'dim' : ''}`}
                onPointerMove={(e) => over(e, s.country)}
                onPointerUp={() => { if (!drag.current?.moved) toggle(s.country!.name); drag.current = null }}
              />
            ))}
            {world?.shapes.filter((s) => s.country && picked.includes(s.country.name)).map((s) => <path key={s.name} d={s.d} class="picked" stroke-width={2 / view.k} />)}
          </g>
        </svg>
        {!world && <p class="busy map-wait">Drawing the map</p>}
        <div class="zoom"><button type="button" class="quiet" aria-label="Zoom in" onClick={() => zoom(1.7)}>+</button><button type="button" class="quiet" aria-label="Zoom out" disabled={view.k === 1} onClick={() => zoom(1 / 1.7)}>−</button></div>
        {hover && <div class="tip" style={{ left: `${Math.min(hover.x + 14, (box.current?.clientWidth ?? 400) - 170)}px`, top: `${hover.y + 14}px` }}><b>{hover.name}</b><span class={`status ${hover.status}`}><i>{statusText[hover.status].mark}</i>{statusText[hover.status].label}</span></div>}
      </div>
      <div class="legend" role="group" aria-label="Show only one kind">
        {(Object.keys(statusText) as Status[]).map((s) => (
          <button type="button" key={s} class={`status ${s}`} aria-pressed={filter === s} onClick={() => setFilter(filter === s ? undefined : s)}>
            <i>{statusText[s].mark}</i>{statusText[s].label} <small>{counts[s]}</small>
          </button>
        ))}
      </div>

      <Notice kind="warn">This is a guide, not legal advice, and laws change. Check with a local lawyer or regulator before you rely on it. Put together on {new Date(`${checkedOn}T12:00`).toLocaleDateString('en', { dateStyle: 'long' })}.</Notice>

      {chosen.length > 0 && <Verdict chosen={chosen} onRemove={toggle} />}

      <section class="rules">
        <h2>What decides whether you need a licence</h2>
        <p>Most laws care less about the contract than about whose money it is, and who controls it.</p>
        <table>
          <thead><tr><th>How you use it</th><th>What usually applies</th></tr></thead>
          <tbody>
            <tr><td>Your own income goes to people you pay or support</td><td>Tax and record keeping. Paying staff also brings payroll rules.</td></tr>
            <tr><td>Partners divide shared income, by a contract between you</td><td>Tax for each partner. Write the shares down in an agreement.</td></tr>
            <tr><td>You collect donations for others</td><td>Fundraising and charity rules, often with registration.</td></tr>
            <tr><td>Recipients paid to be on the list, and expect a return</td><td>This can be an investment product. Get advice first.</td></tr>
            <tr><td>You run splitters that move other people’s money</td><td>Often money transmission or a crypto service, which needs a licence almost everywhere it is allowed.</td></tr>
          </tbody>
        </table>
        <p><a href="#/docs/compliance">Read the compliance guide</a></p>
      </section>

      <details class="all-nations">
        <summary>All {countries.length} nations and territories as a table</summary>
        <div class="scroll"><table>
          <thead><tr><th>Name</th><th>Status</th><th>Latest source</th></tr></thead>
          <tbody>{countries.filter((c) => !filter || c.status === filter).map((c) => {
            const newest = c.evidence[0] && sources[c.evidence[0].source]
            return <tr key={c.name}><td><button type="button" class="link" onClick={() => { if (!picked.includes(c.name)) toggle(c.name); box.current?.scrollIntoView({ behavior: 'smooth' }) }}>{c.name}</button></td><td><span class={`status ${c.status}`}><i>{statusText[c.status].mark}</i>{statusText[c.status].label}</span></td><td>{newest ? `${newest.title}, ${formatSourceDate(newest.date)}` : '—'}</td></tr>
          })}</tbody>
        </table></div>
      </details>
    </div>
  )
}

function Verdict({ chosen, onRemove }: { chosen: Country[]; onRemove: (name: string) => void }) {
  const status = strictest(chosen)
  const embargo = chosen.some((c) => c.sanctions === 'embargo')
  return (
    <section class="verdict" aria-live="polite">
      {chosen.length > 1 && (
        <p class="together"><span class={`status ${status}`}><i>{statusText[status].mark}</i>{statusText[status].label}</span> is the most careful answer for these {chosen.length} together.{embargo ? ' A U.S. embargo also applies to at least one.' : ''}</p>
      )}
      <div class="cards">
        {chosen.map((c) => (
          <article key={c.name}>
            <div class="section-head"><h3>{c.name}</h3><button type="button" class="link" aria-label={`Remove ${c.name}`} onClick={() => onRemove(c.name)}>Remove</button></div>
            <span class={`status ${c.status}`}><i>{statusText[c.status].mark}</i>{statusText[c.status].label}</span>
            <p>{statusText[c.status].meaning}</p>
            {c.follows && <p>Shown with the rules of {c.follows}. Local rules can add to them.</p>}
            {c.sanctions === 'embargo' && <p><b>Broad U.S. sanctions.</b> People and companies under U.S. law generally can’t send money here without permission.</p>}
            {c.sanctions === 'lists' && <p><b>Sanctions lists.</b> The U.S. sanctions certain people or groups here. Check your recipients in the <a href="https://sanctionssearch.ofac.treas.gov/" target="_blank" rel="noreferrer">OFAC search</a>.</p>}
            {c.note && <p>{c.note}</p>}
            {c.taxed && <p>Tax law applied to crypto here in the 2021 survey, so expect to report what you receive and send.</p>}
            {c.evidence.length > 0 && (
              <ul class="evidence">
                {c.evidence.map((e) => <li key={e.source}>{e.says} <a href={sources[e.source]!.url} target="_blank" rel="noreferrer">{sources[e.source]!.title}, {formatSourceDate(sources[e.source]!.date)}</a></li>)}
              </ul>
            )}
            {c.evidence[0]?.source === 'loc' && c.evidence.length === 1 && <p class="hint">Our only record is from 2021, so check for newer rules.</p>}
          </article>
        ))}
      </div>
    </section>
  )
}
