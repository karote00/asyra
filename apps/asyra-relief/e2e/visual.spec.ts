import { test, expect, type Locator } from '@playwright/test'
import { ready } from './desk'

async function distribution(view: Locator) {
  const source = (await view.screenshot()).toString('base64')

  return view.page().evaluate(async (encoded) => {
    const data = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(
      new Blob([data], { type: 'image/png' })
    )
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')

    if (!ctx) {
      throw new Error('Cannot read evidence')
    }

    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const samples: number[] = []

    for (let i = 0; i < pixels.length; i += 4 * 23) {
      samples.push((pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3)
    }

    samples.sort((a, b) => a - b)

    return [0.1, 0.5, 0.9].map((q) => samples[Math.floor(samples.length * q)])
  }, source)
}

test('transparent route and ruler layers preserve the dark raster and panel luminance', async ({
  page
}) => {
  await ready(page)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const map = page.getByRole('region', { name: 'Situation map' })
  const [low, median, high] = await distribution(map)

  expect(median).toBeLessThan(85)
  expect(high - low).toBeGreaterThan(15)
  const [, rail] = await distribution(page.locator('#trace'))

  expect(rail).toBeLessThan(45)
  const camera = page.locator('#flight')
  const [shadow, , light] = await distribution(camera)

  expect(light - shadow).toBeGreaterThan(20)
})

test('hiding the burn perimeter removes the color fill and reuses both map rasters', async ({
  page
}) => {
  await ready(page, '/?exercise=fire')
  const map = page.locator('#base canvas').first()

  const heat = () =>
    map.evaluate((element) => {
      const ctx = (element as HTMLCanvasElement).getContext('2d')

      if (!ctx) {
        throw new Error('Map raster absent')
      }

      const samples = ctx.getImageData(1320, 470, 80, 80).data
      let sum = 0

      for (let i = 0; i < samples.length; i += 4) {
        sum += samples[i] - samples[i + 2]
      }

      return sum / (80 * 80)
    })

  const enabled = await map.elementHandle()
  const warm = await heat()

  await page.getByRole('button', { name: 'Map layers' }).click()
  const toggle = page.getByLabel('Burn perimeter')

  await toggle.uncheck()
  const plain = await map.elementHandle()
  const cold = await heat()

  expect(warm - cold).toBeGreaterThan(70)
  await toggle.check()
  expect(await enabled.evaluate((el) => el.isConnected)).toBe(true)
  expect(await heat()).toBe(warm)
  await toggle.uncheck()
  expect(await plain.evaluate((el) => el.isConnected)).toBe(true)
  expect(await heat()).toBe(cold)
})
