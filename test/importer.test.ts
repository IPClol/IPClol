import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { fetchLichess, findChessCom, gameFromPgn, importUrl, parseGameUrl, recentChessCom, recentLichess, splitPgn } from '../src/chess/importer'

const archive = JSON.parse(readFileSync('test/fixtures/chesscom-archive.json', 'utf8')) as { games: { url: string; pgn: string; rules: string }[] }
const API = 'https://api.chess.com/pub/player/erik/games'
afterEach(() => vi.unstubAllGlobals())
function serve(routes: Record<string, unknown>) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    const v = routes[url]
    if (v === undefined) return new Response('', { status: 404 })
    if (typeof v === 'number') return new Response('', { status: v })
    return new Response(typeof v === 'string' ? v : JSON.stringify(v))
  })
  return calls
}

test.each([
  ['https://www.chess.com/game/live/123456', { site: 'chess.com', kind: 'live', id: '123456' }],
  ['chess.com/game/daily/42?username=erik', { site: 'chess.com', kind: 'daily', id: '42', username: 'erik' }],
  ['https://www.chess.com/analysis/game/live/99/review', { site: 'chess.com', kind: 'live', id: '99' }],
  ['https://www.chess.com/live/game/77', { site: 'chess.com', kind: 'live', id: '77' }],
  ['https://www.chess.com/game/555', { site: 'chess.com', kind: 'any', id: '555' }],
  ['https://lichess.org/abcd1234', { site: 'lichess', id: 'abcd1234' }],
  ['https://lichess.org/abcd1234/black#12', { site: 'lichess', id: 'abcd1234' }],
  ['https://lichess.org/abcd1234wxyz', { site: 'lichess', id: 'abcd1234' }],
])('parses %s', (url, want) => { expect(parseGameUrl(url)).toMatchObject(want) })
test.each(['https://example.com/x', 'https://chess.com.evil.net/game/live/1', 'https://www.chess.com/member/erik', 'https://lichess.org/training', 'https://lichess.org/study/abcd1234', 'not a url at all'])('rejects %s', url => {
  expect(() => parseGameUrl(url)).toThrow()
})

test('every standard game of a real Chess.com archive parses', async () => {
  const std = archive.games.filter(g => g.rules === 'chess' && g.pgn)
  expect(std.length).toBeGreaterThan(30)
  for (const g of std) expect((await gameFromPgn(g.pgn)).moves.length).toBeGreaterThan(0)
}, 60000)
test('PGN details: clocks, headers, comments, variations, several games', async () => {
  const g = await gameFromPgn('[White "A"]\n[Black "B"]\n[WhiteElo "1500"]\n[Result "1-0"]\n[TimeControl "600"]\n\n1. e4 {[%clk 0:09:58.5]} (1. d4 d5) e5 {[%clk 0:09:50]} 2. Nf3 $1 Nc6 3. Bb5 1-0')
  expect(g).toMatchObject({ white: { name: 'A', rating: 1500 }, result: '1-0', opening: { eco: 'C60', name: 'Ruy Lopez' } })
  expect(g.moves.map(m => m.clock)).toEqual([598.5, 590, undefined, undefined, undefined])
  expect(splitPgn('[Event "1"]\r\n\r\n1. e4 *\r\n\r\n[Event "2"]\r\n\r\n1. d4 *\r\n')).toHaveLength(2)
})
test('bad PGNs explain themselves', async () => {
  await expect(gameFromPgn('1. e4 e5 2. Ke4')).rejects.toThrow(/could not be read/)
  await expect(gameFromPgn('[White "A"]\n\n*')).rejects.toThrow(/no moves/)
  await expect(gameFromPgn('[Variant "Atomic"]\n\n1. e4 *')).rejects.toThrow(/Atomic/)
})

test('finds a live game by bisecting monthly archives', async () => {
  const pgn = archive.games[0].pgn
  const month = (from: number) => ({ games: Array.from({ length: 5 }, (_, i) => ({ url: `https://www.chess.com/game/live/${from + i}`, pgn, rules: 'chess', white: { username: 'x' }, black: { username: 'erik' } })) })
  const months = Array.from({ length: 64 }, (_, i) => `${API}/${i}`)
  const calls = serve({ [`${API}/archives`]: { archives: months }, ...Object.fromEntries(months.map((u, i) => [u, i === 20 ? { games: [] } : month(1000 + i * 10)])) })
  const g = await findChessCom({ id: '1093', kind: 'live' }, 'Erik')
  expect(g).toMatchObject({ id: 'chess.com:live/1093', source: 'chess.com', white: { name: 'x' } })
  expect(calls.length).toBeLessThanOrEqual(9)
  await expect(findChessCom({ id: '1099', kind: 'live' }, 'erik')).rejects.toMatchObject({ needsUsername: true })
})
test('finds a daily game, refuses variants, reports API problems', async () => {
  serve({ [`${API}/archives`]: { archives: [`${API}/1`] }, [`${API}/1`]: archive })
  expect((await findChessCom({ id: '29099782', kind: 'daily' }, 'erik')).black.name).toBe('erik')
  const variant = archive.games.find(g => g.rules !== 'chess')!
  await expect(findChessCom({ id: variant.url.split('/').pop()!, kind: 'any' }, 'erik')).rejects.toThrow(/standard chess/)
  expect((await recentChessCom('erik')).length).toBeGreaterThan(20)
  await expect(importUrl('https://www.chess.com/game/live/1', '')).rejects.toMatchObject({ needsUsername: true })
  for (const [code, re] of [[404, /no public record/], [429, /limiting/], [403, /does not allow/], [500, /error \(500\)/]] as const) {
    serve({ [`${API}/archives`]: code })
    await expect(findChessCom({ id: '1', kind: 'live' }, 'erik')).rejects.toThrow(re)
  }
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch') })
  await expect(recentChessCom('erik')).rejects.toThrow(/could not be reached/)
})
test('Lichess export', async () => {
  const pgn = (r: string) => `[Event "Rated Blitz game"]\n[Site "https://lichess.org/abcd1234"]\n[White "ann"]\n[Black "bob"]\n[Result "${r}"]\n[UTCDate "2024.01.02"]\n[UTCTime "10:00:00"]\n\n1. e4 e5 2. Nf3 ${r}\n`
  vi.stubGlobal('fetch', async () => new Response(pgn('1-0')))
  expect(await fetchLichess('abcd1234')).toMatchObject({ id: 'lichess:abcd1234', source: 'lichess', url: 'https://lichess.org/abcd1234' })
  expect((await recentLichess('ann'))[0]).toMatchObject({ white: 'ann', timeClass: 'Blitz', when: Date.UTC(2024, 0, 2, 10) })
  vi.stubGlobal('fetch', async () => new Response(pgn('*')))
  await expect(fetchLichess('abcd1234')).rejects.toThrow(/still being played/)
})
