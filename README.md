# Postmortem

A free chess game review that runs entirely in your browser. Paste a Chess.com or Lichess link (or a PGN), and Stockfish 19 evaluates every move on your own device. A coach then explains what happened, using only what the engine found.

There is no account, server, tracking or paid API. Installed as an app, it works offline.

## Run it

You need Node.js 20.19 or newer.

```bash
npm install
npm run dev        # development, http://localhost:5173
```

For everyday use, build it once. The installable app and offline mode only exist in the built version.

```bash
npm run build
npm run preview    # http://localhost:4173
```

To install it, open the address in Chrome or Edge and choose *Install*, or in Safari on a Mac choose *File > Add to Dock*. `dist/` is a plain static site, so any static host works. Phones need it served over HTTPS to install it.

| Command | What it does |
| --- | --- |
| `npm test` | Unit and integration tests, including the real engine |
| `npm run e2e` | Browser tests against the build. Needs `npm run build` and Playwright (`npm i -g playwright`, then `NODE_PATH=$(npm root -g) npm run e2e`) |
| `npm run engine:full` | Adds the full 95 MB Stockfish network. Rebuild, then pick it in Settings |

## Importing games

| Source | How it works |
| --- | --- |
| Chess.com link | The [public API](https://www.chess.com/news/view/published-data-api) has no "game by id" call, only monthly archives per player. **So you also enter the username of either player, once.** The app then bisects that player's months to find the game. |
| Lichess link | One call to the public export API |
| Recent games | Lists the latest games of a Chess.com or Lichess user |
| PGN | Paste, open or drop a file. Files with several games go to the library |

Private games, unfinished games, variants, rate limits and being offline each give a specific message. Nothing bypasses a login or paywall. Both APIs allow browser requests, which is why there is no backend.

## Keyboard

`←` `→` move, `Home` `End` jump, `Space` play, `n` next serious error, `b` show the better line, `r` try again, `t` threat, `f` flip, `Esc` leave a variation.

## How moves are judged

These are open formulas. They are **not** Chess.com's and will not match its numbers exactly. All thresholds live in `T` in `src/chess/review.ts`.

**Win probability** (Lichess's published fit): `win% = 100 / (1 + e^(-0.00368208 × centipawns))`. A forced mate counts as 0 or 100.

**Loss** is the mover's win% with best play minus the win% after the move. The engine's own first choice has loss 0.

| Label | Rule |
| --- | --- |
| Book | The position is in the opening database and the move loses under 10% |
| Brilliant | A sound material sacrifice (static exchange evaluation), loss under 2%, still at least 45% to win, and not already winning without it |
| Great | The engine's choice, at least 15% better than the second choice, and not an obvious capture |
| Best | The engine's choice, or the only legal move |
| Miss | Loses 10% or more right after an opponent's error, or lets a forced mate go, while staying at 40% or better |
| Excellent, Good | Loss under 2%, under 5% |
| Inaccuracy, Mistake, Blunder | Loss under 10%, under 20%, 20% and up |

**Accuracy** per move is `103.1668 × e^(-0.04354 × loss) - 3.1669 + 1`, kept within 0 to 100. A game's accuracy averages two means: one weighted by how volatile the position was, and a harmonic mean that punishes single disasters.

As a sanity check, 10 old Chess.com games were compared with the accuracies Chess.com lists for them, at depth 12. Of the 20 values, the median difference was about 5 points and this app's figure was usually the higher one. Three values were 27 to 43 points higher, so treat the two numbers as different scales, not as copies of each other.

**Performance** is an unofficial estimate: `3100 × e^(-0.01 × average centipawn loss)`, pulled towards the player's rating (or 1500) with the weight of 30 moves. One game says little, so treat it as a rough hint.

**Phases** follow material: endgame from six pieces (kings and pawns aside); middlegame from ten pieces, a thinned-out back rank, or move 16.

## Coaches

Madame Soot (menacing cat), Rocco Vale (energetic master), Aurelian Voss (grandmaster) and Wren Alder (patient teacher) are original characters. Each explains the same facts differently: why the move was good or bad, what was missed, the better move, and a habit for next time.

The facts come from engine lines plus board logic in `src/chess/tactics.ts` (forks, pins, skewers, discoveries, hanging pieces, material won along a line, king safety, structure). The board logic is rule-based, so a deep positional idea may only be described as "the position gets worse".

**Optional AI wording.** In Settings you can let a model rephrase the explanation. It receives only those verified facts, though a model can still get things wrong, so the built-in text is one click away.

- *Ollama:* start it with `OLLAMA_ORIGINS=http://localhost:4173 ollama serve` (use the address the app runs on).
- *Your own key:* any OpenAI-compatible service that accepts browser requests. The key is sent only to that service and is forgotten when the tab closes, unless you choose to keep it.

## Architecture

```
link / PGN -> importer -> Game -> analyzeGame -> Eval[] -> buildReview -> Review -> coach, report, puzzles, insights
                                  | worker pool             (pure function)
                                  | IndexedDB cache
```

- **Engine.** Several single-threaded Stockfish workers each take the next position. That scales with cores, and unlike the multi-threaded build it needs no special server headers.
- **Progressive.** A fast pass at depth 9 fills the graph, then the full-depth pass refines it. You can pause, stop and continue; finished positions are cached.
- **Settings.** Default depth is 16 with up to six workers (cores minus two), or depth 14 with two workers on touch devices. On a fast laptop, raise the depth in Settings (20 or more is reasonable) if you don't mind waiting longer.
- **Storage.** Games, evaluations and practice results live in IndexedDB. Reviews are recomputed from stored evaluations, so formula changes apply to old games.

| Path | Contents |
| --- | --- |
| `src/chess/` | Import, engine, analysis, classification, tactics, coaching, reports. No UI |
| `src/ui/` | React components |
| `src/engines.ts`, `src/store.ts`, `src/llm.ts` | Analysis sessions, storage and settings, optional AI |

## Limits

- The engine sees single positions. Threefold repetition is applied afterwards, but the engine does not steer towards or away from it.
- The compact network is weaker than desktop Stockfish. Very deep endgames and fortresses can be misjudged.
- Clearing browser data deletes your library.

## Dependencies and licences

React, Vite, Tailwind CSS, Recharts, react-chessboard (with its default pieces), vite-plugin-pwa, Vitest: MIT. chess.js: BSD-2-Clause. idb: ISC. TypeScript: Apache-2.0. Fonts (Instrument Sans, Source Serif 4): OFL-1.1.

[Stockfish.js](https://github.com/nmrugg/stockfish.js) is **GPL-3.0**, so this project is GPL-3.0-or-later too (see `LICENSE`). If you distribute it, share the source under the same terms.

Opening names come from the [lichess chess-openings](https://github.com/lichess-org/chess-openings) collection, through the `chess-opening-info` package. `scripts/build-openings.mjs` rebuilds the file.

Not affiliated with Chess.com or Lichess.
