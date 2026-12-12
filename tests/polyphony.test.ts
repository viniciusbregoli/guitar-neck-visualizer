import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chordName, voicing } from '../src/chords.ts'
import { Detector, hz, tunings } from '../src/music.ts'
import { PluckTracker, Polyphony } from '../src/polyphony.ts'

const weights = new Float32Array(readFileSync(new URL('../src/polyphony.bin', import.meta.url)).buffer)
const standard = tunings['E Standard']

test('recognizes chord qualities and inversions without naming incomplete triads', () => {
  assert.equal(chordName([64, 45, 52, 60, 57]), 'Am')
  assert.equal(chordName([52, 55, 60]), 'C/E')
  assert.equal(chordName([48, 52, 55, 59]), 'Cmaj7')
  assert.equal(chordName([50, 57, 62, 67]), 'Dsus4')
  assert.equal(chordName([43, 47, 50, 53]), 'G7')
  assert.equal(chordName([40, 47, 52]), undefined)
  assert.equal(chordName([40, 41, 46]), undefined)
})

test('assigns distinct strings to a chord within the tuning and selected range', () => {
  assert.deepEqual(
    voicing([64, 60, 57, 52, 45], standard)?.map((p) => [6 - p.index, p.fret]),
    [
      [5, 0],
      [4, 2],
      [3, 2],
      [2, 1],
      [1, 0],
    ],
  )
  assert.deepEqual(
    voicing([45, 52, 57, 60, 64, 69], standard, 5)?.map((p) => p.fret),
    [5, 7, 7, 5, 5, 5],
  )
  assert.deepEqual(
    voicing([38, 45, 50], tunings['Drop D'])?.map((p) => p.fret),
    [0, 0, 0],
  )
  assert.equal(voicing([40, 41], standard), undefined)
  assert.equal(voicing([40, 45], standard, 5), undefined)
})

function play(rate: number, notes: number[], gap: number) {
  const model = new Polyphony(rate, weights)
  const detector = new Detector()
  const tracker = new PluckTracker()
  const window = 2 ** Math.ceil(Math.log2(0.13 * rate))
  const pitchWindow = 2 ** Math.ceil(Math.log2(0.041 * rate))
  const samples = new Float32Array(window + rate * 2)
  notes.forEach((midi, index) => {
    const start = window + Math.round((rate * index * gap) / 1000)
    for (let j = 0; j < samples.length - start; j++) {
      const phase = (2 * Math.PI * hz(midi) * j) / rate
      samples[start + j] +=
        0.075 *
        (Math.sin(phase) + 0.4 * Math.sin(2 * phase + 0.3) + 0.23 * Math.sin(3 * phase + 0.67)) *
        Math.exp((-2 * j) / rate)
    }
  })
  const events: number[] = []
  for (let i = 1; i <= Math.ceil((((notes.length - 1) * gap) / 1000 + 0.4) * 60); i++) {
    const start = Math.round((rate * i) / 60)
    const frame = samples.subarray(start, start + window)
    const time = (1000 * i) / 60
    const frequency = detector.detect(frame.subarray(-pitchWindow), rate, -52)
    events.push(...tracker.update(model.detect(frame, time), frequency, time, 40, 86))
  }
  return events
}

for (const rate of [44100, 48000, 96000]) {
  test('tracks overlapping open strings at ' + rate + ' Hz', () => {
    assert.deepEqual(play(rate, standard, 180), standard)
  })
}
test('counts new attacks on ringing notes without logging sustain as extra plucks', () => {
  const pattern = [45, 52, 57, 52, 57, 52]
  assert.deepEqual(play(48000, pattern, 200), pattern)
  assert.deepEqual(play(48000, [57], 0), [57])
})
