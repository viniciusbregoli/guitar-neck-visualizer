export const tunings = {
  'E Standard': [40, 45, 50, 55, 59, 64],
  'Drop D': [38, 45, 50, 55, 59, 64],
  'Half step down': [39, 44, 49, 54, 58, 63],
  'D Standard': [38, 43, 48, 53, 57, 62],
  'Drop C': [36, 43, 48, 53, 57, 62],
}
export const frets = 22
export const scale = 64.77
export const fretX = (n: number) => scale * (1 - 2 ** (-n / 12))
export const centerX = (fret: number) => fret ? (fretX(fret) + fretX(fret - 1)) / 2 : -0.55
export const spacing = (x: number) => 0.71 + 0.35 * x / scale
export const stringY = (index: number, x: number) => (2.5 - index) * spacing(x)
export const nameOf = (midi: number) => ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][midi % 12]
export const octave = (midi: number) => Math.floor(midi / 12) - 1
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
export const pitch = (frequency: number) => 69 + 12 * Math.log2(frequency / 440)

export type Position = { index: number, fret: number }
export function positions(midi: number, tuning: number[], lock = -1, previous?: Position) {
  const options = tuning.map((open, index) => ({ index, fret: midi - open }))
    .filter(p => (lock === -1 || lock === p.index) && p.fret >= 0 && p.fret <= frets)
  // Favor short hand movements, with a slight bias toward the nut.
  const cost = (p: Position) => previous
    ? Math.abs(p.fret - previous.fret) + 0.7 * Math.abs(p.index - previous.index) + 0.1 * p.fret
    : p.fret
  return options.sort((a, b) => cost(a) - cost(b))
}

// A fixed comparison window keeps long periods from winning just because
// fewer samples overlap. Decimation bounds the cost at high interface rates.
export class Detector {
  private samples = new Float32Array(4096)
  level = 0

  detect(input: Float32Array, sampleRate: number, gate: number) {
    const step = Math.max(1, Math.floor(sampleRate / 12000))
    const rate = sampleRate / step
    const count = Math.min(this.samples.length, Math.floor(input.length / step))
    let energy = 0
    for (let i = 0; i < count; i++) {
      let sum = 0
      for (let j = 0; j < step; j++) sum += input[i * step + j]
      const value = sum / step
      this.samples[i] = value
      energy += value * value
    }
    this.level = 10 * Math.log10(energy / count || 1e-12)
    if (this.level < gate) return null

    const max = Math.min(Math.ceil(rate / 60), Math.floor(count / 2))
    let total = 0, left = 0, mid = 0
    for (let lag = 1; lag <= max; lag++) {
      let d = 0
      for (let i = 0; i < count - max; i++) {
        const delta = this.samples[i] - this.samples[i + lag]
        d += delta * delta
      }
      const t = lag - 1
      // Use the first deep minimum and interpolate between adjacent samples.
      if (t >= Math.floor(rate / 1250) && mid*t < 0.14*total && mid < left && mid <= d) {
        return rate / (t + (left - d) / (2 * (left + d - 2 * mid)))
      }
      total += d
      left = mid
      mid = d
    }
    return null
  }
}

export class Tracker {
  private pending: number | undefined
  private since = 0
  private last = -Infinity
  current?: number

  update(frequency: number | null, now: number) {
    if (now - this.last > 145) this.current = undefined
    const midi = frequency ? Math.round(pitch(frequency)) : undefined
    if (midi !== this.pending) {
      this.pending = midi
      this.since = now
    }
    if (midi === undefined) return
    // Releasing a fretted note can briefly dip into the neighboring semitone.
    // Measure the dwell in milliseconds so faster displays don't admit more dips.
    const adjacent = this.current !== undefined && Math.abs(this.current - midi) === 1
    const dwell = adjacent ? 70 : this.current === undefined ? 18 : 30
    if (midi === this.current || now - this.since >= dwell) {
      this.last = now
      this.current = midi
    }
  }
}
