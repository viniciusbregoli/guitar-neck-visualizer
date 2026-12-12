import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chordName } from '../src/chords.ts'
import { Detector } from '../src/music.ts'
import { PluckTracker, Polyphony } from '../src/polyphony.ts'

// The private take stays outside Git. Only the isolated notes before 17 s were used for training.
const path = process.env.FRETLINE_TAKE
if (!path) throw new Error('Set FRETLINE_TAKE to the original guitar recording')
const rate = 48000
const bytes = execFileSync(
  'ffmpeg',
  ['-v', 'error', '-i', path, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'],
  { maxBuffer: 16_000_000 },
)
const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
const weights = new Float32Array(readFileSync(new URL('../src/polyphony.bin', import.meta.url)).buffer)
const pattern = [45, 52, 57, 60, 64, 60, 57, 52]
const attacks = [
  [19.76, 20.185, 20.62, 21.035, 21.465, 21.9, 22.39, 23.04],
  [28.62, 28.99, 29.33, 29.635, 29.965, 30.275, 30.64, 30.985],
  [31.74, 32.06, 32.375, 32.685, 32.99, 33.295, 33.62, 33.96],
]

test('ranks the newly picked pitch above ringing notes at 100 ms', () => {
  const net = new Polyphony(rate, weights)
  let correct = 0
  for (const run of attacks) {
    for (const [i, seconds] of run.entries()) {
      const start = Math.round(seconds * rate)
      const end = start + rate / 10
      net.reset()
      net.detect(samples.subarray(start - 8192, start), 0)
      const { scores } = net.detect(samples.subarray(end - 8192, end), 100)
      const onset = scores.subarray(51)
      if (onset.indexOf(Math.max(...onset)) + 36 === pattern[i]) correct++
    }
  }
  assert.ok(correct >= 21, 'Correct first choices out of 24 = ' + correct)
})

test('tracks the picked runs, repeated C4 and four open chords in the take', () => {
  const net = new Polyphony(rate, weights)
  const detector = new Detector()
  const tracker = new PluckTracker()
  const events: number[] = []
  const chords = new Set<string>()
  for (let frame = 19 * 60; frame < 54 * 60; frame++) {
    const end = (frame * rate) / 60
    const time = (frame * 1000) / 60
    const data = samples.subarray(end - 8192, end)
    const f = detector.detect(data.subarray(-2048), rate, -68)
    const analysis = detector.level >= -68 ? net.detect(data, time) : undefined
    const picks = tracker.update(analysis, f, time, 40, 86)
    if (time < 45000) events.push(...picks)
    else {
      const chord = chordName(tracker.active)
      if (chord) chords.add(chord)
    }
  }
  assert.deepEqual(events, [...pattern, ...pattern, ...pattern, ...Array(8).fill(60)])
  assert.deepEqual([...chords], ['Am', 'C', 'G', 'Em'])
})
