import FFT from 'fft.js'
import { hz, Tracker, pitch } from './music.ts'

const size = 4096
const rate = 12000
const window = Float32Array.from({ length: 1320 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 1319))
const bins = Float32Array.from({ length: 156 }, (_, i) => (hz(32 + i / 2) * size) / rate)
const lowest = 36
const count = 51

// Match the half-semitone power bands and layer order in scripts/train-polyphony.py.
export class Polyphony {
  private fft = new FFT(size)
  private spectrum = this.fft.createComplexArray()
  private wave = new Float32Array(size)
  private bands = new Float32Array(bins.length)
  private layers = [new Float32Array(384), new Float32Array(256), new Float32Array(2 * count)]
  private weights: Float32Array
  private step: number
  private features = new Float32Array(2 * bins.length)
  private history: { time: number; bands: Float32Array }[] = []

  private rise = new Float32Array(count)

  constructor(sampleRate: number, weights: Float32Array) {
    let expected = 0,
      inputs = this.features.length
    for (const layer of this.layers) {
      expected += (inputs + 1) * layer.length
      inputs = layer.length
    }
    if (weights.length !== expected) throw new Error('Unexpected polyphony model size')
    this.step = sampleRate / rate
    this.weights = weights
  }

  private power(i: number) {
    return this.spectrum[2 * i] ** 2 + this.spectrum[2 * i + 1] ** 2
  }

  reset() {
    this.history.length = 0
  }

  detect(samples: Float32Array, time: number) {
    for (let i = 0; i < window.length; i++) {
      const pos = samples.length - 1 - (window.length - 1 - i) * this.step
      const j = Math.floor(pos)
      this.wave[i] = window[i] * (samples[j] + ((samples[j + 1] ?? samples[j]) - samples[j]) * (pos - j))
    }
    this.fft.realTransform(this.spectrum, this.wave)
    for (let i = 0; i < bins.length; i++) {
      const j = Math.floor(bins[i])
      const left = this.power(j)
      const p = left + (bins[i] - j) * (this.power(j + 1) - left)
      this.bands[i] = 10 * Math.log10(p + 1e-12)
    }
    // Compare overlapping notes with the spectrum just before a pick.
    while (this.history.length && time - this.history[0].time > 115) this.history.shift()
    const prev = this.history[0]
    const x = this.features
    x.set(this.bands)
    if (prev && time - prev.time >= 65) x.set(prev.bands, bins.length)
    else x.fill(-120, bins.length)
    let total = 0,
      gain = 0
    for (let i = 0; i < bins.length; i++) {
      const magnitude = 10 ** (x[i] / 20)
      total += magnitude
      gain += Math.max(0, magnitude - 10 ** (x[i + bins.length] / 20))
    }
    const flux = gain / total
    // Count growth across the first six harmonics, limiting the effect of a single loud overtone.
    for (let i = 0; i < count; i++) {
      let rise = 0
      for (const partial of [0, 12, 19, 24, 28, 31]) {
        const j = (lowest + i + partial - 32) * 2
        if (j < bins.length) rise += Math.min(10, Math.max(0, x[j] - x[j + bins.length]))
      }
      this.rise[i] = rise
    }
    this.history.push({ time, bands: this.bands.slice() })
    return { scores: this.predict(x), flux, rise: this.rise }
  }

  private predict(x: Float32Array) {
    const peak = Math.max(...this.bands)
    for (let i = 0; i < x.length; i++) x[i] = Math.max(0, 1 + (x[i] - peak) / 45)
    let offset = 0
    for (const layer of this.layers) {
      const bias = offset + x.length * layer.length
      for (let i = 0; i < layer.length; i++) {
        let sum = this.weights[bias + i]
        for (let j = 0; j < x.length; j++) sum += x[j] * this.weights[offset++]
        layer[i] = layer === this.layers[2] ? 1 / (1 + Math.exp(-sum)) : Math.max(sum, 0)
      }
      offset += layer.length
      x = layer
    }
    return x
  }
}

type Frame = ReturnType<Polyphony['detect']>

export class PluckTracker {
  private mono = new Tracker()
  private candidates = new Map<number, { since: number; peak: number }>()
  private lastHeard = new Map<number, number>()
  private picked = new Map<number, number>()
  private start?: number
  private lastSignal = -Infinity

  private previousFlux = 0
  private riseStart = -Infinity
  active: number[] = []

  update(frame: Frame | undefined, frequency: number | null, time: number, low: number, high: number) {
    const events: number[] = []
    this.mono.update(frequency, time)
    if (!frame) {
      this.candidates.clear()
      this.previousFlux = 0
      if (time - this.lastSignal > 120) {
        this.active = []
        this.start = undefined
        this.picked.clear()
        this.lastHeard.clear()
      }
      return events
    }
    this.lastSignal = time
    this.start ??= time
    const { scores, flux, rise } = frame
    const incoming = frequency ? Math.round(pitch(frequency)) : undefined
    const solo = this.mono.current === incoming ? incoming : undefined
    const isolated = incoming !== undefined && (flux > 0.62 || scores[incoming - lowest] > 0.55)
    if (flux > 0.17 && this.previousFlux <= 0.17) this.riseStart = time
    this.previousFlux = flux
    const elapsed = time - this.start
    const strongest = Math.max(...scores.subarray(count))
    for (let midi = low; midi <= high; midi++) {
      const i = midi - lowest
      // The two output heads estimate presence and attack for the same pitch.
      const held = scores[i],
        attack = scores[i + count]
      const ringing = this.active.includes(midi)
      if (held > 0.2 || solo === midi) this.lastHeard.set(midi, time)
      const confidentSolo = solo === midi && (held > 0.45 || !this.active.length)
      const fresh =
        flux > 0.12 && rise[i] > 16 && held > 0.48 && (attack > 0.38 || (rise[i] > 26 && held > 0.9))
      // At the start of a strum, the before-frame can already include the bass.
      const initial = elapsed <= 205 && held > 0.58 && (attack > 0.4 || this.candidates.has(midi))
      const strong = held > 0.87 && rise[i] > 27 && flux > 0.15 && strongest < 0.7
      // A fresh strike can reinforce a pitch without interrupting its sustain.
      const repeat =
        ringing &&
        time - this.riseStart < 110 &&
        flux > 0.16 &&
        held > 0.55 &&
        ((rise[i] > 14 && attack > 0.29) ||
          (this.active.length === 1 && solo === midi && flux > 0.28 && rise[i] > 13 && attack > 0.08))

      const eligible = ringing ? repeat : confidentSolo || (!isolated && (fresh || initial))
      if (!eligible || time - (this.picked.get(midi) ?? -Infinity) < 115) {
        this.candidates.delete(midi)
        continue
      }
      const candidate = this.candidates.get(midi) ?? { since: time, peak: 0 }
      candidate.peak = Math.max(candidate.peak, attack)
      this.candidates.set(midi, candidate)
      if (elapsed < 55) continue
      // Give a solo pitch time to settle before accepting a cluster of notes.
      if (!confidentSolo) {
        if (
          elapsed < 80 ||
          time - candidate.since < (elapsed > 210 ? 27 : 16) ||
          (flux > 0.62 && time - this.riseStart < 42)
        )
          continue
        if (held < 0.65 && !ringing) continue
        const supported = (strong && elapsed > 200) || (initial && held > 0.9 && candidate.peak > 0.55)
        if (candidate.peak < 0.72 && !supported) continue
      }
      this.candidates.delete(midi)
      events.push(midi)
      this.picked.set(midi, time)
      this.lastHeard.set(midi, time)
    }
    this.active = this.active.filter((midi) => {
      if (events.includes(midi)) return false
      // A new solo note can replace the previous one before spectral decay.
      if (events.length === 1 && solo === events[0] && (flux > 0.62 || scores[midi - lowest] < 0.35))
        return false
      return time - (this.lastHeard.get(midi) ?? 0) < 170
    })
    this.active.push(...events)
    this.active = this.active.slice(-6)
    return events
  }
}
