import { defaultEffects, pedals, type EffectsSettings, type Pedal } from './effects.ts'

type Control = [label: string, min: number, max: number, unit: string, step?: number]
type Parameters = {
  [P in Pedal]: Record<Exclude<keyof EffectsSettings[P], 'on'>, Control>
}

const drive: Parameters['overdrive'] = {
  drive: ['Drive', 0, 100, '%'],
  tone: ['Tone', 0, 100, '%'],
  level: ['Level', -30, 0, 'dB'],
}
const parameters: Parameters = {
  preamp: {
    gain: ['Gain', -12, 36, 'dB'],
    lowCut: ['Low cut', 30, 240, 'Hz', 5],
    warmth: ['Warmth', 0, 100, '%'],
  },
  overdrive: drive,
  distortion: drive,
  equalizer: {
    bass: ['Bass', -12, 12, 'dB'],
    mid: ['Mid', -12, 12, 'dB'],
    treble: ['Treble', -12, 12, 'dB'],
  },
  delay: {
    time: ['Time', 40, 900, 'ms', 5],
    feedback: ['Feedback', 0, 80, '%'],
    mix: ['Mix', 0, 80, '%'],
  },
  reverb: {
    decay: ['Decay', 0.3, 5, 's', 0.1],
    tone: ['Tone', 0, 100, '%'],
    mix: ['Mix', 0, 80, '%'],
  },
}

const presets: Record<string, { [P in Pedal]?: Partial<EffectsSettings[P]> }> = {
  'Warm room': {
    preamp: { gain: 24, warmth: 95 },
    equalizer: { bass: 2, treble: -2 },
    reverb: { decay: 1.2, mix: 17 },
  },
  'Blues crunch': {
    preamp: { gain: 9 },
    overdrive: { drive: 55, level: -15 },
    equalizer: { mid: 3 },
    reverb: { mix: 14 },
  },
  'Heavy riff': {
    preamp: { gain: 12 },
    distortion: { drive: 71, tone: 38, level: -25 },
    equalizer: { bass: 3, mid: -3, treble: 2 },
  },
  'Lead echo': {
    overdrive: { drive: 72, tone: 65, level: -10 },
    delay: { time: 375 },
    reverb: { decay: 2.2 },
  },
  'Wide space': {
    preamp: { gain: 28, warmth: 100 },
    delay: { time: 470, feedback: 52, mix: 37 },
    reverb: { decay: 4.2, mix: 42 },
  },
}

const storageKey = 'fretline.effects.v1'
const title = (name: string) => name[0].toUpperCase() + name.slice(1)
const controls = (name: Pedal) => Object.entries(parameters[name]) as [string, Control][]
const values = (settings: EffectsSettings, name: Pedal) => settings[name] as Record<string, number | boolean>

function presetSettings(key: string) {
  const settings = defaultEffects()
  for (const name of pedals) {
    const params = presets[key][name]
    if (params) Object.assign(settings[name], params, { on: true })
  }
  return settings
}

export function loadEffects() {
  const settings = defaultEffects()
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    settings.bypass = stored.bypass === true
    for (const name of pedals) {
      settings[name].on = stored[name]?.on === true
      for (const [param, [, min, max]] of controls(name)) {
        const value = stored[name]?.[param]
        if (Number.isFinite(value) && value >= min && value <= max) values(settings, name)[param] = value
      }
    }
  } catch {
    // Storage can be unavailable in a private browser session.
  }
  return settings
}

export function saveEffects(settings: EffectsSettings) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings))
  } catch {
    // Keep the current tone in memory.
  }
}

export function pedalboardPanel(live: boolean) {
  const cards = pedals
    .map((name, i) => {
      const knobs = controls(name)
        .map(
          ([param, [label, min, max, , step = 1]]) => `
      <label class="dial">
        <span class="dial-face">
          <span class="knob" aria-hidden="true"><span class="pointer"></span></span>
          <input type="range" aria-label="${title(name)} ${label}" id="fx-${name}-${param}" min="${min}" max="${max}" step="${step}">
        </span>
        <span>${label}</span><output></output>
      </label>`,
        )
        .join('')
      return `<section class="pedal" id="pedal-${name}">
      <button id="fx-${name}" aria-label="${title(name)}" title="Toggle ${name} (${i + 1})">
        <kbd>${i + 1}</kbd>${title(name)}<span class="switch"></span>
      </button>
      <div class="knobs">${knobs}</div>
    </section>`
    })
    .join('')
  return `<div id="pedalboard">
    <div class="fx-bar">
      <button class="surface" id="fx-play"></button>
      <select id="fx-preset" aria-label="Tone preset">
        <option value="" disabled>Presets</option>
        ${Object.keys(presets)
          .map((name) => `<option>${name}</option>`)
          .join('')}
      </select>
      <button class="surface" id="bypass" aria-label="Bypass all effects">Bypass <kbd>B</kbd></button>
    </div>
    <div class="pedals">${cards}</div>
    <div class="fx-bottom">
      <button id="fx-reset">Reset all</button>
      ${live ? '<label>Monitor volume<input id="fx-volume" type="range" min="0" max="100"><output id="fx-volume-value"></output></label>' : ''}
      <button class="primary" id="fx-done">Done</button>
    </div>
    <p>Drag or use arrows to turn a knob. Shift-drag for fine control. Double-click to reset. Press 1 to 6 to switch pedals.</p>
  </div>`
}

export function setupPedalboard(root: HTMLElement, settings: EffectsSettings, changed: () => void) {
  const preset = root.querySelector<HTMLSelectElement>('#fx-preset')!
  const bypass = root.querySelector<HTMLButtonElement>('#bypass')!
  const refresh: (() => void)[] = []
  const defaults = defaultEffects()
  for (const key of Object.keys(presets)) {
    const saved = presetSettings(key)
    if (pedals.every((name) => JSON.stringify(settings[name]) === JSON.stringify(saved[name]))) {
      preset.value = key
      break
    }
  }

  function update() {
    for (const render of refresh) render()
    changed()
  }

  function edit() {
    preset.value = ''
    update()
  }

  bypass.onclick = () => {
    settings.bypass = !settings.bypass
    update()
  }
  refresh.push(() => {
    bypass.setAttribute('aria-pressed', String(settings.bypass))
    root.classList.toggle('bypassed', settings.bypass)
  })

  for (const name of pedals) {
    const button = root.querySelector<HTMLButtonElement>('#fx-' + name)!
    button.onclick = () => {
      settings[name].on = !settings[name].on
      edit()
    }
    refresh.push(() => button.setAttribute('aria-pressed', String(settings[name].on)))
    for (const [param, [, min, max, unit, step = 1]] of controls(name)) {
      const input = root.querySelector<HTMLInputElement>('#fx-' + name + '-' + param)!
      const face = input.parentElement!
      const output = face.parentElement!.querySelector('output')!
      refresh.push(() => {
        const value = Number(values(settings, name)[param])
        const text = (unit === 'dB' && value > 0 ? '+' : '') + value + (unit === '%' ? '' : ' ') + unit
        input.value = String(value)
        input.setAttribute('aria-valuetext', text)
        output.textContent = text
        face.style.setProperty('--turn', (270 * (value - min)) / (max - min) + 'deg')
      })
      const set = (value: number) => {
        values(settings, name)[param] = value
        edit()
      }
      input.oninput = () => set(input.valueAsNumber)
      input.ondblclick = () => set(Number(values(defaults, name)[param]))
      input.onpointerdown = (event) => {
        if (event.button !== 0) return
        event.preventDefault()
        input.focus({ preventScroll: true })
        input.setPointerCapture(event.pointerId)
        let value = input.valueAsNumber
        let last = event.clientX - event.clientY
        input.onpointermove = (move) => {
          if (!input.hasPointerCapture(move.pointerId)) return
          const current = move.clientX - move.clientY
          const delta = ((current - last) * (max - min)) / (move.shiftKey ? 750 : 150)
          last = current
          value = Math.max(min, Math.min(max, value + delta))
          input.value = String(min + Math.round((value - min) / step) * step)
          if (input.valueAsNumber !== values(settings, name)[param]) set(input.valueAsNumber)
        }
        input.onlostpointercapture = () => (input.onpointermove = null)
      }
    }
  }
  root.querySelector<HTMLButtonElement>('#fx-reset')!.onclick = () => {
    Object.assign(settings, defaultEffects())
    edit()
  }
  preset.onchange = () => {
    Object.assign(settings, presetSettings(preset.value))
    update()
  }
  for (const render of refresh) render()
}
