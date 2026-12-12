import assert from 'node:assert/strict'
import test from 'node:test'
import { keyNotes, keyPositions, roots } from '../src/key.ts'
import { frets, tunings } from '../src/music.ts'

test('spells each key with one note per letter in scale order', () => {
  assert.deepEqual(keyNotes(5, 'major').map(n => n.name), ['F', 'G', 'A', 'B♭', 'C', 'D', 'E'])
  assert.deepEqual(keyNotes(6, 'major').map(n => n.name), ['F♯', 'G♯', 'A♯', 'B', 'C♯', 'D♯', 'E♯'])
  assert.deepEqual(keyNotes(1, 'minor').map(n => n.name), ['C♯', 'D♯', 'E', 'F♯', 'G♯', 'A', 'B'])
  const natural = 'C D EF G A B'
  for (const mode of ['major', 'minor'] as const) {
    const steps = mode === 'major' ? [2, 2, 1, 2, 2, 2, 1] : [2, 1, 2, 2, 1, 2, 2]
    for (let root = 0; root < 12; root++) {
      const notes = keyNotes(root, mode)
      assert.equal(notes[0].name, roots[mode][root])
      assert.equal(new Set(notes.map(n => n.name[0])).size, 7)
      let pitch = root
      for (const [i, note] of notes.entries()) {
        const [letter, accidental] = note.name
        const shift = accidental === '♭' ? -1 : accidental === '♯' ? 1 : 0
        assert.equal((natural.indexOf(letter) + shift + 12) % 12, note.pitch)
        assert.equal(note.pitch, pitch % 12)
        assert.equal(note.root, i === 0)
        pitch += steps[i]
      }
    }
  }
})

test('maps every in-key position from open strings through the last fret in each tuning', () => {
  const notes = keyNotes(2, 'minor')
  const names = ['C', '', 'D', '', 'E', 'F', '', 'G', '', 'A', 'B♭', '']
  for (const tuning of Object.values(tunings)) {
    const positions = keyPositions(notes, tuning)
    const expected = []
    for (const [index, open] of tuning.entries()) {
      for (let fret = 0; fret <= frets; fret++) {
        const name = names[(open + fret) % 12]
        if (name) expected.push({ index, fret, name, root: name === 'D' })
      }
    }
    assert.deepEqual(positions, expected)
  }
})
