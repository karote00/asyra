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
  await expect(
    page.getByRole('status', { name: 'Board objects' })
  ).toContainText('1 objects')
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

test('a hollow shape accepts an interior click and inline text editing', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page)
  await page.getByRole('button', { name: 'Hide fill', exact: true }).click()
  await page.mouse.click(720, 460)
  await page.mouse.click(480, 320)
  const show = page.getByRole('button', { name: 'Show fill', exact: true })

  await expect(show).toBeVisible()
  await page.mouse.dblclick(480, 320)
  const editor = page.getByRole('textbox', { name: 'Edit text', exact: true })

  await expect(editor).toBeFocused()
  await editor.fill('Whiteboard note')
  await editor.press('ControlOrMeta+Enter')
  await expect(editor).toHaveCount(0)
  await expect(show).toBeVisible()
  await page.screenshot({ path: info.outputPath('hollow-label.png') })
  await page.mouse.dblclick(480, 320)
  await expect(editor).toHaveValue('Whiteboard note')
})

test('multi-selection distinguishes shared and mixed properties through edits and Undo', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page)
  await rectangle(page, 650)
  const style = page.getByLabel('Border style', { exact: true })
  const width = page.getByLabel('Width', { exact: true })
  const x = page.getByLabel('X', { exact: true })

  await style.selectOption('dashed')
  await page.getByRole('application').focus()
  await page.keyboard.press('ControlOrMeta+a')
  await expect(width).toHaveValue('240')
  await expect(x).toHaveAttribute('placeholder', 'Mixed')
  await expect(style.locator('option:checked')).toHaveText('Mixed')
  await page.screenshot({ path: info.outputPath('mixed-fields.png') })
  await width.fill('180')
  await width.press('Enter')
  await expect(width).toHaveValue('180')
  await expect(style).toHaveValue('')
  await style.selectOption('solid')
  await expect(style).toHaveValue('solid')
  const undo = page.getByRole('button', { name: 'Undo', exact: true })

  await undo.click()
  await expect(style.locator('option:checked')).toHaveText('Mixed')
  await expect(width).toHaveValue('180')
  await undo.click()
  await expect(width).toHaveValue('240')
  await expect(x).toHaveAttribute('placeholder', 'Mixed')
})

test('arrow selections expose stroke and overall opacity without fill controls', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page)
  const fill = page.getByLabel('Fill hex', { exact: true })
  const opacity = page.getByLabel('Opacity', { exact: true })
  const eye = page.getByRole('button', { name: /^(Show|Hide) fill$/ })
  const fillOpacity = page.getByLabel('Fill opacity', { exact: true })
  const stroke = page.getByLabel('Border style', { exact: true })

  async function expectStrokeControls() {
    await expect(stroke).toBeVisible()
    await expect(opacity).toBeVisible()
    await expect(fill).toHaveCount(0)
    await expect(eye).toHaveCount(0)
    await expect(fillOpacity).toHaveCount(0)
  }

  await expect(fill).toBeVisible()
  await page.getByRole('button', { name: 'Arrow', exact: true }).click()
  await page.mouse.move(300, 500)
  await page.mouse.down()
  await page.mouse.move(680, 500, { steps: 4 })
  await page.mouse.up()
  await expectStrokeControls()
  await stroke.selectOption('dashed')
  await opacity.fill('65')
  await opacity.press('Enter')
  await expect(opacity).toHaveValue('65')
  await expect(stroke).toHaveValue('dashed')
  await page.screenshot({ path: info.outputPath('arrow-properties.png') })
  await page.getByRole('application').focus()
  await page.keyboard.press('ControlOrMeta+a')
  await expect(opacity).toHaveAttribute('placeholder', 'Mixed')
  await expectStrokeControls()
  await page.mouse.click(450, 300)
  await expect(fill).toBeVisible()
  await expect(eye).toBeVisible()
  await expect(fillOpacity).toBeVisible()
})
