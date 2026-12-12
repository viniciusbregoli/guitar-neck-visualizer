import { frets, type Position } from './music.ts'

const intervals = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
}
export type Mode = keyof typeof intervals

// Choose the spelling with fewer accidentals for each pitch class.
export const roots = {
  major: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
  minor: ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'],
}
const letters = 'CDEFGAB'

export function keyNotes(root: number, mode: Mode) {
  const first = letters.indexOf(roots[mode][root][0])
  return intervals[mode].map((interval, degree) => {
    const pitch = (root + interval) % 12
    const letter = (first + degree) % 7
    const offset = (pitch - intervals.major[letter] + 12) % 12
    const name = letters[letter] + (offset === 11 ? '♭' : offset === 1 ? '♯' : '')
    return { pitch, name, root: degree === 0 }
  })
}

export type KeyPosition = Position & { name: string; root: boolean }

export function keyPositions(notes: ReturnType<typeof keyNotes>, tuning: number[]) {
  const positions: KeyPosition[] = []
  tuning.forEach((open, index) => {
    for (let fret = 0; fret <= frets; fret++) {
      const note = notes.find((n) => n.pitch === (open + fret) % 12)
      if (note) positions.push({ index, fret, name: note.name, root: note.root })
    }
  })
  return positions
}
