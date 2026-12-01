import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('image bytes survive reload, portable import into a clean client and PNG export', async ({
  page,
  browser
}, testInfo) => {
  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')

    canvas.width = 80
    canvas.height = 40
    const context = canvas.getContext('2d')

    if (!context) {
      throw new Error('No fixture canvas')
    }

    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 40, 40)
    context.fillStyle = '#0000ff'
    context.fillRect(40, 0, 40, 40)

    return canvas.toDataURL('image/png').split(',')[1] ?? ''
  })

  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  await page.getByLabel('Add image', { exact: true }).setInputFiles({
    name: 'two-colors.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64')
  })
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('80')
  const handle = await page
    .getByRole('button', { name: 'Resize top left', exact: true })
    .boundingBox()

  expect((handle?.x ?? 0) + (handle?.width ?? 0) / 2).toBeCloseTo(
    720 - (80 * 1.2) / 2,
    0
  )
  expect((handle?.y ?? 0) + (handle?.height ?? 0) / 2).toBeCloseTo(
    500 - (40 * 1.2) / 2,
    0
  )
  await page.getByLabel('Width', { exact: true }).fill('320')
  await page.getByLabel('Height', { exact: true }).fill('160')
  await page.getByLabel('Height', { exact: true }).press('Enter')
  await expect(
    page.getByRole('button', { name: 'Save status', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Insert image', exact: true })
  ).toBeVisible()
  const download = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export JSON', exact: true }).click()
  const file = testInfo.outputPath('image-board.json')

  await (await download).saveAs(file)
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 }
  })

  try {
    const other = await context.newPage()

    await other.goto(new URL(page.url()).origin)
    const initial = other.url()

    await other.getByLabel('Import JSON', { exact: true }).setInputFiles(file)
    await expect(other).not.toHaveURL(initial)
    await expect(
      other.getByRole('button', { name: 'Export PNG', exact: true })
    ).toBeVisible()
    const png = other.waitForEvent('download')

    await other.getByRole('button', { name: 'Export PNG', exact: true }).click()
    const pngPath = testInfo.outputPath('image-board.png')

    await (await png).saveAs(pngPath)
    const bytes = await readFile(pngPath)
    const pixels = await other.evaluate(async (base64) => {
      const image = new Image()

      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')

      canvas.width = image.width
      canvas.height = image.height
      const c = canvas.getContext('2d')

      if (!c) {
        throw new Error('No inspection canvas')
      }

      c.drawImage(image, 0, 0)

      return [
        Array.from(
          c.getImageData(image.width / 4, image.height / 2, 1, 1).data
        ),
        Array.from(
          c.getImageData((image.width * 3) / 4, image.height / 2, 1, 1).data
        )
      ]
    }, bytes.toString('base64'))

    expect(pixels).toEqual([
      [255, 0, 0, 255],
      [0, 0, 255, 255]
    ])
    await other.screenshot({
      path: testInfo.outputPath('image-board.png-screen.png')
    })
  } finally {
    await context.close()
  }

  expect(errors).toEqual([])
})
