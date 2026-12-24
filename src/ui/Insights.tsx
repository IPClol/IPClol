import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { LESSON, THEME_NAME } from '../chess/coach'
import { profile, sameName } from '../chess/report'
import type { Phase } from '../chess/types'
import { myNames, useSettings } from '../store'
import { Empty, go } from './bits'
import { useGames } from './useGames'

type Profile = ReturnType<typeof profile>
const f1 = (n: number | null | undefined, unit = '') => (n == null ? '–' : `${n.toFixed(1)}${unit}`)

export function Insights() {
  const list = useGames(), me = myNames(useSettings())
  const names = useMemo(() => {
    const n = new Map<string, { name: string; games: number }>()
    for (const g of list ?? []) if (g.review?.complete) for (const p of [g.white.name, g.black.name]) { const k = p.toLowerCase(), o = n.get(k) ?? { name: p, games: 0 }; o.games++; n.set(k, o) }
    return [...n.values()].sort((a, b) => b.games - a.games)
  }, [list])
  const [picked, setPicked] = useState<string>(), [versus, setVersus] = useState('')
  const who = picked ?? names.find(n => me.some(m => sameName(m, n.name)))?.name ?? names[0]?.name
  const p = useMemo(() => (list && who ? profile(list, who) : null), [list, who])
  const v = useMemo(() => (list && versus ? profile(list, versus) : null), [list, versus])
  if (!list) return null
  if (!p || !who) return <div className="page"><h1 className="title mb-6">Insights</h1><Empty title="Nothing to compare yet">Analyse a few games and this page shows how your accuracy moves, which mistakes keep coming back and how your openings score.<div className="mt-5"><button className="btn btn-main" onClick={() => go('/')}>Review a game</button></div></Empty></div>
  const most = p.themes[0]?.[1] ?? 1
  const rows: [string, (x: Profile) => string][] = [
    ['Games analysed', x => String(x.games)], ['Accuracy', x => f1(x.accuracy, '%')], ['Average centipawn loss', x => (x.acpl == null ? '–' : x.acpl.toFixed(0))],
    ['Score', x => (x.points == null ? '–' : `${Math.round(x.points * 100)}%`)], ['Best or better moves', x => f1(x.bestRate, '%')], ['Serious errors per 40 moves', x => f1(x.errorsPer40)],
    ...(['opening', 'middlegame', 'endgame'] as Phase[]).map(k => [`${k[0].toUpperCase()}${k.slice(1)} accuracy`, (x: Profile) => f1(x.phases[k], '%')] as [string, (x: Profile) => string]),
    ['Average performance (unofficial)', x => (x.performance == null ? '–' : `≈ ${Math.round(x.performance / 10) * 10}`)],
  ]
  return (
    <div className="page grid grid-cols-[minmax(0,1fr)] gap-10">
      <div className="flex flex-wrap items-end justify-between gap-4"><h1 className="title">Insights</h1>
        <div className="flex flex-wrap gap-3">
          <label className="text-sm text-soft">Player<select className="field mt-1" value={who} onChange={e => { setPicked(e.target.value); setVersus('') }}>{names.map(n => <option key={n.name} value={n.name}>{n.name} ({n.games})</option>)}</select></label>
          <label className="text-sm text-soft">Compare with<select className="field mt-1" value={versus} onChange={e => setVersus(e.target.value)}><option value="">Nobody</option>{names.filter(n => n.name !== who).map(n => <option key={n.name} value={n.name}>{n.name} ({n.games})</option>)}</select></label>
        </div></div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
        <section>
          <table className="num w-full"><thead><tr className="text-sm"><th className="pb-2 text-left font-normal text-soft">Overall</th><th className="pb-2 text-right font-medium">{who}</th>{v && <th className="pb-2 text-right font-medium">{versus}</th>}</tr></thead>
            <tbody>{rows.map(([k, get]) => <tr key={k} className="border-t border-line"><td className="py-1.5 text-soft">{k}</td><td className="text-right font-medium">{get(p)}</td>{v && <td className="text-right font-medium">{get(v)}</td>}</tr>)}</tbody></table>
        </section>
        <section>
          <h2 className="h2">Accuracy, game by game</h2>
          {p.history.length < 2 ? <p className="mt-2 text-soft">One more analysed game and a trend line appears here.</p> : <div className="mt-3 h-60"><ResponsiveContainer width="100%" height="100%">
            <LineChart data={p.history.map((h, i) => ({ ...h, i: i + 1 }))} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#343931" />
              <XAxis dataKey="i" tick={{ fill: '#8b9084', fontSize: 12 }} tickLine={false} axisLine={{ stroke: '#343931' }} allowDecimals={false} />
              <YAxis domain={[(m: number) => Math.max(0, Math.floor(m / 10) * 10 - 10), 100]} tick={{ fill: '#8b9084', fontSize: 12 }} tickLine={false} axisLine={false} unit="%" width={58} />
              <Line dataKey="accuracy" type="linear" stroke="#7fae8a" strokeWidth={2} dot={{ r: 4, fill: '#7fae8a', stroke: '#161815', strokeWidth: 2 }} isAnimationActive={false} />
              <Tooltip cursor={{ stroke: '#8b9084' }} content={({ active, payload }) => { const h = payload?.[0]?.payload; return active && h ? <div className="num rounded-md bg-raised px-3 py-2 text-sm shadow-lg"><b className="font-semibold">{f1(h.accuracy, '%')}</b><div className="text-soft">against {h.opponent}{h.date ? `, ${h.date.replace(/\./g, '-')}` : ''}</div></div> : null }} />
            </LineChart></ResponsiveContainer></div>}
        </section>
      </div>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="h2">Mistakes that keep coming back</h2>{p.themes.length > 0 && <button className="btn" onClick={() => go('/practice')}>Practise these</button>}</div>
        {!p.themes.length ? <p className="mt-2 text-soft">No errors recorded so far.</p> : <ul className="mt-3 grid gap-x-12 gap-y-4 md:grid-cols-2">{p.themes.slice(0, 6).map(([t, n]) => (
          <li key={t}><div className="flex justify-between"><b className="font-medium">{THEME_NAME[t]}</b><span className="num text-soft">{n}</span></div>
            <div className="my-1.5 h-2 rounded-r bg-green" style={{ width: `${(n / most) * 100}%` }} /><p className="text-sm text-soft">{LESSON[t][1]}</p></li>
        ))}</ul>}
      </section>

      <section>
        <h2 className="h2">Opening repertoire</h2>
        <div className="mt-2 overflow-x-auto"><table className="num w-full min-w-[480px]"><thead><tr className="text-sm text-soft [&>th]:pb-2 [&>th]:font-normal"><th className="text-left">Opening</th><th className="text-left">As</th><th className="text-right">Games</th><th className="text-right">Score</th><th className="text-right">Opening accuracy</th></tr></thead>
          <tbody>{p.openings.map(o => <tr key={o.color + o.name} className="border-t border-line [&>td]:py-2"><td className="font-medium">{o.name}</td><td className="text-soft">{o.color === 'w' ? 'White' : 'Black'}</td><td className="text-right">{o.games}</td><td className="text-right">{o.scored ? `${Math.round((o.points / o.scored) * 100)}%` : '–'}</td><td className="text-right">{f1(o.accuracy, '%')}</td></tr>)}</tbody></table></div>
      </section>
    </div>
  )
}
