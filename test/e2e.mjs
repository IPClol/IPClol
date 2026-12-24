// Browser checks against the production build with the real engine. Chess.com and Lichess
// responses are replayed from fixtures. Needs Playwright (`npm i -g playwright`).
//   npm run build && npm run e2e [screenshot-dir]
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')

const shots = process.argv[2]
if (shots) mkdirSync(shots, { recursive: true })
const URL_ = 'http://localhost:4173/'
const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], { stdio: ['ignore', 'ignore', 'inherit'], detached: true })
for (let i = 0; i < 50; i++) { try { await fetch(URL_); break } catch { await new Promise(r => setTimeout(r, 100)) } }

const browser = await chromium.launch()
let failed = 0
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? ` (${info})` : ''}`) }
const archive = JSON.parse(readFileSync(new URL('./fixtures/chesscom-archive.json', import.meta.url)))
const LICHESS = '[Event "Rated Blitz game"]\n[Site "https://lichess.org/abcd1234"]\n[White "ann"]\n[Black "bob"]\n[Result "0-1"]\n[WhiteElo "1500"]\n[BlackElo "1510"]\n[Variant "Standard"]\n[TimeControl "180+0"]\n\n1. f3 { [%clk 0:03:00] } e5 { [%clk 0:03:00] } 2. g4 { [%clk 0:02:58] } Qh4# { [%clk 0:02:59] } 0-1\n'

async function session(opts) {
  const ctx = await browser.newContext({ deviceScaleFactor: 2, serviceWorkers: 'block', ...opts })
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', e => page.errors.push(e.message))
  page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && page.errors.push(m.text()))
  const cors = { 'access-control-allow-origin': '*' }
  await page.route('https://api.chess.com/**', r => {
    const u = r.request().url()
    if (u.includes('nobody')) return r.fulfill({ status: 404, headers: cors, json: {} })
    if (u.endsWith('/archives')) return r.fulfill({ headers: cors, json: { archives: ['https://api.chess.com/pub/player/erik/games/2009/10'] } })
    return r.fulfill({ headers: cors, json: archive })
  })
  await page.route('https://lichess.org/**', r => r.fulfill({ headers: { ...cors, 'content-type': 'application/x-chess-pgn' }, body: LICHESS }))
  await page.goto(URL_)
  return page
}
const shot = (p, n, o) => shots && p.screenshot({ path: `${shots}/${n}.png`, ...o })
const analysed = p => p.getByText(/^Stockfish 19, depth/).waitFor({ timeout: 90000 })
const sq = async (p, s, flipped = false) => { // centre of a square on the main board
  const b = await p.locator('[id$="-board"]').first().boundingBox()
  const x = s.charCodeAt(0) - 97, y = 8 - s[1]
  return [b.x + ((flipped ? 7 - x : x) + 0.5) * b.width / 8, b.y + ((flipped ? 7 - y : y) + 0.5) * b.height / 8]
}
const move = async (p, a, b, f) => { await p.mouse.click(...await sq(p, a, f)); await p.mouse.click(...await sq(p, b, f)) }

const suites = {
  async desktop() {
    const p = await session({ viewport: { width: 1440, height: 900 } })
    await shot(p, 'home')
    await p.getByRole('button', { name: /The Opera Game/ }).click()
    await p.getByText(/First look|Deep analysis/).waitFor()
    await shot(p, 'progress')
    // The interface must stay responsive while engines run.
    const lag = await p.evaluate(() => new Promise(r => { let worst = 0, last = performance.now(), n = 0; const f = () => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; ++n < 120 ? requestAnimationFrame(f) : r(worst) }; requestAnimationFrame(f) }))
    check('no long freeze during analysis', lag < 250, `worst frame ${Math.round(lag)} ms`)
    await analysed(p)
    await shot(p, 'overview')
    await p.keyboard.press('End')
    check('mate is shown', await p.getByRole('meter').getAttribute('aria-label') === 'Evaluation #')
    await p.getByRole('list', { name: 'Moves' }).getByRole('button', { name: /^Nxb5/ }).click()
    await p.waitForTimeout(400)
    await shot(p, 'move', { fullPage: true })
    check('sound sacrifice is brilliant', await p.getByRole('button', { name: 'Nxb5, Brilliant' }).count() === 1)
    await p.getByRole('list', { name: 'Moves' }).getByRole('button', { name: /^b5,/ }).click()
    await p.waitForTimeout(300)
    await shot(p, 'error')
    await p.getByRole('button', { name: 'Threat' }).click()
    await p.getByText(/turn: /).waitFor({ timeout: 15000 })
    check('threat is computed', true)
    await p.keyboard.press('Home')
    await move(p, 'd2', 'd4')
    await p.getByText('Exploring from move 1').waitFor()
    await p.getByRole('region', { name: 'Engine lines' }).getByRole('listitem').first().waitFor({ timeout: 15000 })
    await move(p, 'e7', 'e2') // illegal
    check('illegal move is refused', await p.getByRole('region', { name: 'Your analysis' }).getByRole('button').count() === 2)
    await shot(p, 'explore')
    await p.getByRole('button', { name: 'Back to game' }).click()
    check('original game kept', await p.getByRole('list', { name: 'Moves' }).getByRole('listitem').count() === 17)
    for (const [b, re] of [['Annotated PGN', /\$\d[\s\S]*%eval/], ['Save report', /Key moments/]]) {
      const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: b }).click()])
      check(`${b} downloads`, re.test(readFileSync(await d.path(), 'utf8')))
    }
    await p.goto(URL_ + '#/library'); await p.getByText('Paul Morphy').waitFor(); await shot(p, 'library')
    await p.goto(URL_ + '#/settings'); await p.getByLabel('Network').waitFor({ state: 'attached' }); await shot(p, 'settings', { fullPage: true })
    await p.reload(); await p.goto(URL_ + '#/library'); await p.getByText('Paul Morphy').click(); await analysed(p)
    check('analysis survives a reload', true)
    check('no console errors (desktop)', !p.errors.length, p.errors.slice(0, 3).join(' | '))
  },
  async practice() {
    const p = await session({ viewport: { width: 1440, height: 900 } })
    // An unmistakable blunder: near-threshold mistakes can change label between runs.
    await p.getByLabel('Chess.com link, Lichess link or PGN').fill('[White "Ada"]\n[Black "Ben"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0')
    await p.getByRole('button', { name: 'Review game' }).click(); await analysed(p)
    await p.keyboard.press('Home')
    await p.getByRole('button', { name: /^Practise/ }).click()
    await p.getByText(/to move\./).waitFor()
    await shot(p, 'practice')
    await move(p, 'a7', 'a6', true)
    await p.getByText(/gives away about|works too|first choice/).waitFor({ timeout: 15000 })
    check('practice judges a try with the engine', true)
    const again = p.getByRole('button', { name: 'Try again' })
    if (await again.count()) await again.click(); else await p.getByRole('button', { name: 'Next position' }).click()
    await p.getByRole('button', { name: 'Show the answer' }).click()
    await p.getByText(/^The move was/).waitFor()
    await p.route('http://localhost:11434/**', r => r.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { message: { content: `Facts seen: ${JSON.parse(r.request().postData() ?? '{}').messages?.[1].content.includes('engineBest')}` } } }))
    await p.goto(URL_ + '#/settings'); await p.getByLabel('Model provider').selectOption('ollama')
    await p.goto(URL_ + '#/library'); await p.getByText('Ada').click(); await analysed(p); await p.getByText(/^Step through the game/).waitFor(); await p.keyboard.press('ArrowRight')
    await p.getByRole('button', { name: 'Explain with AI' }).click(); await p.getByText('Facts seen: true').waitFor()
    check('local model rephrases engine facts', true)
    check('no console errors (practice)', !p.errors.length, p.errors.slice(0, 3).join(' | '))
  },
  async imports() {
    const p = await session({ viewport: { width: 1280, height: 800 } })
    const box = p.getByLabel('Chess.com link, Lichess link or PGN'), submit = () => p.getByRole('button', { name: 'Review game' }).click()
    await box.fill('https://example.com/game/1'); await submit()
    await p.getByText('Only Chess.com and Lichess').waitFor(); check('foreign link explained', true)
    await box.fill('1. e4 e5 2. Ke4 xx'); await submit()
    await p.getByText('The PGN could not be read').waitFor(); check('broken PGN explained', true)
    await box.fill('https://www.chess.com/game/daily/29099782'); await submit()
    await p.getByText(/only look games up by player/).waitFor(); check('username requested', true)
    await shot(p, 'username')
    await p.getByLabel('Chess.com username of either player').fill('nobody'); await submit()
    await p.getByText(/no public record/).waitFor(); check('unknown player explained', true)
    await p.getByLabel('Chess.com username of either player').fill('erik'); await submit()
    await p.getByText(/Exploring|First look|Deep analysis|Starting/).first().waitFor()
    check('Chess.com game opens', await p.getByText('Mainline_Novelty').first().isVisible())
    await p.getByRole('button', { name: 'Pause' }).click()
    const at = async () => (await p.getByText(/^Paused/).textContent())
    await p.waitForTimeout(2500); const a1 = await at(); await p.waitForTimeout(1200)
    check('pause holds', a1 === await at(), a1)
    await p.getByRole('button', { name: 'Resume' }).click(); await p.waitForTimeout(200)
    await p.getByRole('button', { name: 'Stop' }).click()
    await p.getByText('Analysis stopped').waitFor(); check('cancel works', true)
    await p.getByRole('button', { name: 'Continue' }).click(); await analysed(p); check('resume after cancel completes', true)
    await p.goto(URL_ + '#/'); await box.fill('https://lichess.org/abcd1234/black'); await submit(); await analysed(p)
    check('Lichess game opens', await p.getByText('ann', { exact: true }).first().isVisible())
    await p.goto(URL_ + '#/insights'); await p.getByText('Mistakes that keep coming back').waitFor(); await shot(p, 'insights', { fullPage: true })
    await p.goto(URL_ + '#/practice'); await p.getByRole('heading', { name: 'Practice' }).waitFor()
    // Promotion picker and castling on the board
    await p.goto(URL_ + '#/'); await box.fill('[SetUp "1"]\n[FEN "4k3/P7/8/8/8/8/8/R3K2R w KQ - 0 1"]\n\n1. Kd2 Kd7 *'); await submit(); await analysed(p)
    await p.keyboard.press('Home'); await p.waitForTimeout(300)
    await move(p, 'a7', 'a8'); await p.getByRole('dialog').waitFor(); await shot(p, 'promotion')
    await p.getByRole('button', { name: 'knight' }).click(); await p.getByRole('button', { name: /a8=N/ }).waitFor(); check('underpromotion', true)
    await p.getByRole('button', { name: 'Back to game' }).click(); await p.waitForTimeout(300)
    await move(p, 'e1', 'g1'); await p.getByRole('button', { name: /O-O/ }).waitFor(); check('castling on the board', true)
    check('no console errors (imports)', !p.errors.length, p.errors.slice(0, 3).join(' | '))
  },
  async mobile() {
    const p = await session({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    await shot(p, 'm-home')
    await p.getByRole('button', { name: /The Immortal Game/ }).click(); await analysed(p)
    await p.getByRole('button', { name: 'Next move' }).click()
    for (const r of ['/', '/library', '/settings', '/insights', '/practice']) {
      if (r !== '/') { await p.goto(URL_ + '#' + r); await p.waitForTimeout(300); await shot(p, 'm' + r.replace('/', '-')) }
      const over = await p.evaluate(() => document.documentElement.scrollWidth - 390) // innerWidth grows with the overflow on mobile
      check(`no sideways scroll on ${r === '/' ? 'review' : r}`, over <= 0, over)
      if (r === '/') { await p.getByRole('button', { name: /^cxb5/ }).click(); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); await shot(p, 'm-review', { fullPage: true }) }
    }
    const y = async l => (await l.boundingBox()).y
    await p.goto(URL_ + '#/library'); await p.getByText('Anderssen').click(); await analysed(p)
    const board = await y(p.locator('[id$="-board"]')), nav = await y(p.getByRole('button', { name: 'Next move' })), coach = await y(p.getByRole('region', { name: 'Coach' }))
    check('mobile order: board, controls, coach', board < nav && nav < coach)
    check('no console errors (mobile)', !p.errors.length, p.errors.slice(0, 3).join(' | '))
  },
  async offline() {
    const p = await session({ serviceWorkers: 'allow' })
    await p.evaluate(() => navigator.serviceWorker.ready)
    await p.waitForTimeout(1500)
    await p.reload(); await p.context().setOffline(true); await p.reload()
    await p.getByRole('button', { name: /The Opera Game/ }).click(); await analysed(p)
    check('new analysis works offline', true)
  },
}
const only = process.env.ONLY?.split(',')
await Promise.all(Object.entries(suites).filter(([n]) => !only || only.includes(n)).map(async ([n, f]) => { try { await f() } catch (e) { check(n, false, e.message.split('\n').slice(0, 4).join(' ')) } }))
await browser.close()
process.kill(-server.pid)
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
