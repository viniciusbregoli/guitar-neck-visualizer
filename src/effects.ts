export const pedals = ['preamp', 'overdrive', 'distortion', 'equalizer', 'delay', 'reverb'] as const
export type Pedal = (typeof pedals)[number]

export function defaultEffects() {
  return {
    bypass: false,
    preamp: { on: false, gain: 12, lowCut: 65, warmth: 25 },
    overdrive: { on: false, drive: 68, tone: 55, level: -12 },
    distortion: { on: false, drive: 70, tone: 45, level: -15 },
    equalizer: { on: false, bass: 0, mid: 0, treble: 0 },
    delay: { on: false, time: 340, feedback: 32, mix: 24 },
    reverb: { on: false, decay: 1.8, tone: 55, mix: 22 },
  }
}

export type EffectsSettings = ReturnType<typeof defaultEffects>

export function isActive(settings: EffectsSettings) {
  return !settings.bypass && pedals.some((name) => settings[name].on)
}

const db = (value: number) => 10 ** (value / 20)

function curve(context: BaseAudioContext, shape: (x: number) => number) {
  const node = context.createWaveShaper()
  node.curve = Float32Array.from({ length: 8193 }, (_, i) => shape(i / 4096 - 1))
  return node
}

// Short, decorrelated reflections spread the echoes of the room across both ears.
function reflections(context: BaseAudioContext) {
  const node = context.createConvolver()
  const buffer = context.createBuffer(2, Math.round(context.sampleRate * 0.07), context.sampleRate)
  let seed = 37
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      data[i] = ((seed / 2 ** 31 - 1) * 3.5 * Math.exp((-2 * i) / data.length)) / Math.sqrt(data.length)
    }
  }
  node.normalize = false
  node.buffer = buffer
  return node
}

export class Effects {
  readonly input: GainNode
  readonly output: GainNode
  private controls: ((settings: EffectsSettings) => void)[] = []
  private loops: GainNode[] = []

  constructor(context: BaseAudioContext, initial: EffectsSettings) {
    this.input = context.createGain()
    this.output = context.createGain()
    let first = true
    const adjust = (param: AudioParam, value: number) => {
      if (first) param.value = value
      else param.setTargetAtTime(value, context.currentTime, 0.008)
    }
    const filter = (type: BiquadFilterType, hz: number) => {
      const node = context.createBiquadFilter()
      node.type = type
      node.frequency.value = hz
      node.Q.value = type === 'peaking' ? 0.8 : -3
      return node
    }
    let source: AudioNode = this.input
    const stage = (name: Pedal, effect: AudioNode, mix: (s: EffectsSettings) => number = () => 1) => {
      const dry = context.createGain()
      const wet = context.createGain()
      const sum = context.createGain()
      source.connect(dry).connect(sum)
      effect.connect(wet).connect(sum)
      source = sum
      this.controls.push((s) => {
        const amount = s[name].on && !s.bypass ? mix(s) : 0
        adjust(dry.gain, 1 - amount)
        adjust(wet.gain, amount)
      })
    }

    const cut = filter('highpass', 65)
    const boost = context.createGain()
    const tube = curve(context, (x) => Math.tanh(3 * x) / 3)
    const direct = context.createGain()
    const warm = context.createGain()
    const pre = context.createGain()
    source.connect(cut).connect(boost).connect(direct).connect(pre)
    boost.connect(tube).connect(warm).connect(pre)
    this.controls.push(({ preamp }) => {
      adjust(cut.frequency, preamp.lowCut)
      adjust(boost.gain, db(preamp.gain))
      adjust(direct.gain, 1 - preamp.warmth / 100)
      adjust(warm.gain, preamp.warmth / 100)
    })
    stage('preamp', pre)

    for (const name of ['overdrive', 'distortion'] as const) {
      const hard = name === 'distortion'
      const drive = context.createGain()
      const clip = curve(context, hard ? (x) => Math.max(-1, Math.min(1, x * 2)) : (x) => Math.tanh(x * 2))
      clip.oversample = '2x'
      const tone = filter('lowpass', 4000)
      const level = context.createGain()
      source
        .connect(filter('highpass', hard ? 80 : 150))
        .connect(drive)
        .connect(clip)
        .connect(tone)
        .connect(level)
      this.controls.push((s) => {
        const pedal = s[name]
        adjust(drive.gain, db(pedal.drive * (hard ? 0.6 : 0.45)))
        adjust(tone.frequency, 900 * 10 ** (pedal.tone / 100))
        adjust(level.gain, db(pedal.level))
      })
      stage(name, level)
    }

    const bass = filter('lowshelf', 150)
    const mid = filter('peaking', 800)
    const treble = filter('highshelf', 3200)
    source.connect(bass).connect(mid).connect(treble)
    this.controls.push(({ equalizer }) => {
      adjust(bass.gain, equalizer.bass)
      adjust(mid.gain, equalizer.mid)
      adjust(treble.gain, equalizer.treble)
    })
    stage('equalizer', treble)

    const echo = context.createDelay(1)
    const repeats = context.createGain()
    const darken = filter('lowpass', 4800)
    const send = context.createGain()
    source.connect(send).connect(echo).connect(darken).connect(repeats).connect(echo)
    this.loops.push(repeats)
    this.controls.push(({ delay, bypass }) => {
      const enabled = delay.on && !bypass
      adjust(send.gain, enabled ? 1 : 0)
      adjust(echo.delayTime, delay.time / 1000)
      adjust(repeats.gain, enabled ? delay.feedback / 100 : 0)
    })
    stage('delay', darken, (s) => s.delay.mix / 100)

    const room = reflections(context)
    const roomSend = context.createGain()
    const damp = filter('lowpass', 4000)
    source.connect(roomSend).connect(room)
    const times = [0.0297, 0.0331, 0.0371, 0.0411, 0.0437, 0.0479]
    for (const seconds of times) {
      const line = context.createDelay(0.05)
      line.delayTime.value = seconds
      const feedback = context.createGain()
      const returnGain = context.createGain()
      returnGain.gain.value = 0.22
      room.connect(line).connect(feedback).connect(line)
      line.connect(returnGain).connect(damp)
      this.loops.push(feedback)
      // At the selected decay time each echo train has fallen by 60 dB.
      this.controls.push(({ reverb, bypass }) => {
        adjust(feedback.gain, reverb.on && !bypass ? db((-60 * seconds) / reverb.decay) : 0)
      })
    }
    this.controls.push(({ reverb, bypass }) => {
      adjust(roomSend.gain, reverb.on && !bypass ? 1 : 0)
      adjust(damp.frequency, 900 * 10 ** (reverb.tone / 100))
    })
    stage('reverb', damp, (s) => s.reverb.mix / 100)

    // Leave ordinary levels untouched and round off peaks when stacking gain stages.
    const ceiling = curve(context, (x) => {
      const excess = Math.abs(x) - 0.75
      return excess <= 0 ? x : Math.sign(x) * (0.75 + 0.22 * Math.tanh(excess / 0.22))
    })
    const processed = context.createGain()
    const bypass = context.createGain()
    source.connect(ceiling).connect(processed).connect(this.output)
    this.input.connect(bypass).connect(this.output)
    this.controls.push((s) => {
      adjust(processed.gain, isActive(s) ? 1 : 0)
      adjust(bypass.gain, isActive(s) ? 0 : 1)
    })
    this.update(initial)
    first = false
  }

  update(settings: EffectsSettings) {
    for (const apply of this.controls) apply(settings)
  }

  disconnect() {
    this.input.disconnect()
    for (const loop of this.loops) loop.disconnect()
    this.output.disconnect()
  }
}
