import { Detector } from './music.ts'

export class AudioInput {
  private source: MediaStreamAudioSourceNode
  private channels: { analyser: AnalyserNode, data: Float32Array<ArrayBuffer> }[]
  private detector = new Detector()
  private raf = 0
  channel = -1
  gate = -52

  constructor(context: AudioContext, readonly stream: MediaStream) {
    this.source = context.createMediaStreamSource(stream)
    const count = Math.min(32, stream.getAudioTracks()[0].getSettings().channelCount || 1)
    const split = context.createChannelSplitter(count)
    this.source.connect(split)
    this.channels = Array.from({length: count}, (_, i) => {
      const analyser = context.createAnalyser()
      analyser.fftSize = Math.min(32768, 2 ** Math.ceil(Math.log2(context.sampleRate * 0.041)))
      split.connect(analyser, i)
      return { analyser, data: new Float32Array(analyser.fftSize) }
    })
  }

  get count() { return this.channels.length }

  listen(onFrame: (frequency: number | null, level: number, time: number) => void) {
    const read = (time: number) => {
      this.raf = requestAnimationFrame(read)
      let loudest = -1
      let selected = this.channels[0]
      for (const [i, channel] of this.channels.entries()) {
        if (this.channel >= 0 && i !== this.channel) continue
        channel.analyser.getFloatTimeDomainData(channel.data)
        let energy = 0
        for (const sample of channel.data) energy += sample * sample
        if (energy > loudest) {
          loudest = energy
          selected = channel
        }
      }
      const frequency = this.detector.detect(selected.data, this.source.context.sampleRate, this.gate)
      onFrame(frequency, this.detector.level, time)
    }
    this.raf = requestAnimationFrame(read)
  }

  stop() {
    cancelAnimationFrame(this.raf)
    this.source.disconnect()
    this.stream.getTracks().forEach(track => track.stop())
  }
}

export function pluck(context: AudioContext, frequency: number) {
  const now = context.currentTime
  const gain = context.createGain()
  gain.gain.setValueAtTime(0, now)
  gain.gain.linearRampToValueAtTime(0.14, now + 0.005)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45)
  gain.connect(context.destination)
  const oscillator = context.createOscillator()
  const harmonics = new Float32Array([0, 1, 0.45, 0.26, 0.14, 0.03, 0.07, 0.04])
  oscillator.setPeriodicWave(context.createPeriodicWave(new Float32Array(harmonics.length), harmonics))
  oscillator.frequency.value = frequency
  oscillator.connect(gain)
  oscillator.start(now)
  oscillator.stop(now + 1.5)
}
