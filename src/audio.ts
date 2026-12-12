import { Detector } from './music.ts'
import { Effects, type EffectsSettings } from './effects.ts'
import { Spectrum } from './timbre.ts'

export const defaultGate = -68

export class AudioInput {
  readonly effects: Effects
  private source: MediaStreamAudioSourceNode
  private channels: { analyser: AnalyserNode; data: Float32Array<ArrayBuffer>; send: GainNode }[]
  private output: GainNode
  private detector = new Detector()
  private spectrum: Spectrum
  private selected?: Float32Array
  private pitchWindow: number
  private raf = 0
  channel = -1
  gate = defaultGate

  constructor(
    context: AudioContext,
    readonly stream: MediaStream,
    settings: EffectsSettings,
  ) {
    this.source = context.createMediaStreamSource(stream)
    this.output = context.createGain()
    this.output.gain.value = 0
    this.output.connect(context.destination)
    this.effects = new Effects(context, settings)
    this.effects.input.gain.value = 0
    this.effects.output.connect(this.output)
    this.spectrum = new Spectrum(context.sampleRate)
    this.pitchWindow = Math.min(32768, 2 ** Math.ceil(Math.log2(context.sampleRate * 0.041)))
    const count = Math.min(32, stream.getAudioTracks()[0].getSettings().channelCount || 1)
    const split = context.createChannelSplitter(count)
    this.source.connect(split)
    this.channels = Array.from({ length: count }, (_, i) => {
      const analyser = context.createAnalyser()
      analyser.fftSize = Math.min(32768, 2 ** Math.ceil(Math.log2(this.spectrum.length)))
      split.connect(analyser, i)
      const send = context.createGain()
      send.gain.value = 0
      analyser.connect(send).connect(this.effects.input)
      return { analyser, data: new Float32Array(analyser.fftSize), send }
    })
  }

  get samples() {
    return this.selected
  }

  get count() {
    return this.channels.length
  }

  monitor(volume: number) {
    const now = this.output.context.currentTime
    // Muted playing must not feed the echo buffer. Mute the return as well
    // so existing tails cannot keep sounding when monitoring is turned off.
    this.effects.input.gain.setTargetAtTime(volume ? 1 : 0, now, 0.005)
    this.output.gain.setTargetAtTime(volume, now, 0.005)
  }

  timbre(frequency: number) {
    return this.selected ? this.spectrum.extract(this.selected, frequency) : null
  }

  listen(onFrame: (frequency: number | null, level: number, time: number) => void) {
    const read = (time: number) => {
      this.raf = requestAnimationFrame(read)
      let loudest = -1
      let selected = this.channels[0]
      for (const [i, channel] of this.channels.entries()) {
        if (this.channel >= 0 && i !== this.channel) continue
        channel.analyser.getFloatTimeDomainData(channel.data)
        let energy = 0
        for (let j = channel.data.length - this.pitchWindow; j < channel.data.length; j++) {
          energy += channel.data[j] ** 2
        }
        if (energy > loudest) {
          loudest = energy
          selected = channel
        }
      }
      // The analyser stays upstream of the pedals, even when monitoring is muted.
      if (this.selected !== selected.data) {
        const now = this.output.context.currentTime
        for (const channel of this.channels) {
          channel.send.gain.setTargetAtTime(channel === selected ? 1 : 0, now, 0.003)
        }
        this.selected = selected.data
      }
      const frequency = this.detector.detect(
        selected.data.subarray(-this.pitchWindow),
        this.source.context.sampleRate,
        this.gate,
      )
      onFrame(frequency, this.detector.level, time)
    }
    this.raf = requestAnimationFrame(read)
  }

  stop() {
    cancelAnimationFrame(this.raf)
    this.effects.disconnect()
    this.output.disconnect()
    this.source.disconnect()
    this.stream.getTracks().forEach((track) => track.stop())
  }
}
