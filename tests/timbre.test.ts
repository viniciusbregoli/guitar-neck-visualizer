import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { positions, tunings } from '../src/music.ts'
import { Spectrum, classify, prompts, type Example } from '../src/timbre.ts'

const strings = tunings['E Standard']
const references: Example[] = JSON.parse(
  readFileSync(new URL('../src/references.json', import.meta.url), 'utf8'),
)

function waveform(rate: number, stretch: number, amplitudes: number[]) {
  return Float32Array.from({ length: Math.ceil(rate * 0.14) }, (_, i) => {
    return amplitudes.reduce((sum, a, j) => {
      const h = j + 1
      return sum + a * Math.sin(((2 * Math.PI * i) / rate) * 220 * h * Math.sqrt(1 + stretch * h * h))
    }, 0)
  })
}

test('classifies equal pitches by tone across gain and sample rates', () => {
  const options = positions(57, strings)
  const spectra = [
    [1, 0.5, 0.02, 0.12, 0.3, 0.08, 0.1, 0.13, 0.02],
    [0.3, 1, 0.2, 0.5, 0.02, 0.3, 0.02, 0.04, 0.1],
    [1, 0.02, 0.37, 0.04, 0.03, 0.6, 0.45, 0.01, 0.2],
    [0.15, 0.4, 1, 0.02, 0.05, 0.12, 0.14, 0.45, 0.03],
  ]
  const fft = new Spectrum(48000)
  const examples = options.map((p, i) => ({
    ...p,
    ...fft.extract(waveform(48000, 0.00013, spectra[i]), 220)!,
  }))
  for (const [i, p] of options.entries()) {
    const sample = new Spectrum(44100).extract(
      waveform(
        44100,
        0.00013,
        spectra[i].map((a) => a * 0.2),
      ),
      220,
    )!
    assert.ok(Math.abs(sample.stretch! - Math.log2(0.00013)) < 0.15)
    assert.deepEqual(classify(sample, options, examples), p)
  }
})

test('abstains on weak spectra, missing candidates, tied scores and locked strings', () => {
  const fft = new Spectrum(48000)
  assert.equal(fft.extract(waveform(48000, 0, [1]), 220), null)
  assert.equal(fft.extract(new Float32Array(8192), 220), null)
  const options = positions(57, strings)
  const sample = fft.extract(waveform(48000, 0, [1, 0.5, 0.25, 0.15]), 220)!
  const identical = options.map((p) => ({ ...p, ...sample }))
  assert.equal(classify(sample, options, identical), undefined)
  assert.equal(classify(sample, options, identical.slice(1)), undefined)
  assert.equal(classify(sample, positions(57, strings, 2), references), undefined)
})

test('distinguishes open and fretted E4 examples after a small change in tone', () => {
  const personal: Example[] = JSON.parse(readFileSync(new URL('../src/personal.json', import.meta.url), 'utf8'))
  const options = positions(64, strings)
  for (const position of [{ index: 5, fret: 0 }, { index: 4, fret: 5 }]) {
    const ref = personal.find((p) => p.index === position.index && p.fret === position.fret)
    assert.ok(ref)
    const sample = { stretch: ref.stretch, harmonics: ref.harmonics.map((db, i) => db - i * 0.2) }
    assert.deepEqual(classify(sample, options, [...personal, ...references]), position)
  }
})

test('both real guitars cover the neck and generalize beyond calibration frets', () => {
  assert.equal(references.length, 276)
  for (const player of [references.slice(0, 138), references.slice(138)]) {
    const isPrompt = (sample: Example) =>
      prompts.some((p) => p.fret === sample.fret && p.index === sample.index)
    const examples = player.filter(isPrompt)
    assert.equal(examples.length, 30)
    let correct = 0,
      baseline = 0,
      attempts = 0
    for (const sample of player.filter((p) => !isPrompt(p))) {
      const candidates = positions(strings[sample.index] + sample.fret, strings)
      if (candidates.length < 2) continue
      attempts++
      const prediction = classify(sample, candidates, examples) ?? candidates[0]
      if (prediction.index === sample.index) correct++
      if (candidates[0].index === sample.index) baseline++
    }
    assert.equal(attempts, 100)
    assert.ok(correct > baseline)
  }
})
