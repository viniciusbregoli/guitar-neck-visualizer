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
