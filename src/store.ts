import { openDB, type DBSchema } from 'idb'
import { useSyncExternalStore } from 'react'
import type { EvalCache } from './chess/analyze'
import type { CoachId } from './chess/coach'
import type { Flavour } from './chess/engine'
import type { Eval, StoredGame } from './chess/types'

interface Schema extends DBSchema {
  games: { key: string; value: StoredGame }
  evals: { key: string; value: Eval }
  puzzles: { key: string; value: { id: string; solved: boolean; tries: number; at: number } }
}
let conn: ReturnType<typeof openDB<Schema>> | undefined
const db = () => (conn ??= openDB<Schema>('postmortem', 1, {
  upgrade(d) {
    d.createObjectStore('games', { keyPath: 'id' })
    d.createObjectStore('evals')
    d.createObjectStore('puzzles', { keyPath: 'id' })
  },
}))

// Views that list games re-read when this fires.
const listeners = new Set<() => void>()
export const onGamesChanged = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
const changed = () => listeners.forEach(f => f())

export const games = {
  all: async () => (await (await db()).getAll('games')).sort((a, b) => b.addedAt - a.addedAt),
  get: async (id: string) => (await db()).get('games', id),
  /** Keeps an existing analysis when the same game is imported again. */
  add: async (g: StoredGame) => {
    const old = await games.get(g.id)
    await (await db()).put('games', old ? { ...old, ...g, evals: old.evals, review: old.review, depth: old.depth, engine: old.engine } : g)
    changed()
  },
  save: async (g: StoredGame) => { await (await db()).put('games', g); changed() },
  remove: async (id: string) => { await (await db()).delete('games', id); changed() },
}
export const evalCache: EvalCache & { clear(): Promise<void>; size(): Promise<number> } = {
  // The cache is an optimisation: if storage is full or blocked, analysis must still work.
  get: async k => { try { return await (await db()).get('evals', k) } catch { return undefined } },
  put: async (k, e) => { try { await (await db()).put('evals', e, k) } catch { /* quota or private mode */ } },
  clear: async () => (await db()).clear('evals'),
  size: async () => (await db()).count('evals'),
}
export const puzzleLog = {
  all: async () => new Map((await (await db()).getAll('puzzles')).map(p => [p.id, p])),
  record: async (id: string, solved: boolean) => {
    const d = await db(), old = await d.get('puzzles', id)
    await d.put('puzzles', { id, solved: solved || !!old?.solved, tries: (old?.tries ?? 0) + 1, at: Date.now() })
  },
}

// ------------------------------------------------------------- settings

export const cores = () => navigator.hardwareConcurrency || 4
export interface Settings {
  coach: CoachId
  depth: number
  workers: number
  engine: Flavour
  theme: string
  sound: boolean
  arrows: boolean
  speed: number
  me: { chesscom: string; lichess: string; other: string }
  llm: { kind: 'off' | 'ollama' | 'openai'; url: string; model: string; remember: boolean }
}
const phone = () => matchMedia('(pointer: coarse)').matches
const defaults = (): Settings => ({
  coach: 'teacher', depth: phone() ? 14 : 16, workers: phone() ? 2 : Math.max(1, Math.min(6, cores() - 2)), engine: 'lite',
  theme: 'forest', sound: true, arrows: true, speed: 1200, me: { chesscom: '', lichess: '', other: '' },
  llm: { kind: 'off', url: '', model: '', remember: false },
})
const KEY = 'postmortem.settings'
let current: Settings | undefined
const subs = new Set<() => void>()
export function getSettings(): Settings {
  if (!current) {
    const d = defaults()
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); current = { ...d, ...s, me: { ...d.me, ...s.me }, llm: { ...d.llm, ...s.llm } } } catch { current = d }
  }
  return current!
}
export function setSettings(patch: Partial<Settings>) {
  current = { ...getSettings(), ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(current)) } catch { /* private mode: settings last for the session */ }
  subs.forEach(f => f())
}
export const useSettings = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, getSettings)
export const myNames = (s: Settings) => [s.me.chesscom, s.me.lichess, s.me.other].filter(Boolean)

// API keys stay out of the settings object. By default they only live for this tab.
const LLM_KEY = 'postmortem.llmKey'
export const llmKey = {
  get: () => sessionStorage.getItem(LLM_KEY) ?? localStorage.getItem(LLM_KEY) ?? '',
  set: (k: string, remember: boolean) => {
    sessionStorage.removeItem(LLM_KEY); localStorage.removeItem(LLM_KEY)
    if (k) (remember ? localStorage : sessionStorage).setItem(LLM_KEY, k)
  },
}
