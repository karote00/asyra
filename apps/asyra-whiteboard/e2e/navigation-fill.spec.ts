import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { expectFillPaint } from './helpers/fill-paint'

async function rectangle(page: Page, x = 360) {
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(x, 240)
  await page.mouse.down()
  await page.mouse.move(x + 240, 400)
  await page.mouse.up()
}

test('object navigation is an explicit compact entry with keyboard dismissal and off-screen reveal', async ({
  page
}, info) => {
  await page.goto('/')
  const entry = page.getByRole('button', {
    name: 'Browse objects',
    exact: true
  })

  await expect(entry).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Next object', exact: true })
  ).toHaveCount(0)
  const closed = await page
    .getByRole('navigation', { name: 'Object navigation' })
    .boundingBox()

  expect(closed?.width).toBeLessThanOrEqual(48)
  await entry.click()
  const dialog = page.getByRole('dialog', { name: 'Objects', exact: true })

  await expect(
    dialog.getByText('No objects yet', { exact: true })
  ).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Next object', exact: true })
  ).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(entry).toBeFocused()
  await rectangle(page)
  const x = page.getByLabel('X', { exact: true })

  await x.fill('5000')
  await x.press('Enter')
  await entry.click()
  await dialog.getByRole('button', { name: 'Next object', exact: true }).click()
  await expect(dialog.getByText('1 of 1', { exact: true })).toBeVisible()
  await expect(dialog.getByText('rectangle', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('objects-open-desktop.png') })
  await page.keyboard.press('Escape')
  const selection = await page.locator('[data-selection-outline]').boundingBox()

  expect(selection?.x).toBeGreaterThan(0)
  expect((selection?.x ?? 1440) + (selection?.width ?? 0)).toBeLessThan(1440)
  await page.screenshot({ path: info.outputPath('objects-closed-desktop.png') })
  await page.setViewportSize({ width: 320, height: 568 })
  await entry.click()
  const bounds = await dialog.boundingBox()

  expect(bounds?.x).toBeGreaterThanOrEqual(12)
  expect((bounds?.x ?? 320) + (bounds?.width ?? 0)).toBeLessThanOrEqual(308)
  expect((bounds?.y ?? 568) + (bounds?.height ?? 0)).toBeLessThanOrEqual(556)
  await page.screenshot({ path: info.outputPath('objects-open-narrow.png') })
  await dialog
    .getByRole('button', { name: 'Close object navigation', exact: true })
    .click()
  await expect(entry).toBeFocused()
  await page.goto(page.url() + '&readonly=1')
  await entry.click()
  await dialog.getByRole('button', { name: 'Next object', exact: true }).click()
  await expect(dialog.getByText('1 of 1', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(entry).toBeFocused()
  await expect(
    page.getByRole('button', { name: 'Hide fill', exact: true })
  ).toHaveCount(0)
})

test('fill eye controls preserve color and opacity through history and reload', async ({
  page
}, info) => {
  const errors: string[] = []

  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text())
    }
  })
  await page.goto('/')
  await rectangle(page)
  const color = page.getByLabel('Fill hex', { exact: true })
  const opacity = page.getByLabel('Fill opacity', { exact: true })

  await color.fill('#f59e0b')
  await color.press('Enter')
  await opacity.fill('35')
  await opacity.press('Enter')
  await expectFillPaint(page, 0.35)
  await page.getByRole('button', { name: 'Hide fill', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'No fill', exact: true })
  ).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Show fill', exact: true })
  ).toBeVisible()
  await expect(color).toHaveValue('#f59e0b')
  await expect(opacity).toHaveValue('35')
  await expectFillPaint(page, 0)
  await page.screenshot({ path: info.outputPath('fill-hidden.png') })
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Hide fill', exact: true })
  ).toBeVisible()
  await expectFillPaint(page, 0.35)
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await page.evaluate(async () => {
    const owner = '/e2e/helpers/render-counters.ts'
    const { observeRenderCounters } = await import(owner)

    observeRenderCounters()
  })
  await expect(page.getByLabel('Object navigation')).toContainText('1 objects')
  await page.mouse.click(480, 320)
  await expect(
    page.getByRole('button', { name: 'Show fill', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Show fill', exact: true }).click()
  await expect(color).toHaveValue('#f59e0b')
  await expect(opacity).toHaveValue('35')
  expect(errors).toEqual([])
  try {
    await expectFillPaint(page, 0.35)
  } finally {
    await info.attach('fill-render-counters', {
      contentType: 'application/json',
      body: JSON.stringify(
        await page.evaluate(async () => {
          const owner = '/e2e/helpers/render-counters.ts'
          const { readRenderCounters } = await import(owner)

          return readRenderCounters()
        })
      )
    })
  }

  const pending = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  const file = info.outputPath('fill-visible-export.png')

  await (await pending).saveAs(file)
  const pixel = await page.evaluate(
    async (png) => {
      const image = new Image()

      image.src = 'data:image/png;base64,' + png
      await image.decode()
      const canvas = document.createElement('canvas')

      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')

      if (!context) {
        throw new Error('Snapshot decoder unavailable')
      }

      context.drawImage(image, 0, 0)

      return [
        ...context.getImageData(image.width / 2, image.height / 2, 1, 1).data
      ]
    },
    (await readFile(file)).toString('base64')
  )

  expect(pixel).toEqual([252, 221, 170, 255])
  await page.screenshot({ path: info.outputPath('fill-visible.png') })
})

test('mixed fill visibility shows all fills without flattening independent styles', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page)
  const color = page.getByLabel('Fill hex', { exact: true })
  const opacity = page.getByLabel('Fill opacity', { exact: true })

  await color.fill('#f59e0b')
  await color.press('Enter')
  await opacity.fill('35')
  await opacity.press('Enter')
  await page.getByRole('button', { name: 'Hide fill', exact: true }).click()
  await rectangle(page, 650)
  await color.fill('#2563eb')
  await color.press('Enter')
  await opacity.fill('80')
  await opacity.press('Enter')
  await page.getByRole('application').focus()
  await page.keyboard.press('ControlOrMeta+a')
  const show = page.getByRole('button', { name: 'Show fill', exact: true })

  await expect(show).toHaveAttribute('aria-pressed', 'mixed')
  await expect(color).toHaveAttribute('placeholder', 'Mixed')
  await expect(opacity).toHaveAttribute('placeholder', 'Mixed')
  await page.screenshot({ path: info.outputPath('fill-mixed.png') })
  await show.click()
  await expect(
    page.getByRole('button', { name: 'Hide fill', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await expectFillPaint(page, 0.35)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(show).toHaveAttribute('aria-pressed', 'mixed')
  await expectFillPaint(page, 0)
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await page.mouse.click(1000, 700)
  await page.mouse.click(480, 320)
  await expect(color).toHaveValue('#f59e0b')
  await expect(opacity).toHaveValue('35')
  await page.mouse.click(770, 320)
  await expect(color).toHaveValue('#2563eb')
  await expect(opacity).toHaveValue('80')
})
