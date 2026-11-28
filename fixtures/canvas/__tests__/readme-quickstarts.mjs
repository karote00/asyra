import test from 'node:test'
import { expect } from '@playwright/test'
import { withConsumer } from './packed-consumer.mjs'

test('packed Design plays the JavaScript quickstart shipped in its README', async () => {
  await withConsumer(
    ['sdk/canvas', 'sdk/design'],
    '@asyra/design/README.md',
    async (page) => {
      const frame = page.frameLocator('#board iframe')

      await frame.getByTestId('tool-rectangle').click()
      const box = await page.locator('#board iframe').boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2

      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 40, y + 30, { steps: 4 })
      await page.mouse.up()
      await expect(
        frame.locator('[data-layer-element-id^="rect-"]')
      ).toHaveCount(1)
    }
  )
})

test('simulation plays the example shipped in its README', async () => {
  await withConsumer(
    ['sdk/canvas', 'sdk/simulation'],
    '@asyra/simulation/README.md',
    async (page) => {
      await expect
        .poll(() =>
          page
            .locator('canvas')
            .first()
            .evaluate((canvas) => {
              const context = canvas.getContext('2d')

              return [2, 102].map(
                (x) => context.getImageData(x, 12, 1, 1).data[3]
              )
            })
        )
        .toEqual([0, 255])
    }
  )
})
