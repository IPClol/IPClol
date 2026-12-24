import { useEffect, useMemo, useRef, useState } from 'react'
import { ask } from '../engines'
import { LESSON, coachById } from '../chess/coach'
import type { Puzzle } from '../chess/report'
import { winFor } from '../chess/score'
import { load, numbered, play, toSan } from '../chess/tactics'
import type { Eval } from '../chess/types'
import { puzzleLog, useSettings } from '../store'
import { Board } from './Board'
import { Portrait } from './Portrait'
import { Icon, Problem, moveSound } from './bits'

type State = { kind: 'think' } | { kind: 'checking' } | { kind: 'wrong'; san: string; lost: number } | { kind: 'solved'; san: string; same: boolean } | { kind: 'shown' } | { kind: 'error'; message: string }

/** Replays real positions and lets Stockfish judge whatever the user tries. */
export function Trainer({ items, title, onExit }: { items: Puzzle[]; title: string; onExit: () => void }) {
  const [at, setAt] = useState(0), [state, set] = useState<State>({ kind: 'think' }), [tried, setTried] = useState<string>()
  const [hints, setHints] = useState(0), [score, setScore] = useState(0), [line, setLine] = useState<string>()
  const missed = useRef(false), ctl = useRef<AbortController>(undefined)
  const p = items[at] as Puzzle | undefined
  const coach = coachById(useSettings().coach)

  useEffect(() => {
    set({ kind: 'think' }); setTried(undefined); setHints(0); setLine(undefined)
    missed.current = false
    return () => ctl.current?.abort()
  }, [at, items])

  const fen = useMemo(() => {
    if (!p || !tried) return p?.fen ?? ''
    const c = load(p.fen); play(c, tried); return c.fen()
  }, [p, tried])

  if (!p) return (
    <div className="page max-w-xl text-center">
      <p className="title">{items.length ? `${score} of ${items.length} solved first try` : 'Nothing to practise here'}</p>
      <p className="mt-3 text-soft">{items.length ? 'Come back to these in a few days. Remembering the idea after a break is what makes it stick.' : 'This side made no serious mistakes.'}</p>
      <button className="btn btn-main mt-6" onClick={onExit}>Done</button>
    </div>
  )

  const showLine = async () => {
    const e = await ask(p.fen, { depth: 14, multipv: 1, movetime: 3000 }).catch(() => undefined)
    const pv = e?.lines[0].pv[0] === p.best ? e.lines[0].pv : [p.best]
    setLine(numbered(p.fen, toSan(p.fen, pv, 7)))
  }
  const finish = (solved: boolean) => {
    const first = solved && !missed.current
    if (first) setScore(s => s + 1)
    void puzzleLog.record(p.id, first)
    void showLine()
  }
  const onMove = async (uci: string, san: string) => {
    setTried(uci); moveSound(san)
    if (uci === p.best) { set({ kind: 'solved', san, same: true }); finish(true); return }
    set({ kind: 'checking' })
    ctl.current?.abort()
    const c = (ctl.current = new AbortController())
    try {
      const child = load(p.fen); play(child, uci)
      const o = { depth: 14, multipv: 1, movetime: 3000 }
      const best: Eval = await ask(p.fen, o, c.signal), mine: Eval = await ask(child.fen(), o, c.signal)
      const lost = winFor(best.lines[0], p.color) - winFor(mine.lines[0], p.color)
      if (lost < 3) { set({ kind: 'solved', san, same: false }); finish(true) } else { missed.current = true; set({ kind: 'wrong', san, lost }) }
    } catch (e) { if ((e as Error).name !== 'AbortError') set({ kind: 'error', message: (e as Error).message }) }
  }
  const retry = () => { setTried(undefined); set({ kind: 'think' }) }
  const done = state.kind === 'solved' || state.kind === 'shown'

  return (
    <div className="review">
      <Board id="trainer" fen={fen} flipped={p.color === 'b'} last={tried} cls={state.kind === 'solved' ? 'best' : state.kind === 'wrong' ? 'mistake' : undefined}
        hint={hints > 0 && !done ? p.best.slice(0, 2) : undefined} onMove={state.kind === 'think' ? onMove : undefined}
        arrows={state.kind === 'shown' ? [{ startSquare: p.best.slice(0, 2), endSquare: p.best.slice(2, 4), color: '#6fa35a' }] : []} />
      <section className="panel fade flex flex-col gap-5 p-5 lg:min-h-[420px]">
        <header className="flex items-start justify-between gap-3">
          <div><h1 className="h2">{title}</h1><p className="num text-sm text-dim">{at + 1} of {items.length} · {p.title}</p></div>
          <button className="btn btn-quiet px-2" onClick={onExit} aria-label="Leave practice"><Icon name="close" /></button>
        </header>
        <div className="flex gap-4" aria-live="polite">
          <Portrait id={coach.id} />
          <div className="font-serif text-lg leading-relaxed">
            {state.kind === 'think' && <p>{p.color === 'w' ? 'White' : 'Black'} to move.{p.played ? ` In the game, ${p.played} was played. Find something better.` : ' Find the best move.'}</p>}
            {state.kind === 'checking' && <p>Checking that with the engine…</p>}
            {state.kind === 'wrong' && <p>{state.san} gives away about {Math.max(1, Math.round(state.lost))}% of the winning chances. Look again.</p>}
            {state.kind === 'solved' && <p>{state.same ? `${state.san} is the engine’s first choice.` : `${state.san} works too. The engine rates it about as good as ${p.bestSan}.`}</p>}
            {state.kind === 'shown' && <p>The move was {p.bestSan}.</p>}
            {done && line && <p className="num mt-2 font-sans text-sm text-soft">{line}</p>}
            {done && p.theme && <p className="mt-3 text-base text-soft">{LESSON[p.theme][0]}</p>}
          </div>
        </div>
        {state.kind === 'error' && <Problem>{state.message}</Problem>}
        <div className="mt-auto flex flex-wrap gap-2">
          {done ? <button className="btn btn-main" autoFocus onClick={() => setAt(at + 1)}>{at + 1 < items.length ? 'Next position' : 'Finish'}</button> : <>
            {(state.kind === 'wrong' || state.kind === 'error') && <button className="btn btn-main" autoFocus onClick={retry}>Try again</button>}
            {state.kind === 'think' && <button className="btn" disabled={hints > 0} onClick={() => { setHints(1); missed.current = true }}>Which piece?</button>}
            <button className="btn btn-quiet" onClick={() => { ctl.current?.abort(); setTried(undefined); set({ kind: 'shown' }); finish(false) }}>Show the answer</button>
          </>}
        </div>
      </section>
    </div>
  )
}
