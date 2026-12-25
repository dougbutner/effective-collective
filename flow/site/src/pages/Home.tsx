import { useState } from 'preact/hooks'
import { newRow } from '../lib/draft.ts'
import { formatAmount } from '../lib/format.ts'
import { remember } from '../lib/session.tsx'
import { WHOLE, divide, formatPercent } from '../lib/shares.ts'
import { Stream } from '../parts/Stream.tsx'

const start = [{ name: 'Food garden', share: 500_000 }, { name: 'Clean water', share: 300_000 }, { name: 'School', share: 200_000 }]

export function Home() {
  const [people, setPeople] = useState(start)
  const [amount, setAmount] = useState(1200)
  // Moving one share takes from, or gives to, the others in proportion
  const move = (index: number, share: number) => {
    const others = people.reduce((sum, p, i) => (i === index ? sum : sum + p.share), 0)
    const next = people.map((p, i) => ({ ...p, share: i === index ? share : Math.max(10_000, Math.round((p.share / others) * (WHOLE - share) / 10_000) * 10_000) }))
    const drift = WHOLE - next.reduce((sum, p) => sum + p.share, 0)
    const absorb = next.reduce((best, p, i) => (i !== index && (best < 0 || p.share > next[best]!.share) ? i : best), -1)
    next[absorb]!.share += drift
    setPeople(next)
  }
  const parts = divide(BigInt(amount) * 100n, people.map((p) => p.share))
  const use = () => {
    const rows = people.map((p) => newRow({ label: p.name, percent: formatPercent(p.share) }))
    for (const kind of ['evm', 'antelope']) if (!remember.get(`rows:${kind}`)) remember.set(`rows:${kind}`, JSON.stringify(rows))
  }

  return (
    <div class="home">
      <section class="hero">
        <div class="hero-text">
          <h1>Fund many places with one payment</h1>
          <p>Flow funding gives you one address to be paid at. Each payment is divided and sent on to the addresses you list, in exact percentages. A small contract does it, so nobody has to hold the money or remember to pay.</p>
          <p class="hero-actions"><a class="button big" href="#/setup" onClick={use}>Set up a splitter</a> <a href="#/docs/how-it-works">How it works</a></p>
        </div>
        <div class="try">
          <Stream from="Payment" amount={amount.toLocaleString('en')} branches={people.map((p, i) => ({ name: p.name, share: p.share, amount: formatAmount(parts[i]!, 2, 2) }))} />
          <div class="sliders">
            <label>Payment <input type="range" min={100} max={5000} step={50} value={amount} onInput={(e) => setAmount(Number(e.currentTarget.value))} /></label>
            {people.map((p, i) => (
              <label key={p.name}>{p.name} <input type="range" min={10_000} max={WHOLE - 20_000} step={10_000} value={p.share} onInput={(e) => move(i, Number(e.currentTarget.value))} /></label>
            ))}
          </div>
        </div>
      </section>

      <section class="how">
        <h2>From a list to a working address</h2>
        <ol>
          <li><h3>List the addresses</h3><p>Add up to 50 recipients and give each a share, to four decimals. The shares must reach exactly 100%.</p></li>
          <li><h3>See the fee, then create it</h3><p>Pick a network, log in with your wallet and choose which coins to divide. You see every fee before you confirm.</p></li>
          <li><h3>Share the address</h3><p>Send a test payment and watch the shares arrive. From then on, anyone can pay it.</p></li>
        </ol>
      </section>

      <section class="networks">
        <h2>What “automatic” means on each network</h2>
        <div class="two">
          <div><h3>Telos, Vaulta and WAX</h3><p>Every coin and token is divided inside the payment’s own transaction. There is no fee per payment. The contract goes on your account, and you pay once for its storage.</p></div>
          <div><h3>Base, Ethereum, Polygon and other EVM networks</h3><p>The network’s own coin is divided inside the payment. Tokens such as USDC wait until someone presses Split, because a token can’t start a contract when it arrives. You can <a href="#/docs/automatic">have a robot press it</a>.</p></div>
        </div>
      </section>

      <section class="limits">
        <h2>See one at work</h2>
        <p>These splitters run on public test networks. Look at who they pay and their recent splits, without logging in.</p>
        <ul>
          <li><a href="#/splits/telos-evm-testnet/0x925796383adE5FaA85004f313180E62fE636DE0e">On the Telos EVM testnet</a></li>
          <li><a href="#/splits/telos-testnet/flowsplit2dc">On the Telos testnet</a></li>
        </ul>
      </section>

      <section class="limits">
        <h2>Before you use real money</h2>
        <ul>
          <li>The contracts are tested but not audited. Start on a test network, then with small amounts.</li>
          <li>A payment that has been divided can’t be called back. Check every address twice.</li>
          <li>Rules differ by nation. <a href="#/law">See the map</a> for you and the people you pay.</li>
        </ul>
      </section>
    </div>
  )
}
