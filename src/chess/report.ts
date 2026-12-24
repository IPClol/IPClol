import { Chess } from 'chess.js'
import { THEME_NAME, LESSON, advise, coachById, facts, type CoachId } from './coach'
import { CLASSES, isError } from './review'
import { formatScore } from './score'
import { toSan } from './tactics'
import type { Color, Game, Eval, MoveClass, Phase, Review, StoredGame, Theme } from './types'

export const CLASS_INFO: Record<MoveClass, { label: string; mark: string; nag?: number }> = {
  brilliant: { label: 'Brilliant', mark: '!!', nag: 3 }, great: { label: 'Great', mark: '!', nag: 1 }, best: { label: 'Best', mark: '★' },
  excellent: { label: 'Excellent', mark: '✓' }, good: { label: 'Good', mark: '·' }, book: { label: 'Book', mark: '≡' },
  inaccuracy: { label: 'Inaccuracy', mark: '?!', nag: 6 }, mistake: { label: 'Mistake', mark: '?', nag: 2 }, miss: { label: 'Miss', mark: '×', nag: 2 }, blunder: { label: 'Blunder', mark: '??', nag: 4 },
}

export function themeCounts(moves: { theme?: Theme }[]): [Theme, number][] {
  const n = new Map<Theme, number>()
  for (const m of moves) if (m.theme) n.set(m.theme, (n.get(m.theme) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])
}

export interface Advice { title: string; detail: string; plies: number[] }
/** Recommendations built only from what went wrong in this game. */
export function recommendations(r: Review, color: Color): Advice[] {
  const mine = r.moves.filter(m => m.color === color), side = color === 'w' ? r.white : r.black
  const cost = new Map<Theme, number>()
  mine.forEach(m => m.theme && cost.set(m.theme, (cost.get(m.theme) ?? 0) + m.loss))
  const out: Advice[] = [...cost].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, lost]) => {
    const plies = mine.filter(m => m.theme === t).map(m => m.ply)
    return { title: THEME_NAME[t], detail: `${plies.length === 1 ? 'One move' : `${plies.length} moves`}, ${Math.round(lost)} points of winning chance given away. ${LESSON[t][1]}`, plies }
  })
  const phases = (Object.entries(side.phases) as [Phase, number | null][]).filter((p): p is [Phase, number] => p[1] !== null)
  const worst = phases.sort((a, b) => a[1] - b[1])[0]
  if (worst && phases.length > 1 && phases[phases.length - 1][1] - worst[1] >= 8) out.push({
    title: `The ${worst[0]} lagged behind`, plies: [],
    detail: `${worst[1].toFixed(0)}% there, against ${phases[phases.length - 1][1].toFixed(0)}% in the ${phases[phases.length - 1][0]}. ${{ opening: 'Look up the main plans of this opening, not just its moves.', middlegame: 'Practise the key moments of this game until the ideas come quickly.', endgame: 'Basic rook and king-and-pawn endings repay the time fastest.' }[worst[0]]}`,
  })
  if (!out.length) out.push({ title: 'No clear weakness in this game', detail: 'No move was worse than good. Play stronger opposition or a sharper opening to find the next thing to learn.', plies: [] })
  return out
}

const evalTag = (e?: Eval) => {
  const l = e?.lines[0]
  if (!l || e?.terminal === 'checkmate') return ''
  return `[%eval ${l.mate !== undefined ? `#${l.mate}` : ((l.cp ?? 0) / 100).toFixed(2)}]`
}
const esc = (s: string) => s.replace(/["\\]/g, '')

/** PGN with NAGs, evaluations, coach comments and engine alternatives as variations. */
export function annotatedPgn(g: Game, evals: Eval[], r: Review, coach: CoachId): string {
  const tags: Record<string, string | undefined> = {
    Event: 'Game review', Site: g.url ?? '?', Date: g.date ?? '????.??.??', Round: '?', White: g.white.name, Black: g.black.name, Result: g.result,
    WhiteElo: g.white.rating?.toString(), BlackElo: g.black.rating?.toString(), ECO: g.opening?.eco, Opening: g.opening?.name, TimeControl: g.timeControl, Annotator: 'Postmortem (Stockfish 19)',
  }
  const start = g.moves[0].before
  if (start !== new Chess().fen()) { tags.SetUp = '1'; tags.FEN = start }
  const head = Object.entries(tags).filter(([, v]) => v).map(([k, v]) => `[${k} "${esc(v!)}"]`).join('\n')
  const byPly = new Map(r.moves.map(m => [m.ply, m]))
  const parts: string[] = []
  let renumber = true
  g.moves.forEach((m, i) => {
    const [, turn, , , , n] = m.before.split(' ')
    const rv = byPly.get(i + 1)
    parts.push(turn === 'w' ? `${n}.` : renumber ? `${n}...` : '', m.san)
    renumber = false
    const nag = rv && CLASS_INFO[rv.cls].nag
    if (nag) parts.push(`$${nag}`)
    let note = evalTag(evals[i + 1])
    if (rv && (isError(rv.cls) || rv.cls === 'brilliant' || rv.cls === 'great')) {
      const f = facts(g, evals, rv)
      if (f) note += ` ${CLASS_INFO[rv.cls].label}. ${advise(coachById(coach), g, f).sections[0]?.text ?? ''}`
    }
    if (note.trim()) { parts.push(`{ ${note.trim().replace(/[{}]/g, '')} }`); renumber = true }
    if (rv && isError(rv.cls) && evals[i].lines[0]?.pv.length) {
      const sans = toSan(m.before, evals[i].lines[0].pv, 6)
      let num = +n, white = turn === 'w'
      parts.push(`( ${sans.map((s, k) => { const t = white ? `${num}. ${s}` : k ? s : `${num}... ${s}`; if (!white) num++; white = !white; return t }).join(' ')} )`)
      renumber = true
    }
  })
  parts.push(g.result)
  // Wrap long lines, but never inside a [%eval …] tag.
  const body = parts.filter(Boolean).join(' ').replace(/\[%eval /g, '[%eval\u0001').replace(/(.{1,100})(\s|$)/g, '$1\n').replace(/\u0001/g, ' ').trim()
  return `${head}\n\n${body}\n`
}

const h = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** A single self-contained HTML file, readable and printable anywhere. */
export function htmlReport(g: Game, evals: Eval[], r: Review, coachId: CoachId, wins: number[]): string {
  const coach = coachById(coachId), W = 800, H = 160
  const pct = (n: number | null) => (n === null ? '–' : n.toFixed(1))
  const pts = wins.map((w, i) => `${((i / Math.max(1, wins.length - 1)) * W).toFixed(1)},${(H - (w / 100) * H).toFixed(1)}`)
  const notes = r.moves.filter(m => ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(m.cls)).map(m => {
    const f = facts(g, evals, m)
    if (!f) return ''
    const a = advise(coach, g, f)
    return `<article><h3>${Math.ceil(m.ply / 2)}${m.color === 'w' ? '.' : '…'} ${h(m.san)} <small>${CLASS_INFO[m.cls].label} · ${formatScore(evals[m.ply].lines[0], evals[m.ply].terminal)}</small></h3>${a.sections.map(s => `<p><b>${h(s.label)}.</b> ${h(s.text)}</p>`).join('')}</article>`
  }).join('')
  const recs = (c: Color) => recommendations(r, c).map(x => `<li><b>${h(x.title)}.</b> ${h(x.detail)}</li>`).join('')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${h(g.white.name)} – ${h(g.black.name)}</title>
<style>body{font:16px/1.55 Georgia,serif;max-width:800px;margin:40px auto;padding:0 20px;color:#1d211c;background:#fff}h1{font-size:28px;margin:0}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}td,th{padding:5px 8px;border-bottom:1px solid #ddd;text-align:right}td:first-child,th:first-child{text-align:left}small{color:#667;font-weight:400}h3{margin:22px 0 4px}p{margin:4px 0}svg{width:100%;background:#2b2f29;margin:20px 0}article{break-inside:avoid}</style>
<h1>${h(g.white.name)} – ${h(g.black.name)} <small>${h(g.result)}</small></h1><p>${h([g.opening && `${g.opening.eco} ${g.opening.name}`, g.date, g.timeControl].filter(Boolean).join(' · '))}</p>
<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="White's winning chances over the game"><polygon fill="#ecebe4" points="0,${H} ${pts.join(' ')} ${W},${H}"/><line x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#888" stroke-dasharray="4"/></svg>
<table><tr><th></th><th>${h(g.white.name)}</th><th>${h(g.black.name)}</th></tr>
<tr><td>Accuracy</td><td>${pct(r.white.accuracy)}</td><td>${pct(r.black.accuracy)}</td></tr>
<tr><td>Estimated performance (unofficial)</td><td>${r.white.performance ?? '–'}</td><td>${r.black.performance ?? '–'}</td></tr>
${(['opening', 'middlegame', 'endgame'] as Phase[]).map(p => `<tr><td>${p[0].toUpperCase() + p.slice(1)}</td><td>${pct(r.white.phases[p])}</td><td>${pct(r.black.phases[p])}</td></tr>`).join('')}
${CLASSES.map(c => `<tr><td>${CLASS_INFO[c].label}</td><td>${r.white.counts[c]}</td><td>${r.black.counts[c]}</td></tr>`).join('')}</table>
<h2>Key moments</h2>${notes || '<p>No critical moments.</p>'}<h2>What to work on</h2><h3>${h(g.white.name)}</h3><ul>${recs('w')}</ul><h3>${h(g.black.name)}</h3><ul>${recs('b')}</ul>
<p><small>Evaluated by Stockfish 19. Accuracy, move labels and performance use open formulas and are not Chess.com's.</small></p></html>`
}

// ------------------------------------------------------- across the library

export const sameName = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()
export function colorOf(g: Game, names: string[]): Color | null {
  if (names.some(n => sameName(n, g.white.name))) return 'w'
  return names.some(n => sameName(n, g.black.name)) ? 'b' : null
}
const score = (g: Game, c: Color) => (g.result === '1/2-1/2' ? 0.5 : g.result === '1-0' ? +(c === 'w') : g.result === '0-1' ? +(c === 'b') : null)
const avg = (a: (number | null | undefined)[]) => { const v = a.filter((x): x is number => x != null); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null }

export function profile(games: StoredGame[], name: string) {
  const mine = games.flatMap(g => { const c = colorOf(g, [name]); return c && g.review?.complete ? [{ g, c, s: c === 'w' ? g.review.white : g.review.black, moves: g.review.moves.filter(m => m.color === c) }] : [] })
    .sort((a, b) => (a.g.date ?? '').localeCompare(b.g.date ?? '') || a.g.addedAt - b.g.addedAt)
  const all = mine.flatMap(x => x.moves)
  const openings = new Map<string, { name: string; color: Color; games: number; points: number; scored: number; acc: (number | null)[] }>()
  for (const { g, c, s } of mine) {
    const name = (g.opening?.name ?? 'Unknown').split(':')[0], k = c + name
    const o = openings.get(k) ?? { name, color: c, games: 0, points: 0, scored: 0, acc: [] }
    const pt = score(g, c)
    o.games++; o.acc.push(s.phases.opening ?? s.accuracy)
    if (pt !== null) { o.points += pt; o.scored++ }
    openings.set(k, o)
  }
  return {
    games: mine.length, history: mine.map(x => ({ id: x.g.id, date: x.g.date, accuracy: x.s.accuracy, opponent: (x.c === 'w' ? x.g.black : x.g.white).name })),
    accuracy: avg(mine.map(x => x.s.accuracy)), acpl: avg(mine.map(x => x.s.acpl)), performance: avg(mine.map(x => x.s.performance)),
    phases: Object.fromEntries((['opening', 'middlegame', 'endgame'] as Phase[]).map(p => [p, avg(mine.map(x => x.s.phases[p]))])) as Record<Phase, number | null>,
    errorsPer40: all.length ? (all.filter(m => m.cls === 'blunder' || m.cls === 'mistake' || m.cls === 'miss').length / all.length) * 40 : null,
    bestRate: all.length ? (all.filter(m => ['best', 'great', 'brilliant'].includes(m.cls)).length / all.length) * 100 : null,
    themes: themeCounts(all), openings: [...openings.values()].map(o => ({ ...o, accuracy: avg(o.acc) })).sort((a, b) => b.games - a.games),
    points: avg(mine.map(x => score(x.g, x.c))),
  }
}

export interface Puzzle { id: string; fen: string; color: Color; played?: string; playedUci?: string; best: string; bestSan: string; loss: number; theme?: Theme; gameId?: string; title: string }
/** Exercises from real mistakes. `unique` keeps only positions with one clearly best move. */
export function puzzlesFrom(g: StoredGame | Game, r: Review, evals: (Eval | undefined)[], colors: Color[], unique = true): Puzzle[] {
  return r.moves.flatMap(m => {
    if (!colors.includes(m.color) || !['mistake', 'blunder', 'miss'].includes(m.cls) || m.forced || !m.bestUci || !m.bestSan) return []
    const [a, b] = evals[m.ply - 1]?.lines ?? []
    if (unique) {
      if (!a || !b || m.winBefore < 40) return []
      const sign = m.color === 'w' ? 1 : -1
      const v = (l: typeof a) => (l.mate !== undefined ? (l.mate > 0 ? 3000 : -3000) : l.cp ?? 0) * sign
      if (v(a) - v(b) < 120) return []
    }
    const fen = g.moves[m.ply - 1].before
    return [{ id: `${g.id}#${m.ply}`, fen, color: m.color, played: m.san, playedUci: m.uci, best: m.bestUci, bestSan: m.bestSan, loss: m.loss, theme: m.theme, gameId: g.id, title: `${g.white.name} – ${g.black.name}, move ${Math.ceil(m.ply / 2)}` }]
  })
}
