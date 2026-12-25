// Copies the compiled contracts into the site. Run after `forge build` and `build.sh`.
// With --check it only compares, so CI can prove the site deploys exactly the source in this repo
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root))
const evm = JSON.parse(read('evm/out/Splitter.sol/Splitter.json'))
const files = {
  'evm.json': JSON.stringify({ abi: evm.abi, bytecode: evm.bytecode.object }) + '\n',
  'antelope.json': JSON.stringify({
    abi: JSON.parse(read('antelope/build/splitter.abi')),
    wasm: read('antelope/build/splitter.wasm').toString('base64'),
  }) + '\n',
}
let same = true
for (const [name, text] of Object.entries(files)) {
  const at = new URL(`site/src/contracts/${name}`, root)
  if (!process.argv.includes('--check')) writeFileSync(at, text)
  else if (readFileSync(at, 'utf8') !== text) {
    same = false
    console.error(`${name} differs from the compiled contract. Run "npm run contracts" and commit the result`)
  }
}
if (!same) process.exit(1)
console.log(process.argv.includes('--check') ? 'The site has the compiled contracts' : 'Copied')
