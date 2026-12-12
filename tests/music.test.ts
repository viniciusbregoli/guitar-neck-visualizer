import assert from 'node:assert/strict'
import test from 'node:test'
import {
  Detector,
  Tracker,
  fretX,
  frets,
  hz,
  nameOf,
  octave,
  pitch,
  positions,
  scale,
  tunings,
} from '../src/music.ts'

function signal(frequency: number, rate: number, gain = 0.4) {
  return Float32Array.from({ length: 2 ** Math.ceil(Math.log2(rate * 0.041)) }, (_, i) => {
    const t = (2 * Math.PI * frequency * i) / rate
    return (
      gain *
      (Math.sin(t) + 0.48 * Math.sin(2 * t) + 0.29 * Math.sin(3 * t + 0.32)) *
      Math.exp((-3 * i) / rate)
    )
  })
}

for (const rate of [44100, 48000, 96000]) {
  test('tracks plucked pitches at ' + rate + ' Hz', () => {
    const detector = new Detector()
    for (let n = 36; n <= 64 + frets; n++) {
      const target = n + 0.12
      const frequency = detector.detect(signal(hz(target), rate), rate, -52)
      assert.ok(frequency)
      const error = 100 * (pitch(frequency) - target)
      assert.ok(Math.abs(error) < 6, 'MIDI ' + n + ' error ' + error + ' cents')
    }
  })
}
test('ignores silence, constant offsets, noise and signals below the gate', () => {
  const detector = new Detector()
  let seed = 12
  const noise = Float32Array.from(
    { length: 2048 },
    () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5,
  )
  for (const data of [
    new Float32Array(2048),
    noise,
    signal(220, 48000, 0.0001),
    new Float32Array(2048).fill(0.1),
  ]) {
    assert.equal(detector.detect(data, 48000, -52), null)
  }
})
test('rejects brief attacks and releases after silence', () => {
  const tracker = new Tracker()
  tracker.update(220, 0)
  assert.equal(tracker.current, undefined)
  tracker.update(220, 20)
  assert.equal(tracker.current, 57)
  tracker.update(440, 40)
  tracker.update(null, 60)
  assert.equal(tracker.current, 57)
  tracker.update(null, 180)
  assert.equal(tracker.current, undefined)
})
test('includes all equivalent fingerings, favors nearby frets and honors a string lock', () => {
  const standard = tunings['E Standard']
  assert.deepEqual(
    positions(64, standard).map((p) => p.fret),
    [0, 5, 9, 14, 19],
  )
  assert.deepEqual(positions(64, standard, -1, { index: 2, fret: 9 })[0], { index: 3, fret: 9 })
  assert.deepEqual(positions(64, standard, 4), [{ index: 4, fret: 5 }])
  assert.deepEqual(positions(64, standard, 0), [])
  assert.deepEqual(positions(38, tunings['Drop D']), [{ index: 0, fret: 0 }])
  assert.deepEqual(positions(87, standard), [])
  assert.equal(nameOf(64) + octave(64), 'E4')
  assert.equal(fretX(12), scale / 2)
})

test('a release between two notes does not add an accidental to the scale', () => {
  // Times approximate the pitch readout around four string changes.
  const trace: [number | null, number][] = [
    [108.9, 320],
    [129.4, 390],
    [146.2, 330],
    [163.6, 360],
    [160.8, 34],
    [158.4, 34],
    [null, 220],
    [195.5, 420],
    [219, 340],
    [217.1, 34],
    [212.4, 33],
    [211.1, 33],
    [262.1, 330],
    [293.4, 320],
    [289.4, 34],
    [280, 33],
    [278.3, 33],
    [329.5, 350],
    [336.9, 34],
    [349, 34],
    [390.6, 420],
    [438.6, 310],
    [null, 170],
    [521.9, 500],
  ]
  for (const fps of [30, 60, 120, 144]) {
    const tracker = new Tracker()
    let now = 0,
      end = 0
    const notes: number[] = []
    for (const [frequency, duration] of trace) {
      end += duration
      for (; now < end; now += 1000 / fps) {
        const last = tracker.current
        tracker.update(frequency, now)
        if (tracker.current && last !== tracker.current) notes.push(tracker.current)
      }
    }
    assert.deepEqual(notes, [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72], 'fps ' + fps)
  }
})

test('sustained semitone changes still register in either direction', () => {
  const tracker = new Tracker()
  let time = 0
  for (const n of [57, 56, 57, 58, 59]) {
    for (let i = 0; i < 7; i++) tracker.update(hz(n), (time += 16))
    assert.equal(tracker.current, n)
  }
})
