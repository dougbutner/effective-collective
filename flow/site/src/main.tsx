import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/figtree'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { LoginProvider } from './lib/session.tsx'
import { Docs } from './pages/Docs.tsx'
import { Home } from './pages/Home.tsx'
import { Law } from './pages/Law.tsx'
import { Setup } from './pages/Setup.tsx'
import { Splits } from './pages/Splits.tsx'

const read = () => location.hash.replace(/^#\/?/, '').split('/')
const links = [['setup', 'Set up'], ['splits', 'Your splits'], ['law', 'Where it’s allowed'], ['docs', 'Docs']] as const
const titles: Record<string, string> = { setup: 'Set up a splitter', splits: 'Your splits', law: 'Where you can use it' }

function App() {
  const [[page = '', part = '', item = ''], setRoute] = useState(read)
  useEffect(() => {
    const change = () => { setRoute(read()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => { if (page !== 'docs') document.title = titles[page] ? `${titles[page]} · Flow funding` : 'Flow funding' }, [page])
  return (
    <LoginProvider>
      <header class="top">
        <a class="brand" href="#/"><img src="./icon.svg" width="26" height="26" alt="" />Flow funding</a>
        <nav aria-label="Main">{links.map(([id, name]) => <a key={id} href={`#/${id}`} aria-current={page === id ? 'page' : undefined}>{name}</a>)}</nav>
      </header>
      <main>
        {page === 'setup' ? <Setup /> : page === 'splits' ? <Splits network={part} address={item} /> : page === 'law' ? <Law /> : page === 'docs' ? <Docs page={part} /> : <Home />}
      </main>
      <footer class="bottom">
        <p>Part of <a href="https://github.com/dougbutner/effective-collective">Effective Collective</a>. This site has no server and never holds your money or keys. What you type stays in this browser until you sign it in your wallet.</p>
      </footer>
    </LoginProvider>
  )
}

const root = document.getElementById('app')!
root.textContent = ''
render(<App />, root)
