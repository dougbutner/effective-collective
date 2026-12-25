import { marked } from 'marked'
import { useEffect, useMemo } from 'preact/hooks'

const files = import.meta.glob('../../../docs/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const pages = new Map(Object.entries(files).map(([path, text]) => [path.split('/').pop()!.replace('.md', ''), text]))
export const docOrder = ['start', 'how-it-works', 'automatic', 'networks', 'fees', 'compliance', 'safety', 'problems', 'contracts']
const title = (text: string) => /^# (.+)$/m.exec(text)?.[1] ?? ''
const slug = (text: string) => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const renderer = new marked.Renderer()
renderer.heading = function ({ tokens, depth }) {
  const text = this.parser.parseInline(tokens)
  return `<h${depth} id="${slug(text)}">${text}</h${depth}>`
}
renderer.link = function ({ href, tokens }) {
  const text = this.parser.parseInline(tokens)
  const doc = /^([a-z-]+)\.md$/.exec(href)
  if (doc) return `<a href="#/docs/${doc[1]}">${text}</a>`
  if (href.startsWith('#')) return `<a href="${href}">${text}</a>`
  // Files next to the docs live in the repository
  const url = /^https?:/.test(href) ? href : `https://github.com/dougbutner/effective-collective/blob/master/flow/${href.replace(/^\.\.\//, '')}`
  return `<a href="${url}" target="_blank" rel="noreferrer">${text}</a>`
}
renderer.table = ((base) => function (this: typeof renderer, token) { return `<div class="scroll">${base.call(this, token)}</div>` })(renderer.table)

export function Docs({ page }: { page: string }) {
  const current = pages.has(page) ? page : 'start'
  const html = useMemo(() => marked.parse(pages.get(current)!, { renderer, async: false }), [current])
  const next = docOrder[docOrder.indexOf(current) + 1]
  useEffect(() => { document.title = `${title(pages.get(current)!)} · Flow funding` }, [current])
  return (
    <div class="docs">
      <nav aria-label="Docs"><ul>{docOrder.map((id) => <li key={id}><a href={`#/docs/${id}`} aria-current={id === current ? 'page' : undefined}>{title(pages.get(id)!)}</a></li>)}</ul></nav>
      <div>
        {/* These files are part of this repository, not something a visitor can write */}
        <article dangerouslySetInnerHTML={{ __html: html }} />
        {next && <p class="next">Next: <a href={`#/docs/${next}`}>{title(pages.get(next)!)}</a></p>}
      </div>
    </div>
  )
}
