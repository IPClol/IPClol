import type { Engine, SearchOptions } from './engine'
import type { Eval, Game } from './types'

export interface EvalCache { get(key: string): Promise<Eval | undefined>; put(key: string, e: Eval): Promise<unknown> }

/** Move counters don't change the evaluation, so transpositions and shared openings hit the cache. */
export const cacheKey = (engine: string, fen: string) => `${engine}|${fen.split(' ').slice(0, 4).join(' ')}`

/** Lets the caller pause between positions. */
export class Gate {
  private wait?: Promise<void>
  private open?: () => void
  get paused() { return !!this.wait }
  pause() { this.wait ??= new Promise(r => (this.open = r)) }
  resume() { this.open?.(); this.wait = undefined }
  pass() { return this.wait ?? Promise.resolve() }
}

export interface Progress { pass: number; passes: number; done: number; total: number; evals: (Eval | undefined)[] }

const QUICK = 9

/**
 * Two passes over every position: a quick one, so the graph and first verdicts appear within
 * seconds, then the full-depth one. Each engine in the pool takes the next open position.
 */
export async function analyzeGame(
  game: Game, engines: Engine[], engineName: string, search: SearchOptions,
  { cache, signal, gate = new Gate(), onProgress, seed }: {
    cache?: EvalCache; signal?: AbortSignal; gate?: Gate; onProgress?: (p: Progress) => void; seed?: Eval[]
  } = {},
): Promise<Eval[]> {
  const fens = [game.moves[0].before, ...game.moves.map(m => m.after)]
  const evals: (Eval | undefined)[] = seed ? [...seed] : new Array(fens.length).fill(undefined)
  const depths = search.depth > QUICK + 3 && !seed ? [QUICK, search.depth] : [search.depth]
  for (const [pass, depth] of depths.entries()) {
    let next = 0, done = 0
    const report = () => onProgress?.({ pass: pass + 1, passes: depths.length, done, total: fens.length, evals: [...evals] })
    report()
    await Promise.all(engines.map(async engine => {
      while (next < fens.length) {
        await gate.pass()
        if (signal?.aborted) throw new DOMException('Analysis cancelled', 'AbortError')
        const i = next++
        if (i >= fens.length) return
        const have = evals[i]
        if (!have || (have.depth < depth && !have.terminal)) {
          const key = cacheKey(engineName, fens[i])
          const hit = await cache?.get(key)
          if (hit && (hit.terminal || hit.depth >= depth) && hit.lines.length >= Math.min(search.multipv, 2)) evals[i] = hit
          else {
            evals[i] = await engine.analyse(fens[i], { ...search, depth }, signal)
            // A time-capped search can finish below `depth`; remember only real improvements.
            if (!hit || hit.depth <= evals[i]!.depth) await cache?.put(key, evals[i]!)
          }
        }
        done++
        report()
      }
    }))
  }
  return evals as Eval[]
}
