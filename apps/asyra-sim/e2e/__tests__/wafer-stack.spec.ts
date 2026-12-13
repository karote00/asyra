import { test, expect, type Page } from '@playwright/test'
test.setTimeout(0)

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })

const saved = (page: Page) =>
  expect(page.getByTestId('persistence-status')).toContainText('Saved locally')

async function open(page: Page) {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/?example=pattern')
  await saved(page)
  await button(page, 'Two masks').click()
  await expect(
    page.getByRole('heading', { name: 'Aligned contacts' })
  ).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
}

async function edit(page: Page, name: string, value: string) {
  const field = page.getByLabel(name, { exact: true })

  await field.fill(value)
  await field.press('Enter')
}

test('runs and recovers the two-mask window and compares die sections', async ({
  page
}, info) => {
  const errors: string[] = []

  page.on('pageerror', (e) => errors.push(e.message))
  await open(page)
  await button(page, 'Layers').click()
  await button(page, 'Add film').click()
  await expect(page.getByLabel('Thickness 3 (nm)')).toHaveValue('100.00')
  await button(page, 'Undo').click()
  await expect(page.getByLabel('Thickness 3 (nm)')).toHaveCount(0)
  await button(page, 'Recipe').click()
  await edit(page, 'Offset X (µm)', '1')
  await button(page, 'Result').click()
  await expect(page.locator('.ps-reason')).toContainText('covered')
  await edit(page, 'Offset X (µm)', '0')
  const jump = page.getByLabel('Jump to step')

  await jump.selectOption('9')
  await expect(page.locator('.ps-caption')).toContainText('B Expose')
  await page.screenshot({ path: info.outputPath('exposure.png') })
  await button(page, 'Search').click()
  await button(page, 'Add probe').click()
  await expect(page.getByLabel('P3 X (µm)')).toBeVisible()
  await button(page, 'Remove P3').click()
  await button(page, 'Search 12 recipes').click()
  const matrix = page.getByRole('table', {
    name: 'Sampled yield by exposure and etch'
  })

  await expect(matrix.getByRole('button')).toHaveCount(12)
  await expect(page.getByText(/Recommended for mask B/)).toBeVisible()
  await expect(button(page, 'Preview 6.00 s, 180.00 s')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(page.locator('.ps-reason')).toContainText('Silicon is exposed')
  await button(page, 'Preview 5.00 s, 145.00 s').click()
  await expect(page.locator('.ps-reason')).toContainText('covered')
  await button(page, 'Pin selection').click()
  await button(page, 'Show best').click()
  await expect(page.locator('.ps-reason')).toContainText('Silicon is exposed')
  await page.screenshot({ path: info.outputPath('window.png') })
  await button(page, 'View wafer map').click()
  await button(page, 'Preview 6.00 s, 160.00 s').click()
  await expect(
    page.getByLabel('Die map').locator(':scope > g > rect')
  ).toHaveCount(57)
  await page.getByLabel('Inspect die').selectOption({ index: 0 })
  await page.screenshot({ path: info.outputPath('wafer.png') })
  await page.getByLabel('Wafer metric').selectOption('Etch rate')
  await expect(page.locator('.ps-wafer')).toContainText('96.31 nm/min')
  await page.getByLabel('Wafer metric').selectOption('Material left')
  await button(page, 'P2').click()
  await expect(page.locator('.ps-wafer')).toContainText('P2 width')
  await button(page, 'P2 - Y 0.250').click()
  await expect(page.locator('.ps-caption')).toContainText('Section Y 0.250')
  await button(page, 'Zoom in').click()
  await page.screenshot({ path: info.outputPath('section.png') })
  await saved(page)
  await page.reload()
  await button(page, 'Results').click()
  await page
    .getByRole('combobox', { name: 'Study', exact: true })
    .selectOption({ index: 1 })
  await expect(matrix.getByRole('button')).toHaveCount(12)
  await expect(page.getByText(/Recommended for mask B/)).toBeVisible()
  await button(page, 'Use this recipe').click()
  await expect(page.getByLabel('B etch (s)')).toHaveValue('180.00')
  await button(page, 'Undo').click()
  await expect(page.getByLabel('B etch (s)')).toHaveValue(
    '160.00, 145.00, 180.00, 200.00'
  )
  expect(errors).toEqual([])
})
test('edits both masks and keeps playback controls reachable on a phone', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await button(page, 'Edit mask A').click()
  await expect(page.getByLabel('Contact mask drawing')).toBeVisible()
  await edit(page, 'Width (µm)', '1.25')
  await button(page, 'Mask B').click()
  await expect(page.getByLabel('Width (µm)', { exact: true })).toHaveValue(
    '0.6250'
  )
  await edit(page, 'Width (µm)', '0.75')
  await button(page, 'Mask A').click()
  await expect(page.getByLabel('Width (µm)', { exact: true })).toHaveValue(
    '1.2500'
  )
  await button(page, 'Mask B').click()
  await expect(page.getByLabel('Width (µm)', { exact: true })).toHaveValue(
    '0.7500'
  )
  await expect(button(page, 'Mask B')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'View process').click()
  await page.getByLabel('Playback speed').selectOption('4')
  await page.getByLabel('Pause at each step').check()
  await page.getByRole('button', { name: /▶\s+Play/ }).click()
  await expect(page.getByLabel('Jump to step')).toHaveValue('1')
  await page.getByLabel('Jump to step').selectOption('11')
  await expect(page.locator('.ps-caption')).toContainText('B Etch')
  await expect(page.locator('.ps-play')).toBeInViewport()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: info.outputPath('phone.png') })
})
test('uses a retained single-mask recipe after switching to two masks', async ({
  page
}) => {
  await open(page)
  await button(page, 'Single mask').click()
  await button(page, 'Search').click()
  await button(page, 'Search 27 recipes').click()
  await expect(button(page, 'Use this recipe')).toBeVisible()
  await button(page, 'Recipe').click()
  await button(page, 'Two masks').click()
  await button(page, 'Results').click()
  await page
    .getByRole('combobox', { name: 'Study', exact: true })
    .selectOption({ index: 1 })
  await button(page, 'Use this recipe').click()
  await expect(page.getByLabel('Exposure (s)', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('plays the entire contact sequence on one spatial surface', async ({
  page
}, info) => {
  const errors: string[] = []

  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.install()
  await open(page)
  const scene = page.locator('.ps-host canvas')
  const canvas = await scene.elementHandle()
  const jump = page.getByLabel('Jump to step')
  const readings = page.getByLabel('At measurement point').locator('b')
  const transport = page.locator('.ps-play')
  const before = await transport.boundingBox()

  await page.getByLabel('Playback speed').selectOption('4')
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 1000)
  )
  await transport.locator('button').click()
  let last = 0
  // Midpoints in the 48 second presentation, independent of the physical clock.
  const marks = [
    1.5, 4, 7, 11, 17, 20.75, 22, 25.5, 28, 31, 35, 40, 45, 47, 48.1
  ]

  for (const [index, time] of marks.entries()) {
    const now = Math.round(time * 250)

    await page.clock.fastForward(now - last)
    last = now
    await expect(jump).toHaveValue(String(index))
    expect(await canvas.evaluate((node) => node.isConnected)).toBe(true)
    expect(await transport.boundingBox()).toEqual(before)
    if (index === 0) {
      await expect(readings.nth(1)).toHaveText('250.00 nm')
    }

    if (index === 7) {
      await expect(readings.nth(2)).toHaveText('80.00 nm')
    }

    if (index === 8) {
      await expect(readings.nth(2)).toHaveText('260.00 nm')
    }

    if (index === 11) {
      await page.screenshot({ path: info.outputPath('etch.png') })
    }
  }

  await expect(transport.locator('output')).toHaveText('Complete')
  await expect(readings.nth(0)).toHaveText('0.00 nm')
  await expect(readings.nth(1)).toHaveText('0.00 nm')
  await expect(readings.nth(2)).toHaveText('0.00 nm')
  await page.clock.resume()
  await page.setViewportSize({ width: 360, height: 740 })
  await button(page, 'Wafer').click()
  await expect(button(page, 'Inspect section')).toBeInViewport()
  await page.screenshot({ path: info.outputPath('small-wafer.png') })
  expect(errors).toEqual([])
})
