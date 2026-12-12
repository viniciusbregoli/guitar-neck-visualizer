import { tunings, type Position } from './music.ts'

export class GuitarSampler {
  private cache = new Map<number, Promise<AudioBuffer>>()
  private voice?: { source: AudioBufferSourceNode; gain: GainNode }
  private request = 0

  stop() {
    this.request++
    if (!this.voice) return
    const { source, gain } = this.voice
    const now = source.context.currentTime
    gain.gain.setTargetAtTime(0, now, 0.009)
    source.stop(now + 0.05)
    this.voice = undefined
  }

  async play(context: AudioContext, position: Position, tuning: number[], destination: AudioNode) {
    this.stop()
    const id = this.request
    const { index, fret } = position
    let loading = this.cache.get(index)
    if (!loading) {
      loading = fetch('/guitar/string-' + (6 - index) + '.mp3')
        .then((response) => {
          if (!response.ok) throw new Error('Guitar recording unavailable')
          return response.arrayBuffer()
        })
        .then((bytes) => context.decodeAudioData(bytes))
        .catch((error) => {
          this.cache.delete(index)
          throw error
        })
      this.cache.set(index, loading)
    }
    const recording = await loading
    if (id !== this.request) return
    const source = context.createBufferSource()
    source.buffer = recording
    source.playbackRate.value = 2 ** ((tuning[index] - tunings['E Standard'][index]) / 12)
    const gain = context.createGain()
    gain.gain.value = 0.6
    source.connect(gain).connect(destination)
    this.voice = { source, gain }
    source.onended = () => {
      if (this.voice?.source === source) this.voice = undefined
    }
    source.start(0, fret * 1.5, 1.5)
  }
}
