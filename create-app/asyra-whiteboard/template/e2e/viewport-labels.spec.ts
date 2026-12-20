import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

test('a label survives viewport eviction, workspace PNG capture and re-entry', async ({
  page
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Sticky note', exact: true }).click()
  await page.mouse.move(350, 240)
  await page.mouse.down()
  await page.mouse.move(550, 420)
  await page.mouse.up()
  const canvas = page.getByRole('application')

  await canvas.focus()
  await page.keyboard.press('Escape')

  const exportImage = async () => {
    const pending = page.waitForEvent('download')

    await page.getByRole('button', { name: 'Export PNG', exact: true }).click()

    return readFile(await (await pending).path())
  }

  const initial = await exportImage()
  // Measure the actual central glyphs, excluding the note's border.
  const ink = await page.evaluate(async (png) => {
    const bitmap = await createImageBitmap(
      await (await fetch('data:image/png;base64,' + png)).blob()
    )
    const image = document.createElement('canvas')

    image.width = bitmap.width
    image.height = bitmap.height
    const context = image.getContext('2d')

    if (!context) {
      throw new Error('No image decoder')
    }

    context.drawImage(bitmap, 0, 0)
    bitmap.close()
    const { data } = context.getImageData(
      image.width / 4,
      image.height / 4,
      image.width / 2,
      image.height / 2
    )
    let pixels = 0

    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 100 && data[i + 1] < 100 && data[i + 3] > 200) {
        pixels++
      }
    }

    return pixels
  }, initial.toString('base64'))

  expect(ink).toBeGreaterThan(20)
  const clip = { x: 365, y: 300, width: 170, height: 60 }
  const visible = await page.screenshot({ clip })

  const pan = (deltaX: number) =>
    canvas.dispatchEvent('wheel', {
      clientX: 600,
      clientY: 300,
      deltaX,
      bubbles: true,
      cancelable: true
    })

  await pan(2000)
  await expect
    .poll(async () => visible.equals(await page.screenshot({ clip })))
    .toBe(false)
  expect(initial.equals(await exportImage())).toBe(true)
  await pan(-2000)
  await expect
    .poll(async () => visible.equals(await page.screenshot({ clip })))
    .toBe(true)
})
