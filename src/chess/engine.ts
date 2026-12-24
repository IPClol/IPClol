import { load } from './tactics'
import type { Eval, Line } from './types'

export interface Transport { post(cmd: string): void; close(): void; onLine: (line: string) => void; onError: (e: Error) => void }
const START_TIMEOUT = 30000
export interface SearchOptions { depth: number; multipv: number; movetime?: number }

/** Parses one UCI "info" line into a White-relative score. Bounds are skipped: they aren't exact. */
export function parseInfo(line: string, whiteToMove: boolean): { depth: number; multipv: number; line: Line } | null {
  if (!line.startsWith('info ') || / (lower|upper)bound/.test(line)) return null
  const depth = line.match(/ depth (\d+)/), score = line.match(/ score (cp|mate) (-?\d+)/), pv = line.match(/ pv (.+)$/)
  if (!depth || !score || !pv) return null
  const v = Number(score[2]) * (whiteToMove ? 1 : -1)
  return {
    depth: +depth[1], multipv: Number(line.match(/ multipv (\d+)/)?.[1] ?? 1),
    line: { ...(score[1] === 'cp' ? { cp: v || 0 } : { mate: v }), pv: pv[1].trim().split(/\s+/) },
  }
}

/** Positions the engine shouldn't be asked about. */
export function terminalEval(fen: string): Eval | null {
  const c = load(fen)
  if (c.isCheckmate()) return { depth: 0, terminal: 'checkmate', lines: [{ cp: c.turn() === 'w' ? -10000 : 10000, pv: [] }] }
  if (c.isStalemate() || c.isInsufficientMaterial() || c.isDrawByFiftyMoves()) return { depth: 0, terminal: 'draw', lines: [{ cp: 0, pv: [] }] }
  return null
}

const aborted = () => new DOMException('Analysis cancelled', 'AbortError')

/** One Stockfish process. Searches are queued one at a time. */
export class Engine {
  private t?: Transport
  private ready?: Promise<void>
  private handler: (line: string) => void = () => {}
  private fail: (e: Error) => void = () => {}
  private queue: Promise<unknown> = Promise.resolve()

  private watchdog?: ReturnType<typeof setTimeout>
  private closed = false

  constructor(private spawn: () => Transport | Promise<Transport>, private hash = 32) {}

  private start() {
    return (this.ready ??= this.boot().catch(e => { this.ready = undefined; throw e }))
  }
  private async boot() {
    const t = await this.spawn()
    if (this.closed) { t.close(); throw aborted() }
    this.t = t
    return new Promise<void>((resolve, reject) => {
      t.onLine = l => this.handler(l)
      t.onError = e => { this.kill(); reject(e); this.fail(e) }
      this.handler = l => {
        if (l === 'uciok') { t.post(`setoption name Hash value ${this.hash}`); t.post('isready') }
        if (l === 'readyok') { clearTimeout(this.watchdog); resolve() }
      }
      this.watch(START_TIMEOUT, 'Stockfish did not start. Close other heavy tabs or use fewer cores in Settings, then try again.')
      t.post('uci')
    })
  }
  /** Workers can die without an error event, so silence for too long counts as a failure. */
  private watch(ms: number, message: string) {
    clearTimeout(this.watchdog)
    this.watchdog = setTimeout(() => this.t?.onError(new Error(message)), ms)
  }
  private kill() { clearTimeout(this.watchdog); this.t?.close(); this.t = undefined; this.ready = undefined; this.handler = () => {} }

  analyse(fen: string, o: SearchOptions, signal?: AbortSignal, onInfo?: (e: Eval) => void): Promise<Eval> {
    const run = this.queue.then(() => this.search(fen, o, signal, onInfo))
    this.queue = run.catch(() => {})
    return run
  }

  private async search(fen: string, o: SearchOptions, signal?: AbortSignal, onInfo?: (e: Eval) => void): Promise<Eval> {
    if (signal?.aborted) throw aborted()
    const end = terminalEval(fen)
    if (end) return end
    await this.start()
    if (signal?.aborted) throw aborted()
    return new Promise<Eval>((resolve, reject) => {
      const lines: Line[] = [], white = fen.split(' ')[1] === 'w'
      let depth = 0
      const done = () => { clearTimeout(this.watchdog); signal?.removeEventListener('abort', onAbort) }
      const onAbort = () => this.t?.post('stop') // answered with "bestmove" within milliseconds
      this.fail = e => { done(); reject(e) }
      signal?.addEventListener('abort', onAbort)
      this.handler = l => {
        const i = parseInfo(l, white)
        if (i) {
          lines[i.multipv - 1] = i.line
          if (i.multipv === 1) depth = i.depth
          onInfo?.({ depth, lines: lines.filter(Boolean) })
        } else if (l.startsWith('bestmove')) {
          done()
          if (signal?.aborted) reject(aborted())
          else if (lines.length) resolve({ depth, lines: lines.filter(Boolean) })
          else reject(new Error('The engine returned no evaluation for this position.'))
        }
      }
      if (o.movetime) this.watch(o.movetime + START_TIMEOUT, 'Stockfish stopped responding. Try again, or use fewer cores in Settings.')
      this.t!.post(`setoption name MultiPV value ${o.multipv}`)
      this.t!.post(`position fen ${fen}`)
      this.t!.post(`go depth ${o.depth}${o.movetime ? ` movetime ${o.movetime}` : ''}`)
    })
  }
  close() { this.closed = true; this.kill(); this.fail(aborted()) }
}

export type Flavour = 'lite' | 'full'
export const engineFile = (f: Flavour) => `${import.meta.env.BASE_URL}engine/stockfish-19-${f === 'full' ? '' : 'lite-'}single.js`
const binaries = new Map<Flavour, Promise<string>>()
/**
 * Downloads the engine once and shares it between all workers. A worker that fails to fetch its
 * own WASM does so silently, so the download happens here, where errors can be shown.
 */
async function engineBinary(flavour: Flavour) {
  if (!binaries.has(flavour)) binaries.set(flavour, fetch(engineFile(flavour).replace(/js$/, 'wasm')).then(async r => {
    if (!r.ok || /html/.test(r.headers.get('content-type') ?? '')) throw new Error()
    return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'application/wasm' }))
  }))
  return binaries.get(flavour)!.catch(() => {
    binaries.delete(flavour)
    throw new Error('Stockfish could not be downloaded. Check the connection and try again.')
  })
}
export function browserTransport(flavour: Flavour) {
  return async () => {
    const wasm = await engineBinary(flavour)
    const w = new Worker(`${engineFile(flavour)}#${encodeURIComponent(wasm)}`)
    const t: Transport = { post: c => w.postMessage(c), close: () => w.terminate(), onLine: () => {}, onError: () => {} }
    w.onmessage = e => String(e.data).split('\n').forEach(l => t.onLine(l))
    w.onerror = e => t.onError(new Error(`Stockfish could not start${e.message ? `: ${e.message}` : ''}. Reload the page and try again.`))
    return t
  }
}
/** The full-strength network is an opt-in download (`npm run engine:full`). */
export async function fullEngineAvailable() {
  try {
    const r = await fetch(engineFile('full'), { method: 'HEAD' })
    return r.ok && /javascript/.test(r.headers.get('content-type') ?? '')
  } catch { return false }
}
