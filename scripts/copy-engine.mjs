// Copies Stockfish out of node_modules into public/engine (git-ignored).
// `--full` additionally copies the ~95 MB full-network build.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
const src = new URL('../node_modules/stockfish/', import.meta.url)
const dst = new URL('../public/engine/', import.meta.url)
mkdirSync(dst, { recursive: true })
const names = ['stockfish-19-lite-single', ...(process.argv.includes('--full') ? ['stockfish-19-single'] : [])]
const files = [['Copying.txt', 'Copying.txt'], ...names.flatMap(n => ['js', 'wasm'].map(e => [`bin/${n}.${e}`, `${n}.${e}`]))]
for (const [from, to] of files) {
  const a = new URL(from, src), b = new URL(to, dst)
  if (!existsSync(b) || statSync(a).size !== statSync(b).size) copyFileSync(a, b)
}
console.log(`engine ready: ${names.join(', ')}`)
