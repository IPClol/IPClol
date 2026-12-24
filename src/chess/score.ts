import type { Color, Eval, Line } from './types'

/**
 * Win probability for White, 0–100. Logistic fit published by Lichess
 * (https://lichess.org/page/accuracy), measured on real games.
 */
export const winFromCp = (cp: number) => 100 / (1 + Math.exp(-0.00368208 * cp))

export function winWhite(l: Line): number {
  if (l.mate !== undefined) return l.mate > 0 ? 100 : 0
  return Math.abs(l.cp ?? 0) >= 10000 ? (l.cp! > 0 ? 100 : 0) : winFromCp(l.cp ?? 0)
}
export const winFor = (l: Line, c: Color) => (c === 'w' ? winWhite(l) : 100 - winWhite(l))

/** Centipawns from White's view, capped so that decided positions don't swamp averages. */
export const cpCapped = (l: Line) =>
  l.mate !== undefined ? (l.mate > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, l.cp ?? 0))

export function formatScore(l?: Line, terminal?: Eval['terminal']): string {
  if (terminal === 'checkmate') return '#'
  if (!l) return '…'
  if (l.mate !== undefined) return `${l.mate < 0 ? '-' : ''}M${Math.abs(l.mate)}`
  const v = (l.cp ?? 0) / 100
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(Math.abs(v) >= 10 ? 1 : 2)
}

/** Accuracy of a single move from the win % it gave away (Lichess formula). */
export const moveAccuracy = (loss: number) =>
  Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669 + 1))

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
const stdev = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))) }

/**
 * Game accuracy = average of (a) the mean weighted by how volatile the position was and
 * (b) the harmonic mean, which punishes single disasters. `wins` is White's win % at every
 * position (n+1 entries); `acc` holds one accuracy per move. Same shape as Lichess's method.
 */
export function gameAccuracy(wins: number[], acc: (number | null)[], pick: (i: number) => boolean): number | null {
  const size = Math.max(2, Math.min(8, Math.floor(acc.length / 10)))
  const chosen: { a: number; w: number }[] = []
  acc.forEach((a, i) => {
    if (a === null || !pick(i)) return
    const end = Math.max(size, i + 2)
    const window = wins.slice(end - size, end)
    chosen.push({ a, w: Math.max(0.5, Math.min(12, stdev(window))) })
  })
  if (!chosen.length) return null
  const weighted = chosen.reduce((s, x) => s + x.a * x.w, 0) / chosen.reduce((s, x) => s + x.w, 0)
  const harmonic = chosen.length / chosen.reduce((s, x) => s + 1 / Math.max(1, x.a), 0)
  return (weighted + harmonic) / 2
}

/**
 * Unofficial performance estimate. Average centipawn loss is mapped with a widely used
 * fit (3100·e^(−0.01·ACPL)); because one game is a small sample, it is then shrunk
 * towards the player's listed rating (or 1500) with the weight of 30 moves.
 */
export function performance(acpl: number, moves: number, rating?: number): number | null {
  if (moves < 8) return null
  const raw = 3100 * Math.exp(-0.01 * acpl)
  const w = moves / (moves + 30)
  return Math.round((raw * w + (rating ?? 1500) * (1 - w)) / 50) * 50
}
