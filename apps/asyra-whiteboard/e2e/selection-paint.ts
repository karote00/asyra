import type { Page } from '@playwright/test'

/** Observe the real engine pixels; exclude HTML chrome only during capture. */
export async function selectionPaint(page: Page) {
  const png = await page.screenshot({
    style:
      'body * { visibility: hidden !important; } canvas { visibility: visible !important; }',
    scale: 'css'
  })

  return page.evaluate(async (png) => {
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
    const { data } = context.getImageData(0, 0, image.width, image.height)
    const mask = new Uint8Array(image.width * image.height)

    for (let i = 0; i < mask.length; i++) {
      const k = i * 4

      mask[i] = Number(
        data[k] < 215 &&
          data[k + 2] - data[k] > 35 &&
          data[k + 2] - data[k + 1] > 15
      )
    }

    const boxes: { x: number; y: number; width: number; height: number }[] = []

    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) {
        continue
      }

      const pending = [i]

      mask[i] = 0
      let minX = image.width,
        minY = image.height,
        maxX = 0,
        maxY = 0,
        count = 0

      while (pending.length) {
        const index = pending.pop() as number
        const x = index % image.width,
          y = Math.floor(index / image.width)

        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
        count++
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx,
              ny = y + dy,
              next = ny * image.width + nx

            if (
              nx >= 0 &&
              nx < image.width &&
              ny >= 0 &&
              ny < image.height &&
              mask[next]
            ) {
              mask[next] = 0
              pending.push(next)
            }
          }
        }
      }

      if (count > 4) {
        boxes.push({
          x: minX,
          y: minY,
          width: maxX - minX + 1,
          height: maxY - minY + 1
        })
      }
    }

    return boxes.sort((a, b) => a.x - b.x)
  }, png.toString('base64'))
}
