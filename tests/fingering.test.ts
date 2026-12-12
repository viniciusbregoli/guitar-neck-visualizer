import test from 'node:test'
import assert from 'node:assert/strict'
import { tunings } from '../src/music.ts'
import { FingeringTracker } from '../src/fingering.ts'

const standard = tunings['E Standard']
const notes = [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72]
const expected = [
  [6, 5],
  [6, 8],
  [5, 5],
  [5, 7],
  [4, 5],
  [4, 7],
  [3, 5],
  [3, 7],
  [2, 5],
  [2, 8],
  [1, 5],
  [1, 8],
]

test('a single conflicting timbre match does not pull the last C5 out of position', () => {
  const hand = new FingeringTracker()
  const matchedFrets = [5, 8, 5, 7, 5, 7, 5, 7, undefined, 8, 5, 13]
  const shown = notes.map((n, i) => {
    const options = hand.candidates(n, standard, -1, i * 400)
    const selected = hand.choose(
      options,
      options.find((p) => p.fret === matchedFrets[i]),
    )
    return [6 - selected.index, selected.fret]
  })
  assert.deepEqual(shown, expected)
})

test('a shift is allowed on repeated evidence or after a pause', () => {
  const hand = new FingeringTracker()
  function play(midi: number, fret: number, time: number) {
    const options = hand.candidates(midi, standard, -1, time)
    return hand.choose(
      options,
      options.find((p) => p.fret === fret),
    ).fret
  }
  play(45, 5, 0)
  play(48, 8, 400)
  play(50, 5, 800)
  assert.equal(play(52, 12, 1200), 7)
  assert.equal(play(55, 10, 1600), 10)
  assert.equal(play(55, 0, 4000), 0)
})

test('a four-fret window selects the full pattern in both directions without changing pitches', () => {
  const hand = new FingeringTracker()
  const result = [...notes, ...notes.toReversed()].map((n, i) => {
    const candidates = hand.candidates(n, standard, -1, i * 100, 5)
    assert.equal(candidates.length, 1)
    return [6 - candidates[0].index, candidates[0].fret]
  })
  assert.deepEqual(result, [...expected, ...expected.toReversed()])
  assert.deepEqual(hand.candidates(40, standard, -1, 3000, 5), [])
  assert.deepEqual(hand.candidates(72, standard, 4, 3300, 5), [{ index: 4, fret: 13 }])
})
