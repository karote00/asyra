import { selectionPaint } from './selection-paint'
import { expect, test, type Page } from '@playwright/test'

async function hasPreviewBorder(page: Page, x: number, y: number) {
  const png = await page.screenshot()

  return page.evaluate(
    async ({ png, x, y }) => {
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
      const pixels = context.getImageData(x - 1, y - 1, 3, 3).data

      for (let i = 0; i < pixels.length; i += 4) {
        if (
          pixels[i] < 120 &&
          pixels[i + 1] > 80 &&
          pixels[i + 1] < 200 &&
          pixels[i + 2] > 200
        ) {
          return true
        }
      }

      return false
    },
    { png: png.toString('base64'), x, y }
  )
}

async function rectangle(page: Page, x: number) {
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(x, 250)
  await page.mouse.down()
  await page.mouse.move(x + 100, 350, { steps: 3 })
  await page.mouse.up()
}

test('live additive marquee uses the registered overlay and keeps the first object fixed', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page, 200)
  await rectangle(page, 500)
  await rectangle(page, 800)
  await page.mouse.click(250, 300)
  await page.keyboard.down('Shift')
  await page.mouse.move(450, 200)
  await page.mouse.down()
  await page.mouse.move(650, 400, { steps: 5 })
  await expect(
    page.getByRole('button', { name: 'Group selection', exact: true })
  ).toBeVisible()
  await expect.poll(async () => (await selectionPaint(page)).length).toBe(1)
  await expect(page.locator('[data-drawing-preview]')).toHaveCount(1)
  await expect(page.locator('svg[data-drawing-preview]')).toHaveCount(0)

  expect(Math.abs((await selectionPaint(page))[0].x - 200)).toBeLessThanOrEqual(
    1
  )
  await expect.poll(() => hasPreviewBorder(page, 650, 400)).toBe(true)
  await page.screenshot({ path: info.outputPath('live-marquee.png') })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(page.locator('[data-drawing-preview]')).toHaveCount(0)
  await expect.poll(() => hasPreviewBorder(page, 450, 200)).toBe(false)
  const selected = (await selectionPaint(page))[0]

  expect(Math.abs(selected.x - 200)).toBeLessThanOrEqual(2)
  expect(Math.abs(selected.width - 400)).toBeLessThanOrEqual(2)
  await page.keyboard.press('Delete')
  await expect(
    page.getByRole('status', { name: 'Board objects' })
  ).toContainText('1 objects')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Group selection', exact: true })
  ).toBeVisible()
  await expect.poll(async () => (await selectionPaint(page)).length).toBe(1)
  expect(Math.abs((await selectionPaint(page))[0].x - 200)).toBeLessThanOrEqual(
    1
  )
})

test('middle-button pan and history interruption share the native input lifecycle', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page, 300)
  await page.mouse.move(600, 500)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(700, 550, { steps: 5 })
  await page.mouse.up({ button: 'middle' })
  await expect
    .poll(async () => Math.abs((await selectionPaint(page))[0].x - 400))
    .toBeLessThanOrEqual(1)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(600, 500, { steps: 5 })
  await page.mouse.up({ button: 'middle' })
  await page.mouse.move(350, 300)
  await page.mouse.down()
  await page.mouse.move(500, 400, { steps: 5 })
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('450')
  await page.keyboard.press('Control+z')
  await page.mouse.up()
  await expect(
    page.getByRole('status', { name: 'Board objects' })
  ).toContainText('0 objects')
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('300')
  await page.screenshot({ path: info.outputPath('history-interruption.png') })
})
