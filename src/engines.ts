import { useCallback, useEffect, useRef, useState } from 'react'
import { Gate, analyzeGame, cacheKey, type Progress } from './chess/analyze'
import { Engine, browserTransport, type SearchOptions } from './chess/engine'
import type { Eval, Review, StoredGame } from './chess/types'
import { buildReview } from './chess/review'
import { loadBook } from './chess/openings'
import { evalCache, games, getSettings, useSettings } from './store'

export const LINES = 3
export type Status = 'idle' | 'running' | 'paused' | 'done' | 'cancelled' | 'error'
export interface Session {
  status: Status; progress?: Progress; evals: (Eval | undefined)[]; review?: Review; error?: string; depth?: number
  start: (depth?: number) => void; pause: () => void; resume: () => void; cancel: () => void
}

/** Runs and stores the analysis of one game. */
export function useAnalysis(game: StoredGame): Session {
  const [s, set] = useState<{ status: Status; progress?: Progress; evals: (Eval | undefined)[]; review?: Review; error?: string; depth?: number }>(
    () => ({ status: game.evals ? 'done' : 'idle', evals: game.evals ?? [], depth: game.depth }))
  const run = useRef<{ ctl: AbortController; gate: Gate } | undefined>(undefined)

  const cancel = useCallback(() => { run.current?.ctl.abort(); run.current?.gate.resume() }, [])
  const start = useCallback(async (wanted?: number) => {
    cancel()
    const { depth: d, workers, engine } = getSettings(), depth = wanted ?? d
    const ctl = new AbortController(), gate = new Gate(), me = { ctl, gate }
    run.current = me
    const book = await loadBook()
    const pool = Array.from({ length: Math.min(workers, engine === 'full' ? 3 : 8) }, () => new Engine(browserTransport(engine), engine === 'full' ? 64 : 32))
    // Keep a finished analysis on screen while a deeper one refines it.
    const seed = game.evals && game.engine === engine ? game.evals : undefined
    let last = 0
    const show = (p: Progress) => {
      if (run.current !== me || (performance.now() - last < 300 && p.done < p.total)) return
      last = performance.now()
      set(o => ({ ...o, status: gate.paused ? 'paused' : 'running', progress: p, evals: p.evals, review: buildReview(game, p.evals, book), error: undefined }))
    }
    set(o => ({ ...o, status: 'running', error: undefined }))
    try {
      const evals = await analyzeGame(game, pool, engine, { depth, multipv: LINES, movetime: 1000 * Math.max(4, depth - 8) }, { cache: evalCache, signal: ctl.signal, gate, onProgress: show, seed })
      const review = buildReview(game, evals, book)
      Object.assign(game, { evals, review, depth, engine })
      if (run.current === me) set({ status: 'done', evals, review, depth })
      await games.save(game)
    } catch (e) {
      if (run.current !== me) return
      const stop = (e as Error).name === 'AbortError'
      set(o => ({ ...o, status: stop ? (game.evals ? 'done' : 'cancelled') : 'error', error: stop ? undefined : (e as Error).message }))
    } finally {
      pool.forEach(x => x.close())
    }
  }, [game, cancel])

  useEffect(() => {
    if (!game.evals) { void start(); return () => { cancel(); run.current = undefined } }
    // Labels are always recomputed from the stored evaluations, so formula changes apply to old games.
    let live = true
    void loadBook().then(b => { if (live) set(o => ({ ...o, review: buildReview(game, game.evals!, b) })) })
    return () => { live = false; cancel(); run.current = undefined }
  }, [game, start, cancel])

  return {
    ...s, start, cancel,
    pause: () => { run.current?.gate.pause(); set(o => ({ ...o, status: 'paused' })) },
    resume: () => { run.current?.gate.resume(); set(o => ({ ...o, status: 'running' })) },
  }
}

// ---------------------------------------------- one shared engine for exploring

let live: { engine: Engine; flavour: string } | undefined
export async function ask(fen: string, o: SearchOptions, signal?: AbortSignal, onInfo?: (e: Eval) => void): Promise<Eval> {
  const flavour = getSettings().engine
  if (live?.flavour !== flavour) { live?.engine.close(); live = { engine: new Engine(browserTransport(flavour)), flavour } }
  const key = cacheKey(flavour, fen), hit = await evalCache.get(key)
  if (hit && (hit.terminal || hit.depth >= o.depth) && hit.lines.length >= o.multipv) return hit
  const e = await live.engine.analyse(fen, o, signal, onInfo)
  if (!hit || hit.depth <= e.depth) void evalCache.put(key, e)
  return e
}

/** Evaluates `fen` while it is on screen, improving as the search deepens. */
export function useLive(fen: string | null): { evaluation?: Eval; error?: string } {
  const { depth } = useSettings()
  const [s, set] = useState<{ fen?: string; evaluation?: Eval; error?: string }>({})
  useEffect(() => {
    if (!fen) return
    const ctl = new AbortController()
    let last = 0
    ask(fen, { depth: Math.max(16, depth), multipv: LINES, movetime: 8000 }, ctl.signal, e => {
      if (performance.now() - last < 150 || e.depth < 6) return
      last = performance.now()
      if (!ctl.signal.aborted) set({ fen, evaluation: e })
    }).then(e => { if (!ctl.signal.aborted) set({ fen, evaluation: e }) }, e => { if ((e as Error).name !== 'AbortError') set({ fen, error: (e as Error).message }) })
    return () => ctl.abort()
  }, [fen, depth])
  return s.fen === fen ? s : {}
}
