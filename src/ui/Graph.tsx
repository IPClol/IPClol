import { useMemo } from 'react'
import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatScore, winWhite } from '../chess/score'
import { CLASS_INFO } from '../chess/report'
import type { Eval, Game, Review } from '../chess/types'
import { CLASS_COLOR } from './bits'

const MARKED = new Set(['brilliant', 'great', 'mistake', 'miss', 'blunder'])

/** White's winning chances after every move. Click to jump to a position. */
export function Graph({ game, evals, review, ply, onSelect }: { game: Game; evals: (Eval | undefined)[]; review?: Review; ply: number; onSelect: (ply: number) => void }) {
  const data = useMemo(() => {
    const cls = new Map(review?.moves.map(m => [m.ply, m.cls]))
    return [undefined, ...game.moves].map((m, i) => {
      const e = evals[i], l = e?.lines[0], [, turn, , , , n] = (m?.before ?? '').split(' ')
      return { ply: i, win: l ? winWhite(l) : null, score: formatScore(l, e?.terminal), name: m ? `${n}${turn === 'w' ? '.' : '…'} ${m.san}` : 'Start', cls: cls.get(i) }
    })
  }, [game, evals, review])
  return (
    <div className="h-40 w-full cursor-pointer sm:h-44" role="img" aria-label="White's winning chances over the course of the game">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 6 }} onClick={s => { if (s?.activeLabel != null) onSelect(Number(s.activeLabel)) }}>
          <XAxis dataKey="ply" type="number" domain={[0, 'dataMax']} hide />
          <YAxis domain={[0, 100]} hide />
          <Area dataKey="win" type="monotone" stroke="#ecebe4" strokeWidth={2} fill="#ecebe4" fillOpacity={0.16} isAnimationActive={false} activeDot={{ r: 4, fill: '#ecebe4', stroke: '#1d201b', strokeWidth: 2 }} connectNulls />
          <ReferenceLine y={50} stroke="#8b9084" strokeWidth={1} strokeOpacity={0.6} />
          <ReferenceLine x={ply} stroke="#7fae8a" strokeWidth={2} />
          {data.map(d => d.cls && MARKED.has(d.cls) && d.win !== null &&
            <ReferenceDot key={d.ply} x={d.ply} y={d.win} r={4.5} fill={CLASS_COLOR[d.cls]} stroke="#1d201b" strokeWidth={2} />)}
          <Tooltip cursor={{ stroke: '#b4b8ac', strokeWidth: 1 }} isAnimationActive={false} content={({ active, payload }) => {
            const d = payload?.[0]?.payload as (typeof data)[number] | undefined
            if (!active || !d || d.win === null) return null
            return (
              <div className="rounded-md bg-raised px-3 py-2 text-sm shadow-lg">
                <b className="num font-semibold">{d.score}</b> <span className="text-soft">{d.name}</span>
                <div className="num text-xs text-soft">{d.cls ? `${CLASS_INFO[d.cls].label} · ` : ''}White wins {Math.round(d.win)}%</div>
              </div>
            )
          }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
