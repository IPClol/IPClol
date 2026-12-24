export type Color = 'w' | 'b'

/** One engine line. Scores are always from White's point of view. */
export interface Line { cp?: number; mate?: number; pv: string[] }
export interface Eval { depth: number; lines: Line[]; terminal?: 'checkmate' | 'draw' }

export type MoveClass =
  | 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book'
  | 'inaccuracy' | 'mistake' | 'miss' | 'blunder'

export type Phase = 'opening' | 'middlegame' | 'endgame'

export interface GameMove { san: string; uci: string; before: string; after: string; clock?: number }
export interface Player { name: string; rating?: number }

export interface Game {
  id: string
  source: 'chess.com' | 'lichess' | 'pgn'
  url?: string
  white: Player
  black: Player
  result: string
  termination?: string
  timeControl?: string
  date?: string
  opening?: { eco: string; name: string }
  moves: GameMove[]
  addedAt: number
}

/** Themes used for coaching, recurring-mistake detection and puzzles. */
export type Theme =
  | 'missed-mate' | 'allowed-mate' | 'hung-piece' | 'missed-capture' | 'missed-fork' | 'missed-pin'
  | 'missed-tactic' | 'allowed-fork' | 'allowed-tactic' | 'king-safety' | 'development' | 'pawn-structure'
  | 'endgame' | 'positional'

export interface MoveReview {
  ply: number // 1-based: position index after the move
  color: Color
  san: string
  uci: string
  cls: MoveClass
  phase: Phase
  winBefore: number // mover's win %, assuming best play
  winAfter: number
  loss: number // win % given away
  cpl: number // centipawns given away (evals capped at ±1000)
  accuracy: number
  bestUci?: string
  bestSan?: string
  forced: boolean
  theme?: Theme
}

export interface SideStats {
  accuracy: number | null
  acpl: number | null
  counts: Record<MoveClass, number>
  phases: Record<Phase, number | null>
  performance: number | null
}

export interface Review {
  moves: MoveReview[]
  white: SideStats
  black: SideStats
  turningPoints: number[] // plies, most important first
  complete: boolean
}

export interface StoredGame extends Game {
  evals?: Eval[]
  depth?: number
  engine?: string
  review?: Review
}
