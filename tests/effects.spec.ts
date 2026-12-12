import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { expect, test } from '@playwright/test'

test('change pedals by keyboard, audition the demo, bypass and restore a saved sound', async ({ page }) => {
  await page.goto('/')
  await page.locator('#effects').click()
  await expect(page.locator('#fx-play')).toBeFocused()
  await expect(page.locator('.pedal [aria-pressed=true]')).toHaveCount(0)
  await page.locator('#fx-preset').selectOption('Lead echo')
  await expect(page.locator('#fx-delay')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await page.keyboard.press('e')
  await expect(page.locator('#fx-preset')).toHaveValue('Lead echo')
  await page.keyboard.press('5')
  await expect(page.locator('#fx-delay')).toHaveAttribute('aria-pressed', 'false')
  const knob = page.locator('#fx-delay-time')
  await knob.focus()
  await page.keyboard.press('ArrowUp')
  await expect(knob).toHaveValue('380')
  await page.keyboard.press('d')
  await expect(page.locator('#fx-play')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('d')
  await page.keyboard.press('b')
  await expect(page.locator('#bypass')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(page.locator('#effects')).toBeFocused()
  await page.reload()
  await page.keyboard.press('Control+k')
  await page.getByRole('searchbox').fill('guitar effects')
  await page.keyboard.press('Enter')
  await expect(knob).toHaveValue('380')
  await expect(page.locator('#bypass')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('e')
  await page.keyboard.press('b')
  await expect(page.locator('#effects b')).toHaveText('2')
  await page.keyboard.press('e')
  await page.locator('#fx-reset').click()
  await expect(knob).toHaveValue('340')
  await expect(page.locator('.pedal [aria-pressed=true]')).toHaveCount(0)
})

test('drag and reset a knob on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/')
  await page.keyboard.press('e')
  const knob = page.locator('#fx-preamp-gain')
  const box = (await knob.boundingBox())!
  await page.mouse.move(box.x + 25, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 25, box.y - 20, { steps: 5 })
  await page.mouse.up()
  await expect(knob).toHaveValue('28')
  await page.keyboard.down('Shift')
  await page.mouse.move(box.x + 25, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 25, box.y - 20, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(knob).toHaveValue('31')
  await knob.dblclick()
  await expect(knob).toHaveValue('12')
  expect(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  await page.locator('#fx-done').click()
  await expect(page.locator('dialog')).toBeHidden()
})

test('render gain, tone, clipping and decaying tails with the browser audio engine', async ({ page }) => {
  // Offline rendering measures the same nodes without access to a microphone or speakers.
  await page.route('**/test-effects.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: stripTypeScriptTypes(readFileSync('src/effects.ts', 'utf8')),
    }),
  )
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/test-effects.js'
    const { Effects, defaultEffects, pedals }: typeof import('../src/effects.ts') = await import(path)
    const rate = 48000
    async function render(name: string, frequency = 200) {
      const settings = defaultEffects()
      for (const pedal of pedals) settings[pedal].on = name === pedal || name === 'bypass'
      settings.bypass = name === 'bypass'
      settings.equalizer.bass = 12
      settings.overdrive.drive = settings.distortion.drive = 80
      settings.overdrive.level = settings.distortion.level = -12
      settings.delay.time = 250
      const ctx = new OfflineAudioContext(2, rate * 2, rate)
      const board = new Effects(ctx, settings)
      const source = ctx.createBufferSource()
      source.buffer = ctx.createBuffer(1, rate / 5, rate)
      const samples = source.buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++)
        samples[i] = 0.02 * Math.sin((2 * Math.PI * i * frequency) / rate)
      source.connect(board.input)
      board.output.connect(ctx.destination)
      source.start()
      const data = (await ctx.startRendering()).getChannelData(0)
      board.disconnect()
      const rms = (start: number, end: number) => {
        const part = data.subarray(rate * start, rate * end)
        return Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / part.length)
      }
      return {
        main: rms(0.1, 0.2),
        gap: rms(0.21, 0.24),
        echo: rms(0.3, 0.4),
        tail: rms(0.55, 0.65),
        end: rms(1.8, 2),
      }
    }
    return {
      dry: await render('dry'),
      bypass: await render('bypass'),
      preamp: await render('preamp'),
      soft: await render('overdrive'),
      hard: await render('distortion'),
      bass: await render('equalizer', 80),
      high: await render('equalizer', 2000),
      delay: await render('delay'),
      reverb: await render('reverb'),
    }
  })
  expect(result.bypass).toEqual(result.dry)
  expect(result.dry.main).toBeCloseTo(0.01414, 4)
  expect(result.preamp.main).toBeGreaterThan(3 * result.dry.main)
  expect(result.soft.main).toBeGreaterThan(0.1)
  expect(result.hard.main).toBeGreaterThan(result.soft.main)
  expect(result.bass.main).toBeGreaterThan(result.high.main * 2)
  expect(result.delay.gap).toBeLessThan(0.00001)
  expect(result.delay.echo).toBeGreaterThan(result.delay.tail)
  expect(result.delay.tail).toBeGreaterThan(0.0002)
  expect(result.reverb.gap).toBeGreaterThan(0.00001)
  expect(result.reverb.tail).toBeGreaterThan(result.reverb.end * 10)
})
