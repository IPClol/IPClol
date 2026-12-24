import { useMemo, useState } from 'react'
import { colorOf } from '../chess/report'
import { games, myNames, useSettings } from '../store'
import { Empty, Icon, go } from './bits'
import { useGames } from './useGames'

export function Library() {
  const list = useGames(), me = myNames(useSettings())
  const [q, setQ] = useState(''), [sure, setSure] = useState<string>()
  const shown = useMemo(() => list?.filter(g => `${g.white.name} ${g.black.name} ${g.opening?.name} ${g.opening?.eco} ${g.date}`.toLowerCase().includes(q.toLowerCase())), [list, q])
  if (!list || !shown) return null
  return (
    <div className="page">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><h1 className="title">Library</h1>
        {list.length > 0 && <input type="search" aria-label="Search games" placeholder="Player, opening or date" className="field max-w-xs" value={q} onChange={e => setQ(e.target.value)} />}</div>
      {!list.length ? <Empty title="No games yet">Every game you review is kept here, in this browser, and works offline.<div className="mt-5"><button className="btn btn-main" onClick={() => go('/')}>Review a game</button></div></Empty>
        : !shown.length ? <p className="text-soft">No game matches “{q}”.</p>
        : <ul className="divide-y divide-line border-y border-line">{shown.map(g => {
          const c = colorOf(g, me), r = g.review
          const won = c && (g.result === '1/2-1/2' ? 'Draw' : (g.result === '1-0') === (c === 'w') ? 'Won' : 'Lost')
          return (
            <li key={g.id} className="flex items-center gap-1">
              <button className="grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-x-4 rounded-md px-2 py-3 text-left hover:bg-panel sm:grid-cols-[1fr_7rem_9rem]" onClick={() => go(`/review/${encodeURIComponent(g.id)}`)}>
                <span className="min-w-0"><span className="block truncate font-medium">{g.white.name} – {g.black.name}</span><span className="block truncate text-sm text-soft">{[g.opening?.name, g.date?.replace(/\./g, '-')].filter(Boolean).join(' · ')}</span></span>
                <span className="num hidden text-sm text-soft sm:block">{won || g.result.replace('1/2-1/2', '½–½')}</span>
                <span className="num text-right text-sm">{r?.complete ? <><span className={c === 'w' ? 'font-semibold' : 'text-soft'}>{r.white.accuracy?.toFixed(1)}</span><span className="text-dim"> / </span><span className={c === 'b' ? 'font-semibold' : 'text-soft'}>{r.black.accuracy?.toFixed(1)}</span></> : <span className="text-dim">Not analysed</span>}</span>
              </button>
              {sure === g.id ? <span className="flex gap-1"><button className="btn bg-[#6b2f2a] hover:bg-[#7d3831]" autoFocus onClick={() => void games.remove(g.id)}>Delete</button><button className="btn btn-quiet" onClick={() => setSure(undefined)}>Keep</button></span>
                : <button className="btn btn-quiet px-2.5 text-dim" aria-label={`Delete ${g.white.name} against ${g.black.name}`} onClick={() => setSure(g.id)}><Icon name="trash" size={18} /></button>}
            </li>
          )
        })}</ul>}
    </div>
  )
}
