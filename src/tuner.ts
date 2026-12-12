import { hz, nameOf, octave, pitch } from './music.ts'

const tolerance = 5
const holdMs = 350

export class Tuner {
  readonly tuned = new Set<number>()
  private locked = -1
  private index = -1
  private recent: number[] = []
  private steadySince?: number
  private last = -Infinity
  private tuning: number[]

  constructor(tuning: number[]) {
    this.tuning = tuning
  }

  select(index: number) {
    this.locked = index
    this.reset()
  }

  private reset() {
    this.index = -1
    this.recent = []
    this.steadySince = undefined
  }

  update(frequency: number | null, now: number) {
    if (now - this.last > 100) this.reset()
    if (!frequency) return
    this.last = now
    const midi = pitch(frequency)
    let index = this.locked
    if (index < 0) {
      index = 0
      for (let i = 1; i < this.tuning.length; i++) {
        if (Math.abs(midi - this.tuning[i]) < Math.abs(midi - this.tuning[index])) index = i
      }
    }
    // A fretted note or a different string should not give a large tuning instruction.
    if (Math.abs(midi - this.tuning[index]) > 2.5) {
      this.reset()
      return
    }
    if (index !== this.index) this.reset()
    this.index = index
    this.recent.push(frequency)
    if (this.recent.length > 5) this.recent.shift()
    if (this.recent.length < 3) return
    const measured = this.recent.toSorted((a, b) => a - b)[Math.floor(this.recent.length / 2)]
    const target = hz(this.tuning[index])
    const cents = 1200 * Math.log2(measured / target)
    const centered = Math.abs(cents) <= tolerance
    if (centered) {
      this.steadySince ??= now
      if (now - this.steadySince >= holdMs) this.tuned.add(index)
    } else {
      this.steadySince = undefined
      this.tuned.delete(index)
    }
    return { index, measured, target, cents, centered }
  }
}

function note(midi: number) {
  return nameOf(midi) + octave(midi)
}

export function tunerPanel(tuning: number[], tuningName: string) {
  return `
    <div class="row tuner-heading"><strong>${tuningName}</strong><span>A4 = 440 Hz</span></div>
    <div class="tuner-strings">${tuning
      .map(
        (midi, i) =>
          `<button data-string="${i}" aria-pressed="false" aria-label="String ${6 - i}, ${note(midi)}"><small>${6 - i}</small>${note(midi)}</button>`,
      )
      .join('')}</div>
    <div id="tuner-display">
      <div id="tuner-note"></div>
      <div id="tuner-direction" role="status"></div>
      <div class="tuner-scale"><i id="tuner-needle" hidden></i></div>
      <div class="row tuning-units"><span>-50</span><span>0 cents</span><span>+50</span></div>
      <div id="tuner-frequency"></div>
    </div>
    <div class="row"><button class="surface" id="auto-string" aria-pressed="true">Auto</button><span id="tuner-progress"></span></div>
    <p>Pluck one open string at a time. Select a string with 1 to 6 or press 0 for Auto. Hold within 5 cents to mark it in tune.</p>
    <div class="row tuner-actions"><button id="tuner-done">Done</button><button class="primary" id="start-training">Start training</button></div>`
}

export function createTuner(content: HTMLElement, tuning: number[]) {
  const tuner = new Tuner(tuning)
  const buttons = Array.from(content.querySelectorAll<HTMLButtonElement>('[data-string]'))
  const auto = content.querySelector<HTMLButtonElement>('#auto-string')!
  const display = content.querySelector<HTMLElement>('#tuner-display')!
  const label = content.querySelector<HTMLElement>('#tuner-note')!
  const direction = content.querySelector<HTMLElement>('#tuner-direction')!
  const details = content.querySelector<HTMLElement>('#tuner-frequency')!
  const needle = content.querySelector<HTMLElement>('#tuner-needle')!
  const progress = content.querySelector<HTMLElement>('#tuner-progress')!
  let selected = -1
  let lastReading = -Infinity

  function draw(index: number) {
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(selected === i))
      button.classList.toggle('detected', index === i)
      button.classList.toggle('tuned', tuner.tuned.has(i))
    })
    progress.textContent = tuner.tuned.size + ' of 6 in tune'
  }

  function waiting() {
    draw(selected)
    label.textContent = selected < 0 ? 'Auto' : note(tuning[selected])
    details.textContent =
      selected < 0 ? 'Listening for an open string' : 'Target ' + hz(tuning[selected]).toFixed(1) + ' Hz'
    direction.textContent = selected < 0 ? 'Pluck a string' : 'Pluck string ' + (6 - selected)
    display.classList.remove('centered')
    needle.hidden = true
  }

  function select(index: number) {
    selected = index
    tuner.select(index)
    auto.setAttribute('aria-pressed', String(index < 0))
    waiting()
  }
  buttons.forEach((button, i) => (button.onclick = () => select(i)))
  auto.onclick = () => select(-1)
  waiting()

  function update(frequency: number | null, now: number) {
    const reading = tuner.update(frequency, now)
    if (!reading) {
      if (!needle.hidden && now - lastReading > 220) waiting()
      return
    }
    lastReading = now
    const { index, cents, target, measured, centered } = reading
    draw(index)
    label.textContent = note(tuning[index])
    const offset = Math.round(Math.abs(cents))
    const status = centered ? 'In tune' : offset + ' cents ' + (cents < 0 ? 'flat' : 'sharp')
    if (direction.textContent !== status) direction.textContent = status
    details.textContent = measured.toFixed(1) + ' Hz / target ' + target.toFixed(1) + ' Hz'
    needle.hidden = false
    needle.style.left = Math.max(0, Math.min(100, 50 + cents)) + '%'
    display.classList.toggle('centered', centered)
  }
  return { select, update }
}
