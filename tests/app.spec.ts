import { test, expect } from '@playwright/test'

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
