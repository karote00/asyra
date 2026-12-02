import { expect, type Page } from '@playwright/test'

export async function expectFillPaint(page: Page, opacity: number) {
  await expect
    .poll(
      async () => {
        const png = await page.screenshot()

        return page.evaluate(
          async ({ png, opacity }) => {
            const image = new Image()

            image.src = 'data:image/png;base64,' + png
            await image.decode()
            const canvas = document.createElement('canvas')

            canvas.width = image.width
            canvas.height = image.height
            const context = canvas.getContext('2d')

            if (!context) {
              throw new Error('Screenshot decoder is unavailable')
            }

            context.drawImage(image, 0, 0)
            const background = context.getImageData(340, 220, 1, 1).data
            const color = [245, 158, 11]

            return [
              [400, 280],
              [480, 320],
              [560, 360]
            ].every(([x, y]) => {
              const pixel = context.getImageData(x, y, 1, 1).data

              return color.every(
                (channel, i) =>
                  Math.abs(
                    pixel[i] -
                      (channel * opacity + background[i] * (1 - opacity))
                  ) <= 3
              )
            })
          },
          { png: png.toString('base64'), opacity }
        )
      },
      { message: `Canvas fill must render orange at ${opacity * 100}% opacity` }
    )
    .toBe(true)
}
