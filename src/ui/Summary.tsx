import { useMemo } from 'react'
import { CLASSES } from '../chess/review'
import { CLASS_INFO, recommendations } from '../chess/report'
import type { Color, Game, MoveClass, MoveReview, Phase, Review } from '../chess/types'
import { THEME_NAME } from '../chess/coach'
import { ClassIcon } from './bits'

const pct = (n: number | null) => (n === null ? '–' : n.toFixed(1))
const PHASES: Phase[] = ['opening', 'middlegame', 'endgame']
const label = (m: MoveReview) => `${Math.ceil(m.ply / 2)}${m.color === 'w' ? '.' : '…'} ${m.san}`

function MoveChips({ moves, go, detail }: { moves: MoveReview[]; go: (ply: number) => void; detail: (m: MoveReview) => string }) {
  if (!moves.length) return <p className="text-dim">None in this game.</p>
  return (
    <ul className="-mx-2">{moves.map(m => (
      <li key={m.ply}><button onClick={() => go(m.ply)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-raised">
        <ClassIcon cls={m.cls} size={18} /><span className="num w-20 shrink-0 font-medium">{label(m)}</span><span className="num min-w-0 text-sm text-soft">{detail(m)}</span>
      </button></li>
    ))}</ul>
  )
}

export function Summary({ game, review, ply, go, hero }: { game: Game; review: Review; ply: number; go: (ply: number) => void; hero: Color }) {
  const sides = [['w', game.white, review.white], ['b', game.black, review.black]] as const
  const by = useMemo(() => ({
    worst: review.turningPoints.map(p => review.moves.find(m => m.ply === p)!),
    top: review.moves.filter(m => m.cls === 'brilliant' || m.cls === 'great').slice(0, 6),
    missed: review.moves.filter(m => m.theme?.startsWith('missed') && m.loss >= 5).sort((a, b) => b.loss - a.loss).slice(0, 6),
  }), [review])
  const next = (cls: MoveClass, c: Color) => {
    const all = review.moves.filter(m => m.cls === cls && m.color === c)
    if (all.length) go((all.find(m => m.ply > ply) ?? all[0]).ply)
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2">
      <section>
        <table className="num w-full">
          <thead><tr className="text-sm text-soft"><th aria-label="Statistic" />{sides.map(([c, p]) => <th key={c} title={p.name} className="w-28 max-w-28 truncate pb-2 pl-3 text-right font-medium text-ink">{p.name}</th>)}</tr></thead>
          <tbody className="[&_td]:py-1.5 [&_td:not(:first-child)]:text-right">
            <tr className="border-t border-line"><td className="text-soft">Accuracy</td>{sides.map(([c, , s]) => <td key={c} className="text-2xl font-semibold">{pct(s.accuracy)}</td>)}</tr>
            <tr><td className="text-soft">Average centipawn loss</td>{sides.map(([c, , s]) => <td key={c}>{s.acpl === null ? '–' : Math.round(s.acpl)}</td>)}</tr>
            <tr className="align-top"><td className="text-soft">Performance <span className="block text-xs text-dim">Unofficial estimate from this one game</span></td>{sides.map(([c, , s]) => <td key={c}>{s.performance ? `≈ ${s.performance}` : '–'}</td>)}</tr>
            {PHASES.map((p, i) => <tr key={p} className={i ? '' : 'border-t border-line'}><td className="capitalize text-soft">{p}</td>{sides.map(([c, , s]) => <td key={c}>{pct(s.phases[p])}</td>)}</tr>)}
            {CLASSES.map((k, i) => (
              <tr key={k} className={i ? '' : 'border-t border-line'}><td><span className="flex items-center gap-2 text-soft"><ClassIcon cls={k} size={18} />{CLASS_INFO[k].label}</span></td>
                {sides.map(([c, p, s]) => <td key={c}>{s.counts[k] ? <button className="rounded px-2 font-medium hover:bg-raised" onClick={() => next(k, c)} aria-label={`Next ${CLASS_INFO[k].label} by ${p.name}, ${s.counts[k]} in total`}>{s.counts[k]}</button> : <span className="px-2 text-dim">0</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="grid content-start gap-7">
        <section><h3 className="h2 mb-1.5">Turning points</h3><MoveChips moves={by.worst} go={go} detail={m => `${Math.round(m.winBefore)}% → ${Math.round(m.winAfter)}% winning chances`} /></section>
        <section><h3 className="h2 mb-1.5">Best moves</h3><MoveChips moves={by.top} go={go} detail={m => (m.cls === 'brilliant' ? 'A sound sacrifice' : 'The only good move')} /></section>
        <section><h3 className="h2 mb-1.5">Missed chances</h3><MoveChips moves={by.missed} go={go} detail={m => `${m.bestSan} was there. ${THEME_NAME[m.theme!]}`} /></section>
      </div>
      {([hero, hero === 'w' ? 'b' : 'w'] as Color[]).map(c => (
        <section key={c}>
          <h3 className="h2 mb-2">What {(c === 'w' ? game.white : game.black).name} can work on</h3>
          <ul className="grid gap-3">{recommendations(review, c).map(r => (
            <li key={r.title}><b className="font-medium">{r.title}</b><p className="text-soft">{r.detail}</p>
              {r.plies.length > 0 && <p className="num mt-1 flex flex-wrap gap-1.5">{r.plies.slice(0, 8).map(p => <button key={p} className="rounded bg-raised px-2 py-0.5 text-sm hover:bg-line" onClick={() => go(p)}>{label(review.moves.find(m => m.ply === p)!)}</button>)}</p>}</li>
          ))}</ul>
        </section>
      ))}
    </div>
  )
}
