// Regenerates src/data/openings.json from an [{eco,name,moves:"e2e4 e7e5"}] file, e.g.
//   npm pack chess-opening-info && tar xzf chess-opening-info-*.tgz
//   node scripts/build-openings.mjs package/data/openings.json
// Every position along a known line is "book"; positions that end a line also carry a name.
import { readFileSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
const lines = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const key = fen => fen.split(' ').slice(0, 3).join(' ')
const book = {}
for (const { eco, name, moves } of lines) {
  const c = new Chess()
  for (const m of moves.split(' ')) {
    c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
    book[key(c.fen())] ??= ''
  }
  book[key(c.fen())] = `${eco} ${name}`
}
writeFileSync(new URL('../src/data/openings.json', import.meta.url), JSON.stringify(book))
console.log(Object.keys(book).length, 'positions')
