import modelUrl from './polyphony.bin?url'
import { PluckTracker, Polyphony } from './polyphony.ts'
import { chordName, voicing } from './chords.ts'
import { AudioInput, defaultGate } from './audio.ts'
import { Effects, isActive, pedals } from './effects.ts'
import { loadEffects, pedalboardPanel, saveEffects, setupPedalboard } from './pedalboard.ts'
import { GuitarSampler } from './sampler.ts'
import { createTuner, tunerPanel } from './tuner.ts'
import { classify, prompts, type Example } from './timbre.ts'
import personal from './personal.json'
import references from './references.json'
import { createView } from './view.ts'
import { Tracker, pitch, frets, hz, nameOf, octave, tunings, type Position } from './music.ts'
import { FingeringTracker } from './fingering.ts'
import { keyNotes, keyPositions, roots, type Mode } from './key.ts'

const get = (id: string) => document.getElementById(id)!
const icons = import.meta.glob<string>(
  [
    '/node_modules/@tabler/icons/icons/outline/{waveform,keyboard,settings,cube,layout-columns,adjustments,adjustments-horizontal,chevron-down,hand-move,mouse,plus,minus,rotate-2,maximize,arrows-minimize,trash,x,headphones,headphones-off,music}.svg',
    '/node_modules/@tabler/icons/icons/filled/{player-play,player-pause}.svg',
  ],
  { eager: true, query: '?raw', import: 'default' },
)
function icon(name: string) {
  return Object.entries(icons).find(([file]) => file.endsWith('/' + name + '.svg'))?.[1] || ''
}
document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon!)))

const standardExamples = [...personal, ...references]
let tuning = tunings['E Standard']
const view = createView(get('scene'), (p) => audition(p))
const sampler = new GuitarSampler()
const tone = loadEffects()
let demoEffects: Effects | undefined
const riff: Position[] = [
  [2, 5],
  [3, 4],
  [3, 7],
  [4, 5],
  [4, 8],
  [4, 5],
  [3, 7],
  [3, 4],
].map(([index, fret]) => ({ index, fret }))
let cursor = 4
const history: { midi: number; position?: Position }[] = []
function midiAt(p: Position) {
  return tuning[p.index] + p.fret
}
function showHistory() {
  get('recent').innerHTML = Array.from({ length: 6 }, (_, i) => {
    const n = history[i]?.midi
    const p = history[i]?.position
    const latest = n && i === history.length - 1 ? ' latest' : ''
    const label = p
      ? ' data-position="' +
        (6 - p.index) +
        '/' +
        p.fret +
        '" title="String ' +
        (6 - p.index) +
        ', fret ' +
        p.fret +
        '"'
      : ''
    const text = n ? nameOf(n) + '<small>' + octave(n) + '</small>' : ''
    return '<span class="chip' + latest + '"' + label + '>' + text + '</span>'
  }).join('')
}
function render(p?: Position, midi?: number, frequency?: number, others: Position[] = []) {
  get('chord-panel').hidden = !others.length
  get('pitch-panel').hidden = !!others.length
  const n = midi ? nameOf(midi) : ''
  get('note').innerHTML = midi ? n + '<small>' + octave(midi) + '</small>' : '-'
  get('string').innerHTML = p ? 6 - p.index + '<small>' + nameOf(tuning[p.index]) + '</small>' : '-'
  get('fret').textContent = p ? String(p.fret) : '-'
  view.mark(p, midi ? n + octave(midi) : '', others)
  updatePitch(frequency ? midi : undefined, frequency)
}
function updatePitch(midi?: number, frequency?: number) {
  get('frequency').textContent = frequency ? frequency.toFixed(1) + ' Hz' : '- Hz'
  const cents = frequency && midi ? Math.round(1200 * Math.log2(frequency / hz(midi))) : 0
  get('cents').textContent = midi ? (cents > 0 ? '+' : '') + cents + ' ct' : ''
  get('needle').hidden = !midi
  get('needle').style.left = 50 + cents + '%'
}
function remember(midi: number, position?: Position) {
  history.push({ midi, position })
  if (history.length > 6) history.shift()
  showHistory()
}
function clear() {
  history.length = 0
  showHistory()
}

let input: AudioInput | undefined
let context: AudioContext | undefined
let timer: number | undefined
let selected = riff[cursor]
let lock = -1,
  gate = defaultGate
let tracker = new Tracker()
let polyphony: Polyphony | undefined
let plucks = new PluckTracker()
let shape: Position[] = []
let hand = new FingeringTracker()
let firstFret = -1
let connecting = false
let monitoring = false
let volume = 35

function audio() {
  context ??= new AudioContext({ latencyHint: 'interactive' })
  if (context.state === 'suspended') void context.resume()
  return context
}
function preview(p: Position, sound = false) {
  selected = p
  const midi = midiAt(p)
  remember(midi, p)
  render(p, midi, hz(midi))
  if (sound) {
    get('status').textContent = ''
    const ctx = audio()
    if (!demoEffects) {
      demoEffects = new Effects(ctx, tone)
      demoEffects.output.connect(ctx.destination)
    }
    sampler.play(ctx, p, tuning, demoEffects.input).catch(() => {
      if (!input)
        get('status').textContent = 'Could not load the guitar recording. Try playing the note again.'
    })
  }
}
function demoButton(playing: boolean) {
  get('demo').innerHTML =
    '<i>' + icon(playing ? 'player-pause' : 'player-play') + '</i>' + (playing ? 'Pause demo' : 'Play demo')
  updatePlayback()
}
function stopDemo() {
  sampler.stop()
  clearInterval(timer)
  timer = undefined
  demoButton(false)
}
function releaseDemo() {
  stopDemo()
  demoEffects?.disconnect()
  demoEffects = undefined
}
function audition(p: Position) {
  if (input || connecting) return
  stopDemo()
  preview(p, true)
}
function toggleDemo() {
  if (input || connecting) return
  if (timer) return stopDemo()
  function step() {
    cursor = (cursor + 1) % riff.length
    preview(riff[cursor], true)
  }
  step()
  timer = window.setInterval(step, 680)
  demoButton(true)
}
riff.slice(0, cursor + 1).forEach((p) => preview(p))

const dialog = get('dialog') as HTMLDialogElement
const content = get('content')
function open(title: string, body: string) {
  get('title').textContent = title
  content.innerHTML = body
  dialog.showModal()
  const first = content.querySelector<HTMLElement>('input, select, button')
  ;(first ?? get('close')).focus()
}
get('close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target === dialog && !dialog.matches(':hover')) dialog.close()
}

const keyControls = get('key-controls')
const keyRoot = get('key-root') as HTMLSelectElement
const keyMode = get('key-mode') as HTMLSelectElement
function updateKey() {
  if (keyControls.hidden) return
  const notes = keyNotes(keyRoot.selectedIndex, keyMode.value as Mode)
  get('key-notes').replaceChildren(...notes.map(({ name }) => {
    const chip = document.createElement('span')
    chip.textContent = name
    return chip
  }))
  view.setKey(keyPositions(notes, tuning))
}
function updateRoots() {
  const root = Math.max(0, keyRoot.selectedIndex)
  keyRoot.replaceChildren(...roots[keyMode.value as Mode].map((name) => new Option(name)))
  keyRoot.selectedIndex = root
  updateKey()
}
keyRoot.onchange = updateKey
keyMode.onchange = updateRoots
updateRoots()
function toggleKey() {
  keyControls.hidden = !keyControls.hidden
  get('key').setAttribute('aria-pressed', String(!keyControls.hidden))
  if (keyControls.hidden) view.setKey([])
  else updateKey()
  get('key').focus()
}
keyControls.onkeydown = (e) => {
  if (e.key === 'Escape') {
    e.stopPropagation()
    get('key').focus()
  }
}

const tuningSelect = get('tuning') as HTMLSelectElement
for (const name of Object.keys(tunings)) tuningSelect.add(new Option(name, name))
tuningSelect.onchange = () => {
  const name = tuningSelect.value as keyof typeof tunings
  tuning = tunings[name]
  get('tuning-name').textContent = name
  updateKey()
  clear()
  if (input) loadProfile()
  else preview(selected)
}
function setView(neck: boolean) {
  get('full').setAttribute('aria-pressed', String(!neck))
  get('neck').setAttribute('aria-pressed', String(neck))
  view.reset(neck)
}
function expand() {
  const expanded = document.body.classList.toggle('expanded')
  const button = get('expand')
  button.innerHTML = icon(expanded ? 'arrows-minimize' : 'maximize')
  button.title = (expanded ? 'Exit expanded view' : 'Expand') + ' (F)'
  button.setAttribute('aria-label', button.title)
}

function rangeName(start: number) {
  return 'Frets ' + start + ' to ' + (start + 3)
}
function waiting() {
  if (input && !polyphony && lock < 0) {
    get('status').textContent = 'Only single notes available. Reconnect to retry chord detection.'
    return
  }
  if (firstFret >= 0) {
    get('status').textContent = rangeName(firstFret) + ' selected. Press 0 for Auto.'
    return
  }
  get('status').textContent =
    lock < 0
      ? profile.length
        ? 'Listening with your guitar profile.'
        : 'Pick a pattern or strum a chord. Auto estimates the fingering.'
      : 'Listening on string ' + (6 - lock) + '.'
}
function resetTracking() {
  hand = new FingeringTracker()
  pending = undefined
  tracker = new Tracker()
  plucks = new PluckTracker()
  polyphony?.reset()
  shape = []
  render()
  waiting()
}
function chooseString(index: number, start = -1) {
  lock = index
  firstFret = start
  if (input) resetTracking()
}

let pending: { options: Position[]; since: number; midi: number; frequency: number } | undefined
let profile: Example[] = []
let training: Example[] | undefined
let tuner: ReturnType<typeof createTuner> | undefined
let stableSince: number | undefined

function profileKey() {
  const device = input?.stream.getAudioTracks()[0].getSettings().deviceId ?? 'default'
  return ['fretline-v1', device, input?.channel, tuning.join(',')].join(':')
}

function loadProfile() {
  profile = []
  try {
    const stored = JSON.parse(localStorage.getItem(profileKey()) ?? '[]')
    if (
      Array.isArray(stored) &&
      stored.length === prompts.length &&
      stored.every((e) => Array.isArray(e?.harmonics))
    )
      profile = stored
  } catch {
    // Private browsing may disable storage. Calibration still works in memory.
  }
  resetTracking()
}

function showPrompt() {
  if (!training) return
  const p = prompts[training.length]
  const midi = midiAt(p)
  const string = 'String ' + (6 - p.index)
  get('target').textContent = string + (p.fret ? ', fret ' + p.fret : ', open')
  get('target-note').textContent = nameOf(midi) + octave(midi)
  get('progress').textContent = training.length + 1 + ' of ' + prompts.length
  ;(get('learned') as HTMLProgressElement).value = training.length
  ;(get('back') as HTMLButtonElement).disabled = !training.length
  get('feedback').textContent = 'Play the highlighted note and let it ring.'
  stableSince = undefined
  render(p, midi, hz(midi))
}

function openTuner() {
  if (!input) return
  resetTracking()
  open('Guitar tuner', tunerPanel(tuning, tuningSelect.value))
  tuner = createTuner(content, tuning)
  get('start-training').onclick = calibrate
  get('tuner-done').onclick = () => dialog.close()
}

function calibrate() {
  if (!input) return
  tuner = undefined
  training = []
  open(
    'Train string detection',
    '<div class="row"><strong id="target"></strong><span id="progress"></span></div>' +
      '<progress id="learned" aria-label="Notes learned" max="' +
      prompts.length +
      '"></progress>' +
      '<div id="target-note"></div><p id="feedback" role="status"></p>' +
      '<p>Use your usual pickup and picking style. Mute the other strings. Only the tone measurements are saved in this browser.</p>' +
      '<div class="row"><button id="back" disabled>Redo previous</button><button id="cancel" class="surface">Cancel</button></div>',
  )
  showPrompt()
  get('back').onclick = () => {
    training?.pop()
    showPrompt()
  }
  get('cancel').onclick = () => dialog.close()
  get('cancel').focus()
}

dialog.addEventListener('close', () => {
  if (dialog.open) return
  if (training || tuner) {
    tuner = undefined
    training = undefined
    if (input) resetTracking()
  }
})

function learn(frequency: number | null, time: number) {
  if (!training || !input) return
  const p = prompts[training.length]
  const midi = frequency ? Math.round(pitch(frequency)) : undefined
  if (!frequency || midi !== midiAt(p)) {
    stableSince = undefined
    get('feedback').textContent = midi
      ? 'Heard ' + nameOf(midi) + octave(midi) + '. Try again.'
      : 'Listening for the target note.'
    return
  }
  stableSince ??= time
  if (time - stableSince < 115) return
  const sample = input.timbre(frequency)
  if (!sample) {
    get('feedback').textContent = 'Too few overtones. Pick the note again.'
    return
  }
  training.push({ ...p, ...sample })
  if (training.length < prompts.length) return showPrompt()
  profile = training
  training = undefined
  dialog.close()
  chooseString(-1)
  try {
    localStorage.setItem(profileKey(), JSON.stringify(profile))
    get('status').textContent = 'Guitar profile saved. Auto is using your examples.'
  } catch {
    get('status').textContent = 'Browser storage unavailable. Using your profile for this connection.'
  }
}

function showPosition(options: Position[], midi: number, frequency?: number, match?: Position) {
  const selected = hand.choose(options, match)
  shape = selected ? [selected] : []
  const latest = history.at(-1)
  if (latest?.midi === midi) {
    latest.position = selected
    showHistory()
  }
  const others = options
    .filter((p) => p !== selected)
    .map((p) => 'string ' + (6 - p.index) + ', fret ' + p.fret)
  const method =
    match && selected === match
      ? profile.length
        ? 'Estimated from your guitar'
        : 'Estimated from timbre'
      : 'Estimated position'
  get('status').textContent =
    firstFret >= 0
      ? selected
        ? rangeName(firstFret) + ' selected.'
        : 'Outside frets ' + firstFret + ' to ' + (firstFret + 3) + '.'
      : !selected
        ? 'Outside the range of ' + (lock < 0 ? 'this tuning.' : 'string ' + (6 - lock) + '.')
        : others.length
          ? method + '. Also playable on ' + others.join(' · ')
          : lock < 0
            ? 'One position in this tuning.'
            : 'Locked to string ' + (6 - lock) + '.'
  render(selected, midi, frequency)
}

function finishPending(time: number, incoming?: number) {
  if (!pending) return
  const { options, midi, frequency, since } = pending
  // Wait for the attack to fill the spectrum before displaying one fingering.
  // A shorter note still gets a position before the next attack or release.
  if (incoming === midi && time - since < 80) return
  pending = undefined
  const sample = time - since >= 60 ? input?.timbre(frequency) : null
  const defaults = tuning === tunings['E Standard'] ? standardExamples : references
  const match = sample ? classify(sample, options, profile.length ? profile : defaults) : undefined
  showPosition(options, midi, frequency, match)
}

function showGroup(active: number[], events: number[]) {
  pending = undefined
  const notes = active.slice()
  let next = voicing(notes, tuning, firstFret, shape)
  while (!next && notes.length > 1) {
    notes.shift()
    next = voicing(notes, tuning, firstFret, shape)
  }
  shape = next ?? []
  const latest = notes.at(-1)!
  const position = (midi: number) => shape.find((p) => midiAt(p) === midi)
  // A later string may resolve an earlier note's ambiguous position.
  for (const midi of notes) {
    if (events.includes(midi)) continue
    const recent = history.findLast((entry) => entry.midi === midi)
    if (recent) recent.position = position(midi)
  }
  for (const midi of events) remember(midi, position(midi))
  if (!events.length) showHistory()
  const primary = position(latest)
  render(
    primary,
    latest,
    undefined,
    shape.filter((p) => p !== primary),
  )
  const pitches = shape.map(midiAt)
  get('chord').textContent = chordName(pitches) ?? pitches.length + ' notes'
  get('tones').textContent = pitches.map((n) => nameOf(n) + octave(n)).join(' ')
  get('status').textContent = shape.length
    ? 'Estimated fingering · ' + shape.map((p) => 'String ' + (6 - p.index) + ', fret ' + p.fret).join(' · ')
    : 'Outside the selected range.'
}

function onFrame(frequency: number | null, level: number, time: number) {
  get('meter').style.setProperty('--level', Math.max(0, Math.min(100, (level + 72) / 0.72)) + '%')
  get('level').textContent = Math.round(level) + ' dB'
  if (tuner) return tuner.update(frequency, time)
  if (training) return learn(frequency, time)
  const incoming = frequency ? Math.round(pitch(frequency)) : undefined
  let last: number | undefined, midi: number | undefined
  let picked = false
  if (polyphony && lock < 0 && input?.samples) {
    const before = plucks.active
    const frame = level >= gate ? polyphony.detect(input.samples, time) : undefined
    const events = plucks.update(frame, frequency, time, tuning[0], tuning[5] + frets)
    const notes = plucks.active
    if (notes.length > 1 || (before.length > 1 && notes.length && !events.length)) {
      if (events.length || notes.length !== before.length) showGroup(notes, events)
      return
    }
    last = before.at(-1)
    midi = notes.at(-1)
    picked = events.length > 0
  } else {
    last = tracker.current
    tracker.update(frequency, time)
    midi = tracker.current
  }
  finishPending(time, incoming)
  if (!midi) {
    if (last) {
      shape = []
      render()
      waiting()
    }
    return
  }
  if ((!frequency || incoming !== midi) && !picked) return
  if (midi !== last || picked) {
    remember(midi)
    const options = hand.candidates(midi, tuning, lock, time, firstFret)
    if (!frequency || incoming !== midi) return showPosition(options, midi)
    if (options.length <= 1) return showPosition(options, midi, frequency)
    pending = { options, since: time, midi, frequency }
    // Keep the previous marker until the next fingering is ready.
    if (!last) render(undefined, midi, frequency)
    return
  }
  if (!frequency) return
  if (pending) {
    pending.frequency = frequency
    return
  }
  updatePitch(midi, frequency)
}

function setMonitoring(enabled: boolean) {
  monitoring = enabled && !!input
  if (monitoring) audio()
  input?.monitor(monitoring ? volume / 100 : 0)
  get('monitor').setAttribute('aria-pressed', String(monitoring))
  get('monitor').innerHTML =
    icon(monitoring ? 'headphones' : 'headphones-off') +
    '<span>Monitor ' +
    (monitoring ? 'on' : 'off') +
    '</span>'
  const listen = content.querySelector<HTMLInputElement>('#listen')
  if (listen) {
    listen.checked = monitoring
    get('volume-control').hidden = !monitoring
  }
  updatePlayback()
}

function updatePlayback() {
  const play = get('fx-play')
  if (!play) return
  play.innerHTML = get(input ? 'monitor' : 'demo').innerHTML + '<kbd>' + (input ? 'M' : 'D') + '</kbd>'
  play.setAttribute('aria-pressed', String(input ? monitoring : !!timer))
}

function bindVolume(sliderId: string, valueId: string) {
  const slider = get(sliderId) as HTMLInputElement
  const value = get(valueId)
  slider.value = String(volume)
  value.textContent = volume + '%'
  slider.oninput = () => {
    volume = slider.valueAsNumber
    value.textContent = volume + '%'
    input?.monitor(monitoring ? volume / 100 : 0)
  }
}

function updateEffects() {
  const button = get('effects')
  const badge = button.querySelector('b')!
  button.classList.toggle('active', isActive(tone))
  const count = pedals.filter((name) => tone[name].on).length
  badge.hidden = !count && !tone.bypass
  badge.textContent = tone.bypass ? 'Off' : String(count)
  button.title = 'Guitar effects (E) · ' + (tone.bypass ? 'Bypassed' : count + ' active') + ' · B to bypass'
}
updateEffects()

function applyEffects() {
  updateEffects()
  input?.effects.update(tone)
  demoEffects?.update(tone)
  saveEffects(tone)
}

function openEffects() {
  open('Guitar effects', pedalboardPanel(!!input))
  setupPedalboard(get('pedalboard'), tone, applyEffects)
  updatePlayback()
  get('fx-play').onclick = () => (input ? setMonitoring(!monitoring) : toggleDemo())
  if (input) bindVolume('fx-volume', 'fx-volume-value')
  get('fx-done').onclick = () => dialog.close()
}

function updateMode() {
  get('connect').querySelector('span')!.textContent = input ? 'Disconnect' : 'Connect input'
  get('mode').textContent = input ? 'Live' : 'Demo'
  get('demo').hidden = !!input
  get('signal').hidden = !input
  get('input-level').hidden = !input
  get('monitor').hidden = !input
}
function disconnect() {
  setMonitoring(false)
  tuner = undefined
  training = undefined
  profile = []
  input?.stop()
  input = undefined
  clear()
  render()
  get('status').textContent = ''
  updateMode()
}

async function connect(deviceId?: string) {
  if (connecting) return
  releaseDemo()
  connecting = true
  const button = get('connect') as HTMLButtonElement
  button.disabled = true
  button.querySelector('span')!.textContent = 'Connecting...'
  let stream: MediaStream | undefined
  try {
    const ctx = audio()
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        autoGainControl: false,
        noiseSuppression: false,
        channelCount: { ideal: 2 },
      },
    })
    const next = new AudioInput(ctx, stream, tone)
    if (!polyphony) {
      try {
        const response = await fetch(modelUrl)
        if (!response.ok) throw new Error('Model unavailable')
        polyphony = new Polyphony(ctx.sampleRate, new Float32Array(await response.arrayBuffer()))
      } catch {
        // Keep the single-note tracker available if the model failed to load.
        polyphony = undefined
      }
    }
    next.gate = gate
    input?.stop()
    input = next
    setMonitoring(false)
    stream.getAudioTracks()[0].onended = () => {
      if (input === next) {
        disconnect()
        get('status').textContent = 'Audio input lost. Reconnect your interface and try again.'
        dialog.close()
      }
    }
    clear()
    loadProfile()
    input.listen(onFrame)
    await settings()
  } catch (error) {
    if (stream !== input?.stream) stream?.getTracks().forEach((t) => t.stop())
    const denied = error instanceof DOMException && error.name === 'NotAllowedError'
    open(
      'Audio input unavailable',
      '<p>' +
        (denied
          ? 'Allow microphone access in your browser and system settings, then try again.'
          : 'Check that your interface is connected and available. Open the app on localhost or HTTPS in a browser with audio input support.') +
        '</p><button id="retry" class="primary">Try again</button>',
    )
    get('retry').onclick = () => {
      dialog.close()
      void connect(deviceId)
    }
  } finally {
    connecting = false
    button.disabled = false
    updateMode()
  }
}

async function settings() {
  const active = input
  const devices = active ? await navigator.mediaDevices.enumerateDevices().catch(() => []) : []
  if (input !== active) return
  open(
    'Input settings',
    (active
      ? '<label>Audio interface<select id="device"></select></label><label>Input channel<select id="channel"></select></label>' +
        '<label class="listen"><input type="checkbox" id="listen"> Hear live guitar <kbd>M</kbd></label>' +
        '<p>Use headphones to avoid feedback. Leave this off if your interface already monitors the input.</p>' +
        '<label id="volume-control"><span>Monitor volume <output id="volume-value"></output></span><input type="range" id="monitor-volume" min="0" max="100"></label>'
      : '<p>Connect your input to choose an audio interface and channel. Your audio stays in this browser.</p>') +
      '<label>Position tracking<select id="lock"></select></label>' +
      '<p>Auto tracks overlapping notes and chords. Choose a four-fret range for scales or lock one string for solo playing.</p>' +
      (active
        ? '<div class="row"><button class="surface" id="tune-first">Tuner</button><button class="surface" id="train"></button></div><button id="forget">Forget profile</button>'
        : '') +
      '<label><span>Noise gate <output id="threshold"></output></span><input id="gate" type="range" min="-75" max="-20" value="' +
      gate +
      '"></label>' +
      '<button class="primary" id="done">Done</button>',
  )
  if (active) {
    const listen = get('listen') as HTMLInputElement
    bindVolume('monitor-volume', 'volume-value')
    listen.checked = monitoring
    get('volume-control').hidden = !monitoring
    listen.onchange = () => setMonitoring(listen.checked)
    const device = get('device') as HTMLSelectElement
    const track = active.stream.getAudioTracks()[0]
    for (const item of devices.filter((d) => d.kind === 'audioinput')) {
      device.add(new Option(item.label || 'Input ' + (device.length + 1), item.deviceId))
    }
    const id = track.getSettings().deviceId || ''
    if (![...device.options].some((o) => o.value === id))
      device.add(new Option(track.label || 'Default input', id))
    device.value = id
    device.onchange = () => {
      dialog.close()
      void connect(device.value)
    }
    const channel = get('channel') as HTMLSelectElement
    channel.add(new Option('Auto (strongest signal)', '-1'))
    for (let i = 0; i < active.count; i++) channel.add(new Option('Channel ' + (i + 1), String(i)))
    channel.value = String(active.channel)
    channel.onchange = () => {
      active.channel = Number(channel.value)
      loadProfile()
      updateTraining()
    }
    function updateTraining() {
      get('train').textContent = profile.length ? 'Retrain on my guitar' : 'Train on my guitar'
      get('forget').hidden = !profile.length
    }
    updateTraining()
    get('tune-first').onclick = openTuner
    get('train').onclick = () => {
      openTuner()
      get('title').textContent = 'Tune before training'
    }
    get('forget').onclick = () => {
      try {
        localStorage.removeItem(profileKey())
      } catch {
        // A session-only profile can be discarded even if storage is unavailable.
      }
      profile = []
      updateTraining()
      resetTracking()
      get('train').focus()
    }
  }
  const strings = get('lock') as HTMLSelectElement
  strings.add(new Option('Auto (timbre and position)', '-1'))
  tuning.forEach((n, i) =>
    strings.add(new Option('String ' + (6 - i) + ' (' + nameOf(n) + octave(n) + ')', String(i))),
  )
  const ranges = document.createElement('optgroup')
  ranges.label = 'Fret range'
  for (let start = 0; start <= frets - 3; start++) {
    ranges.append(new Option(rangeName(start), 'range-' + start))
  }
  strings.append(ranges)
  strings.value = firstFret >= 0 ? 'range-' + firstFret : String(lock)
  strings.onchange = () => {
    if (strings.value.startsWith('range-')) chooseString(-1, Number(strings.value.slice(6)))
    else chooseString(Number(strings.value))
  }
  const slider = get('gate') as HTMLInputElement
  function threshold() {
    gate = Number(slider.value)
    if (input) input.gate = gate
    get('threshold').textContent = gate + ' dB'
  }
  slider.oninput = threshold
  threshold()
  get('done').onclick = () => dialog.close()
}

function stepPosition(dx: number, dy: number) {
  audition({
    index: Math.max(0, Math.min(5, selected.index + dy)),
    fret: Math.max(0, Math.min(frets, selected.fret + dx)),
  })
}
const actions = [
  {
    id: 'connect',
    key: 'i',
    name: 'Connect or disconnect input',
    run: () => (input ? disconnect() : void connect()),
  },
  { id: 'demo', key: 'd', name: 'Play or pause demo', run: toggleDemo },
  { id: 'monitor', key: 'm', name: 'Monitor live input', run: () => setMonitoring(!monitoring) },
  { id: 'effects', key: 'e', name: 'Guitar effects', run: openEffects },
  {
    id: 'bypass',
    key: 'b',
    name: 'Bypass all effects',
    run: () => {
      tone.bypass = !tone.bypass
      applyEffects()
    },
  },
  { id: 'tuner', key: 't', name: 'Open guitar tuner', run: openTuner },
  { id: 'full', key: 'g', name: 'Full guitar', run: () => setView(false) },
  { id: 'neck', key: 'n', name: 'Fretboard', run: () => setView(true) },
  { id: 'key', key: 'k', name: 'Toggle key notes', run: toggleKey },
  { id: 'expand', key: 'f', name: 'Toggle expanded view', run: expand },
  { id: 'reset', key: 'r', name: 'Reset view', run: () => view.reset() },
  { id: 'plus', key: '+', name: 'Zoom in', run: () => view.magnify(1) },
  { id: 'minus', key: '-', name: 'Zoom out', run: () => view.magnify(-1) },
  { id: 'clear', key: 'c', name: 'Clear recent notes', run: clear },
  { id: 'settings', key: 's', name: 'Input settings', run: settings },
  { id: 'help', key: '?', name: 'Keyboard shortcuts', run: help },
]
function help() {
  const rows = actions.map((a) => [a.name, a.key.toUpperCase()])
  rows.push(['Lock a string while live', '1 to 6'], ['Auto position while live', '0'])
  rows.push(
    ['Command palette', 'Cmd / Ctrl + K'],
    ['Rotate guitar', 'Arrows'],
    ['Pick a note in demo', 'Shift + arrows'],
    ['Close or reset', 'Esc'],
  )
  open(
    'Keyboard shortcuts',
    rows.map(([name, key]) => '<div class="row">' + name + '<kbd>' + key + '</kbd></div>').join(''),
  )
}
function commands() {
  open(
    'Commands',
    '<input type="search" aria-label="Search commands" placeholder="Search commands"><div id="results"></div>',
  )
  const search = content.querySelector('input')!
  const results = get('results')
  function filter() {
    results.replaceChildren()
    for (const action of actions) {
      if (action.id === 'demo' && input) continue
      if ((action.id === 'monitor' || action.id === 'tuner') && !input) continue
      if (!action.name.toLowerCase().includes(search.value.toLowerCase())) continue
      const button = document.createElement('button')
      button.className = 'command'
      button.innerHTML = action.name + '<kbd>' + action.key.toUpperCase() + '</kbd>'
      button.onclick = () => {
        dialog.close()
        action.run()
      }
      results.append(button)
    }
    if (!results.childElementCount) results.textContent = 'No matching commands'
  }
  search.oninput = filter
  search.onkeydown = (e) => {
    const first = results.querySelector('button')
    if (e.key === 'Enter') {
      // The command may focus a button that Enter would activate again.
      e.preventDefault()
      first?.click()
    }
    if (e.key === 'ArrowDown') first?.focus()
  }
  filter()
}
for (const action of actions) get(action.id)?.addEventListener('click', action.run)
document.addEventListener('keydown', (e) => {
  if (dialog.open && get('pedalboard') && !e.altKey && !e.ctrlKey && !e.metaKey) {
    const key = e.key.toLowerCase()
    const pedal = pedals[Number(key) - 1]
    if (key === 'e' || key === 'b' || key === (input ? 'm' : 'd') || pedal) {
      e.preventDefault()
      if (e.repeat) return
      if (key === 'e') dialog.close()
      else if (key === 'b') get('bypass').click()
      else if (pedal) get('fx-' + pedal).click()
      else get('fx-play').click()
      return
    }
  }
  if (
    dialog.open &&
    input &&
    !e.altKey &&
    !e.metaKey &&
    !e.ctrlKey &&
    !content.querySelector('input[type=search]')
  ) {
    if (e.key.toLowerCase() === 'm') {
      e.preventDefault()
      if (!e.repeat) setMonitoring(!monitoring)
      return
    }
    if (tuner && /^[0-6]$/.test(e.key)) {
      e.preventDefault()
      tuner.select(e.key === '0' ? -1 : 6 - Number(e.key))
      return
    }
  }
  if (
    dialog.open ||
    e.altKey ||
    (e.target instanceof HTMLElement && e.target.matches('input,textarea,select,[contenteditable]'))
  )
    return
  const key = e.key.toLowerCase()
  if (e.metaKey || e.ctrlKey) {
    if (key === 'k') {
      e.preventDefault()
      commands()
    }
    return
  }
  if (key === 'escape') {
    if (document.body.classList.contains('expanded')) expand()
    else if (!keyControls.hidden) toggleKey()
    else view.reset()
    return
  }
  if (input && /^[0-6]$/.test(key)) {
    chooseString(key === '0' ? -1 : 6 - Number(key))
    return
  }
  if (key.startsWith('arrow')) {
    e.preventDefault()
    const dx = Number(key === 'arrowright') - Number(key === 'arrowleft')
    const dy = Number(key === 'arrowdown') - Number(key === 'arrowup')
    if (e.shiftKey) stepPosition(dx, dy)
    else view.rotate(dx * 0.12, dy * 0.12)
    return
  }
  const action = actions.find((a) => a.key === (key === '=' ? '+' : key))
  if (action && !e.repeat) {
    e.preventDefault()
    action.run()
  }
})
window.addEventListener('pagehide', () => {
  releaseDemo()
  if (input) disconnect()
})
