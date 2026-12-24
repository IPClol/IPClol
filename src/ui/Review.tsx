import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LINES, ask, useAnalysis, useLive } from '../engines'
import { keyMoments, isError } from '../chess/review'
import { CLASS_INFO, annotatedPgn, colorOf, htmlReport, puzzlesFrom, type Puzzle } from '../chess/report'
import { formatScore, winWhite } from '../chess/score'
import { load, numbered, play, toSan, withTurn } from '../chess/tactics'
import type { Color, Eval, MoveReview, StoredGame } from '../chess/types'
import { games, myNames, useSettings } from '../store'
import { Board, Captured, EvalBar } from './Board'
import { CoachCard } from './CoachCard'
import { Graph } from './Graph'
import { Summary } from './Summary'
import { Trainer } from './Trainer'
import { ClassIcon, Empty, Icon, Problem, download, moveSound, useAsync } from './bits'

export function ReviewPage({ id }: { id: string }) {
  const found = useAsync(async () => (await games.get(id)) ?? null, [id])
  if (found === undefined) return null
  if (!found) return <div className="page"><Empty title="This game is not in your library">Import it again from the start page. Games are stored only in this browser.</Empty></div>
  return <Review key={id} game={found} />
}

interface Branch { base: number; ucis: string[]; at: number }

const clock = (s?: number) => s === undefined ? '' : `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(s >= 3600 ? 2 : 1, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function Review({ game }: { game: StoredGame }) {
  const s = useSettings(), a = useAnalysis(game)
  const mine = colorOf(game, myNames(s)), hero: Color = mine ?? 'w'
  const n = game.moves.length
  const [ply, setPly] = useState(0), [branch, setBranch] = useState<Branch | null>(null)
  const [flipped, setFlipped] = useState(hero === 'b'), [playing, setPlaying] = useState(false)
  const [training, setTraining] = useState<Puzzle[] | null>(null)
  const [threat, setThreat] = useState<{ fen: string; uci?: string; note: string }>()

  // ---- position on the board
  const fens = useMemo(() => [game.moves[0].before, ...game.moves.map(m => m.after)], [game])
  const line = useMemo(() => {
    if (!branch) return null
    const c = load(fens[branch.base]), out: { san: string; uci: string; fen: string }[] = []
    for (const u of branch.ucis) out.push({ san: play(c, u).san, uci: u, fen: c.fen() })
    return out
  }, [branch, fens])
  const here = branch && line ? (branch.at ? line[branch.at - 1] : { fen: fens[branch.base], uci: game.moves[branch.base - 1]?.uci, san: '' }) : null
  const fen = here ? here.fen : fens[ply]
  const last = here ? here.uci : game.moves[ply - 1]?.uci
  const live = useLive(branch ? fen : null)
  const evaluation: Eval | undefined = branch ? live.evaluation : a.evals[ply]
  const byPly = useMemo(() => new Map(a.review?.moves.map(m => [m.ply, m])), [a.review])
  const move = branch ? undefined : byPly.get(ply)

  // ---- navigation
  const goTo = useCallback((p: number) => { setBranch(null); setPly(Math.max(0, Math.min(n, p))) }, [n])
  const step = useCallback((d: 1 | -1) => {
    if (branch) {
      const at = branch.at + d
      if (at < 0) goTo(branch.base)
      else if (at <= branch.ucis.length) setBranch({ ...branch, at })
    } else goTo(ply + d)
  }, [branch, ply, goTo])
  const atEnd = branch ? branch.at >= branch.ucis.length : ply >= n
  useEffect(() => {
    if (!playing) return
    if (atEnd) { setPlaying(false); return }
    const t = setTimeout(() => step(1), s.speed)
    return () => clearTimeout(t)
  }, [playing, atEnd, step, s.speed])

  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const san = here ? here.san : game.moves[ply - 1]?.san
    if (s.sound && san) moveSound(san)
  }, [fen])

  const onMove = (uci: string) => {
    setPlaying(false)
    if (branch) setBranch({ base: branch.base, ucis: [...branch.ucis.slice(0, branch.at), uci], at: branch.at + 1 })
    else if (game.moves[ply]?.uci === uci) goTo(ply + 1)
    else setBranch({ base: ply, ucis: [uci], at: 1 })
  }
  const demo = useCallback((m: MoveReview) => {
    const pv = a.evals[m.ply - 1]?.lines[0]?.pv.slice(0, 8)
    if (pv?.length) { setBranch({ base: m.ply - 1, ucis: pv, at: 0 }); setPlaying(true) }
  }, [a.evals])
  const puzzleOf = useCallback((m: MoveReview) => puzzlesFrom(game, { ...a.review!, moves: [{ ...m, cls: 'mistake' }] }, a.evals, [m.color], false), [game, a.review, a.evals])

  const showThreat = useCallback(async () => {
    const c = load(fen)
    if (threat?.fen === fen) { setThreat(undefined); return }
    if (c.isCheck() || c.isGameOver()) { setThreat({ fen, note: c.isGameOver() ? 'The game is over here.' : 'The king is in check. That is the threat.' }); return }
    const other = withTurn(fen, c.turn() === 'w' ? 'b' : 'w')
    setThreat({ fen, note: 'Looking for the threat…' })
    try {
      const e = await ask(other, { depth: 13, multipv: 1, movetime: 3000 }), l = e.lines[0]
      const sans = toSan(other, l.pv, 3)
      setThreat(t => (t?.fen === fen ? { fen, uci: l.pv[0], note: `If it were ${other.split(' ')[1] === 'w' ? 'White' : 'Black'}’s turn: ${sans.join(' ')} (${formatScore(l)})` } : t))
    } catch (e) { setThreat({ fen, note: (e as Error).message }) }
  }, [fen, threat])

  useEffect(() => {
    if (training) return
    const f = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input,textarea,select,[role=dialog]')) return
      const k: Record<string, () => void> = {
        ArrowLeft: () => { setPlaying(false); step(-1) }, ArrowRight: () => { setPlaying(false); step(1) }, Home: () => goTo(0), End: () => goTo(n),
        f: () => setFlipped(x => !x), b: () => move && demo(move), t: () => void showThreat(), Escape: () => { setPlaying(false); if (branch) goTo(branch.base) },
        ' ': () => setPlaying(x => !x), r: () => { if (move && isError(move.cls)) setTraining(puzzleOf(move)) },
        n: () => { const m = a.review?.moves.find(x => x.ply > ply && isError(x.cls) && x.cls !== 'inaccuracy'); if (m) goTo(m.ply) },
      }
      const run = k[e.key]
      if (run && !(e.key === ' ' && (e.target as HTMLElement).closest('button'))) { e.preventDefault(); run() }
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [step, goTo, n, move, demo, showThreat, branch, training, a.review, ply, puzzleOf])

  if (training) return <Trainer items={training} title={training.length > 1 ? 'Key moments' : 'Try it again'} onExit={() => setTraining(null)} />

  // ---- arrows
  const arrows = []
  if (threat?.fen === fen && threat.uci) arrows.push({ startSquare: threat.uci.slice(0, 2), endSquare: threat.uci.slice(2, 4), color: '#c9403c' })
  else if (s.arrows) {
    if (move && isError(move.cls) && move.bestUci) arrows.push({ startSquare: move.bestUci.slice(0, 2), endSquare: move.bestUci.slice(2, 4), color: '#6fa35a' })
    else if (branch && evaluation?.lines[0]?.pv[0]) { const u = evaluation.lines[0].pv[0]; arrows.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: '#5a8fcb' }) }
  }

  const moments = a.review ? keyMoments(a.review, mine ?? undefined) : []
  const bar = (c: Color) => {
    const p = c === 'w' ? game.white : game.black, st = c === 'w' ? a.review?.white : a.review?.black
    const upto = branch ? branch.base : ply
    const t = game.moves.slice(0, upto).findLast(m => m.before.split(' ')[1] === c)?.clock
    return (
      <div className="flex h-10 items-center justify-between gap-3 pl-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`size-3 shrink-0 rounded-sm ${c === 'w' ? 'bg-[#ecebe4]' : 'bg-[#0c0d0b] ring-1 ring-dim'}`} aria-label={c === 'w' ? 'White' : 'Black'} />
          <b className="truncate font-semibold">{p.name}</b>{p.rating && <span className="num text-sm text-dim">{p.rating}</span>}<span className="hidden sm:block"><Captured fen={fen} color={c} /></span>
        </div>
        <div className="num flex items-center gap-3 text-sm">
          {t !== undefined && <span className="rounded bg-raised px-2 py-0.5">{clock(t)}</span>}
          {st?.accuracy != null && a.review?.complete && <span title="Accuracy" className="font-semibold">{st.accuracy.toFixed(1)}%</span>}
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="review">
        <div>
          {bar(flipped ? 'w' : 'b')}
          <div className="flex gap-2">
            <EvalBar e={evaluation} flipped={flipped} />
            <div className="min-w-0 flex-1"><Board fen={fen} flipped={flipped} onMove={onMove} last={last} cls={move?.cls} arrows={arrows} /></div>
          </div>
          {bar(flipped ? 'b' : 'w')}
          <div className="mt-1 flex items-center justify-between gap-1 pl-8">
            <div className="flex gap-1">
              <button className="btn px-2.5" onClick={() => goTo(0)} aria-label="First move"><Icon name="first" /></button>
              <button className="btn px-3 sm:px-4" onClick={() => { setPlaying(false); step(-1) }} aria-label="Previous move"><Icon name="prev" /></button>
              <button className="btn px-2.5" onClick={() => setPlaying(!playing)} disabled={atEnd && !playing} aria-label={playing ? 'Pause playback' : 'Play the game'}><Icon name={playing ? 'pause' : 'play'} /></button>
              <button className="btn px-3 sm:px-4" onClick={() => { setPlaying(false); step(1) }} disabled={atEnd} aria-label="Next move"><Icon name="next" /></button>
              <button className="btn px-2.5" onClick={() => goTo(n)} aria-label="Last move"><Icon name="last" /></button>
            </div>
            <div className="flex gap-1">
              <button className={`btn px-3 ${threat?.fen === fen ? 'btn-on' : 'btn-quiet'}`} aria-pressed={threat?.fen === fen} onClick={() => void showThreat()}>Threat</button>
              <button className="btn btn-quiet px-2.5" onClick={() => setFlipped(!flipped)} aria-label="Flip board"><Icon name="flip" /></button>
            </div>
          </div>
          {threat?.fen === fen && <p className="fade num mt-2 pl-8 text-sm text-soft" aria-live="polite">{threat.note}</p>}
        </div>

        <div className="side-col grid grid-cols-[minmax(0,1fr)] gap-4 lg:flex">
          <Status a={a} />
          {branch && line ? (
            <section className="panel fade p-4" aria-label="Your analysis">
              <div className="flex items-start justify-between gap-3">
                <div><h2 className="h2">Exploring from move {Math.floor(branch.base / 2) + 1}</h2><p className="text-sm text-dim">The original game is untouched.</p></div>
                <button className="btn" onClick={() => { setPlaying(false); goTo(branch.base) }}>Back to game</button>
              </div>
              <p className="num mt-3 flex flex-wrap gap-x-1 gap-y-1">{line.map((m, i) => <button key={i} onClick={() => setBranch({ ...branch, at: i + 1 })} className={`rounded px-1.5 py-0.5 ${branch.at === i + 1 ? 'bg-moss text-white' : 'text-soft hover:bg-raised'}`}>{numbered(i ? line[i - 1].fen : fens[branch.base], [m.san]).replace(/^\d+… /, i ? '' : '$&')}</button>)}</p>
              {live.error && <div className="mt-3"><Problem>{live.error}</Problem></div>}
            </section>
          ) : (
            <div className="scroll lg:max-h-[56%] lg:shrink-0 lg:overflow-y-auto">
              <CoachCard game={game} evals={a.evals} review={a.review} move={move} hero={mine} actions={<>
                {move && isError(move.cls) && move.bestUci && <><button className="btn btn-main" onClick={() => setTraining(puzzleOf(move))}>Try again</button><button className="btn" onClick={() => demo(move)}>Show the better line</button></>}
                {!move && a.review?.complete && moments.length > 0 && <button className="btn btn-main" onClick={() => setTraining(puzzlesFrom(game, { ...a.review!, moves: moments }, a.evals, ['w', 'b'], false))}>Practise {moments.length === 1 ? 'the key moment' : `${moments.length} key moments`}</button>}
                {!move && a.review?.complete && a.review.turningPoints[0] && <button className="btn" onClick={() => goTo(Math.min(...a.review!.turningPoints))}>First turning point</button>}
              </>} />
            </div>
          )}
          <Lines fen={fen} e={evaluation} onPick={pv => { setPlaying(false); setBranch(branch ? { base: branch.base, ucis: [...branch.ucis.slice(0, branch.at), ...pv], at: branch.at + 1 } : { base: ply, ucis: pv, at: 1 }) }} />
          <MoveList game={game} byPly={byPly} ply={branch ? -1 : ply} go={goTo} />
        </div>
      </div>

      <div className="mx-auto grid max-w-[1480px] grid-cols-[minmax(0,1fr)] gap-8 px-3 pb-16 pt-4 sm:px-6">
        <section>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <div><h2 className="h2">{game.opening?.name ?? 'Unnamed opening'}</h2><p className="num text-sm text-dim">{[game.opening?.eco, game.date?.replace(/\./g, '-'), game.timeControl, game.result.replace('1/2-1/2', '½–½'), game.termination].filter(Boolean).join(' · ')}</p></div>
            {a.review?.complete && <div className="flex flex-wrap gap-2">
              <button className="btn" onClick={() => download(`${game.white.name}-${game.black.name}.pgn`, annotatedPgn(game, a.evals as Eval[], a.review!, s.coach), 'application/x-chess-pgn')}>Annotated PGN</button>
              <button className="btn" onClick={() => download(`${game.white.name}-${game.black.name}.html`, htmlReport(game, a.evals as Eval[], a.review!, s.coach, a.evals.map(e => winWhite(e!.lines[0]))), 'text/html')}>Save report</button>
            </div>}
          </div>
          <div className="panel p-2"><Graph game={game} evals={a.evals} review={a.review} ply={branch ? branch.base : ply} onSelect={goTo} /></div>
          <p className="mt-1.5 text-xs text-dim">White’s winning chances. Above the middle line White is better. Click to jump to a move.</p>
        </section>
        {a.review?.complete ? <Summary game={game} review={a.review} ply={ply} go={p => { goTo(p); window.scrollTo({ top: 0, behavior: 'smooth' }) }} hero={hero} />
          : <p className="text-soft">The full report appears here when every move has been analysed.</p>}
      </div>
    </>
  )
}

function Status({ a }: { a: ReturnType<typeof useAnalysis> }) {
  const p = a.progress
  if (a.status === 'done') {
    const deeper = (a.depth ?? 0) + 4
    return <div className="flex items-center justify-between gap-3 text-sm text-dim"><span className="num">Stockfish 19, depth {a.depth}</span>{deeper <= 26 && <button className="btn btn-quiet min-h-8 px-2.5" onClick={() => a.start(deeper)}>Analyse deeper</button>}</div>
  }
  if (a.status === 'error') return <div className="grid gap-2"><Problem>{a.error}</Problem><button className="btn justify-self-start" onClick={() => a.start()}>Try again</button></div>
  if (a.status === 'cancelled') return <div className="panel flex items-center justify-between gap-3 px-4 py-3"><span className="text-soft">Analysis stopped. Finished positions are kept.</span><button className="btn btn-main" onClick={() => a.start()}>Continue</button></div>
  const part = p ? p.done / p.total : 0
  return (
    <div className="panel px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="num text-sm" aria-live="polite">{!p ? 'Starting Stockfish…' : `${a.status === 'paused' ? 'Paused' : p.pass < p.passes ? 'First look' : 'Deep analysis'}: ${p.done} of ${p.total} positions`}</span>
        <span className="flex gap-1">
          <button className="btn btn-quiet min-h-8 px-2.5" onClick={a.status === 'paused' ? a.resume : a.pause}>{a.status === 'paused' ? 'Resume' : 'Pause'}</button>
          <button className="btn btn-quiet min-h-8 px-2.5" onClick={a.cancel}>Stop</button>
        </span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Analysis progress"><div className="h-full origin-left bg-green transition-transform duration-300" style={{ transform: `scaleX(${part})` }} /></div>
    </div>
  )
}

function Lines({ fen, e, onPick }: { fen: string; e?: Eval; onPick: (pv: string[]) => void }) {
  const [open, setOpen] = useState(true)
  return (
    <section className="panel shrink-0 px-2 py-2" aria-label="Engine lines">
      <button className="flex w-full items-center justify-between px-2 py-0.5 text-sm text-soft" onClick={() => setOpen(!open)} aria-expanded={open}><span>Engine lines</span><span className="num text-dim">{e?.terminal ? 'Game over' : e ? `depth ${e.depth}` : 'thinking…'}</span></button>
      {open && !e?.terminal && <ul className="num mt-1 min-h-[84px]">{e?.lines.slice(0, LINES).map((l, i) => (
        <li key={i}><button className="flex w-full items-center gap-2.5 rounded px-2 py-0.5 text-left hover:bg-raised" onClick={() => onPick(l.pv.slice(0, 10))}>
          <b className={`w-14 shrink-0 rounded px-1.5 text-center text-sm font-semibold ${winWhite(l) >= 50 ? 'bg-[#ecebe4] text-[#1d201b]' : 'bg-[#0f110e] text-ink'}`}>{formatScore(l)}</b>
          <span className="truncate text-sm text-soft">{numbered(fen, toSan(fen, l.pv, 9))}</span>
        </button></li>
      ))}</ul>}
    </section>
  )
}

function MoveList({ game, byPly, ply, go }: { game: StoredGame; byPly: Map<number, MoveReview>; ply: number; go: (p: number) => void }) {
  const box = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[aria-current=true]'), b = box.current
    // Scroll the list only, never the page.
    if (el && b) { const top = el.offsetTop - b.offsetTop; if (top < b.scrollTop || top > b.scrollTop + b.clientHeight - 40) b.scrollTop = top - b.clientHeight / 2 }
  }, [ply])
  const rows: { n: string; cells: (number | null)[] }[] = []
  game.moves.forEach((m, i) => {
    const [, turn, , , , num] = m.before.split(' ')
    if (turn === 'w') rows.push({ n: num, cells: [i + 1, null] })
    else if (rows.length) rows[rows.length - 1].cells[1] = i + 1
    else rows.push({ n: num, cells: [null, i + 1] })
  })
  const cell = (p: number | null) => {
    if (!p) return <span />
    const r = byPly.get(p), quiet = !r || ['best', 'excellent', 'good', 'book'].includes(r.cls)
    return (
      <button onClick={() => go(p)} aria-current={ply === p} aria-label={`${game.moves[p - 1].san}${r ? `, ${CLASS_INFO[r.cls].label}` : ''}`} className={`flex items-center gap-1.5 rounded px-2 py-1 text-left font-medium ${ply === p ? 'bg-line' : 'hover:bg-raised'}`}>
        <span className={quiet ? 'opacity-55' : ''}>{r ? <ClassIcon cls={r.cls} size={16} /> : <span className="block size-4" />}</span>{game.moves[p - 1].san}
      </button>
    )
  }
  return (
    <ol ref={box} className="panel scroll num relative max-h-72 overflow-y-auto p-2 lg:max-h-none lg:min-h-24 lg:flex-1" aria-label="Moves">
      {rows.map((r, i) => <li key={i} className="grid grid-cols-[2.5rem_1fr_1fr] items-center"><span className="pl-2 text-sm text-dim">{r.n}</span>{cell(r.cells[0])}{cell(r.cells[1])}</li>)}
    </ol>
  )
}
