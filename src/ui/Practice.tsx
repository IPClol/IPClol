import { useMemo, useState } from 'react'
import { THEME_NAME } from '../chess/coach'
import { colorOf, puzzlesFrom, type Puzzle } from '../chess/report'
import type { Theme } from '../chess/types'
import { myNames, puzzleLog, useSettings } from '../store'
import { Trainer } from './Trainer'
import { Empty, go, useAsync } from './bits'
import { useGames } from './useGames'

export function Practice() {
  const list = useGames(), me = myNames(useSettings())
  const [set, setSet] = useState<Puzzle[] | null>(null)
  const log = useAsync(() => puzzleLog.all(), [set])
  const all = useMemo(() => (list ?? []).flatMap(g => {
    if (!g.review?.complete || !g.evals) return []
    const c = colorOf(g, me)
    return puzzlesFrom(g, g.review, g.evals, c ? [c] : ['w', 'b'])
  }), [list, me.join()])
  if (!list || !log) return null
  if (set) return <Trainer items={set} title="From your games" onExit={() => setSet(null)} />

  // Unsolved first, then the ones not seen for longest.
  const order = (p: Puzzle[]) => [...p].sort((a, b) => Number(!!log.get(a.id)?.solved) - Number(!!log.get(b.id)?.solved) || (log.get(a.id)?.at ?? 0) - (log.get(b.id)?.at ?? 0) || b.loss - a.loss)
  const themes = new Map<Theme, Puzzle[]>()
  all.forEach(p => p.theme && themes.set(p.theme, [...(themes.get(p.theme) ?? []), p]))
  const solved = (p: Puzzle[]) => p.filter(x => log.get(x.id)?.solved).length
  return (
    <div className="page">
      <h1 className="title">Practice</h1>
      {!all.length ? <div className="mt-6"><Empty title="Puzzles come from your own games">When an analysed game contains a mistake with one clearly best answer, the position lands here.<div className="mt-5"><button className="btn btn-main" onClick={() => go('/')}>Review a game</button></div></Empty></div> : <>
        <p className="num mt-2 text-soft">{all.length} {all.length === 1 ? 'position' : 'positions'} from your games, {solved(all)} solved.</p>
        <button className="btn btn-main mt-5 min-h-11 px-5" onClick={() => setSet(order(all).slice(0, 10))}>Start a set of {Math.min(10, all.length)}</button>
        <h2 className="h2 mb-1 mt-10">By theme</h2>
        <ul className="divide-y divide-line border-y border-line">{[...themes].sort((a, b) => b[1].length - a[1].length).map(([t, p]) => (
          <li key={t}><button className="flex w-full items-center justify-between rounded-md px-2 py-3 text-left hover:bg-panel" onClick={() => setSet(order(p).slice(0, 10))}><span className="font-medium">{THEME_NAME[t]}</span><span className="num text-sm text-soft">{solved(p)} of {p.length} solved</span></button></li>
        ))}</ul>
      </>}
    </div>
  )
}
