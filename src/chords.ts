import { nameOf, positions, type Position } from './music.ts'

const qualities = new Map([
  ['0,4,7', ''],
  ['0,3,7', 'm'],
  ['0,3,6', 'dim'],
  ['0,4,8', 'aug'],
  ['0,2,7', 'sus2'],
  ['0,5,7', 'sus4'],
  ['0,4,7,10', '7'],
  ['0,4,7,11', 'maj7'],
  ['0,3,7,10', 'm7'],
  ['0,3,6,10', 'm7♭5'],
  ['0,3,6,9', 'dim7'],
  ['0,4,7,9', '6'],
  ['0,3,7,9', 'm6'],
  ['0,2,4,7', 'add9'],
  ['0,5,7,10', '7sus4'],
])

export function chordName(notes: number[]) {
  const classes = [
    ...new Set(
      notes
        .slice()
        .sort((a, b) => a - b)
        .map((n) => n % 12),
    ),
  ]
  const bass = classes[0]
  for (const root of classes) {
    const intervals = classes.map((n) => (n + 12 - root) % 12).sort((a, b) => a - b)
    const quality = qualities.get(intervals.join(','))
    if (quality !== undefined) return nameOf(root) + quality + (bass === root ? '' : '/' + nameOf(bass))
  }
}

// Try compact voicings in pitch order. An open string doesn't stretch the fretting hand.
export function voicing(notes: number[], tuning: number[], firstFret = -1, previous: Position[] = []) {
  const sorted = notes.slice().sort((a, b) => a - b)
  const options = sorted.map((n) =>
    positions(n, tuning).filter((p) => firstFret < 0 || (p.fret >= firstFret && p.fret <= firstFret + 3)),
  )
  let best: Position[] | undefined
  let cost = Infinity
  function search(shape: Position[], score: number, low: number, high: number) {
    if (score >= cost) return
    if (shape.length === sorted.length) {
      cost = score
      best = shape
      return
    }
    for (const p of options[shape.length]) {
      if (p.index <= (shape.at(-1)?.index ?? -1)) continue
      const min = p.fret ? Math.min(p.fret, low) : low
      const max = Math.max(p.fret, high)
      const span = Math.max(0, max - min)
      if (span > 5) continue
      const moved = previous.some(
        (q) => tuning[q.index] + q.fret === sorted[shape.length] && q.index !== p.index,
      )
      search(
        [...shape, p],
        score + p.fret + (moved ? 3 : 0) + span ** 2 - Math.max(0, high - low) ** 2,
        min,
        max,
      )
    }
  }
  search([], 0, Infinity, 0)
  return best
}
