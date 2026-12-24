import { expect, test } from 'vitest'
import { gameFromPgn } from '../src/chess/importer'
import { buildReview, classify, isSacrifice, phaseAt, type ClassifyInput } from '../src/chess/review'
import { formatScore, gameAccuracy, moveAccuracy, winFor, winFromCp, winWhite } from '../src/chess/score'
import { COACHES, advise, facts } from '../src/chess/coach'
import { annotatedPgn, htmlReport, profile, puzzlesFrom, recommendations } from '../src/chess/report'
import { loadBook } from '../src/chess/openings'
import type { Eval } from '../src/chess/types'

const cp = (n: number, ...pv: string[]): Eval => ({ depth: 16, lines: [{ cp: n, pv }] })
const base: ClassifyInput = { book: false, legal: 30, isBest: false, loss: 0, winBefore: 50, winAfter: 50, winSecond: 48, sacrifice: false, gift: 0, obvious: false, missedMate: false }

test('win probability is symmetric and monotonic', () => {
  expect(winFromCp(0)).toBe(50)
  expect(winFromCp(100) + winFromCp(-100)).toBeCloseTo(100)
  expect(winFromCp(300)).toBeGreaterThan(winFromCp(200))
  expect(winWhite({ mate: -3, pv: [] })).toBe(0)
  expect(winFor({ mate: -3, pv: [] }, 'b')).toBe(100)
  expect([formatScore({ cp: -52, pv: [] }), formatScore({ mate: -3, pv: [] }), formatScore({ cp: 0, pv: [] })]).toEqual(['−0.52', '-M3', '0.00'])
})
test('move and game accuracy', () => {
  expect(moveAccuracy(0)).toBe(100)
  expect(moveAccuracy(10)).toBeCloseTo(64.58, 1)
  expect(moveAccuracy(100)).toBe(0)
  const wins = Array(21).fill(50), even = Array(20).fill(100)
  expect(gameAccuracy(wins, even, () => true)).toBeCloseTo(100)
  const slip = [...even]; slip[7] = 10
  expect(gameAccuracy(wins, slip, () => true)!).toBeLessThan(90)
  expect(gameAccuracy(wins, slip, i => i % 2 === 0)).toBeCloseTo(100) // the other player's slip
  expect(gameAccuracy([], [], () => true)).toBeNull()
})
test.each<[string, Partial<ClassifyInput>]>([
  ['book', { book: true, loss: 30 }],
  ['best', { isBest: true }],
  ['best', { legal: 1, loss: 0, winSecond: undefined }],
  ['great', { isBest: true, winSecond: 30 }],
  ['best', { isBest: true, winSecond: 30, obvious: true }],
  ['best', { isBest: true, winBefore: 5, winAfter: 5, winSecond: 0 }],
  ['brilliant', { isBest: true, sacrifice: true, winBefore: 70, winAfter: 70 }],
  ['best', { isBest: true, sacrifice: true, winBefore: 100, winAfter: 100, winSecond: 99 }],
  ['excellent', { loss: 1.9 }], ['good', { loss: 4.9 }], ['inaccuracy', { loss: 9.9 }], ['mistake', { loss: 19.9 }], ['blunder', { loss: 20 }],
  ['miss', { loss: 22, winBefore: 80, winAfter: 58, gift: 25 }],
  ['blunder', { loss: 55, winBefore: 80, winAfter: 25, gift: 25 }],
  ['miss', { loss: 12, winBefore: 100, winAfter: 88, missedMate: true }],
])('classifies as %s for %o', (want, x) => { expect(classify({ ...base, ...x })).toBe(want) })

test('sacrifices', () => {
  const opera = 'rn2kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10'
  expect(isSacrifice(opera, 'c3b5')).toBe(true)
  expect(isSacrifice(opera, 'c4e2')).toBe(false)
  expect(isSacrifice('4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1', 'f3e5')).toBe(false) // an even trade
})
test('phases only move forward', () => {
  expect(phaseAt('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1, 'opening')).toBe('opening')
  expect(phaseAt('4k3/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w - - 0 1', 20, 'opening')).toBe('endgame')
  expect(phaseAt('rnbqkbnr/8/8/8/8/8/8/RNBQKBNR w - - 0 1', 60, 'endgame')).toBe('endgame')
})

const blunderGame = async () => {
  const g = await gameFromPgn('[White "Ann"]\n[Black "Bob"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Nxe5 Nxe5 4. d4 Ng6 0-1')
  const evals = [cp(30, 'e2e4'), cp(30, 'e7e5'), cp(30, 'g1f3'), cp(30, 'b8c6'), cp(35, 'f1b5'), cp(-420, 'c6e5', 'd2d4', 'e5g6'), cp(-420, 'd2d4', 'e5g6'), cp(-420, 'e5g6'), cp(-410, 'f1c4')]
  return { g, evals, r: buildReview(g, evals, await loadBook()) }
}
test('a hung knight is named, explained from the engine line, and offered as practice', async () => {
  const { g, evals, r } = await blunderGame()
  const m = r.moves[4]
  expect(m).toMatchObject({ san: 'Nxe5', cls: 'blunder', theme: 'hung-piece', bestSan: 'Bb5' })
  expect(r.white.accuracy!).toBeLessThan(r.black.accuracy!)
  expect(r.turningPoints).toEqual([5])
  for (const c of COACHES) {
    const a = advise(c, g, facts(g, evals, m)!), text = a.sections.map(s => s.text).join(' ')
    expect(a.sections).toHaveLength(4)
    expect(text).toContain('knight on e5'); expect(text).toContain('Bb5')
  }
  expect(new Set(COACHES.map(c => advise(c, g, facts(g, evals, m)!).headline)).size).toBe(4)
  expect(recommendations(r, 'w')[0].title).toBe('Pieces left hanging')
  expect(puzzlesFrom(g, r, evals, ['w'], false)[0]).toMatchObject({ best: 'f1b5', fen: g.moves[4].before })
  const p = profile([{ ...g, evals, review: r }], 'ann')
  expect(p).toMatchObject({ games: 1, points: 0 }); expect(p.themes[0][0]).toBe('hung-piece')
})
test('annotated PGN can be read back with the same moves', async () => {
  const { g, evals, r } = await blunderGame(), pgn = annotatedPgn(g, evals, r, 'cat')
  expect(pgn).toMatch(/Nxe5 \$4/); expect(pgn).toContain('[%eval -4.20]')
  expect((await gameFromPgn(pgn)).moves.map(m => m.uci)).toEqual(g.moves.map(m => m.uci))
})
test('HTML report escapes names', async () => {
  const { g, evals, r } = await blunderGame()
  g.white.name = '<script>x</script>'
  expect(htmlReport(g, evals, r, 'teacher', evals.map(() => 50))).not.toContain('<script>')
})
test('partial evaluations give a partial review; threefold repetition is a draw', async () => {
  const { g, evals } = await blunderGame(), book = await loadBook()
  const part = buildReview(g, evals.map((e, i) => (i < 4 ? e : undefined)), book)
  expect(part.complete).toBe(false); expect(part.moves).toHaveLength(3)
  const rep = await gameFromPgn('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 1/2-1/2')
  const r = buildReview(rep, rep.moves.map(() => cp(300, 'a2a3')).concat(cp(300, 'a2a3')), book)
  expect(r.moves.at(-1)!.winAfter).toBe(50)
})
