import { test, expect } from '@playwright/test'
import { ready } from './desk'

test('the map remains responsive through camera changes and map edits', async ({
  page
}, info) => {
  await ready(page)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await expect(button('Frame performance')).toContainText('FPS')
  await page.evaluate(() => {
    const stamps: number[] = []

    function sample(time: number) {
      stamps.push(time)
      requestAnimationFrame(sample)
    }

    requestAnimationFrame(sample)
    Object.assign(window, { exerciseSamples: stamps })
  })
  const windows: Record<string, unknown>[] = []

  async function measure(label: string, run: () => Promise<void>) {
    const start = await page.evaluate(() => performance.now())

    await run()
    const data = await page.evaluate(async (from) => {
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const ticks = (
        window as unknown as Window & { exerciseSamples: number[] }
      ).exerciseSamples
      const samples = ticks.slice(
        Math.max(0, ticks.findIndex((s) => s >= from) - 1)
      )
      const gaps = samples.slice(1).map((s, i) => s - samples[i])

      return {
        count: gaps.length,
        peak: Math.max(...gaps),
        over25: gaps.filter((gap) => gap > 25).length,
        elapsed: performance.now() - from
      }
    }, start)

    expect(data.count).toBeGreaterThan(0)
    windows.push({ label, ...data })
  }

  await measure('open', async () => {
    await button('All cameras').click()
    await expect(button('Single camera')).toBeEnabled()
  })
  await measure('change view', async () => {
    await button('Scout 02').click()
    await button('Zoom in').click()
    await button('Reset map').click()
    await button('Helix 01').click()
  })
  await measure('toggle layers', async () => {
    await button('Map layers').click()
    await page.getByLabel('Weather grid').check()
    await page.getByLabel('Flood extent').uncheck()
    await page.getByLabel('Flood extent').check()
    await button('Map layers').click()
  })
  await measure('close', async () => {
    await button('Single camera').click()
    await expect(button('All cameras')).toBeEnabled()
  })
  await info.attach('transition intervals', {
    body: JSON.stringify(windows),
    contentType: 'application/json'
  })
  process.stdout.write(JSON.stringify(windows) + '\n')
})
