import { Chess } from 'chess.js'
import { expect, test } from 'vitest'
import { hanging, lineMaterial, load, motifs, numbered, positional, see, toSan } from '../src/chess/tactics'
import { gameFromPgn } from '../src/chess/importer'

test('legal move generation matches known perft counts', () => {
  expect(new Chess().perft(3)).toBe(8902)
  // "Kiwipete": castling, en passant, pins and promotions in one position
  expect(new Chess('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1').perft(3)).toBe(97862)
  expect(new Chess('n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1').perft(3)).toBe(9483)
})
test('special moves, mate and stalemate survive a PGN round trip', async () => {
  const ep = await gameFromPgn('1. e4 a6 2. e5 d5 3. exd6 Nf6 4. dxc7 Nd5 5. cxd8=N Kxd8 6. Nf3 e6 7. Be2 Be7 8. O-O *')
  expect(ep.moves.map(m => m.uci)).toEqual(expect.arrayContaining(['e5d6', 'c7d8n', 'e1g1']))
  const mate = await gameFromPgn('1. f3 e5 2. g4 Qh4# *')
  expect(mate.result).toBe('0-1')
  const stale = await gameFromPgn('[SetUp "1"]\n[FEN "7k/5Q2/8/8/8/8/8/K7 w - - 0 1"]\n\n1. Qf7-g6 *')
  expect(stale.result).toBe('1/2-1/2')
})
test('static exchange evaluation counts recaptures and respects pins', () => {
  expect(see(load('4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1'), 'e5')).toBe(0) // knight for knight
  expect(see(load('4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1'), 'e5')).toBe(3)
  expect(see(load('4k3/8/8/4n3/8/2b2N2/3N4/4K3 b - - 0 1'), 'd2')).toBe(0)
  expect(hanging('4k3/8/8/8/3q4/8/8/3RK3 b - - 0 1', 'b')[0]).toMatchObject({ square: 'd4', type: 'q', gain: 9 })
})
test('motifs: fork, pin, skewer, discovery, back rank', () => {
  expect(motifs('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7')?.fork?.map(f => f.type)).toEqual(['k', 'r'])
  expect(motifs('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5')?.pin).toMatchObject({ front: 'n', back: 'k' })
  expect(motifs('q7/8/8/3k4/8/8/8/4KB2 w - - 0 1', 'f1g2')?.skewer).toMatchObject({ front: 'k', back: 'q' })
  expect(motifs('4k3/8/8/8/4N3/8/8/4RK2 w - - 0 1', 'e4c5')?.discovered?.type).toBe('k')
  expect(motifs('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toMatchObject({ mate: true, backRank: true })
  expect(motifs('6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', 'g5f7')).toMatchObject({ mate: true, smothered: true })
})
test('positional observations', () => {
  const start = new Chess().fen()
  expect(positional(start, 'g1f3', 1)?.develops).toBe(true)
  expect(positional('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1', 20)?.castles).toBe(true)
  expect(positional('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1e2', 20)?.losesCastling).toBe(true)
})
test('engine lines become readable and countable', () => {
  const fen = '4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 7'
  expect(toSan(fen, ['f3e5', 'e8e7', 'zzzz'])).toEqual(['Nxe5', 'Ke7'])
  expect(numbered('4k3/8/8/8/8/8/8/4K3 b - - 0 7', ['Ke7', 'Ke2'])).toBe('7… Ke7 8. Ke2')
  expect(lineMaterial(fen, ['f3e5', 'e8e7'], 'w')).toBe(3)
})
