import { spawn } from 'node:child_process'
import { Engine, type Transport } from '../src/chess/engine'
/** The exact WASM build the app ships, driven over stdio. */
export const nodeEngine = () => new Engine((): Transport => {
  const p = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'])
  const t: Transport = { post: c => p.stdin.write(c + '\n'), close: () => p.kill(), onLine: () => {}, onError: () => {} }
  let buf = ''
  p.stdout.on('data', d => { buf += d; const l = buf.split('\n'); buf = l.pop()!; l.forEach(x => t.onLine(x.trim())) })
  return t
})
