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

test('follows a picked chord in both directions over a ringing bass with strong overtones', () => {
  const pattern = [45, 52, 57, 60, 64, 60, 57, 52]
  const rate = 48000
  const clip = new Float32Array(rate * 3)
  pattern.forEach((midi, i) => {
    const start = 8192 + Math.round(rate * i * 0.32)
    for (let j = 0; j < rate && start + j < clip.length; j++) {
      const t = j / rate
      const phase = 2 * Math.PI * hz(midi) * t
      // A bright pickup can emphasize the upper harmonics over the fundamental.
      const gain = (i === 0 ? 0.006 : 0.002) * Math.exp(-t * (i === 0 ? 1 : 3))
      for (let h = 1; h <= 10; h++) {
        clip[start + j] += gain * Math.sin(phase * h + 0.2 * h) * (h === 1 ? 0.2 : 2 / Math.sqrt(h))
      }
    }
  })
  const model = new Polyphony(rate, weights)
  const detector = new Detector()
  const tracker = new PluckTracker()
  const events: number[] = []
  for (let end = 8192; end <= clip.length; end += 800) {
    const frame = clip.subarray(end - 8192, end)
    const time = end / 48
    const frequency = detector.detect(frame.subarray(-2048), rate, -68)
    const analysis = detector.level >= -68 ? model.detect(frame, time) : undefined
    events.push(...tracker.update(analysis, frequency, time, 40, 86))
  }
  assert.deepEqual(events, pattern)
})

test('rejects a transient octave dip when only the higher note is present', () => {
  const model = new Polyphony(48000, weights)
  const tracker = new PluckTracker()
  const note = hz(60)
  const samples = Float32Array.from({ length: 24000 }, (_, i) => {
    const phase = (2 * Math.PI * note * i) / 48000
    return 0.02 * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase))
  })
  const events: number[] = []
  for (let i = 0; i <= 16; i++) {
    const time = (i * 1000) / 60
    const frame = model.detect(samples.subarray(800 * i, 800 * i + 8192), time)
    events.push(...tracker.update(frame, time < 110 ? note / 2 : note, time, 40, 86))
  }
  assert.deepEqual(events, [60])
})
