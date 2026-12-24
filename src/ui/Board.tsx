import { Chess, type Square } from 'chess.js'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Chessboard, defaultPieces, type Arrow } from 'react-chessboard'
import type { Eval, MoveClass } from '../chess/types'
import { formatScore, winWhite } from '../chess/score'
import { NAME } from '../chess/tactics'
import { useSettings } from '../store'
import { CLASS_COLOR, ClassIcon } from './bits'

export const THEMES: Record<string, { name: string; light: string; dark: string }> = {
  forest: { name: 'Forest', light: '#e4e2d0', dark: '#5f7f63' },
  walnut: { name: 'Walnut', light: '#e8d7ba', dark: '#9a6f4c' },
  slate: { name: 'Slate', light: '#d6dade', dark: '#6b7b8a' },
  newsprint: { name: 'Newsprint', light: '#efeeea', dark: '#a3a29c' },
  tournament: { name: 'Tournament vinyl', light: '#f1ecd4', dark: '#4c7a4a' },
}

export interface BoardProps {
  fen: string
  flipped?: boolean
  /** Called with a legal move only. Omit to make the board read-only. */
  onMove?: (uci: string, san: string) => void
  last?: string
  cls?: MoveClass
  arrows?: Arrow[]
  hint?: string
  id?: string
}

export function Board({ fen, flipped, onMove, last, cls, arrows, hint, id = 'main' }: BoardProps) {
  const { theme } = useSettings(), t = THEMES[theme] ?? THEMES.forest
  const [from, setFrom] = useState<string | null>(null)
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null)
  useEffect(() => { setFrom(null); setPromo(null) }, [fen])
  const chess = useMemo(() => new Chess(fen, { skipValidation: true }), [fen])
  const targets = useMemo(() => (from && onMove ? chess.moves({ square: from as Square, verbose: true }) : []), [chess, from, onMove])

  function attempt(a: string, b: string, piece?: string): boolean {
    if (!onMove) return false
    const legal = chess.moves({ square: a as Square, verbose: true }).filter(m => m.to === b)
    if (!legal.length) return false
    if (legal[0].promotion && !piece) { setPromo({ from: a, to: b }); return false }
    const m = legal.find(x => x.promotion === piece) ?? legal[0]
    setFrom(null); setPromo(null)
    onMove(m.from + m.to + (m.promotion ?? ''), m.san)
    return true
  }
  const styles: Record<string, CSSProperties> = {}
  const tint = (c: string) => ({ backgroundImage: `linear-gradient(${c}, ${c})` })
  if (last) {
    const c = cls ? `${CLASS_COLOR[cls]}88` : 'rgba(214, 190, 92, .5)'
    styles[last.slice(0, 2)] = tint(c); styles[last.slice(2, 4)] = tint(c)
  }
  if (chess.isCheck()) {
    const k = chess.findPiece({ type: 'k', color: chess.turn() })[0]
    if (k) styles[k] = { backgroundImage: 'radial-gradient(circle, rgba(200,50,45,.85) 20%, transparent 72%)' }
  }
  if (hint) styles[hint] = { boxShadow: 'inset 0 0 0 4px #7fae8a' }
  if (from) styles[from] = tint('rgba(127,174,138,.65)')
  for (const m of targets) styles[m.to] = {
    ...styles[m.to],
    backgroundImage: m.captured ? 'radial-gradient(circle, transparent 60%, rgba(20,24,18,.38) 62%)' : 'radial-gradient(circle, rgba(20,24,18,.38) 17%, transparent 19%)',
  }

  return (
    <div className="relative select-none" style={{ touchAction: onMove ? 'none' : undefined }}>
      <Chessboard options={{
        id, position: fen, boardOrientation: flipped ? 'black' : 'white', arrows, animationDurationInMs: 180,
        darkSquareStyle: { backgroundColor: t.dark }, lightSquareStyle: { backgroundColor: t.light },
        darkSquareNotationStyle: { color: t.light, fontSize: 11, fontWeight: 600 }, lightSquareNotationStyle: { color: t.dark, fontSize: 11, fontWeight: 600 },
        boardStyle: { borderRadius: 4, overflow: 'hidden' }, allowDragging: !!onMove, dragActivationDistance: 4, allowDragOffBoard: false,
        canDragPiece: ({ piece }) => piece.pieceType[0] === chess.turn(),
        onPieceDrag: ({ square }) => square && setFrom(square),
        onPieceDrop: ({ sourceSquare, targetSquare }) => !!targetSquare && attempt(sourceSquare, targetSquare),
        onSquareClick: ({ square }) => {
          if (from && attempt(from, square)) return
          setFrom(onMove && chess.get(square as Square)?.color === chess.turn() && square !== from ? square : null)
        },
        squareRenderer: ({ square, children }) => (
          <div style={{ width: '100%', height: '100%', position: 'relative', ...styles[square] }}>
            {children}
            {cls && last?.slice(2, 4) === square && (
              <span className="pointer-events-none absolute right-[3%] top-[3%] z-10 block w-[36%] [&>svg]:h-auto [&>svg]:w-full drop-shadow"><ClassIcon cls={cls} /></span>
            )}
          </div>
        ),
        arrowOptions: ARROWS,
      }} />
      {promo && (
        <div className="absolute inset-0 z-20 grid place-items-center rounded bg-black/55" role="dialog" aria-label="Choose a promotion piece" onClick={() => setPromo(null)}>
          <div className="flex gap-2 rounded-lg bg-panel p-3">
            {(['q', 'r', 'b', 'n'] as const).map(p => (
              <button key={p} autoFocus={p === 'q'} aria-label={NAME[p]} className="btn size-16 bg-[#8b9684] p-1 hover:bg-[#a3ad9c]" onClick={e => { e.stopPropagation(); attempt(promo.from, promo.to, p) }}>
                {defaultPieces[`${chess.turn()}${p.toUpperCase()}`]()}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
const ARROWS = {
  colors: { default: '#d9ac42', shift: '#c9403c', ctrl: '#5a8fcb', alt: '#6fa35a', meta: '#5a8fcb' }, color: '#d9ac42', secondaryColor: '#c9403c', tertiaryColor: '#5a8fcb',
  arrowLengthReducerDenominator: 8, sameTargetArrowLengthReducerDenominator: 4, arrowWidthDenominator: 6, activeArrowWidthMultiplier: 0.9, opacity: 0.8, activeOpacity: 0.5, arrowStartOffset: 0.2,
}

export function EvalBar({ e, flipped }: { e?: Eval; flipped?: boolean }) {
  const l = e?.lines[0], white = l ? winWhite(l) : 50, label = formatScore(l, e?.terminal)
  const whiteLeads = white >= 50
  return (
    <div className="relative w-6 shrink-0 overflow-hidden rounded bg-[#3a3e37]" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(white)} aria-label={`Evaluation ${label}`}>
      <div className={`absolute inset-x-0 bg-[#ecebe4] transition-[height] duration-500 ease-out ${flipped ? 'top-0' : 'bottom-0'}`} style={{ height: `${Math.max(3, Math.min(97, white))}%` }} />
      <span className={`num absolute inset-x-0 text-center text-[10px] font-semibold ${whiteLeads !== !!flipped ? 'bottom-1' : 'top-1'} ${whiteLeads ? 'text-[#1d201b]' : 'text-ink'}`}>
        {label.replace(/^[+−-]/, '')}
      </span>
    </div>
  )
}

const START: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 }
/** Pieces `color` has taken, and its material lead. */
export function Captured({ fen, color }: { fen: string; color: 'w' | 'b' }) {
  const board = fen.split(' ')[0], foe = color === 'w' ? 'b' : 'w'
  const count = (p: string, c: 'w' | 'b') => board.split(c === 'w' ? p.toUpperCase() : p).length - 1
  const V: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 }
  const lead = Object.keys(V).reduce((s, p) => s + V[p] * (count(p, color) - count(p, foe)), 0)
  return (
    <span className="flex h-5 items-center">
      {Object.keys(START).map(p => {
        const n = Math.max(0, START[p] - count(p, foe))
        return n ? <span key={p} className="mr-1.5 flex" aria-label={`${n} ${NAME[p as 'q']}`}>{Array.from({ length: n }, (_, i) => <span key={i} className="-mr-2 block size-[18px]" style={foe === 'b' ? { filter: 'drop-shadow(0 0 .5px #dfe1d8) drop-shadow(0 0 .5px #dfe1d8)' } : undefined}>{defaultPieces[`${foe}${p.toUpperCase()}`]()}</span>)}</span> : null
      })}
      {lead > 0 && <span className="num ml-2 text-xs text-soft">+{lead}</span>}
    </span>
  )
}
