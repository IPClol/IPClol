import { useEffect, useMemo, useState } from 'react'
import { COACHES, advise, coachById, facts, verdict } from '../chess/coach'
import { CLASS_INFO } from '../chess/report'
import type { Eval, Game, MoveReview, Review } from '../chess/types'
import { rephrase } from '../llm'
import { setSettings, useSettings } from '../store'
import { Portrait } from './Portrait'
import { ClassIcon } from './bits'

export function CoachCard({ game, evals, review, move, hero, actions }: { game: Game; evals: (Eval | undefined)[]; review?: Review; move?: MoveReview; hero: 'w' | 'b' | null; actions?: React.ReactNode }) {
  const s = useSettings(), coach = coachById(s.coach)
  const [choosing, setChoosing] = useState(false)
  const [ai, setAi] = useState<{ key: string; text?: string; error?: string }>()
  const f = useMemo(() => (move ? facts(game, evals, move) : null), [game, evals, move])
  const a = useMemo(() => (f ? advise(coach, game, f) : null), [coach, game, f])
  const key = `${coach.id}${move?.ply}`
  useEffect(() => { setAi(undefined) }, [key])
  const askAi = async () => {
    if (!f || !a) return
    setAi({ key })
    try { const text = await rephrase(s.llm, coach, f, a); setAi(o => (o?.key === key ? { key, text } : o)) } catch (e) { setAi(o => (o?.key === key ? { key, error: (e as Error).message } : o)) }
  }

  return (
    <section className="panel" aria-label="Coach">
      <div className="flex items-start gap-3.5 p-4 pb-3">
        <button onClick={() => setChoosing(!choosing)} aria-expanded={choosing} aria-label={`Coach: ${coach.name}. Change coach`} className="rounded-lg"><Portrait id={coach.id} size={60} /></button>
        <div className="min-w-0 flex-1" aria-live="polite">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-medium text-soft">{coach.name}</span>
            <button className="text-dim underline-offset-4 hover:text-ink hover:underline" onClick={() => setChoosing(!choosing)}>{choosing ? 'Close' : 'Change coach'}</button>
          </div>
          <p key={key} className="fade mt-0.5 font-serif text-[19px] leading-snug">
            {a ? a.headline : !move ? (review?.complete ? (hero ? verdict(coach, review, hero) : 'The analysis is ready. Shall we go through it?') : 'Let me look at the whole game first.') : 'Still calculating this one.'}
          </p>
        </div>
      </div>
      {choosing ? (
        <div className="fade grid gap-1 px-2 pb-3">
          {COACHES.map(c => (
            <button key={c.id} aria-pressed={c.id === coach.id} onClick={() => { setSettings({ coach: c.id }); setChoosing(false) }} className={`flex items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-raised ${c.id === coach.id ? 'bg-raised' : ''}`}>
              <Portrait id={c.id} size={44} /><span><b className="font-medium">{c.name}</b> <span className="text-sm text-dim">{c.role}</span><span className="block text-sm text-soft">{c.blurb}</span></span>
            </button>
          ))}
        </div>
      ) : (
        <div className="px-4 pb-4">
          {move && (
            <p className="mb-2 flex items-center gap-2 text-sm"><ClassIcon cls={move.cls} size={18} /><b className="font-semibold">{move.san}</b><span className="text-soft">{CLASS_INFO[move.cls].label}</span></p>
          )}
          {ai?.text ? <p className="fade whitespace-pre-wrap leading-relaxed text-soft">{ai.text}<button className="mt-2 block text-sm text-dim hover:text-ink" onClick={() => setAi(undefined)}>Back to the built-in explanation</button></p>
            : <dl key={key} className="fade grid gap-2.5 leading-relaxed">{a?.sections.map(x => <div key={x.label}><dt className="text-sm font-medium text-green">{x.label}</dt><dd className="text-[#d3d5cb]">{x.text}</dd></div>)}</dl>}
          {a?.aside && !ai?.text && <p className="mt-3 font-serif italic text-soft">{a.aside}</p>}
          {!move && review?.complete && <p className="text-soft">Step through the game with the arrow keys{review.turningPoints.length ? ', or start with the moments that decided it' : ''}.</p>}
          {ai?.error && <p role="alert" className="mt-2 text-sm text-warn">{ai.error}</p>}
          <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
            {actions}
            {s.llm.kind !== 'off' && a && !ai?.text && <button className="btn" disabled={ai?.key === key && !ai.error} onClick={askAi}>{ai && !ai.error ? 'Asking your model…' : 'Explain with AI'}</button>}
          </div>
        </div>
      )}
    </section>
  )
}
