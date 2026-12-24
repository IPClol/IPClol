import { Chess } from 'chess.js'
import { findOpening, loadBook } from './openings'
import type { Game } from './types'

export class ImportError extends Error {
  constructor(message: string, readonly needsUsername = false) { super(message) }
}

export type ParsedUrl =
  | { site: 'chess.com'; kind: 'live' | 'daily' | 'any'; id: string; username?: string }
  | { site: 'lichess'; id: string }

export function parseGameUrl(input: string): ParsedUrl {
  let u: URL
  try { u = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`) }
  catch { throw new ImportError('That does not look like a link. Paste a full Chess.com or Lichess game URL.') }
  const host = u.hostname.replace(/^www\./, '').toLowerCase()
  if (host === 'chess.com' || host.endsWith('.chess.com')) {
    const m = u.pathname.match(/\/(?:game|analysis\/game|analysis)\/(live|daily)\/(\d+)/)
      ?? u.pathname.match(/\/(live|daily)\/game\/(\d+)/)
    if (m) return { site: 'chess.com', kind: m[1] as 'live' | 'daily', id: m[2], username: u.searchParams.get('username') ?? undefined }
    const bare = u.pathname.match(/\/game\/(\d+)/)
    if (bare) return { site: 'chess.com', kind: 'any', id: bare[1], username: u.searchParams.get('username') ?? undefined }
    throw new ImportError('This Chess.com link is not a finished game. It should look like chess.com/game/live/123456789.')
  }
  if (host === 'lichess.org') {
    const m = u.pathname.match(/^\/(?:game\/export\/|embed\/(?:game\/)?)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:\/(?:white|black))?\/?$/)
    if (m && !RESERVED.has(m[1].toLowerCase())) return { site: 'lichess', id: m[1] }
    throw new ImportError('This Lichess link is not a game. It should look like lichess.org/abcd1234. Studies can be exported as PGN and pasted here.')
  }
  throw new ImportError('Only Chess.com and Lichess links are supported. For other sites, paste the PGN.')
}
// 8-letter Lichess pages that would otherwise look like game ids.
const RESERVED = new Set(['analysis', 'training', 'practice', 'features', 'about-us', 'variants'])

// ---------------------------------------------------------------- PGN

export function splitPgn(text: string): string[] {
  const t = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim()
  if (!t) return []
  // A new game starts at a tag line that follows a non-tag line.
  const out: string[] = []
  let cur: string[] = [], inMoves = false
  for (const line of t.split('\n')) {
    const tag = /^\s*\[\w+\s+"/.test(line)
    if (tag && inMoves) { out.push(cur.join('\n')); cur = []; inMoves = false }
    if (!tag && line.trim()) inMoves = true
    cur.push(line)
  }
  out.push(cur.join('\n'))
  return out.map(g => g.trim()).filter(Boolean)
}

const hash = (s: string) => {
  let h = 5381, g = 52711
  for (let i = 0; i < s.length; i++) { h = (h * 33) ^ s.charCodeAt(i); g = (g * 31) ^ s.charCodeAt(i) }
  return (h >>> 0).toString(36) + (g >>> 0).toString(36)
}
const clockSeconds = (comment: string) => {
  const m = comment.match(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/)
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : undefined
}
const rating = (s?: string) => { const n = parseInt(s ?? '', 10); return n > 0 ? n : undefined }

export async function gameFromPgn(pgn: string, extra: Partial<Game> = {}): Promise<Game> {
  let text = pgn.trim().replace(/\b0-0-0\b/g, 'O-O-O').replace(/\b0-0\b/g, 'O-O')
  const variant = text.match(/\[Variant\s+"([^"]+)"\]/i)?.[1]
  if (variant && !/^(standard|chess|from position)$/i.test(variant))
    throw new ImportError(`${variant} games can't be reviewed. Only standard chess is supported.`)
  if (/\[FEN\s+"/.test(text) && !/\[SetUp\s+"/.test(text)) text = `[SetUp "1"]\n${text}`
  const c = new Chess()
  try { c.loadPgn(text) } catch (e) {
    throw new ImportError(`The PGN could not be read: ${(e as Error).message.split('\n')[0]}`)
  }
  const history = c.history({ verbose: true })
  if (!history.length) throw new ImportError('This game has no moves to review.')
  const h = c.getHeaders()
  const clocks = new Map(c.getComments().map(x => [x.fen, clockSeconds(x.comment)]))
  const moves = history.map(m => ({
    san: m.san, uci: m.from + m.to + (m.promotion ?? ''), before: m.before, after: m.after, clock: clocks.get(m.after),
  }))
  const known = (s?: string) => (s && !/^[?.*-]*$/.test(s) ? s : undefined)
  const opening = findOpening(await loadBook(), [moves[0].before, ...moves.map(m => m.after)])
    ?? (known(h.ECO) ? { eco: h.ECO, name: known(h.Opening) ?? h.ECO } : undefined)
  let result = known(h.Result) ?? '*'
  if (c.isCheckmate()) result = c.turn() === 'w' ? '0-1' : '1-0'
  else if (c.isStalemate() || c.isInsufficientMaterial()) result = '1/2-1/2'
  const url = [h.Link, h.Site].find(s => /^https?:\/\//.test(s ?? ''))
  return {
    id: `pgn:${hash([h.White, h.Black, h.Date, moves[0].before, ...moves.map(m => m.uci)].join('|'))}`,
    source: 'pgn', url,
    white: { name: known(h.White) ?? 'White', rating: rating(h.WhiteElo) },
    black: { name: known(h.Black) ?? 'Black', rating: rating(h.BlackElo) },
    result, termination: known(h.Termination), timeControl: known(h.TimeControl),
    date: known(h.UTCDate) ?? known(h.Date), opening, moves, addedAt: Date.now(), ...extra,
  }
}

// ---------------------------------------------------------------- network

async function get(url: string, site: string, signal?: AbortSignal, accept = 'application/json'): Promise<Response> {
  let r: Response
  try { r = await fetch(url, { signal, headers: { Accept: accept } }) } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ImportError(navigator.onLine === false
      ? 'You are offline. Games already in your library and pasted PGN still work.'
      : `${site} could not be reached. Try again, or paste the PGN instead.`)
  }
  if (r.ok) return r
  if (r.status === 429) throw new ImportError(`${site} is limiting requests right now. Wait a minute and try again.`)
  if (r.status === 404 || r.status === 410) throw new ImportError(`${site} has no public record of that. It may be private, deleted or misspelled.`)
  if (r.status === 401 || r.status === 403) throw new ImportError(`${site} does not allow public access to this.`)
  throw new ImportError(`${site} answered with an error (${r.status}). Try again later.`)
}

interface CcGame { url: string; pgn?: string; rules: string; end_time: number; time_class: string; white: { username: string; rating: number; result: string }; black: { username: string; rating: number; result: string } }
export interface GameHit { url: string; white: string; black: string; whiteRating?: number; blackRating?: number; result: string; when: number; timeClass: string; load: () => Promise<Game> }

const CC = 'https://api.chess.com/pub/player'
const cleanUser = (u: string) => encodeURIComponent(u.trim().replace(/^@/, '').toLowerCase())

function ccLoad(g: CcGame): Promise<Game> {
  if (g.rules !== 'chess') throw new ImportError(`${g.rules} games can't be reviewed. Only standard chess is supported.`)
  if (!g.pgn) throw new ImportError('Chess.com lists this game without its moves, so it cannot be reviewed.')
  return gameFromPgn(g.pgn, {
    id: `chess.com:${idOf(g.url)}`, source: 'chess.com', url: g.url,
    white: { name: g.white.username, rating: g.white.rating }, black: { name: g.black.username, rating: g.black.rating },
  })
}
const idOf = (url: string) => url.match(/\/(live|daily)\/(\d+)/)?.slice(1).join('/') ?? url
const ccHit = (g: CcGame): GameHit => ({
  url: g.url, white: g.white.username, black: g.black.username, whiteRating: g.white.rating, blackRating: g.black.rating,
  result: g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '1/2-1/2',
  when: g.end_time * 1000, timeClass: g.time_class, load: async () => ccLoad(g),
})

/**
 * The public API has no "game by id" endpoint, only monthly archives per player. Live game ids
 * grow over time, so we bisect the player's months; daily games are listed by end date and are scanned.
 */
export async function findChessCom(
  { id, kind }: { id: string; kind: 'live' | 'daily' | 'any' }, username: string,
  opts: { signal?: AbortSignal; onStep?: (month: string) => void } = {},
): Promise<Game> {
  const { archives } = await (await get(`${CC}/${cleanUser(username)}/games/archives`, 'Chess.com', opts.signal)).json() as { archives: string[] }
  if (!archives?.length) throw new ImportError(`${username} has no finished games on Chess.com.`)
  const seen = new Map<number, CcGame[]>()
  const month = async (i: number) => {
    if (!seen.has(i)) {
      opts.onStep?.(archives[i].split('/').slice(-2).join('/'))
      seen.set(i, (await (await get(archives[i], 'Chess.com', opts.signal)).json()).games ?? [])
    }
    return seen.get(i)!
  }
  const match = (gs: CcGame[]) => gs.find(g => g.url.endsWith(`/${id}`) && (kind === 'any' || g.url.includes(`/${kind}/`)))
  const last = archives.length - 1
  const recent = match(await month(last))
  if (recent) return ccLoad(recent)

  if (kind !== 'daily') {
    const pool = archives.map((_, i) => i)
    while (pool.length) {
      const at = pool.length >> 1, i = pool[at], games = await month(i)
      const hit = match(games)
      if (hit) return ccLoad(hit)
      const ids = games.filter(g => g.url.includes('/live/')).map(g => Number(g.url.split('/').pop()))
      if (!ids.length) pool.splice(at, 1)
      else if (Number(id) > Math.max(...ids)) pool.splice(0, at + 1)
      else if (Number(id) < Math.min(...ids)) pool.splice(at)
      else break
    }
  }
  if (kind !== 'live') for (let i = last; i >= 0; i--) {
    const hit = match(await month(i))
    if (hit) return ccLoad(hit)
  }
  throw new ImportError(`That game is not in ${username}'s public archive. Check that ${username} played in it and that it has finished.`, true)
}

export async function recentChessCom(username: string, signal?: AbortSignal): Promise<GameHit[]> {
  const { archives } = await (await get(`${CC}/${cleanUser(username)}/games/archives`, 'Chess.com', signal)).json() as { archives: string[] }
  const out: CcGame[] = []
  for (const url of (archives ?? []).reverse().slice(0, 3)) {
    out.push(...((await (await get(url, 'Chess.com', signal)).json()).games as CcGame[]).filter(g => g.rules === 'chess' && g.pgn).reverse())
    if (out.length >= 30) break
  }
  return out.slice(0, 50).map(ccHit)
}

const LI = 'https://lichess.org'
async function lichessGame(pgn: string): Promise<Game> {
  const g = await gameFromPgn(pgn)
  if (g.result === '*') throw new ImportError('This game is still being played. Come back when it has finished.')
  const id = (pgn.match(/\[(?:Site|GameId)\s+"(?:https:\/\/lichess\.org\/)?(\w{8})/) ?? [])[1]
  return { ...g, source: 'lichess', id: id ? `lichess:${id}` : g.id, url: id ? `${LI}/${id}` : g.url }
}
export async function fetchLichess(id: string, signal?: AbortSignal) {
  const r = await get(`${LI}/game/export/${id}?clocks=true&evals=false&literate=false`, 'Lichess', signal, 'application/x-chess-pgn')
  return lichessGame(await r.text())
}
export async function recentLichess(username: string, signal?: AbortSignal): Promise<GameHit[]> {
  const r = await get(`${LI}/api/games/user/${cleanUser(username)}?max=30&clocks=true&evals=false&finished=true&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence`, 'Lichess', signal, 'application/x-chess-pgn')
  return splitPgn(await r.text()).map(p => {
    const tag = (k: string) => p.match(new RegExp(`\\[${k}\\s+"([^"]*)"\\]`))?.[1]
    return {
      url: tag('Site') ?? '', white: tag('White') ?? '?', black: tag('Black') ?? '?', whiteRating: rating(tag('WhiteElo')), blackRating: rating(tag('BlackElo')),
      result: tag('Result') ?? '*', when: Date.parse(`${(tag('UTCDate') ?? '').replace(/\./g, '-')}T${tag('UTCTime') ?? '00:00:00'}Z`) || 0,
      timeClass: (tag('Event') ?? '').replace(/^(Rated|Casual)\s+|\s+game$/gi, ''), load: () => lichessGame(p),
    }
  })
}

export async function importUrl(input: string, username: string | undefined, opts: { signal?: AbortSignal; onStep?: (m: string) => void } = {}) {
  const p = parseGameUrl(input)
  if (p.site === 'lichess') return fetchLichess(p.id, opts.signal)
  const user = p.username ?? username
  if (!user?.trim()) throw new ImportError("Chess.com's public API can only look games up by player. Enter the username of either player.", true)
  return findChessCom(p, user, opts)
}
