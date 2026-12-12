import { test, expect } from '@playwright/test'
import { ready, button } from './desk'
import { zh } from '../src/i18n/zh-TW'
for (const [width, height] of [
  [390, 844],
  [820, 900],
  [1024, 768],
  [1920, 1080]
]) {
  test(
    'district geometry and household controls remain available at ' + width,
    async ({ page }, info) => {
      await page.setViewportSize({ width, height })
      await ready(page)
      await button(page, zh.Pause).click()
      await page.screenshot({
        fullPage: true,
        path: info.outputPath('fit-' + width + '.png')
      })

      const fits = () =>
        page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              'body,header,.bar,.foot,footer,.sheet,.speeds'
            )
          )
            .filter((el) => el.scrollWidth > el.clientWidth + 2)
            .map((el) => el.className || el.tagName)
        )

      expect(await fits()).toEqual([])
      for (const name of [
        'city',
        'floor',
        'orbital',
        'response',
        'section',
        'relay'
      ]) {
        const r = await page.locator('#' + name).boundingBox()

        expect(r?.height, name).toBeGreaterThanOrEqual(92)
      }

      await button(page, zh.Household).click()
      await expect(
        page.getByRole('region', { name: zh['Household plan'] })
      ).toBeVisible()
      expect(await fits()).toEqual([])
      await expect(button(page, zh['Run drill'])).toBeEnabled()
    }
  )
}
