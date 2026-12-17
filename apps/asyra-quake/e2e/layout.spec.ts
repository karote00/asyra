import { test, expect, type Page } from '@playwright/test'
import { ready, button } from './desk'
import { zh } from '../src/i18n/zh-TW'

// The resize observer updates the drawing buffer after the layout changes.
// Wait for that buffer before measuring the pixels presented by the browser.
async function citySized(page: Page) {
  await page.waitForFunction(() => {
    const city = document.getElementById('city')
    const canvas = city?.querySelector('canvas')

    return (
      city &&
      canvas &&
      city.clientWidth > 1 &&
      city.clientHeight > 1 &&
      canvas.width === city.clientWidth &&
      canvas.height === city.clientHeight
    )
  })
}

// A software-rendered screenshot can take longer than the default matcher
// deadline. The process guard still bounds a missing presentation.
const presented = expect.configure({ timeout: 0 })

async function surface(page: Page, id: string) {
  const encoded = (await page.locator('#' + id).screenshot()).toString('base64')

  const anchor = await page.locator('#pins button').first().boundingBox()
  const city = await page.locator('#city').boundingBox()
  const roofCenter =
    anchor && city
      ? {
          x: anchor.x + anchor.width / 2 - city.x,
          y: anchor.y + anchor.height - city.y
        }
      : null

  return page.evaluate(
    async ({ data, roofCenter }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const img = await createImageBitmap(
        new Blob([bytes], { type: 'image/png' })
      )
      const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d')

      if (!ctx) {
        throw new Error('Canvas unavailable')
      }

      ctx.drawImage(img, 0, 0)
      const pixels = ctx.getImageData(0, 0, img.width, img.height).data
      let light = 0,
        roof = 0,
        room = 0

      for (let i = 0; i < pixels.length; i += 4) {
        if (
          Math.abs(pixels[i] - 23) < 4 &&
          Math.abs(pixels[i + 1] - 75) < 4 &&
          Math.abs(pixels[i + 2] - 80) < 4
        ) {
          room++
        }

        const x = (i / 4) % img.width
        const y = Math.floor(i / (4 * img.width))

        if (
          roofCenter &&
          Math.abs(roofCenter.x - x) < 36 &&
          y > roofCenter.y + 5 &&
          y < roofCenter.y + 70 &&
          pixels[i + 2] > pixels[i + 1] + 12 &&
          pixels[i + 1] > 130 &&
          pixels[i] < 120
        ) {
          roof++
        }

        if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 500) {
          light++
        }
      }

      return {
        roof,
        light: (light * 4) / pixels.length,
        selected: (room * 4) / pixels.length
      }
    },
    { data: encoded, roofCenter }
  )
}

test('district and residential views share the same seven runtime lifetimes', async ({
  page
}, info) => {
  await ready(page)
  await expect(
    page.getByRole('button', { name: zh['FPS by view'] })
  ).toContainText('FPS')
  await expect(page.locator('iframe:visible')).toHaveCount(6)
  await page.screenshot({ path: info.outputPath('district.png') })
  const frames = page.frames()

  await button(page, zh.Household).click()
  await expect(page.locator('iframe:visible')).toHaveCount(3)
  await expect(
    page.getByRole('region', { name: zh['Household plan'] })
  ).toBeVisible()
  await citySized(page)
  await presented
    .poll(async () => (await surface(page, 'city')).light)
    .toBeGreaterThan(0.04)
  await presented
    .poll(async () => (await surface(page, 'floor')).selected)
    .toBeGreaterThan(0.06)
  await presented
    .poll(async () => (await surface(page, 'city')).roof)
    .toBeGreaterThan(500)
  await page.screenshot({ path: info.outputPath('home.png') })
  await page.setViewportSize({ width: 1160, height: 810 })
  await citySized(page)
  await presented
    .poll(async () => (await surface(page, 'floor')).selected)
    .toBeGreaterThan(0.06)
  await button(page, zh['District twin']).click()
  await expect(page.locator('iframe:visible')).toHaveCount(6)
  await citySized(page)
  await presented
    .poll(async () => (await surface(page, 'city')).light)
    .toBeGreaterThan(0.04)
  await presented
    .poll(async () => (await surface(page, 'floor')).selected)
    .toBeGreaterThan(0.06)
  expect(page.frames().every((f) => frames.includes(f))).toBe(true)
})
test('grid surfaces retain the contrast of their dark host in screen pixels', async ({
  page
}) => {
  await ready(page)
  await button(page, zh.Pause).click()
  for (const id of ['time', 'relay', 'response', 'section']) {
    expect((await surface(page, id)).light, id).toBeLessThan(0.12)
  }
})
