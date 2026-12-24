import { useEffect, useState, type ReactNode } from 'react'
import type { MoveClass } from '../chess/types'
import { CLASS_INFO } from '../chess/report'

export const CLASS_COLOR: Record<MoveClass, string> = {
  brilliant: '#2aa79b', great: '#5a8fcb', best: '#6fa35a', excellent: '#7f9f6c', good: '#8d9a80', book: '#a88b66',
  inaccuracy: '#d9ac42', mistake: '#dd8640', miss: '#d8706a', blunder: '#c9403c',
}
const DARK_INK = new Set<MoveClass>(['inaccuracy', 'mistake', 'excellent', 'good', 'book', 'best'])

export function ClassIcon({ cls, size = 20 }: { cls: MoveClass; size?: number }) {
  const c = CLASS_INFO[cls], ink = DARK_INK.has(cls) ? '#12140f' : '#fff'
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={c.label} className="shrink-0">
      <circle cx="12" cy="12" r="12" fill={CLASS_COLOR[cls]} />
      {cls === 'best' ? <path d="M12 5l2.1 4.5 4.9.6-3.6 3.4.9 4.9-4.3-2.4-4.3 2.4.9-4.9L5 10.1l4.9-.6z" fill={ink} />
        : cls === 'excellent' ? <path d="M6.8 12.4l3.4 3.5 7-7.4" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        : cls === 'good' ? <circle cx="12" cy="12" r="3.6" fill={ink} />
        : cls === 'book' ? <path d="M6 7.2c2.2-.7 4.2-.4 6 .9 1.8-1.3 3.8-1.6 6-.9v9.3c-2.2-.7-4.2-.4-6 .9-1.8-1.3-3.8-1.6-6-.9z M12 8.1v9.3" fill="none" stroke={ink} strokeWidth="1.9" strokeLinejoin="round" />
        : cls === 'miss' ? <path d="M8 8l8 8M16 8l-8 8" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
        : <text x="12" y="17" textAnchor="middle" fontSize={c.mark.length > 1 ? 13 : 15} fontWeight="800" fontFamily="system-ui" fill={ink}>{c.mark}</text>}
    </svg>
  )
}

const PATHS = {
  first: 'M18 6l-7 6 7 6M7 6v12', prev: 'M15 6l-7 6 7 6', next: 'M9 6l7 6-7 6', last: 'M6 6l7 6-7 6M17 6v12',
  play: 'M8 5.5v13l10.5-6.5z', pause: 'M8.5 6v12M15.5 6v12', flip: 'M7 4v14l-3-3M7 18l3-3M17 20V6l-3 3M17 6l3 3',
  close: 'M6 6l12 12M18 6L6 18', trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12', more: 'M6 12h.01M12 12h.01M18 12h.01',
} as const
export const Icon = ({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>
)

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="panel px-6 py-14 text-center"><p className="h2">{title}</p><div className="mx-auto mt-2 max-w-md text-soft">{children}</div></div>
}
export const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="fade rounded-md bg-[#3a2721] px-3.5 py-2.5 text-[#f3c9b4]">{children}</p>
)

export function useAsync<T>(f: () => Promise<T>, deps: unknown[]): T | undefined {
  const [v, set] = useState<T>()
  useEffect(() => { let on = true; void f().then(x => { if (on) set(x) }); return () => { on = false } }, deps)
  return v
}
export function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
export const go = (path: string) => { location.hash = path }

// Short synthesised clicks; no audio files to download.
let ctx: AudioContext | undefined
export function moveSound(san: string) {
  try {
    ctx ??= new AudioContext()
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain()
    const [freq, len] = san.includes('#') ? [220, 0.25] : san.includes('+') ? [520, 0.1] : san.includes('x') ? [190, 0.09] : [310, 0.06]
    o.type = 'triangle'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + len)
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + len)
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len)
  } catch { /* audio blocked */ }
}
