import type { Square } from 'chess.js'
import { inBook } from './openings'
import { cpCapped, gameAccuracy, moveAccuracy, performance, winFor, winWhite } from './score'
import { VAL, hanging, lineMaterial, load, motifs, other, play, positional, see, toSan } from './tactics'
import type { Color, Eval, Game, MoveClass, MoveReview, Phase, Review, SideStats, Theme } from './types'

export const CLASSES: MoveClass[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder']
export const isError = (c: MoveClass) => c === 'inaccuracy' || c === 'mistake' || c === 'miss' || c === 'blunder'

/** Win-% thresholds. Everything the classifier decides comes from these numbers. */
export const T = {
  excellent: 2, good: 5, inaccuracy: 10, mistake: 20, // upper bounds of each band
  onlyMove: 15, // a "great" move beats the second choice by at least this
  opportunity: 10, // the opponent's last move gave away at least this
  decided: 97, // positions this one-sided earn no !! or !
}

export function phaseAt(fen: string, ply: number, previous: Phase): Phase {
  if (previous === 'endgame') return 'endgame'
  const rows = fen.split(' ')[0].split('/')
  const pieces = rows.join('').replace(/[^nbrq]/gi, '').length
  if (pieces <= 6) return 'endgame'
  if (previous === 'middlegame') return previous
  const backRank = (row: string, set: RegExp) => (row.match(set) ?? []).length
  return pieces <= 10 || ply > 30 || backRank(rows[7], /[NBRQK]/g) < 4 || backRank(rows[0], /[nbrqk]/g) < 4 ? 'middlegame' : 'opening'
}

/**
 * True when the move knowingly gives up material: a piece that captured can be taken for a net
 * loss (say, knight for two pawns), or something worth two points or more is left to be taken. With `movedOnly`, just the moved piece counts, not others left hanging.
 */
export function isSacrifice(fen: string, uci: string, movedOnly = false): boolean {
  const c = load(fen), me = c.turn() as Color
  let m
  try { m = play(c, uci) } catch { return false }
  if (m.promotion) return false
  const paid = m.captured ? VAL[m.captured] : 0
  const offered = c.board().flat().reduce((best, p) => {
    if (!p || p.color !== me || (movedOnly && p.square !== m.to) || p.type === 'p' || p.type === 'k' || !c.isAttacked(p.square, other(me))) return best
    const loss = see(c, p.square)
    return Math.max(best, p.square === m.to && paid && loss >= 2 && loss > paid ? 2 : loss - paid)
  }, 0)
  return offered >= 2
}

const key4 = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

export interface ClassifyInput {
  book: boolean
  legal: number
  isBest: boolean
  loss: number
  winBefore: number
  winAfter: number
  /** Mover's win % with the engine's second choice, if there is one. */
  winSecond?: number
  sacrifice: boolean
  /** Win % the opponent's previous move gave away. */
  gift: number
  /** Recaptures and plain captures of loose pieces: right, but not hard to find. */
  obvious: boolean
  missedMate: boolean
}

export function classify(x: ClassifyInput): MoveClass {
  if (x.book) return 'book'
  if (x.legal === 1) return 'best'
  const contested = (x.winSecond ?? 0) < T.decided
  if (x.sacrifice && contested && x.loss < T.excellent && x.winAfter >= 45) return 'brilliant'
  if (x.isBest) {
    const only = x.winSecond !== undefined && x.winBefore - x.winSecond >= T.onlyMove
    return only && contested && !x.obvious && x.legal > 3 && x.winAfter >= 40 ? 'great' : 'best'
  }
  // A miss: the opponent slipped (or a mate was there), the chance went by, but the game isn't lost by it.
  const chance = (x.gift >= T.opportunity && x.winBefore >= 60) || x.missedMate
  if (chance && x.loss >= T.opportunity && x.winAfter >= 40) return 'miss'
  if (x.loss < T.excellent) return 'excellent'
  if (x.loss < T.good) return 'good'
  if (x.loss < T.inaccuracy) return 'inaccuracy'
  if (x.loss < T.mistake) return 'mistake'
  return 'blunder'
}

/** Which kind of error was it? Drives coaching, recurring-mistake detection and puzzles. */
function themeOf(g: Game, i: number, ev: Eval[], phase: Phase, gave: number, chance: boolean): Theme {
  const m = g.moves[i], me = m.before.split(' ')[1] as Color
  const best = ev[i].lines[0], after = ev[i + 1].lines[0]
  const mateFor = (l: typeof best) => l?.mate !== undefined && (l.mate > 0) === (me === 'w')
  const mateAgainst = (l: typeof best) => l?.mate !== undefined && !mateFor(l)
  if (mateFor(best) && !mateFor(after)) return 'missed-mate'
  if (mateAgainst(after) && !mateAgainst(best)) return 'allowed-mate'
  const bm = best?.pv[0] ? motifs(m.before, best.pv[0]) : null
  const reply = after?.pv[0] ? motifs(m.after, after.pv[0]) : null
  const lost = after ? -lineMaterial(m.after, after.pv, me) : 0
  const could = best ? lineMaterial(m.before, best.pv, me) : 0
  const missed = (): Theme | undefined => {
    if (!bm || could < (chance ? 1 : 2)) return
    if (bm.captured && bm.wins >= 1) return 'missed-capture'
    return bm.fork ? 'missed-fork' : bm.pin || bm.skewer ? 'missed-pin' : 'missed-tactic'
  }
  const first = chance && missed()
  if (first) return first
  if (reply && (lost >= 2 || (lost >= 1 && gave >= T.inaccuracy))) {
    if (reply.captured && reply.wins >= 2 && hanging(m.after, me).some(h => h.square === reply.to)) return 'hung-piece'
    return reply.fork ? 'allowed-fork' : 'allowed-tactic'
  }
  const later = missed()
  if (later) return later
  const pos = positional(m.before, m.uci, i + 1, g.moves[i - 2]?.uci.slice(2, 4))
  if (phase === 'endgame') return 'endgame'
  if (pos?.weakensKing || pos?.losesCastling) return 'king-safety'
  if (phase === 'opening' && (pos?.earlyQueen || pos?.sameTwice || (bm && positional(m.before, best.pv[0], i + 1)?.develops))) return 'development'
  if (pos?.doubles || pos?.isolates) return 'pawn-structure'
  return 'positional'
}

// The chess.js work per move only depends on the two evaluations around it, so progress updates stay cheap.
interface Static { a: Eval; legal: number; sacrifice: boolean; obvious: boolean; theme?: Theme }
const memo = new WeakMap<Eval, Static>()

/** Pure function from game + engine evaluations to the whole review. Accepts partial evaluations. */
export function buildReview(game: Game, raw: (Eval | undefined)[], book: Record<string, string>): Review {
  const seen = new Map<string, number>()
  const fens = [game.moves[0].before, ...game.moves.map(m => m.after)]
  const evals = raw.map((e, i): Eval | undefined => {
    const k = key4(fens[i]), n = (seen.get(k) ?? 0) + 1
    seen.set(k, n)
    // The engine sees single positions, so threefold repetition has to be applied here.
    return n >= 3 && e && !e.terminal ? { ...e, lines: [{ cp: 0, pv: [] }] } : e
  })
  const moves: MoveReview[] = []
  const acc: (number | null)[] = []
  let phase: Phase = 'opening', theory = true, gift = 0
  for (const [i, m] of game.moves.entries()) {
    const me = m.before.split(' ')[1] as Color, a = evals[i], b = evals[i + 1]
    phase = phaseAt(m.before, i + 1, phase)
    theory = theory && inBook(book, m.after)
    if (!a?.lines[0] || !b?.lines[0]) { acc.push(null); gift = 0; continue }
    const best = a.lines[0], bestUci = best.pv[0]
    const isBest = m.uci === bestUci || b.terminal === 'checkmate'
    const winBefore = winFor(best, me)
    const winAfter = winFor(b.lines[0], me)
    // Searches of two positions never agree perfectly; the engine's own choice loses nothing by definition.
    const loss = isBest ? 0 : Math.max(0, winBefore - winAfter)
    const sign = me === 'w' ? 1 : -1
    const cpl = isBest ? 0 : Math.max(0, (cpCapped(best) - cpCapped(b.lines[0])) * sign)
    let st = memo.get(b)
    if (st?.a !== a) {
      const prev = game.moves[i - 1], c = load(m.before), to = m.uci.slice(2, 4) as Square
      st = {
        a, legal: c.moves().length, sacrifice: loss < T.excellent && isSacrifice(m.before, m.uci, !isBest),
        obvious: m.san.endsWith('#') || m.san.includes('x') && ((!!prev?.san.includes('x') && prev.uci.slice(2, 4) === to) || see(c, to) >= 2),
      }
      memo.set(b, st)
    }
    const mate = (l?: typeof best) => l?.mate !== undefined && l.mate * sign > 0
    const cls = classify({
      // Being a named gambit does not excuse a move that simply loses.
      book: theory && loss < T.inaccuracy, legal: st.legal, isBest, loss, winBefore, winAfter,
      winSecond: a.lines[1] && winFor(a.lines[1], me),
      sacrifice: st.sacrifice, gift, obvious: st.obvious,
      missedMate: mate(best) && !mate(b.lines[0]) && b.terminal !== 'checkmate',
    })
    const accuracy = moveAccuracy(loss)
    acc.push(accuracy)
    moves.push({
      ply: i + 1, color: me, san: m.san, uci: m.uci, cls, phase, winBefore, winAfter, loss, cpl, accuracy, bestUci,
      bestSan: bestUci && toSan(m.before, [bestUci])[0], forced: st.legal === 1,
      theme: isError(cls) ? (st.theme ??= themeOf(game, i, evals as Eval[], phase, loss, cls === 'miss')) : undefined,
    })
    gift = loss
  }

  const wins = evals.map(e => (e?.lines[0] ? winWhite(e.lines[0]) : 50))
  const side = (c: Color): SideStats => {
    const mine = moves.filter(m => m.color === c)
    const idx = (i: number) => game.moves[i].before.split(' ')[1] === c
    const counts = Object.fromEntries(CLASSES.map(k => [k, 0])) as Record<MoveClass, number>
    mine.forEach(m => counts[m.cls]++)
    const byPly = new Map(moves.map(m => [m.ply, m.phase]))
    const phases = Object.fromEntries((['opening', 'middlegame', 'endgame'] as Phase[]).map(p =>
      [p, gameAccuracy(wins, acc, i => idx(i) && byPly.get(i + 1) === p)])) as SideStats['phases']
    const acpl = mine.length ? mine.reduce((s, m) => s + m.cpl, 0) / mine.length : null
    return {
      accuracy: gameAccuracy(wins, acc, idx), acpl, counts, phases,
      performance: acpl === null ? null : performance(acpl, mine.length, (c === 'w' ? game.white : game.black).rating),
    }
  }
  return {
    moves, white: side('w'), black: side('b'),
    turningPoints: moves.filter(m => m.loss >= T.inaccuracy).sort((a, b) => b.loss - a.loss).slice(0, 6).map(m => m.ply),
    complete: raw.length === fens.length && raw.every(Boolean),
  }
}

/** Positions worth replaying: real errors with a clearly best answer. */
export function keyMoments(r: Review, color?: Color) {
  return r.moves.filter(m => (!color || m.color === color) && !m.forced && m.bestUci && (m.cls === 'mistake' || m.cls === 'blunder' || m.cls === 'miss'))
}

