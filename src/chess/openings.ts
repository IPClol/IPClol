let book: Record<string, string> | undefined
export async function loadBook() {
  return (book ??= (await import('../data/openings.json')).default as Record<string, string>)
}
const key = (fen: string) => fen.split(' ').slice(0, 3).join(' ')
export const inBook = (b: Record<string, string>, fen: string) => key(fen) in b

/** Deepest named position reached. */
export function findOpening(b: Record<string, string>, fens: string[]) {
  for (let i = Math.min(fens.length, 40) - 1; i >= 0; i--) {
    const hit = b[key(fens[i])]
    if (hit) return { eco: hit.slice(0, 3), name: hit.slice(4) }
  }
}
