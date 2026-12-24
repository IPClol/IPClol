import { useRef, useState, type DragEvent } from 'react'
import { ImportError, gameFromPgn, importUrl, parseGameUrl, recentChessCom, recentLichess, splitPgn, type GameHit } from '../chess/importer'
import type { Game } from '../chess/types'
import { games, setSettings, useSettings } from '../store'
import { Problem, go } from './bits'

const SAMPLES = [
  { name: 'The Opera Game', note: 'Morphy, Paris 1858. Development beats material.', pgn: '[Event "Paris Opera"]\n[Date "1858.11.02"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0' },
  { name: 'The Immortal Game', note: 'Anderssen gives up both rooks and the queen.', pgn: '[Event "London"]\n[Date "1851.06.21"]\n[White "Adolf Anderssen"]\n[Black "Lionel Kieseritzky"]\n[Result "1-0"]\n\n1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0' },
]

export async function openGame(g: Game) {
  await games.add(g)
  go(`/review/${encodeURIComponent(g.id)}`)
}

export function Home() {
  const s = useSettings()
  const [text, setText] = useState(''), [user, setUser] = useState(s.me.chesscom), [askUser, setAskUser] = useState(false)
  const [busy, setBusy] = useState<string>(), [error, setError] = useState<string>()
  const ctl = useRef<AbortController>(undefined), file = useRef<HTMLInputElement>(null)
  const isUrl = /^\s*(https?:\/\/|www\.|chess\.com|lichess\.org)\S*\s*$/i.test(text)
  const isChessCom = isUrl && /chess\.com/i.test(text)

  async function run(label: string, f: (signal: AbortSignal) => Promise<unknown>) {
    ctl.current?.abort()
    const c = (ctl.current = new AbortController())
    setError(undefined); setBusy(label)
    try { await f(c.signal) } catch (e) {
      if (c.signal.aborted) return
      if (e instanceof ImportError && e.needsUsername) setAskUser(true)
      setError((e as Error).message)
    } finally { if (ctl.current === c) setBusy(undefined) }
  }
  const importPgn = async (pgn: string) => {
    const parts = splitPgn(pgn)
    if (!parts.length) throw new ImportError('There is nothing to import yet. Paste a game link or a PGN.')
    if (parts.length === 1) return openGame(await gameFromPgn(parts[0]))
    let ok = 0, bad = 0
    for (const [i, p] of parts.entries()) {
      if (i % 5 === 0) setBusy(`Importing game ${i + 1} of ${parts.length}…`)
      try { await games.add({ ...(await gameFromPgn(p)), addedAt: Date.now() + i }); ok++ } catch { bad++ }
    }
    if (!ok) throw new ImportError('None of the games in this file could be read.')
    if (bad) setError(`${ok} games imported. ${bad} could not be read and were skipped.`)
    else go('/library')
  }
  const submit = () => run(isUrl ? 'Finding the game…' : 'Reading the PGN…', async signal => {
    if (!isUrl) return importPgn(text)
    parseGameUrl(text) // report a bad link before asking for a username
    const g = await importUrl(text, user, { signal, onStep: m => setBusy(`Searching ${user || 'the player'}’s games, ${m}…`) })
    if (isChessCom && user && user !== s.me.chesscom && !s.me.chesscom) setSettings({ me: { ...s.me, chesscom: user.trim() } })
    return openGame(g)
  })
  const readFile = (f?: File) => f && run('Reading the file…', async () => {
    if (f.size > 20e6) throw new ImportError('That file is over 20 MB. Split it into smaller PGN files.')
    return importPgn(await f.text())
  })
  const drop = (e: DragEvent) => { e.preventDefault(); void readFile(e.dataTransfer.files[0]) }

  return (
    <div className="page" onDragOver={e => e.preventDefault()} onDrop={drop}>
      <h1 className="title max-w-2xl">Find out where the game was really decided.</h1>
      <p className="mt-3 max-w-xl text-soft">Paste a finished game. Stockfish analyses every move on your own device, and a coach explains what happened. Free, with nothing to sign up for.</p>

      <form className="panel mt-8 p-4 sm:p-5" onSubmit={e => { e.preventDefault(); void submit() }}>
        <label className="label" htmlFor="game">Chess.com link, Lichess link or PGN</label>
        <textarea id="game" rows={isUrl || !text ? 2 : 7} value={text} spellCheck={false} onChange={e => { setText(e.target.value); setError(undefined) }}
          onKeyDown={e => { if (e.key === 'Enter' && (isUrl || e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit() } }}
          placeholder="https://www.chess.com/game/live/…" className="field resize-y py-2.5" />
        {(isChessCom || askUser) && (
          <div className="fade mt-3 max-w-sm">
            <label className="label" htmlFor="user">Chess.com username of either player</label>
            <input id="user" className="field" value={user} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={e => setUser(e.target.value)} />
            <p className="mt-1.5 text-sm text-dim">Chess.com only publishes games per player, so the link alone isn’t enough. It is remembered on this device.</p>
          </div>
        )}
        {error && <div className="mt-3"><Problem>{error}</Problem></div>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="btn btn-main min-h-11 px-5" disabled={!!busy || !text.trim()}>Review game</button>
          <button type="button" className="btn min-h-11" disabled={!!busy} onClick={() => file.current?.click()}>Open a PGN file</button>
          <input ref={file} type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" hidden onChange={e => { void readFile(e.target.files?.[0]); e.target.value = '' }} />
          {busy && <span className="num flex items-center gap-2 text-sm text-soft" aria-live="polite">{busy}<button type="button" className="underline underline-offset-4 hover:text-ink" onClick={() => { ctl.current?.abort(); setBusy(undefined) }}>Cancel</button></span>}
        </div>
      </form>

      <div className="mt-10 grid gap-10 md:grid-cols-[1.4fr_1fr]">
        <Recent />
        <section>
          <h2 className="h2">No game at hand?</h2>
          <ul className="mt-3 grid gap-1">{SAMPLES.map(x => <li key={x.name}><button className="-mx-3 w-[calc(100%+1.5rem)] rounded-md px-3 py-2 text-left hover:bg-panel" onClick={() => run('Opening…', () => importPgn(x.pgn))}><b className="font-medium">{x.name}</b><span className="block text-sm text-soft">{x.note}</span></button></li>)}</ul>
        </section>
      </div>
    </div>
  )
}

function Recent() {
  const s = useSettings()
  const [site, setSite] = useState<'chesscom' | 'lichess'>(s.me.lichess && !s.me.chesscom ? 'lichess' : 'chesscom')
  const [name, setName] = useState(s.me[site]), [hits, setHits] = useState<GameHit[]>(), [busy, setBusy] = useState(false), [error, setError] = useState<string>()
  const ctl = useRef<AbortController>(undefined)
  const find = async () => {
    ctl.current?.abort()
    const c = (ctl.current = new AbortController())
    setBusy(true); setError(undefined); setHits(undefined)
    try {
      const h = await (site === 'chesscom' ? recentChessCom : recentLichess)(name, c.signal)
      setHits(h)
      if (h.length && !s.me[site]) setSettings({ me: { ...s.me, [site]: name.trim() } })
    } catch (e) { if (!c.signal.aborted) setError((e as Error).message) } finally { if (ctl.current === c) setBusy(false) }
  }
  return (
    <section>
      <h2 className="h2">Pick from recent games</h2>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void find() }}>
        <select aria-label="Site" className="field w-auto" value={site} onChange={e => { const v = e.target.value as typeof site; setSite(v); setName(s.me[v]); setHits(undefined); setError(undefined) }}><option value="chesscom">Chess.com</option><option value="lichess">Lichess</option></select>
        <input aria-label="Username" placeholder="Username" className="field min-w-32 flex-1" value={name} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={e => setName(e.target.value)} />
        <button className="btn min-h-11" disabled={busy || !name.trim()}>{busy ? 'Loading…' : 'Show games'}</button>
      </form>
      {error && <div className="mt-3"><Problem>{error}</Problem></div>}
      {hits && !hits.length && <p className="mt-3 text-soft">No recent standard games found.</p>}
      {!!hits?.length && <ul className="scroll fade mt-3 max-h-96 overflow-y-auto">{hits.map((h, i) => (
        <li key={h.url + i}><button className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-panel" onClick={async () => { try { await openGame(await h.load()) } catch (e) { setError((e as Error).message) } }}>
          <span className="min-w-0 truncate">{h.white} <span className="num text-sm text-dim">{h.whiteRating}</span> – {h.black} <span className="num text-sm text-dim">{h.blackRating}</span></span>
          <span className="num shrink-0 text-sm text-soft">{h.result.replace('1/2-1/2', '½–½')} · {h.timeClass}{h.when ? ` · ${new Date(h.when).toLocaleDateString()}` : ''}</span>
        </button></li>
      ))}</ul>}
    </section>
  )
}
