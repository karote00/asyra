import { expect, test } from '@playwright/test'
import { selectionPaint } from './selection-paint'

for (const ratio of [1, 2]) {
  test.describe(`shape contours at DPR ${ratio}`, () => {
    test.use({ deviceScaleFactor: ratio })
    test('keeps every rounded corner smooth at normal and maximum zoom', async ({
      page
    }, info) => {
      await page.goto('/')
      await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
      await page.mouse.move(500, 400)
      await page.mouse.down()
      await page.mouse.move(560, 440)
      await page.mouse.up()
      const canvas = page.getByRole('application')

      await canvas.focus()
      await page.keyboard.press('Shift+Digit1')
      await expect(
        page.getByRole('navigation', { name: 'Zoom controls' })
      ).toContainText('800%')
      await expect.poll(async () => (await selectionPaint(page)).length).toBe(1)
      await expect(page.locator('[data-selection-outline]')).toHaveCount(0)
      await page.screenshot({ path: info.outputPath('selected-800.png') })
      let current = 8

      for (const zoom of [8, 4, 1]) {
        if (zoom !== current) {
          await canvas.dispatchEvent('wheel', {
            bubbles: true,
            cancelable: true,
            ctrlKey: true,
            clientX: 720,
            clientY: 500,
            deltaY: -100 * Math.log(zoom / current)
          })
        }

        await expect(
          page.getByRole('navigation', { name: 'Zoom controls' })
        ).toContainText(`${zoom * 100}%`)
        current = zoom
        const topLeft = await page
          .getByRole('button', { name: 'Resize top left', exact: true })
          .boundingBox()

        expect(topLeft).not.toBeNull()
        if (!topLeft) {
          throw new Error('Missing resize handle')
        }

        const x = topLeft.x + topLeft.width / 2,
          y = topLeft.y + topLeft.height / 2

        await page.mouse.click(100, 500)
        const png = await page.screenshot({
          path: info.outputPath(`corners-${zoom * 100}.png`),
          scale: 'css'
        })
        const error = await page.evaluate(
          async ({ png, x, y, zoom }) => {
            const image = new Image()

            image.src = 'data:image/png;base64,' + png
            await image.decode()
            const output = document.createElement('canvas')

            output.width = image.width
            output.height = image.height
            const context = output.getContext('2d')

            if (!context) {
              throw new Error('Screenshot decoder is unavailable')
            }

            context.drawImage(image, 0, 0)
            const pixels = context.getImageData(
              0,
              0,
              image.width,
              image.height
            ).data
            const radius = 8 * zoom,
              outer = radius + zoom
            let worst = 0

            for (const [cx, cy, start] of [
              [x + radius, y + radius, Math.PI],
              [x + 60 * zoom - radius, y + radius, -Math.PI / 2],
              [x + 60 * zoom - radius, y + 40 * zoom - radius, 0],
              [x + radius, y + 40 * zoom - radius, Math.PI / 2]
            ]) {
              for (let degrees = 5; degrees <= 85; degrees += 5) {
                const angle = start + (degrees * Math.PI) / 180
                let edge = 0

                for (
                  let r = Math.max(0, radius - zoom);
                  r <= outer + 3;
                  r += 0.1
                ) {
                  const px = Math.floor(cx + Math.cos(angle) * r),
                    py = Math.floor(cy + Math.sin(angle) * r)
                  const i = (py * image.width + px) * 4

                  if (
                    pixels[i] < 150 &&
                    pixels[i + 1] < 150 &&
                    pixels[i + 2] < 180
                  ) {
                    edge = r
                  }
                }

                worst = Math.max(worst, Math.abs(edge - outer))
              }
            }

            return { worst, zoom }
          },
          { png: png.toString('base64'), x, y, zoom }
        )

        expect(error.worst, JSON.stringify(error)).toBeLessThan(1.25)
        await info.attach(`corner-error-${zoom * 100}.json`, {
          body: JSON.stringify(error),
          contentType: 'application/json'
        })
        if (zoom === 8) {
          await page.screenshot({
            path: info.outputPath('corner-detail-top-left.png'),
            clip: { x: x - 10, y: y - 10, width: 100, height: 100 }
          })
          await page.screenshot({
            path: info.outputPath('corner-detail-bottom-right.png'),
            clip: {
              x: x + 60 * zoom - 90,
              y: y + 40 * zoom - 90,
              width: 100,
              height: 100
            }
          })
        }

        await page.mouse.click(x + 30 * zoom, y + 20 * zoom)
      }
    })
  })
}
