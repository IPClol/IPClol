import { Chess, type PieceSymbol, type Square } from 'chess.js'
import type { Color } from './types'

export const VAL: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
export const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')

export const load = (fen: string) => new Chess(fen, { skipValidation: true })
/** Same position with the given side to move (a "null move"). */
export function withTurn(fen: string, c: Color) {
  const f = fen.split(' ')
  if (f[1] !== c) { f[1] = c; f[3] = '-' }
  return f.join(' ')
}
export function play(c: Chess, uci: string) {
  return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
}
/** Converts engine UCI moves to SAN, stopping at the first one that doesn't fit. */
export function toSan(fen: string, pv: string[], max = 99): string[] {
  const c = load(fen), out: string[] = []
  for (const m of pv.slice(0, max)) {
    try { out.push(play(c, m).san) } catch { break }
  }
  return out
}
/** "14. Nf3 Nc6 15. Bb5" */
export function numbered(fen: string, sans: string[]) {
  const f = fen.split(' ')
  let n = Number(f[5]) || 1, white = f[1] === 'w'
  return sans.map((s, i) => {
    const t = white ? `${n}. ${s}` : i === 0 ? `${n}… ${s}` : s
    if (!white) n++
    white = !white
    return t
  }).join(' ')
}

/** Static exchange evaluation: material the side to move wins by capturing on `sq` (0 if none). */
export function see(c: Chess, sq: Square): number {
  const target = c.get(sq)
  if (!target || target.color === c.turn() || target.type === 'k') return 0
  const from = c.attackers(sq, c.turn()).sort((a, b) => VAL[c.get(a)!.type] - VAL[c.get(b)!.type])
  for (const a of from) {
    let m
    try { m = c.move({ from: a, to: sq, promotion: 'q' }) } catch { continue } // pinned
    const gain = VAL[target.type] + (m.promotion ? 8 : 0) - see(c, sq)
    c.undo()
    return Math.max(0, gain)
  }
  return 0
}

export interface Hanging { square: Square; type: PieceSymbol; gain: number }
/** Pieces of `side` (not pawns, by default) that the opponent could win right now. */
export function hanging(fen: string, side: Color, min = 2): Hanging[] {
  const c = load(withTurn(fen, other(side)))
  return c.board().flat().flatMap(p => {
    if (!p || p.color !== side || p.type === 'k' || !c.isAttacked(p.square, other(side))) return []
    const gain = see(c, p.square)
    return gain >= min ? [{ square: p.square, type: p.type, gain }] : []
  }).sort((a, b) => b.gain - a.gain)
}

export function material(fen: string, side: Color) {
  let m = 0
  for (const ch of fen.split(' ')[0]) {
    const v = ch.toLowerCase() === 'k' ? 0 : VAL[ch.toLowerCase() as PieceSymbol] ?? 0
    m += (ch === ch.toUpperCase()) === (side === 'w') ? v : -v
  }
  return m
}

/** Material `side` nets over an engine line, measured where the captures stop. */
export function lineMaterial(fen: string, pv: string[], side: Color, max = 10): number {
  const c = load(fen), start = material(fen, side)
  let settled = 0
  for (const [i, u] of pv.slice(0, max).entries()) {
    let m
    try { m = play(c, u) } catch { break }
    const last = i === Math.min(pv.length, max) - 1
    // A capture that can be answered on the same square isn't settled yet.
    if (!m.captured || last || see(c, m.to) === 0) settled = material(c.fen(), side) - start
  }
  return settled
}

const DIRS: Record<string, number[][]> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
}
DIRS.q = [...DIRS.b, ...DIRS.r]
const step = (sq: Square, [dx, dy]: number[], n: number) => {
  const f = sq.charCodeAt(0) + dx * n, r = Number(sq[1]) + dy * n
  return f < 97 || f > 104 || r < 1 || r > 8 ? null : (String.fromCharCode(f) + r) as Square
}

export interface Motifs {
  piece: PieceSymbol
  from: Square
  to: Square
  captured?: PieceSymbol
  promotion?: PieceSymbol
  check: boolean
  mate: boolean
  backRank: boolean
  smothered: boolean
  castle: boolean
  /** Net material the capture itself wins, after recaptures. */
  wins: number
  fork?: { square: Square; type: PieceSymbol }[]
  pin?: { front: PieceSymbol; back: PieceSymbol; square: Square }
  skewer?: { front: PieceSymbol; back: PieceSymbol; square: Square }
  discovered?: { type: PieceSymbol; square: Square }
  threat?: { type: PieceSymbol; square: Square }
  /** An own piece that was hanging and no longer is. */
  saves?: Hanging
}

export function motifs(fen: string, uci: string): Motifs | null {
  const c = load(fen), me = c.turn() as Color, foe = other(me)
  let m
  const from = uci.slice(0, 2) as Square, to = uci.slice(2, 4) as Square
  const wins = c.get(to) ? see(c, to) : 0
  const before = c.board().flat().filter(p => p?.color === foe).map(p => p!.square)
    .map(s => [s, c.attackers(s, me)] as const)
  try { m = play(c, uci) } catch { return null }
  const piece = (m.promotion ?? m.piece) as PieceSymbol
  const out: Motifs = {
    piece: m.piece, from, to, captured: m.captured, promotion: m.promotion,
    check: c.isCheck(), mate: c.isCheckmate(), backRank: false, smothered: false,
    castle: m.flags.includes('k') || m.flags.includes('q'), wins,
  }
  if (out.mate) {
    const k = c.findPiece({ type: 'k', color: foe })[0]
    out.backRank = k[1] === (foe === 'w' ? '1' : '8') && (piece === 'r' || piece === 'q') && to[1] === k[1]
    out.smothered = piece === 'n' && DIRS.q.every(d => { const s = step(k, d, 1); return !s || c.get(s)?.color === foe })
    return out
  }
  const safe = see(c, to) === 0

  if (safe) {
    const nullFen = withTurn(c.fen(), me)
    const targets = c.board().flat().filter(p => p && p.color === foe && c.attackers(p.square, me).includes(to))
      .filter(p => {
        if (p!.type === 'k') return true
        if (p!.type === 'p') return false
        return VAL[p!.type] > VAL[piece] || see(load(nullFen), p!.square) >= 2
      }).map(p => ({ square: p!.square, type: p!.type })).sort((a, b) => VAL[b.type] - VAL[a.type])
    if (targets.length >= 2) out.fork = targets
    else if (targets.length === 1 && targets[0].type !== 'k') out.threat = targets[0]
  }

  if (safe) for (const d of DIRS[piece] ?? []) {
    let front, frontSq: Square | undefined, back
    for (let n = 1; n < 8; n++) {
      const s = step(to, d, n)
      if (!s) break
      const p = c.get(s)
      if (!p) continue
      if (p.color === me) break
      if (!front) { front = p; frontSq = s } else { back = p; break }
    }
    if (!front || !back || !frontSq || front.type === 'p') continue
    if (VAL[back.type] > VAL[front.type] && VAL[back.type] >= 5 && VAL[back.type] > VAL[piece])
      out.pin ??= { front: front.type, back: back.type, square: frontSq }
    else if (VAL[front.type] > VAL[back.type] && VAL[back.type] >= 3 && VAL[front.type] > VAL[piece])
      out.skewer ??= { front: front.type, back: back.type, square: frontSq }
  }

  for (const [s, was] of before) {
    const p = c.get(s)
    if (!p || p.color !== foe || p.type === 'p') continue
    const fresh = c.attackers(s, me).find(a => a !== to && !was.includes(a))
    if (fresh && (p.type === 'k' || VAL[p.type] > VAL[c.get(fresh)!.type] || see(load(withTurn(c.fen(), me)), s) >= 2)) {
      out.discovered = { type: p.type, square: s }
      break
    }
  }

  const was = hanging(fen, me)[0]
  if (was && !hanging(c.fen(), me).some(h => h.gain >= was.gain)) out.saves = was
  return out
}

/** Static, rules-of-thumb observations about a move. Only used as colour next to engine facts. */
export interface Positional {
  develops: boolean
  castles: boolean
  losesCastling: boolean
  earlyQueen: boolean
  sameTwice: boolean
  weakensKing: boolean
  doubles: boolean
  isolates: boolean
  passes: boolean
  openFile?: 'open' | 'half-open'
  outpost: boolean
  centre: boolean
  trade: boolean
}

export function positional(fen: string, uci: string, ply: number, prevOwnTo?: string): Positional | null {
  const c = load(fen), me = c.turn() as Color
  let m
  try { m = play(c, uci) } catch { return null }
  const home = me === 'w' ? '1' : '8', opening = ply <= 24
  const pawns = (x: Chess, col: Color) => x.findPiece({ type: 'p', color: col })
  const onFile = (ps: Square[], f: string) => ps.filter(s => s[0] === f)
  const own = pawns(c, me), foes = pawns(c, other(me)), was = pawns(load(fen), me)
  const file = m.to[0], rank = Number(m.to[1]), fwd = me === 'w' ? 1 : -1
  const near = (f: string) => [-1, 1].map(d => String.fromCharCode(f.charCodeAt(0) + d))
  const isolated = (ps: Square[]) => ps.filter(s => !ps.some(o => near(s[0]).includes(o[0]))).length
  const doubled = (ps: Square[]) => ps.length - new Set(ps.map(s => s[0])).size
  const ahead = (s: Square) => (Number(s[1]) - rank) * fwd > 0
  const pawnGuard = (s: Square[], col: Color) => s.some(p => near(file).includes(p[0]) && Number(p[1]) === rank - (col === 'w' ? 1 : -1))
  const king = c.findPiece({ type: 'k', color: me })[0]
  const rights = (f: string) => [...f.split(' ')[2]].filter(x => (x === x.toUpperCase()) === (me === 'w') && x !== '-').length
  const castle = /[kq]/.test(m.flags)
  return {
    develops: opening && 'nb'.includes(m.piece) && m.from[1] === home,
    castles: castle,
    losesCastling: !castle && m.piece === 'k' && rights(fen) > 0,
    earlyQueen: ply <= 12 && m.piece === 'q' && !m.captured,
    sameTwice: ply <= 16 && m.piece !== 'p' && m.from === prevOwnTo && !m.captured,
    weakensKing: m.piece === 'p' && !m.captured && king[1] === home && Math.abs(king.charCodeAt(0) - file.charCodeAt(0)) <= 1 && 'abcfgh'.includes(king[0]),
    doubles: m.piece === 'p' && doubled(own) > doubled(was),
    isolates: m.piece === 'p' && isolated(own) > isolated(was),
    passes: m.piece === 'p' && !foes.some(p => [file, ...near(file)].includes(p[0]) && ahead(p)),
    openFile: m.piece === 'r' && !onFile(own, file).length ? (onFile(foes, file).length ? 'half-open' : 'open') : undefined,
    outpost: m.piece === 'n' && (me === 'w' ? rank >= 4 && rank <= 6 : rank <= 5 && rank >= 3) && pawnGuard(own, me)
      && !foes.some(p => near(file).includes(p[0]) && ahead(p)),
    centre: ['d4', 'e4', 'd5', 'e5'].includes(m.to) && m.piece === 'p',
    trade: !!m.captured && VAL[m.captured] >= 3 && Math.abs(VAL[m.captured] - VAL[m.piece]) <= 0,
  }
}
