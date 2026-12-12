import { positions, type Position } from './music.ts'

export class FingeringTracker {
  private recent: Position[] = []
  private alternate?: Position
  private last = -Infinity

  candidates(midi: number, tuning: number[], lock: number, time: number, firstFret = -1) {
    if (time - this.last > 1500) {
      this.recent = []
      this.alternate = undefined
    }
    this.last = time
    const options = positions(midi, tuning, lock, this.recent.at(-1))
    if (lock >= 0 || firstFret < 0) return options
    return options.filter((p) => p.fret >= firstFret && p.fret <= firstFret + 3)
  }

  choose(options: Position[], match?: Position) {
    const frets = this.recent.map((p) => p.fret)
    const low = Math.min(...frets),
      high = Math.max(...frets)
    const nearby = options.filter((p) => Math.max(high, p.fret) - Math.min(low, p.fret) <= 3)
    const established = frets.length >= 3 && high - low >= 2 && nearby.length === 1
    const local = established ? nearby[0] : options[0]
    let chosen = match ?? local

    // One bad classification should not move an established hand position.
    // Two consecutive matches in another region are evidence of a shift.
    if (established && match && match.index !== local.index) {
      if (this.alternate && Math.abs(match.fret - this.alternate.fret) <= 3) {
        this.recent = [this.alternate]
        this.alternate = undefined
      } else {
        this.alternate = match
        chosen = local
      }
    } else {
      this.alternate = undefined
    }
    if (chosen) {
      this.recent.push(chosen)
      if (this.recent.length > 5) this.recent.shift()
    }
    return chosen
  }
}
