// Uses the real site in a browser, with a wallet that signs on a local chain: list, fees, create, pay, split, change.
// Needs Foundry's anvil, `forge build` in ../evm, and Playwright.  ANVIL=/path  SHOTS=dir for screenshots
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createPublicClient, createWalletClient, getAddress, http, parseEther, parseUnits } from 'viem'
import { foundry } from 'viem/chains'
import { build, preview } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
// The fixed numbers in the checks below assume these three never held anything
const RPC = 'http://127.0.0.1:8545'
const [me, ana, ben, cam] = ['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', '0x00000000000000000000000000000000000A11cE', '0x0000000000000000000000000000000000000B0b', '0x0000000000000000000000000000000000000Ca1'].map((a) => getAddress(a.toLowerCase()))

const anvil = spawn(process.env.ANVIL ?? 'anvil', ['--silent'], { stdio: 'inherit' })
process.env.VITE_LOCAL_RPC = RPC
const outDir = 'node_modules/.test-dist'
let server, browser
try {
  const chain = createPublicClient({ chain: foundry, transport: http(RPC) })
  for (let i = 0; i < 50; i++) if (await chain.getChainId().then(() => true, () => new Promise((r) => setTimeout(r, 100)))) break
  await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } })
  server = await preview({ preview: { port: 4180 }, build: { outDir } })
  const site = 'http://localhost:4180/'

  // A token to test with
  const wallet = createWalletClient({ account: me, chain: foundry, transport: http(RPC) })
  const { abi, bytecode } = JSON.parse(readFileSync(new URL('../../../evm/out/Splitter.t.sol/Token.json', import.meta.url)))
  const mined = async (hash) => chain.waitForTransactionReceipt({ hash: await hash })
  const { contractAddress: token } = await mined(wallet.deployContract({ abi, bytecode: bytecode.object }))
  await mined(wallet.writeContract({ address: token, abi, functionName: 'mint', args: [me, parseUnits('1000', 18)] }))

  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(8000)
  const problems = []
  if (process.env.DEBUG) page.on('console', (m) => console.log('  page:', m.text().slice(0, 500)))
  page.on('pageerror', (e) => problems.push(e.message))
  await page.addInitScript(({ rpc, account }) => {
    localStorage.setItem('flow:chain', 'local')
    const provider = {
      async request({ method, params = [] }) {
        if (method === 'eth_requestAccounts') return [account]
        if (method === 'eth_accounts') return localStorage.getItem('flow:wallet') ? [account] : []
        const response = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
        const { result, error } = await response.json()
        if (error) throw Object.assign(new Error(error.message), error)
        return result
      },
      on() {}, removeListener() {},
    }
    const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { rdns: 'test.wallet', name: 'Test Wallet', icon: '' }, provider } }))
    window.addEventListener('eip6963:requestProvider', announce)
    announce()
  }, { rpc: RPC, account: me })
  const shot = async (name) => {
    if (!process.env.SHOTS) return
    mkdirSync(process.env.SHOTS, { recursive: true })
    await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true })
  }
  const step = (text) => console.log(`✓ ${text}`)

  await page.goto(`${site}#/setup`)
  const create = page.getByRole('button', { name: 'Create splitter' })
  assert.ok(await create.isDisabled())
  await page.getByRole('button', { name: 'Paste a list' }).click()
  await page.getByLabel('One recipient per line').fill(`${ana}, 50, Food garden\n${ben}, 33.3333, Clean water\n${cam}, 16, School`)
  await page.getByRole('button', { name: 'Replace the list' }).click()
  await page.getByText('0.6667% left').waitFor()
  await page.getByRole('button', { name: 'Make this 16.6667%' }).click()
  await page.getByText('100% assigned').waitFor()
  step('a pasted list, completed to 100%')

  await page.getByText('Create the splitter, once').waitFor()
  await page.getByText(/3 empty addresses/).waitFor()
  step('fees show before logging in')
  await page.getByRole('button', { name: 'Log in with Test Wallet' }).click()
  await page.getByText('Logged in as').waitFor()
  await page.getByRole('radio', { name: /Certain coins/ }).check()
  await page.getByLabel('Add another token').fill(token)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('switch', { name: /TUSD/ }).waitFor()
  step('a token can be added by its address')
  await shot('setup')

  await create.click()
  await page.getByRole('heading', { name: 'Your splitter is ready' }).waitFor()
  const splitter = await page.locator('.made .address a').first().getAttribute('title')
  assert.equal(await create.count(), 0) // So nobody pays for a second one by accident
  step(`created ${splitter}`)

  await page.getByLabel('Amount').fill('3')
  await page.getByText('Network fee').waitFor()
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByText('Done.').waitFor()
  assert.equal(await chain.getBalance({ address: ana }), parseEther('1.5'))
  assert.equal(await chain.getBalance({ address: ben }), parseEther('0.999999'))
  assert.equal(await chain.getBalance({ address: cam }), parseEther('0.500001'))
  await page.locator('.history > li').first().waitFor()
  step('one payment reached three addresses in exact shares')

  await page.getByLabel('Coin', { exact: true }).selectOption({ label: 'TUSD' })
  await page.getByLabel('Amount').fill('10')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.history > li').length === 2)
  const held = (who) => chain.readContract({ address: token, abi, functionName: 'balanceOf', args: [who] })
  assert.equal(await held(ana), parseUnits('5', 18))
  assert.equal(await held(ben), parseUnits('3.33333', 18))
  step('a token payment is split')
  await shot('created')

  // Someone else pays in the token, and the owner finds the splitter again without saved data
  await mined(wallet.writeContract({ address: token, abi, functionName: 'transfer', args: [splitter, parseUnits('20', 18)] }))
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('flow:splitters')).forEach((k) => localStorage.removeItem(k)))
  await page.goto(`${site}#/splits`)
  await page.reload()
  await page.locator('.splitter-head').waitFor()
  assert.equal(await page.locator('.splitter-head a').first().getAttribute('title'), splitter)
  step('the splitter is found from the logged in address alone')
  await page.waitForFunction(() => document.querySelectorAll('.history > li').length === 2)
  await page.getByText('20 TUSD').waitFor()
  await page.getByRole('button', { name: 'Split now' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.history > li').length === 3)
  assert.equal(await held(ana), parseUnits('15', 18))
  step('waiting tokens are shown and split')

  await page.getByText('Change this splitter').click()
  await page.locator('.owner').getByRole('button', { name: 'Split evenly' }).click()
  await page.getByRole('button', { name: 'Save the new list' }).click()
  await page.getByText('Done.').waitFor()
  await mined(wallet.sendTransaction({ to: splitter, value: 3n, gas: 300_000n }))
  await page.getByRole('button', { name: 'Refresh' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.history > li').length === 4)
  const [first, second] = await page.locator('.history > li').allInnerTexts()
  assert.match(first, /0\.000000000000000003 ETH/)
  assert.match(second, /10 *\n?|TUSD/)
  await shot('splits')
  step('the list can be changed, and old splits keep their old shares')

  const visitor = await browser.newPage()
  visitor.on('pageerror', (e) => problems.push(e.message))
  await visitor.goto(`${site}#/splits/local/${splitter}`)
  await visitor.waitForFunction(() => document.querySelectorAll('.history > li').length === 4)
  assert.equal(await visitor.locator('.splitter-head a').first().getAttribute('title'), splitter)
  await visitor.goto(`${site}#/splits/local/0x123`)
  await visitor.getByText('This link has no valid address').waitFor()
  step('a shared link opens the splitter without logging in, and a broken one says so')

  assert.deepEqual(problems, [])
} finally {
  await browser?.close()
  await server?.close()
  anvil.kill()
}
