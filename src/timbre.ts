import FFT from 'fft.js'
import type { Position } from './music.ts'

export type Example = Position & { harmonics: number[]; stretch: number | null }
export type Timbre = Pick<Example, 'harmonics' | 'stretch'>

const partials = 14
export const analysisSeconds = 0.13

// A stiff string's upper partials run sharp. Fit their fractional offsets
// against harmonic number squared, allowing for an out-of-tune fundamental.
function estimateStretch(peaks: { order: number; offset: number; db: number }[], loudest: number) {
  const slopes: number[] = []
  const usable = peaks.filter((p) => p.db > loudest - 39)
  for (const a of usable) {
    for (const b of usable) {
      if (b.order - a.order < 3) continue
      slopes.push((2 * (b.offset - a.offset)) / (b.order ** 2 - a.order ** 2))
    }
  }
  if (slopes.length < 4) return null
  slopes.sort((a, b) => a - b)
  const median = slopes[Math.floor(slopes.length / 2)]
  if (median < 0.000002 || median > 0.003) return null
  return Math.log2(median)
}

export class Spectrum {
  readonly length: number
  private fft: FFT
  private window: Float32Array
  private frame: Float32Array
  private bins: number[]
  private resolution: number

  constructor(rate: number) {
    this.length = Math.round(rate * analysisSeconds)
    const size = 2 ** Math.ceil(Math.log2(this.length * 2))
    this.resolution = rate / size
    this.fft = new FFT(size)
    this.bins = this.fft.createComplexArray()
    this.frame = new Float32Array(size)
    this.window = Float32Array.from(
      { length: this.length },
      (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (this.length - 1)),
    )
  }

  private db(bin: number) {
    const i = 2 * bin
    return 10 * Math.log10(this.bins[i] ** 2 + this.bins[i + 1] ** 2 + 1e-16)
  }

  extract(data: Float32Array, frequency: number): Timbre | null {
    if (data.length < this.length || frequency < 60 || frequency > 1300) return null
    const start = data.length - this.length
    for (let i = 0; i < this.length; i++) this.frame[i] = data[start + i] * this.window[i]
    this.fft.realTransform(this.bins, this.frame)
    const peaks = []
    for (let order = 1; order <= partials; order++) {
      const expected = order * frequency
      if (expected > Math.min(12000, this.fft.size * this.resolution * 0.46)) break
      // Never search far enough to select a neighboring harmonic.
      const radius = Math.min(0.38 * frequency, Math.max(12, expected * 0.025))
      let best = Math.round(expected / this.resolution)
      const last = (expected + radius) / this.resolution
      for (let k = Math.ceil((expected - radius) / this.resolution); k <= last; k++) {
        if (this.db(k) > this.db(best)) best = k
      }
      const left = this.db(best - 1),
        mid = this.db(best),
        right = this.db(best + 1)
      const delta = mid > left && mid > right ? (0.5 * (left - right)) / (left - 2 * mid + right) : 0
      const offset = ((best + delta) * this.resolution) / expected - 1
      peaks.push({ order, offset, db: mid })
    }
    const loudest = Math.max(...peaks.map((p) => p.db))
    if (loudest < -100 || peaks.filter((p) => p.db > loudest - 49).length < 2) return null
    return {
      harmonics: peaks.map((p) => Math.round(Math.max(-50, p.db - loudest) * 10) / 10),
      stretch: estimateStretch(peaks, loudest),
    }
  }
}

export const trainingFrets = [0, 5, 10, 15, 20]
export const prompts = Array.from({ length: 6 }, (_, index) =>
  trainingFrets.map((fret) => ({ index, fret })),
).flat()

// A nearest-neighbor classifier, constrained to the fingerings of this note.
// A small separation between the two best matches is not a probability.
function distance(sample: Timbre, ref: Example, fret: number) {
  const n = Math.min(sample.harmonics.length, ref.harmonics.length)
  let sum = 0,
    bias = 0
  for (let i = 0; i < n; i++) {
    const delta = sample.harmonics[i] - ref.harmonics[i]
    sum += delta * delta
    bias += delta
  }
  const shape = sum / n - (bias / n) ** 2
  const gap = fret - ref.fret
  // The inharmonicity coefficient scales with inverse speaking length squared.
  const stretch =
    sample.stretch !== null && ref.stretch !== null
      ? Math.min(3, Math.abs(sample.stretch - ref.stretch - gap / 6))
      : 1
  return Math.sqrt(shape + (6 * stretch) ** 2 + (1.6 * gap) ** 2)
}

export function classify(sample: Timbre, options: Position[], examples: Example[]) {
  const ranked = options
    .map((position) => {
      let score = Infinity
      for (const ref of examples) {
        if (ref.index !== position.index || Math.abs(ref.fret - position.fret) > 4) continue
        score = Math.min(score, distance(sample, ref, position.fret))
      }
      return { position, score }
    })
    .sort((a, b) => a.score - b.score)
  if (ranked.length < 2 || !ranked.every((r) => Number.isFinite(r.score))) return
  const [first, second] = ranked
  if (first.score > 13 || second.score - first.score < 1.3) return
  return first.position
}
