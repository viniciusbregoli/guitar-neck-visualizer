import test from 'node:test'
import assert from 'node:assert/strict'
import { Detector, hz, tunings } from '../src/music.ts'
import { Tuner } from '../src/tuner.ts'

test('tracks each open string in every supported tuning and measures cents from the target', () => {
  const detector = new Detector()
  for (const tuning of Object.values(tunings)) {
    const tuner = new Tuner(tuning)
    let time = 0
    for (const [index, midi] of tuning.entries()) {
      for (const cents of [-18, 12, 0]) {
        const frequency = hz(midi + cents / 100)
        const data = Float32Array.from({ length: 2048 }, (_, i) => {
          const phase = (2 * Math.PI * frequency * i) / 48000
          return 0.2 * Math.sin(phase) + 0.1 * Math.sin(2 * phase)
        })
        const detected = detector.detect(data, 48000, -52)
        let reading
        for (let frame = 0; frame < 24; frame++) reading = tuner.update(detected, (time += 20))
        assert.ok(reading)
        assert.equal(reading.index, index)
        assert.equal(reading.target, hz(midi))
        assert.ok(Math.abs(reading.cents - cents) < 1)
        assert.equal(reading.centered, cents === 0)
      }
    }
    assert.equal(tuner.tuned.size, 6)
  }
})

test('requires a sustained reading and respects a manually selected string', () => {
  const tuner = new Tuner(tunings['E Standard'])
  tuner.select(1)
  for (let t = 0; t < 500; t += 20) assert.equal(tuner.update(hz(40), t), undefined)
  for (let t = 500; t < 800; t += 20) tuner.update(110, t)
  assert.equal(tuner.tuned.size, 0)
  assert.equal(tuner.update(null, 950), undefined)
  for (let t = 960; t < 1160; t += 20) tuner.update(110, t)
  assert.equal(tuner.tuned.size, 0)
  for (let t = 1160; t < 1460; t += 20) tuner.update(110, t)
  assert.ok(tuner.tuned.has(1))
  tuner.select(-1)
  for (let t = 1500; t < 2000; t += 20) tuner.update(hz(40), t)
  assert.ok(tuner.tuned.has(0))
})
