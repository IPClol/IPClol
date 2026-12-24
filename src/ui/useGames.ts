import { useEffect, useState } from 'react'
import type { StoredGame } from '../chess/types'
import { games, onGamesChanged } from '../store'

export function useGames() {
  const [list, set] = useState<StoredGame[]>()
  useEffect(() => {
    let on = true
    const load = () => void games.all().then(g => { if (on) set(g) })
    load()
    const off = onGamesChanged(load)
    return () => { on = false; off() }
  }, [])
  return list
}
