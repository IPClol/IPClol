import 'fake-indexeddb/auto'
import { afterAll, expect, test, vi } from 'vitest'
import { Gate, analyzeGame, cacheKey } from '../src/chess/analyze'
import { Engine, parseInfo, terminalEval, type Transport } from '../src/chess/engine'
import { gameFromPgn } from '../src/chess/importer'
import { loadBook } from '../src/chess/openings'
import { buildReview } from '../src/chess/review'
import { evalCache, games } from '../src/store'
import type { Eval } from '../src/chess/types'
import { nodeEngine } from './nodeEngine'

const e = nodeEngine(), e2 = nodeEngine()
afterAll(() => { e.close(); e2.close() })
const OPERA = '[White "Morphy"]\n[Black "Duke"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0'

test('UCI parsing is White-relative and skips bounds', () => {
  expect(parseInfo('info depth 12 seldepth 20 multipv 2 score cp 34 nodes 1 pv e7e5 g1f3', false)).toEqual({ depth: 12, multipv: 2, line: { cp: -34, pv: ['e7e5', 'g1f3'] } })
  expect(parseInfo('info depth 5 score mate -2 pv a1a2', true)?.line.mate).toBe(-2)
  expect(parseInfo('info depth 5 score cp 10 lowerbound pv a1a2', true)).toBeNull()
  expect(parseInfo('bestmove e2e4', true)).toBeNull()
})
test('finished positions never reach the engine', () => {
  expect(terminalEval('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toMatchObject({ terminal: 'checkmate', lines: [{ cp: -10000 }] })
  expect(terminalEval('7k/8/6Q1/8/8/8/8/K7 b - - 0 1')?.terminal).toBe('draw')
})
test('Stockfish finds mate, with alternatives', async () => {
  const r = await e.analyse('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { depth: 10, multipv: 3 })
  expect(r.lines[0]).toMatchObject({ mate: 1, pv: ['a1a8'] })
  expect(r.lines).toHaveLength(3)
  const black = await e.analyse('r5k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', { depth: 10, multipv: 1 })
  expect(black.lines[0].mate).toBe(-1)
})
test('aborting a search is quick and the engine stays usable', async () => {
  const ctl = new AbortController(), t = Date.now()
  const p = e.analyse('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', { depth: 40, multipv: 3 }, ctl.signal)
  setTimeout(() => ctl.abort(), 300)
  await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  expect(Date.now() - t).toBeLessThan(3000)
  expect((await e.analyse('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { depth: 6, multipv: 1 })).lines[0].mate).toBe(1)
})
test('whole game: progress, brilliancy, cache, storage', async () => {
  const g = await gameFromPgn(OPERA), seen: number[] = []
  const evals = await analyzeGame(g, [e, e2], 'lite', { depth: 13, multipv: 3 }, { cache: evalCache, onProgress: p => seen.push(p.pass) })
  expect(new Set(seen)).toEqual(new Set([1, 2]))
  const r = buildReview(g, evals, await loadBook())
  expect(r.complete).toBe(true)
  expect(r.moves[0].cls).toBe('book')
  expect(r.moves.find(m => m.san === 'Qb8+')!.cls).toBe('brilliant')
  expect(r.white.accuracy!).toBeGreaterThan(r.black.accuracy!)
  const none = { analyse: () => { throw new Error('should come from the cache') } } as never
  const again = await analyzeGame({ ...g, moves: g.moves.slice(0, 10) }, [none], 'lite', { depth: 9, multipv: 3 }, { cache: evalCache })
  expect(again).toHaveLength(11)
  expect((await evalCache.get(cacheKey('lite', g.moves[0].before)))?.depth).toBeGreaterThanOrEqual(13)
  await games.save({ ...g, evals, review: r }); await games.add(g)
  expect((await games.get(g.id))?.evals).toHaveLength(evals.length) // importing again keeps the analysis
}, 60000)
test('pause holds the queue; cancel ends it', async () => {
  const g = await gameFromPgn('1. e4 e5 2. Nf3 Nc6'), gate = new Gate(), ctl = new AbortController()
  let calls = 0
  const fake = { analyse: async (): Promise<Eval> => { calls++; if (calls === 2) gate.pause(); return { depth: 5, lines: [{ cp: 0, pv: ['a2a3'] }] } } } as never
  const run = analyzeGame(g, [fake], 'x', { depth: 5, multipv: 1 }, { gate, signal: ctl.signal })
  await new Promise(r => setTimeout(r, 50))
  expect(calls).toBe(2)
  ctl.abort(); gate.resume()
  await expect(run).rejects.toMatchObject({ name: 'AbortError' })
  expect(calls).toBe(2)
})

test('an engine that never answers, or cannot be downloaded, reports an error instead of hanging', async () => {
  vi.useFakeTimers()
  try {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', o = { depth: 5, multipv: 1, movetime: 1000 }
    const close = vi.fn()
    const silent = (answers: Record<string, string>) => new Engine(() => {
      const t: Transport = { post: c => { if (answers[c]) t.onLine(answers[c]) }, close, onLine: () => {}, onError: () => {} }
      return t
    })
    const dead = expect(silent({}).analyse(start, o)).rejects.toThrow('did not start')
    const stuck = expect(silent({ uci: 'uciok', isready: 'readyok' }).analyse(start, o)).rejects.toThrow('stopped responding')
    await vi.advanceTimersByTimeAsync(32000)
    await Promise.all([dead, stuck])
    expect(close).toHaveBeenCalledTimes(2)
    let tries = 0
    const offline = new Engine(async () => { tries++; throw new Error('no connection') })
    await expect(offline.analyse(start, o)).rejects.toThrow('no connection')
    await expect(offline.analyse(start, o)).rejects.toThrow('no connection')
    expect(tries).toBe(2) // a failed start can be retried
  } finally { vi.useRealTimers() }
})
