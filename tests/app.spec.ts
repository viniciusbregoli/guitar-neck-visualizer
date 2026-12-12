import { test, expect, type Page } from '@playwright/test'

test('explore notes by keyboard, change views, run demo and clear history', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#label')).toHaveText('G4')
  await page.keyboard.press('Shift+ArrowRight')
  await expect(page.locator('#label')).toHaveText('G♯4')
  await page.keyboard.press('Control+k')
  await page.getByRole('searchbox').fill('fretboard')
  await page.keyboard.press('Enter')
  await expect(page.locator('#neck')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('f')
  await expect(page.locator('header')).toBeHidden()
  await page.keyboard.press('Escape')
  await page.locator('#settings').click()
  await expect(page.locator('#lock')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('#settings')).toBeFocused()
  await page.keyboard.press('d')
  await expect(page.locator('#demo')).toHaveText('Pause demo')
  await page.locator('#demo').click()
  await expect(page.locator('#demo')).toHaveText('Play demo')
  await page.keyboard.press('c')
  await expect(page.locator('#recent')).toHaveText('')
  await page.locator('#tuning').selectOption('Drop D')
  await expect(page.locator('#tuning-name')).toHaveText('Drop D')
})

test('routes browser audio through the selected channel and maps a locked string', async ({ page }) => {
  await page.addInitScript(() => {
    const media = navigator.mediaDevices
    media.getUserMedia = async () => {
      const context = new AudioContext()
      const output = context.createMediaStreamDestination()
      const merger = context.createChannelMerger(2)
      const signal = context.createOscillator()
      signal.frequency.value = 220
      signal.connect(merger, 0, 1)
      merger.connect(output)
      signal.start()
      const track = output.stream.getAudioTracks()[0]
      track.getSettings = () => ({ channelCount: 2, deviceId: 'test' })
      return output.stream
    }
    media.enumerateDevices = async () => []
  })
  await page.goto('/')
  await page.locator('#connect').click()
  await expect(page.locator('#mode')).toHaveText('Live')
  await expect(page.locator('#note')).toHaveText('A3')
  await expect(page.locator('#status')).toContainText('Estimated')
  await page.locator('#channel').selectOption('0')
  await expect(page.locator('#note')).toHaveText('-')
  await page.locator('#channel').selectOption('1')
  await page.locator('#lock').selectOption('2')
  await page.locator('#done').click()
  await expect(page.locator('#string')).toHaveText('4D')
  await expect(page.locator('#fret')).toHaveText('7')
  await expect(page.locator('#label')).toHaveText('A3')
  await page.keyboard.press('5')
  await expect(page.locator('#fret')).toHaveText('12')
  await page.keyboard.press('0')
  await expect(page.locator('#status')).toContainText('Estimated')
  await page.locator('#connect').click()
  await expect(page.locator('#mode')).toHaveText('Demo')
  await expect(page.locator('#marker')).toBeHidden()
  await expect(page.locator('#active-string')).toBeHidden()
})

test('keeps the selected note visible at both ends of a zoomed fretboard', async ({ page }) => {
  await page.goto('/')
  await page.locator('#neck').click()
  for (let i = 0; i < 7; i++) await page.keyboard.press('+')
  for (const [key, count, fret] of [
    ['Left', 8, '0'],
    ['Right', 22, '22'],
  ] as const) {
    for (let i = 0; i < count; i++) await page.keyboard.press('Shift+Arrow' + key)
    await expect(page.locator('#fret')).toHaveText(fret)
    await expect(page.locator('#label')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#marker')).toBeInViewport({ ratio: 1 })
  }
})

test('recovers from denied audio permission', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await page.goto('/')
  await page.locator('#connect').click()
  await expect(page.getByRole('dialog')).toContainText('Allow microphone access')
  await page.keyboard.press('Escape')
  await expect(page.locator('#connect')).toBeEnabled()
  await expect(page.locator('#mode')).toHaveText('Demo')
})

test('plays the recorded string at the selected fret and adjusts for tuning', async ({ page }) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (time, offset, length) {
      const data = this.buffer!.getChannelData(0)
      const i = Math.round((offset ?? 0) * this.buffer!.sampleRate)
      const peak = Math.max(...data.subarray(i, i + 12000))
      document.body.dataset.played = [offset, length, this.playbackRate.value, peak > 0.01].join(',')
      start.call(this, time, offset, length)
    }
  })
  await page.goto('/')
  const loaded = page.waitForResponse((r) => r.url().endsWith('/guitar/string-2.mp3'))
  await page.keyboard.press('Shift+ArrowRight')
  expect((await loaded).ok()).toBeTruthy()
  await expect(page.locator('body')).toHaveAttribute('data-played', '13.5,1.5,1,true')
  await page.locator('#tuning').selectOption('D Standard')
  await page.locator('#neck').click()
  await page.keyboard.press('Shift+ArrowLeft')
  await expect(page.locator('body')).toHaveAttribute('data-played', /^12,1.5,0\.89089\d*,true$/)
})

test('trains a local profile from the requested pitches and uses it after reconnecting', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext()
      const out = context.createMediaStreamDestination()
      out.stream.getAudioTracks()[0].getSettings = () => ({ channelCount: 2, deviceId: 'test-guitar' })
      const osc = context.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = 196
      osc.connect(out)
      osc.start()
      document.addEventListener('tone', (e) => {
        osc.frequency.value = (e as CustomEvent).detail
      })
      return out.stream
    }
    navigator.mediaDevices.enumerateDevices = async () => []
  })
  await page.goto('/')
  await page.locator('#connect').click()
  await page.locator('#train').click()
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Tune before training')
  await expect(page.locator('#tuner-note')).toHaveText('G3')
  await expect(page.locator('#tuner-progress')).toHaveText('1 of 6 in tune')
  await page.locator('#start-training').click()
  await expect(page.locator('#feedback')).toContainText('Heard G3')
  await expect(page.locator('#progress')).toHaveText('1 of 30')
  await page.keyboard.press('Escape')
  await page.locator('#settings').click()
  await page.locator('#train').click()
  await page.locator('#start-training').click()
  const { prompts } = await import('../src/timbre.ts')
  const { tunings, hz } = await import('../src/music.ts')
  for (const [i, p] of prompts.entries()) {
    await expect(page.locator('#progress')).toHaveText(i + 1 + ' of 30')
    const frequency = hz(tunings['E Standard'][p.index] + p.fret)
    await page.evaluate((f) => document.dispatchEvent(new CustomEvent('tone', { detail: f })), frequency)
  }
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.locator('#connect').click()
  await page.locator('#connect').click()
  await expect(page.locator('#train')).toHaveText('Retrain on my guitar')
  await page.locator('#forget').click()
  await expect(page.locator('#train')).toHaveText('Train on my guitar')
  await expect(page.locator('#forget')).toBeHidden()
})

test('tunes open strings against the selected tuning and returns to detection', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext()
      const out = ctx.createMediaStreamDestination()
      const osc = ctx.createOscillator()
      osc.frequency.value = 72
      osc.connect(out)
      osc.start()
      document.addEventListener('pitch', (event) => {
        osc.frequency.value = (event as CustomEvent).detail
      })
      return out.stream
    }
    navigator.mediaDevices.enumerateDevices = async () => []
  })
  await page.goto('/')
  await page.locator('#tuning').selectOption('Drop D')
  await page.locator('#connect').click()
  await page.locator('#done').click()
  await page.keyboard.press('t')
  await expect(page.locator('#tuner-note')).toHaveText('D2')
  await expect(page.locator('#tuner-direction')).toContainText('flat')
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('pitch', { detail: 75 })))
  await expect(page.locator('#tuner-direction')).toContainText('sharp')
  await page.keyboard.press('5')
  await expect(page.locator('#tuner-note')).toHaveText('A2')
  await page.keyboard.press('0')
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('pitch', { detail: 73.416 })))
  await expect(page.locator('#tuner-direction')).toHaveText('In tune')
  await expect(page.locator('#tuner-progress')).toHaveText('1 of 6 in tune')
  await page.keyboard.press('Escape')
  await expect(page.locator('#note')).toHaveText('D2')
  await page.locator('#tuner').click()
  await page.locator('#tuner-done').click()
  await expect(page.locator('#tuner')).toBeFocused()
})

async function recordedInput(page: Page) {
  await page.goto('/')
  return page.evaluateHandle(async () => {
    const ctx = new AudioContext()
    const strings = await Promise.all(
      Array.from({ length: 6 }, async (_, i) => {
        const response = await fetch('/guitar/string-' + (i + 1) + '.mp3')
        return (await ctx.decodeAudioData(await response.arrayBuffer())).getChannelData(0)
      }),
    )
    const media = navigator.mediaDevices
    const stream = ctx.createMediaStreamDestination().stream
    media.getUserMedia = async () => stream
    media.enumerateDevices = async () => []
    // Advance the analyser at a fixed cadence so GPU load cannot skip an attack.
    let read: FrameRequestCallback
    window.requestAnimationFrame = (callback) => {
      read = callback
      return 1
    }
    let clip: Float32Array,
      end = 0
    AnalyserNode.prototype.getFloatTimeDomainData = (data) => {
      data.fill(0)
      const window = clip.subarray(Math.max(0, end - data.length), end)
      data.set(window, data.length - window.length)
    }
    const byId = (id: string) => document.getElementById(id)!
    byId('connect').click()
    await new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        if (byId('done')) {
          observer.disconnect()
          resolve()
        }
      })
      observer.observe(byId('content'), { childList: true })
    })
    const lock = byId('lock') as HTMLSelectElement
    let time = 0
    return {
      rate: ctx.sampleRate,
      byId,
      reset(mode = '-1') {
        lock.value = mode
        lock.dispatchEvent(new Event('change'))
        byId('clear').click()
      },
      note(string: number, fret: number) {
        const start = Math.round(fret * 1.5 * ctx.sampleRate)
        return strings[string - 1].subarray(start, start + 1.5 * ctx.sampleRate)
      },
      step(samples: Float32Array, frame: number) {
        clip = samples
        end = Math.round((frame * ctx.sampleRate) / 60)
        read((time += 1000 / 60))
      },
    }
  })
}

test('detects a quiet interface signal with the default gate', async ({ page }) => {
  const input = await recordedInput(page)
  const result = await input.evaluate(({ note, step, byId, rate }) => {
    const sample = note(5, 0).slice(0, Math.round(rate * 0.4))
    const rms = Math.sqrt(sample.reduce((sum, x) => sum + x * x, 0) / sample.length)
    const quiet = sample.map((x) => (x * 0.001) / rms)
    for (let i = 1; i <= 24; i++) step(quiet, i)
    return byId('recent').textContent
  })
  expect(result).toBe('A2')
})

test('shows one fingering per note during an ascending fifth-position run', async ({ page }) => {
  const input = await recordedInput(page)
  const run = [
    [6, 5],
    [6, 8],
    [5, 5],
    [5, 7],
    [4, 5],
    [4, 7],
    [3, 5],
    [3, 7],
    [2, 5],
    [2, 8],
    [1, 5],
    [1, 8],
  ]
  const result = await input.evaluate(({ reset, note, step, byId }, run) => {
    const replay = (mode: string) => {
      reset(mode)
      const changes: string[] = []
      for (const [string, fret] of run) {
        const samples = note(string, fret)
        for (let frame = 1; frame <= 24; frame++) {
          step(samples, frame)
          if (byId('marker').hidden) {
            if (changes.length) throw new Error('Marker disappeared between notes')
            continue
          }
          const marker = byId('string').textContent![0] + '/' + byId('fret').textContent
          if (changes.at(-1) !== marker) changes.push(marker)
        }
      }
      return changes
    }
    return [replay('-1'), replay('range-5')]
  }, run)
  const expected = run.map((p) => p.join('/'))
  expect(result).toEqual([expected, expected])
})

test('tracks ringing strings in pick order and identifies strummed chords', async ({ page }) => {
  const input = await recordedInput(page)
  const result = await input.evaluate(({ reset, note, step, rate, byId }) => {
    byId('done').click()
    byId('key').click()
    const play = (frets: number[], order: number[], gap: number) => {
      reset()
      const clip = new Float32Array(rate * 3)
      order.forEach((string, i) => {
        const sample = note(string, frets[6 - string])
        const offset = Math.round((rate * i * gap) / 1000)
        for (let j = 0; j < sample.length; j++) clip[offset + j] += sample[j] * 0.21
      })
      const frames = Math.round((((order.length - 1) * gap + 360) * 60) / 1000)
      for (let i = 1; i <= frames; i++) step(clip, i)
      const chips = [...byId('recent').querySelectorAll<HTMLElement>('.chip')].filter((el) => el.textContent)
      const snapshot = {
        notes: chips.map((el) => el.textContent),
        positions: chips.map((el) => el.dataset.position),
        chord: byId('chord-panel').hidden ? null : byId('chord').textContent,
        markers: document.querySelectorAll('#marker:not([hidden]), .sustained:not([hidden])').length,
        roots: byId('key-map').querySelectorAll('.root').length,
        last: byId('label').textContent,
      }
      const silence = new Float32Array(rate)
      for (let i = 1; i <= 15; i++) step(silence, i)
      if (!byId('marker').hidden || !byId('chord-panel').hidden)
        throw new Error('Notes stayed active after silence')
      return snapshot
    }
    const am = [-1, 0, 2, 2, 1, 0]
    const strings = [6, 5, 4, 3, 2, 1]
    return {
      open: play([0, 0, 0, 0, 0, 0], strings, 160),
      up: play(am, [5, 4, 3, 2, 1], 200),
      down: play(am, [1, 2, 3, 4, 5], 200),
      repeat: play(am, [5, 5, 5, 5], 200),
      major: play([3, 2, 0, 0, 0, 3], strings, 0),
      minor: play([0, 2, 2, 0, 0, 0], strings, 20),
    }
  })
  expect(result.open.notes).toEqual(['E2', 'A2', 'D3', 'G3', 'B3', 'E4'])
  expect(result.open.positions).toEqual(['6/0', '5/0', '4/0', '3/0', '2/0', '1/0'])
  expect(result.up).toMatchObject({
    notes: ['A2', 'E3', 'A3', 'C4', 'E4'],
    chord: 'Am',
    last: 'E4',
    markers: 5,
  })
  expect(result.down).toMatchObject({ notes: [...result.up.notes].reverse(), chord: 'Am', last: 'A2' })
  expect(result.repeat.notes).toEqual(['A2', 'A2', 'A2', 'A2'])
  expect(result.major).toMatchObject({ chord: 'G', markers: 6, roots: 12 })
  expect(result.minor.chord).toBe('Em')
})

test('live monitoring sends the selected input to the output independently of note detection', async ({
  page,
}) => {
  await page.addInitScript(() => {
    // Measure what reaches the output without playing the test tone on a device.
    const RealContext = window.AudioContext
    window.AudioContext = class extends RealContext {
      constructor(options?: AudioContextOptions) {
        super(options)
        const tap = this.createAnalyser()
        tap.connect(this.createMediaStreamDestination())
        Object.defineProperty(this, 'destination', { value: tap })
        const data = new Float32Array(tap.fftSize)
        Object.defineProperty(window, 'outputPeak', {
          get: () => {
            tap.getFloatTimeDomainData(data)
            return Math.max(...data)
          },
        })
      }
    }
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new RealContext()
      const stream = ctx.createMediaStreamDestination()
      const stereo = ctx.createChannelMerger(2)
      const tone = ctx.createOscillator()
      tone.frequency.value = 220
      tone.connect(stereo, 0, 1)
      stereo.connect(stream)
      tone.start()
      stream.stream.getAudioTracks()[0].getSettings = () => ({ channelCount: 2 })
      return stream.stream
    }
    navigator.mediaDevices.enumerateDevices = async () => []
  })
  const peak = () => page.evaluate(() => Reflect.get(window, 'outputPeak') as number)
  await page.goto('/')
  await page.locator('#connect').click()
  await expect(page.locator('#note')).toHaveText('A3')
  await expect.poll(peak).toBeLessThan(0.001)
  await page.locator('#done').click()
  await page.keyboard.press('m')
  await expect.poll(peak).toBeGreaterThan(0.1)
  await page.locator('#settings').click()
  await page.locator('#channel').selectOption('0')
  await expect.poll(peak).toBeLessThan(0.001)
  await page.locator('#channel').selectOption('1')
  await page.locator('#monitor-volume').fill('70')
  await expect.poll(peak).toBeGreaterThan(0.65)
  await page.locator('#listen').uncheck()
  await expect.poll(peak).toBeLessThan(0.001)
  await expect(page.locator('#note')).toHaveText('A3')
  await page.locator('#done').click()
  await page.locator('#monitor').click()
  await expect.poll(peak).toBeGreaterThan(0.65)
  await page.keyboard.press('e')
  await expect(page.locator('#fx-volume')).toHaveValue('70')
  await page.keyboard.press('3')
  await expect.poll(peak).toBeLessThan(0.2)
  await expect.poll(peak).toBeGreaterThan(0.05)
  await expect(page.locator('#note')).toHaveText('A3')
  await page.keyboard.press('b')
  await expect.poll(peak).toBeGreaterThan(0.65)
  await page.locator('#fx-volume').fill('25')
  await expect.poll(peak).toBeLessThan(0.3)
  await expect.poll(peak).toBeGreaterThan(0.2)
  await page.keyboard.press('m')
  await expect.poll(peak).toBeLessThan(0.001)
  await page.keyboard.press('Escape')
  await page.locator('#connect').click()
  await expect.poll(peak).toBeLessThan(0.001)
  await page.locator('#connect').click()
  await expect(page.locator('#listen')).not.toBeChecked()
  await expect.poll(peak).toBeLessThan(0.001)
})
