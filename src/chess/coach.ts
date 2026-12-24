import { NAME, VAL, lineMaterial, motifs, numbered, positional, toSan, type Motifs, type Positional } from './tactics'
import { formatScore, winFor } from './score'
import type { Eval, Game, MoveClass, MoveReview, Review, Theme } from './types'
import { isError } from './review'

/**
 * Deterministic coaching. `facts()` gathers what Stockfish and the rules of chess say about a
 * move; every coach phrases those same facts in their own way. No sentence here states anything
 * about the position that isn't derived from an engine line or from the board itself.
 */

export type CoachId = 'cat' | 'master' | 'grandmaster' | 'teacher'
type Bucket = 'brilliant' | 'great' | 'fine' | 'book' | 'slip' | 'miss' | 'blunder'
type Group = 'mate' | 'hung' | 'missed' | 'allowed' | 'king' | 'develop' | 'pawns' | 'endgame' | 'quiet'

export interface Coach {
  id: CoachId; name: string; role: string; blurb: string
  open: Record<Bucket, string[]>
  aside: Partial<Record<Group, string[]>>
  /** Deep coaches quote evaluations and longer lines; gentle ones quote percentages and define terms. */
  numbers: 'eval' | 'percent'
  line: number
  define: boolean
  labels: { why: string; missed: string; better: string; next: string }
  verdict: { high: string; mid: string; low: string }
}

export const COACHES: Coach[] = [
  {
    id: 'cat', name: 'Madame Soot', role: 'The menacing cat', blurb: 'Purrs at your blunders. Remembers all of them.',
    numbers: 'percent', line: 4, define: false,
    labels: { why: 'What you did', missed: 'What I saw from the windowsill', better: 'What a predator plays', next: 'Next time, prey' },
    open: {
      brilliant: ['A sacrifice, and it works. I am almost impressed. Almost.', 'You fed them a piece and it was poisoned. How very feline.', 'Oh. That was vicious. Do it again.'],
      great: ['The only good move, and you found it. I had already sharpened a claw.', 'Hm. Correct. I hate when that happens.', 'One path through the dark, and you walked it. Suspicious.'],
      fine: ['Acceptable. I will allow it.', 'Yes, fine. I was hoping for something more tragic.', 'A sound move. How dull. How disciplined.', 'Nothing to pounce on here.'],
      book: ['Reciting theory. A parrot could do it, and I eat parrots.', 'Known moves. We are still being polite.', 'Straight from the book. Enjoy the safety while it lasts.'],
      slip: ['A small slip. I noticed. I always notice.', 'Not fatal. Just… disappointing.', 'Ah, a loose thread. Let me pull it.'],
      miss: ['They dropped a mouse at your feet and you stepped over it.', 'The door was open. You admired the hinges.', 'A gift, unopened. How considerate of you.'],
      blunder: ['Oh, sweetheart. No.', 'I watched your hand move and I did nothing. It was delicious.', 'And that is the vase, off the shelf.', 'Did the piece ask to be put there, or was this your own idea?'],
    },
    aside: {
      mate: ['Kings are so fragile. It is my favourite thing about them.'],
      hung: ['You left it unattended. I would have eaten it too.', 'Pieces, like fish, should not be left on the counter.'],
      missed: ['You were looking at your own plan. Everyone does, right before the end.', 'Hunger sharpens the eyes. Perhaps you ate too much.'],
      allowed: ['The other player also gets a turn. A cruel rule, I know.'],
      king: ['Those pawns were the curtains your king was hiding behind.'],
      develop: ['Half your army is still asleep. I respect it, but I am a cat.'],
      endgame: ['Few pieces, nowhere to hide. My kind of room.'],
      quiet: ['No blood yet. Only the smell of it.'],
    },
    verdict: { high: 'Irritatingly good. I found very little to play with.', mid: 'Some claws, some clumsiness. You may sit near me, not on me.', low: 'A buffet. I am too full to be cruel, so listen closely instead.' },
  },
  {
    id: 'master', name: 'Rocco Vale', role: 'The energetic master', blurb: 'Every move is a plot twist. You will remember the lesson.',
    numbers: 'percent', line: 6, define: true,
    labels: { why: "What's going on", missed: 'The thing nobody saw', better: 'The move!', next: 'Take this with you' },
    open: {
      brilliant: ['HOLD ON. Are we giving up a piece? We are, and it works!', 'Stop the clock! This is the move you show your friends!', 'Sacrifice! And it is completely sound. Beautiful!'],
      great: ['This is the ONLY move, and it gets played! Huge!', 'Everything else goes wrong here. This one holds it all together!', 'Clutch! Absolutely clutch!'],
      fine: ['Good, healthy chess. Keep the engine running!', 'Yep, love it. Simple and strong.', 'Nice! No drama, just a solid move.', 'That does the job. On we go!'],
      book: ['Still in theory, everybody knows this so far!', 'Book move! The story has not even started yet.', 'Classic opening territory. So far, so good!'],
      slip: ['Ehh, there was better here!', 'A little wobble here, folks.', 'Hmm! This gives something back.'],
      miss: ['NOOO, it was right there!', 'The opponent opens the door, and we walk past it!', 'Pause here. There is something big on the board!'],
      blunder: ['Oh no. Oh no no no.', 'And THIS is where the game flips upside down!', 'My heart! What just happened?!', 'Rewind the tape, we need to talk about this one!'],
    },
    aside: {
      mate: ['When mate is in the air, nothing else on the board matters. NOTHING.'],
      hung: ['One-move check, every single time: is anything of mine just… free?', 'Loose pieces drop off! It is a cliché because it keeps happening!'],
      missed: ['Checks, captures, attacks! In that order! Out loud if you have to!'],
      allowed: ['Before you let go of the piece, play the villain: what is THEIR best move?'],
      king: ['The king wants a bunker, not a balcony!'],
      develop: ['Get everybody to the party before you start the party!'],
      endgame: ['Endgames are short stories where every word counts!'],
      quiet: ['No fireworks here, just the position quietly getting worse. Sneaky!'],
    },
    verdict: { high: 'What a performance! That is seriously clean chess!', mid: 'A proper rollercoaster! Great moments, and a few we have to fix.', low: 'Okay, that was chaos, but chaos is where the learning is! Let us go!' },
  },
  {
    id: 'grandmaster', name: 'Aurelian Voss', role: 'The grandmaster', blurb: 'Precise, dry and strategic. Speaks in plans and variations.',
    numbers: 'eval', line: 9, define: false,
    labels: { why: 'Assessment', missed: 'Critical resource', better: 'Stronger continuation', next: 'Method' },
    open: {
      brilliant: ['A sound sacrifice, and the critical decision of the position.', 'An excellent conception. The material is less important than the initiative.', 'Accurate calculation, and the courage to trust it.'],
      great: ['The only move that keeps the evaluation. Well found.', 'Precise. The alternatives are markedly worse.', 'The critical move, correctly identified.'],
      fine: ['A sensible continuation, consistent with the needs of the position.', 'Correct. The balance is unchanged.', 'A natural and good move.', 'Nothing to object to.'],
      book: ['Established theory.', 'A known position; the independent game has not yet begun.', 'Theoretical.'],
      slip: ['A slight imprecision.', 'This concedes a little.', 'Playable, though it does not meet the demands of the position.'],
      miss: ['An opportunity of real significance passes.', 'The preceding move called for a concrete response.', 'Here the position had to be calculated, not played by feel.'],
      blunder: ['A decisive error.', 'This changes the character of the game.', 'A serious miscalculation.'],
    },
    aside: {
      mate: ['Against an exposed king, forcing lines must be examined to the end.'],
      hung: ['Coordination has broken down: a piece without protection is a tactical liability.'],
      missed: ['Tactics arise from a prior positional fact, usually a loose or overworked piece.'],
      allowed: ['Prophylaxis begins with identifying the opponent’s most forcing reply.'],
      king: ['Pawn moves before the king cannot be taken back.'],
      develop: ['In open positions a tempo in development is worth more than a pawn.'],
      pawns: ['Structural weaknesses outlive the initiative they were accepted for.'],
      endgame: ['In the ending, king activity and passed pawns outweigh nominal material.'],
      quiet: ['The error is strategic: the pieces no longer serve a common plan.'],
    },
    verdict: { high: 'A game of high quality, with few moments that require correction.', mid: 'A game decided at several identifiable moments. Those deserve study.', low: 'The evaluation swung repeatedly. Concentrate first on tactical security.' },
  },
  {
    id: 'teacher', name: 'Wren Alder', role: 'The patient teacher', blurb: 'Clear, kind and beginner-friendly. No question is silly.',
    numbers: 'percent', line: 3, define: true,
    labels: { why: 'Why it matters', missed: 'What was easy to miss', better: 'A better idea', next: 'Try this next time' },
    open: {
      brilliant: ['Wow, what a brave and correct idea!', 'Giving up material on purpose, and it works. Wonderful.', 'This is a special move. Be proud of it.'],
      great: ['Very well spotted. This was the one move that worked.', 'Lovely. That was hard to find.', 'Great focus here.'],
      fine: ['Good move. This keeps everything in order.', 'Nicely done.', 'A solid, sensible choice.', 'This works well.'],
      book: ['This is a well-known opening move.', 'A good start; many players have been here before.', 'Still following a known opening.'],
      slip: ['This one missed something.', 'A small slip. These are good ones to learn from.', 'Close! Let us look at one detail.'],
      miss: ['There was a chance here, and it is worth pausing on.', 'It is easy to miss these. Let us find it together.', 'The other side made a mistake here. Could you see it?'],
      blunder: ['This one hurts, but everybody makes moves like this.', 'Take a breath. This is the most useful moment of the game to study.', 'This was the wrong moment for this move. Let us see why.'],
    },
    aside: {
      hung: ['A quick safety check before each move fixes most of these.'],
      missed: ['Spotting these gets easier with practice, I promise.'],
      allowed: ['Try to guess the reply before you make your move.'],
      develop: ['Knights and bishops first, then castle, then the rest.'],
      king: ['A safe king lets you think about everything else.'],
    },
    verdict: { high: 'Excellent work. You were careful from start to finish.', mid: 'A good effort with a few clear lessons in it. That is a productive game.', low: 'A tough one. Pick just one thing below to work on, and you will feel the difference.' },
  },
]
export const coachById = (id: CoachId) => COACHES.find(c => c.id === id)!

const GROUP: Record<Theme, Group> = {
  'missed-mate': 'mate', 'allowed-mate': 'mate', 'hung-piece': 'hung', 'missed-capture': 'missed', 'missed-fork': 'missed',
  'missed-pin': 'missed', 'missed-tactic': 'missed', 'allowed-fork': 'allowed', 'allowed-tactic': 'allowed', 'king-safety': 'king',
  development: 'develop', 'pawn-structure': 'pawns', endgame: 'endgame', positional: 'quiet',
}
export const THEME_NAME: Record<Theme, string> = {
  'missed-mate': 'Missed checkmates', 'allowed-mate': 'Walking into mate', 'hung-piece': 'Pieces left hanging', 'missed-capture': 'Free material not taken',
  'missed-fork': 'Missed forks', 'missed-pin': 'Missed pins and skewers', 'missed-tactic': 'Missed tactics', 'allowed-fork': 'Allowing forks',
  'allowed-tactic': 'Allowing tactics', 'king-safety': 'King safety', development: 'Slow development', 'pawn-structure': 'Pawn weaknesses',
  endgame: 'Endgame technique', positional: 'Positional drift',
}
/** [principle, habit that prevents it] */
export const LESSON: Record<Theme, [string, string]> = {
  'missed-mate': ['When the enemy king is short of squares, look at every check before anything else.', 'List all checks on the board, then follow each one until the king escapes or doesn’t.'],
  'allowed-mate': ['King safety outranks material.', 'Before moving, look at each check the opponent will have after your move.'],
  'hung-piece': ['Every piece should be defended, or be out of reach.', 'After choosing a move, look at each of your pieces once and ask what now attacks it.'],
  'missed-capture': ['An undefended piece is an invitation.', 'Scan for enemy pieces that nothing protects, on every single move.'],
  'missed-fork': ['Two targets beat one defender: look for squares that hit both.', 'Note where the enemy king, queen and loose rooks stand, then look for a knight or queen square touching two of them.'],
  'missed-pin': ['Pieces lined up on one line are a target for bishops, rooks and queens.', 'Trace the open files and diagonals towards the king and queen.'],
  'missed-tactic': ['Forcing moves come first: checks, captures, then threats.', 'When the position turns sharp, calculate forcing moves two moves deeper than feels necessary.'],
  'allowed-fork': ['Keep valuable pieces off squares one enemy piece can hit together.', 'Check the knight and queen jumps the opponent gets after your move.'],
  'allowed-tactic': ['A move is only as good as the best reply to it.', 'Before you commit, find the opponent’s most forcing answer and make sure you like the result.'],
  'king-safety': ['Pawns in front of a castled king move only for a good reason.', 'Before pushing a pawn near your king, name the square it stops guarding.'],
  development: ['Develop, castle, connect the rooks; attack after that.', 'In the first ten moves, prefer a piece that hasn’t moved yet.'],
  'pawn-structure': ['Pawns can’t go back, so weak pawns stay weak.', 'Before a pawn move or a pawn recapture, picture the structure that remains.'],
  endgame: ['In endgames, activate the king, push passed pawns and keep rooks active.', 'When the pieces come off, ask first where your king belongs.'],
  positional: ['Improve your worst-placed piece.', 'If nothing is forcing, compare candidate moves by which piece they make better, and by what they stop.'],
}
const TERMS: [RegExp, string][] = [
  [/\bforks\b/, 'A fork is one piece attacking two targets at once, so only one can be saved.'],
  [/\bpins\b/, 'A pinned piece can’t move without exposing a more valuable one behind it.'],
  [/\bskewers\b/, 'A skewer hits a valuable piece that must step aside and lose what stands behind it.'],
  [/\buncovers\b/, 'That is a discovered attack: one piece moves, and the one behind it does the damage.'],
  [/\bback rank\b/, 'A back-rank mate works because the king’s own pawns block its way out.'],
  [/\bpassed pawn\b/, 'A passed pawn has no enemy pawns left that could stop it.'],
]

const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
const points = (n: number) =>
  n >= 9 ? 'a queen’s worth of material' : n >= 5 ? 'a rook’s worth of material' : n >= 3 ? 'a piece’s worth of material' : n === 2 ? 'the exchange or two pawns' : 'a pawn'

/** What a move does, as verb phrases that follow its name: "Nf7+ forks the king and queen". */
export function describe(m: Motifs | null, p: Positional | null): string[] {
  if (!m) return []
  if (m.mate) return [m.smothered ? 'is smothered mate' : m.backRank ? 'is mate on the back rank' : 'is checkmate']
  const out: string[] = []
  if (m.promotion) out.push(`promotes to a ${NAME[m.promotion]}`)
  if (m.fork) out.push(`forks the ${list(m.fork.slice(0, 3).map(t => NAME[t.type]))}`)
  if (m.captured && m.wins >= 1) out.push(m.wins >= VAL[m.captured] ? `picks up the ${NAME[m.captured]} on ${m.to} for free` : `wins material on ${m.to}`)
  if (m.pin) out.push(`pins the ${NAME[m.pin.front]} on ${m.pin.square} to the ${NAME[m.pin.back]}`)
  if (m.skewer) out.push(`skewers the ${NAME[m.skewer.front]} on ${m.skewer.square} and the ${NAME[m.skewer.back]} behind it`)
  if (m.discovered) out.push(`uncovers an attack on the ${NAME[m.discovered.type]}`)
  if (m.saves) out.push(`deals with the threat to the ${NAME[m.saves.type]} on ${m.saves.square}`)
  if (m.threat && !m.fork && m.threat.square !== m.pin?.square && m.threat.square !== m.skewer?.square) out.push(`attacks the ${NAME[m.threat.type]} on ${m.threat.square}`)
  if (p?.castles) out.push('brings the king to safety and a rook into play')
  if (p?.develops) out.push(`develops the ${NAME[m.piece]}`)
  if (p?.outpost) out.push('plants a knight where no pawn can chase it')
  if (p?.openFile) out.push(`puts the rook on the ${p.openFile} ${m.to[0]}-file`)
  if (p?.passes) out.push('creates or advances a passed pawn')
  if (p?.centre && out.length < 2) out.push('stakes a claim in the centre')
  if (p?.trade && !out.length) out.push(`trades ${NAME[m.piece]}s`)
  if (m.check && !out.some(x => x.startsWith('forks'))) out.push('gives check')
  return out.slice(0, 2)
}
const concerns = (p: Positional | null) => !p ? [] : [
  p.losesCastling && 'gives up the right to castle', p.weakensKing && 'loosens the pawns in front of the king',
  p.earlyQueen && 'brings the queen out before the minor pieces', p.sameTwice && 'moves the same piece again while others wait',
  p.doubles && 'doubles pawns', p.isolates && 'leaves an isolated pawn',
].filter((x): x is string => !!x)

export interface Facts {
  move: MoveReview
  does: string[]
  concerns: string[]
  best?: { san: string; does: string[]; line: string; score: string }
  reply?: { san: string; does: string[]; line: string; lost: number }
  could: number
  /** The engine's second choice, when the played move was its first. */
  second?: { san: string; score: string; win: number }
  mateFor?: number
  mateAgainst?: number
  scoreBefore: string
  scoreAfter: string
  hung?: string
}

export function facts(game: Game, evals: (Eval | undefined)[], m: MoveReview): Facts | null {
  const i = m.ply - 1, g = game.moves[i], a = evals[i], b = evals[i + 1]
  if (!a?.lines[0] || !b?.lines[0]) return null
  const best = a.lines[0], after = b.lines[0], sign = m.color === 'w' ? 1 : -1
  const prevTo = game.moves[i - 2]?.uci.slice(2, 4)
  const mine = positional(g.before, g.uci, m.ply, prevTo)
  const line = (fen: string, pv: string[], n: number) => numbered(fen, toSan(fen, pv, n))
  const f: Facts = {
    move: m, does: describe(motifs(g.before, g.uci), mine), concerns: concerns(mine),
    could: lineMaterial(g.before, best.pv, m.color), scoreBefore: formatScore(best, a.terminal), scoreAfter: formatScore(after, b.terminal),
  }
  if (best.mate !== undefined && best.mate * sign > 0) f.mateFor = Math.abs(best.mate)
  if (after.mate !== undefined && after.mate * sign < 0) f.mateAgainst = Math.abs(after.mate)
  if (m.bestSan && best.pv[0]) f.best = {
    san: m.bestSan, does: describe(motifs(g.before, best.pv[0]), positional(g.before, best.pv[0], m.ply, prevTo)),
    line: line(g.before, best.pv, 9), score: f.scoreBefore,
  }
  const alt = a.lines[1]
  if (alt?.pv[0] && m.uci === m.bestUci) f.second = { san: toSan(g.before, alt.pv, 1)[0], score: formatScore(alt), win: winFor(alt, m.color) }
  if (after.pv[0]) {
    const r = motifs(g.after, after.pv[0])
    f.reply = { san: toSan(g.after, after.pv, 1)[0], does: describe(r, positional(g.after, after.pv[0], m.ply + 1)), line: line(g.after, after.pv, 9), lost: -lineMaterial(g.after, after.pv, m.color) }
    if (m.theme === 'hung-piece' && r?.captured) f.hung = `${NAME[r.captured]} on ${r.to}`
  }
  return f
}

export interface Advice { headline: string; sections: { label: string; text: string }[]; aside?: string }

const BUCKET: Record<MoveClass, Bucket> = {
  brilliant: 'brilliant', great: 'great', best: 'fine', excellent: 'fine', good: 'fine', book: 'book', inaccuracy: 'slip', mistake: 'blunder', miss: 'miss', blunder: 'blunder',
}
const pick = <T,>(a: T[], seed: number) => a[seed % a.length]
/** First `n` half-moves of a numbered line. */
const shorten = (line: string, n: number) => {
  let left = n
  const out: string[] = []
  for (const tok of line.split(' ')) { if (!/^\d+(\.|…)$/.test(tok) && left-- <= 0) break; out.push(tok) }
  while (/^\d+(\.|…)$/.test(out.at(-1) ?? '')) out.pop()
  return out.join(' ')
}

export function advise(coach: Coach, game: Game, f: Facts): Advice {
  const m = f.move, seed = m.ply * 7 + game.moves.length
  const headline = pick(coach.open[m.cls === 'mistake' && coach.id !== 'cat' && m.loss < 14 ? 'slip' : BUCKET[m.cls]], seed)
  const swing = coach.numbers === 'eval'
    ? `The evaluation goes from ${f.scoreBefore} to ${f.scoreAfter}.`
    : `Winning chances drop from about ${Math.round(m.winBefore)}% to ${Math.round(m.winAfter)}%.`
  const sections: Advice['sections'] = []
  const add = (label: string, ...text: (string | false | undefined)[]) => {
    const t = text.filter(Boolean).join(' ')
    if (t) sections.push({ label, text: t })
  }
  const does = f.does.length ? `${m.san} ${list(f.does)}.` : ''

  if (!isError(m.cls)) {
    const only = m.cls === 'great' ? (f.second ? `The next best move, ${f.second.san}, ${coach.numbers === 'eval' ? `is only ${f.second.score}, against ${f.scoreBefore}` : `would leave about ${Math.round(f.second.win)}% winning chances instead of ${Math.round(m.winBefore)}%`}.` : 'Every other move is clearly worse.') : m.forced ? 'It was also the only legal move.' : ''
    const sac = m.cls === 'brilliant' && (f.mateFor
      ? `It offers material, and there is mate in ${f.mateFor} behind it.`
      : `It offers material, but taking it doesn’t help: ${f.reply ? `after ${shorten(f.reply.line, coach.line)} ` : ''}the evaluation stays at ${f.scoreAfter}.`)
    const still = m.cls === 'book' && game.opening ? `This is known ground: ${game.opening.name}.` : ''
    const quiet = !does && !still && !only && !sac ? `${m.san} keeps the position where it was${coach.numbers === 'eval' ? ` (${f.scoreAfter})` : ''}.` : ''
    add(coach.labels.why, does, sac, only, still, quiet)
    if (m.uci !== m.bestUci && f.best && m.cls !== 'book' && m.loss >= 1)
      add(coach.labels.better, `${f.best.san} was a touch more precise${f.best.does.length ? `: it ${list(f.best.does)}` : ''}.`)
  } else {
    const theme = m.theme ?? 'positional', r = f.reply, b = f.best
    const why: string[] = [], missed: string[] = []
    if (theme === 'allowed-mate') why.push(f.mateAgainst ? `${m.san} allows a forced mate in ${f.mateAgainst}${r ? `, starting with ${r.san}` : ''}.` : `${m.san} exposes the king to a forced mate.`)
    else if (theme === 'missed-mate') why.push(`There was a forced mate in ${f.mateFor}, and ${m.san} lets it slip.`)
    else if (theme === 'hung-piece' && r) why.push(`${m.san} leaves the ${f.hung ?? 'piece'} to be taken by ${r.san}.`)
    else if (theme.startsWith('allowed') && r) why.push(`${m.san} runs into ${r.san}${r.does.length ? `, which ${list(r.does)}` : ''}.`)
    else if (theme.startsWith('missed')) why.push(f.does.length ? `${m.san} ${list(f.does)}, but there was something much better.` : `${m.san} passes up a concrete chance.`)
    else why.push(f.concerns.length ? `${m.san} ${list(f.concerns)}.` : r && r.lost >= 1 ? `${m.san} gives ground, and material follows.` : `Nothing falls at once after ${m.san}, but the position gets worse.`)
    why.push(swing)
    add(coach.labels.why, ...why)

    if (theme === 'missed-mate' && b) missed.push(`${b.san} starts it: ${shorten(b.line, coach.line + 2)}.`)
    else if (theme.startsWith('missed') && b) missed.push(b.does.length ? `${b.san} ${list(b.does)}.` : `${b.san} starts a forcing line.`, f.could >= 1 ? `It nets ${points(f.could)}.` : '')
    else if (r) {
      if (r.lost >= 1 && !f.mateAgainst) missed.push(`The line runs ${shorten(r.line, coach.line)}, and by the end ${points(r.lost)} is gone.`)
      else missed.push(theme === 'allowed-mate' ? `The line runs ${shorten(r.line, coach.line + 2)}.` : `The strongest answer is ${r.san}${r.does.length ? `, which ${list(r.does)}` : ''}.`)
    }
    add(coach.labels.missed, ...missed)
    if (b && m.uci !== m.bestUci) add(coach.labels.better,
      !theme.startsWith('missed') && b.does.length ? `${b.san} ${list(b.does)}.` : `Play ${b.san}.`,
      `The engine continues ${shorten(b.line, coach.line)}${coach.numbers === 'eval' ? ` (${b.score})` : ''}.`)
    add(coach.labels.next, ...LESSON[theme])
  }
  if (coach.define) for (const s of sections) {
    const term = TERMS.find(([re]) => re.test(s.text))
    if (term) { s.text += ` ${term[1]}`; break }
  }
  const asides = m.theme && coach.aside[GROUP[m.theme]]
  return { headline, sections, aside: asides ? pick(asides, seed) : undefined }
}

/** Opening remark for the game report. */
export function verdict(coach: Coach, r: Review, color: 'w' | 'b'): string {
  const a = (color === 'w' ? r.white : r.black).accuracy ?? 0
  return a >= 88 ? coach.verdict.high : a >= 72 ? coach.verdict.mid : coach.verdict.low
}
