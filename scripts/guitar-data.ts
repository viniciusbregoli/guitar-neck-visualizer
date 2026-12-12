// Run with Node 24 and ffmpeg. See README for the Guitar-TECHS sources.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Detector, frets, hz, pitch, tunings } from '../src/music.ts'
import { Spectrum, type Example } from '../src/timbre.ts'

const rate = 48000
const detector = new Detector()
const spectrum = new Spectrum(rate)
const standard = tunings['E Standard']

function read(path: string) {
  const raw = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-i',
      path,
      '-ac',
      '1',
      '-ar',
      String(rate),
      '-af',
      'highpass=f=45',
      '-f',
      'f32le',
      '-',
    ],
    { maxBuffer: 150_000_000 },
  )
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
}

function onset(data: Float32Array, slot: number) {
  const start = Math.max(0, slot * 4 * rate - rate / 5)
  const rms = []
  for (let i = start; i < slot * 4 * rate + rate * 0.35; i += 240) {
    let total = 0
    for (let j = i; j < i + 240; j++) total += data[j] ** 2
    rms.push(Math.sqrt(total / 240))
  }
  const peak = Math.max(...rms)
  let i = rms.findIndex((v, k) => v > peak * 0.55 && rms[k + 1] > peak * 0.35)
  while (i > 0 && rms[i - 1] > peak * 0.18) i--
  if (i < 0) throw new Error('Missing attack in slot ' + slot)
  return start + i * 240
}

function notes(path: string) {
  const data = read(path)
  return standard.flatMap((open, index) =>
    Array.from({ length: frets + 1 }, (_, fret) => {
      const slot = index * (frets + 1) + fret
      const start = onset(data, slot)
      const midi = open + fret
      const readings: number[] = []
      for (let t = 0.07; t < 0.32; t += 0.025) {
        const end = start + Math.round(t * rate)
        const f = detector.detect(data.subarray(end - 2048, end), rate, -80)
        if (f && Math.abs(pitch(f) - midi) < 0.65) readings.push(f)
      }
      if (readings.length < 4)
        console.warn(path, 'Review string', 6 - index, 'fret', fret, 'valid frames', readings.length)
      const measured = readings.sort((a, b) => a - b)[Math.floor(readings.length / 2)] ?? hz(midi)
      return { index, fret, measured, data, start }
    }),
  )
}

function samples(path: string) {
  const folder = 'public/guitar'
  mkdirSync(folder, { recursive: true })
  const length = Math.round(1.5 * rate)
  const bank = new Float32Array((frets + 1) * length)
  for (const { index, fret, measured, data, start } of notes(path)) {
    const ratio = hz(standard[index] + fret) / measured
    const clip = bank.subarray(fret * length, (fret + 1) * length)
    let peak = 0,
      energy = 0
    for (let i = 0; i < length; i++) {
      const pos = Math.max(0, start - 480) + i * ratio
      const k = Math.floor(pos)
      const v = data[k] + (pos - k) * (data[k + 1] - data[k])
      peak = Math.max(peak, Math.abs(v))
      if (i < rate / 4) energy += v * v
      clip[i] = v * Math.min(1, i / 96, Math.max(0, (length - i - 1200) / 12000))
    }
    const gain = Math.min(0.88 / peak, 0.115 / Math.sqrt(energy / (rate / 4)))
    for (let i = 0; i < length; i++) clip[i] *= gain
    if (fret === frets)
      execFileSync(
        'ffmpeg',
        [
          '-loglevel',
          'error',
          '-y',
          '-f',
          'f32le',
          '-ar',
          String(rate),
          '-ac',
          '1',
          '-i',
          '-',
          '-b:a',
          '112k',
          folder + '/string-' + (6 - index) + '.mp3',
        ],
        { input: Buffer.from(bank.buffer) },
      )
  }
}

function train(path: string) {
  const examples: Example[] = []
  for (const { index, fret, measured, data, start } of notes(path)) {
    const timbre = spectrum.extract(data.subarray(start, start + spectrum.length), measured)
    if (timbre) examples.push({ index, fret, ...timbre })
  }
  return examples
}

function personal(path: string, labels: string) {
  const data = read(path)
  const examples: Example[] = []
  for (const row of readFileSync(labels, 'utf8').trim().split(/\r?\n/).slice(1)) {
    const [seconds, midi, string] = row.split(',').map(Number)
    const start = Math.round(seconds * rate)
    const readings: number[] = []
    for (let ms = 70; ms <= 200; ms += 10) {
      const end = start + (ms * rate) / 1000
      const f = detector.detect(data.subarray(end - 2048, end), rate, -80)
      if (f && Math.abs(pitch(f) - midi) < 0.5) readings.push(f)
    }
    if (readings.length < 8) throw new Error('Check pitch label at ' + seconds)
    // A known pitch alone is useful for polyphony but cannot label a string.
    if (string === 0) continue
    const index = 6 - string
    const fret = midi - standard[index]
    if (!Number.isInteger(fret) || fret < 0 || fret > frets) throw new Error('Invalid fingering at ' + seconds)
    const f = readings.sort((a, b) => a - b)[Math.floor(readings.length / 2)]
    const timbre = spectrum.extract(data.subarray(start, start + Math.round(0.145 * rate)), f)
    if (!timbre) throw new Error('Missing overtones at ' + seconds)
    examples.push({ index, fret, ...timbre })
  }
  return examples
}

const [mode, ...paths] = process.argv.slice(2)
if (mode === 'samples') samples(paths[0])
else if (mode === 'train' || mode === 'personal') {
  const examples = mode === 'personal' ? personal(paths[0], paths[1]) : paths.flatMap(train)
  writeFileSync(
    mode === 'personal' ? 'src/personal.json' : 'src/references.json',
    JSON.stringify(examples, (_k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)) + '\n',
  )
} else throw new Error('Expected samples, train or personal')
