import { test, expect } from '@playwright/test'
import { ready } from './desk'

for (const [width, height] of [
  [390, 844],
  [1024, 768],
  [1920, 1080]
]) {
  test(
    'camera, controls and map remain accessible at ' + width,
    async ({ page }, info) => {
      await page.setViewportSize({ width, height })
      await ready(page, '/?exercise=fire')
      await page.getByRole('button', { name: 'Pause', exact: true }).click()
      await page.screenshot({
        fullPage: true,
        path: info.outputPath('review-' + width + '.png')
      })
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )

      expect(overflow).toBeLessThanOrEqual(1)
      const map = page.locator('#map')
      const bounds = await map.boundingBox()

      expect(bounds?.height).toBeGreaterThan(400)
      await expect(
        page.getByRole('button', { name: 'Helix 04', exact: true })
      ).toBeVisible()
      const missing = page.getByRole('button', { name: 'Open Missing hikers' })

      await missing.scrollIntoViewIfNeeded()
      expect(
        await missing.evaluate((element) => {
          const box = element.getBoundingClientRect()

          return element.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2
            )
          )
        })
      ).toBe(true)
      await missing.click()
      await expect(page.getByLabel('Exercise note')).toBeVisible()
      await page.getByRole('button', { name: 'Replay event' }).click()
      await expect(
        page.getByRole('region', { name: 'Playback' })
      ).toContainText('09:06:01')
      await page.getByRole('button', { name: 'All reports' }).click()
      await page.getByRole('button', { name: 'All cameras' }).click()
      await expect(
        page.getByRole('button', { name: 'Single camera' })
      ).toBeEnabled()
      await page.getByRole('button', { name: 'Map layers' }).click()
      await page.getByLabel('Weather grid').check()
      await page.getByRole('button', { name: 'Map layers' }).click()
      await expect(page.getByText('Air temperature')).toBeVisible()
      await page.screenshot({
        fullPage: true,
        path: info.outputPath('multiple-' + width + '.png')
      })
      const focused = await missing.evaluate((element) => {
        const box = element.getBoundingClientRect()

        return element.contains(
          document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2
          )
        )
      })

      expect(focused).toBe(true)
      const key = await page
        .getByRole('region', { name: 'Weather grid' })
        .boundingBox()
      const pin = await missing.boundingBox()

      expect(
        key &&
          pin &&
          (key.x + key.width <= pin.x || key.y + key.height <= pin.y)
      ).toBe(true)
    }
  )
}
