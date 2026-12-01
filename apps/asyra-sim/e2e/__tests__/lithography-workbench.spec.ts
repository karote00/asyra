import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function open(page: Page) {
  await page.goto('/?example=lithography')
  await expect(
    page.getByRole('button', { name: 'Run lithography' })
  ).toBeEnabled()
}

async function solve(page: Page) {
  await page.getByRole('button', { name: 'Run lithography' }).click()
  await expect(
    page.getByRole('button', { name: 'Development', exact: true })
  ).toBeEnabled()
  await page.getByRole('button', { name: 'Development', exact: true }).click()
}

async function edit(page: Page, name: string, value: string) {
  const input = page.getByLabel(name, { exact: true })

  await input.fill(value)
  await input.press('Enter')
}

test('L06 compares all four stages after changing phase, exposure and development', async ({
  page
}, info) => {
  await open(page)
  await page.screenshot({ path: info.outputPath('optical-placement.png') })
  await solve(page)
  const reading = page.getByLabel('Optical reading'),
    width = page.getByLabel('Developed widths')

  await expect(width).toContainText(/Bottom opening\s*[\d.]+ µm/)
  const first = await page.getByTestId('developed-resist').getAttribute('d')

  if (!first) {
    throw new Error('Missing developed boundary')
  }

  await page.screenshot({ path: info.outputPath('developed-opening.png') })
  for (const [stage, unit] of [
    ['Projection', 'W/m²'],
    ['Absorption', 'MW/m³'],
    ['Exposure', 'J/m²']
  ]) {
    await page.getByRole('button', { name: stage, exact: true }).click()
    await expect(reading).toContainText(unit)
    if (stage === 'Exposure') {
      await page.screenshot({ path: info.outputPath('resist-exposure.png') })
    }
  }

  await edit(page, 'Relative phase (°)', '90')
  await edit(page, 'Exposure (s)', '2.5')
  await edit(page, 'Development (s)', '3.5')
  await solve(page)
  await expect(page.getByTestId('developed-resist')).not.toHaveAttribute(
    'd',
    first
  )
  await expect(
    page.getByLabel('Retained exposure').locator('option')
  ).toHaveCount(3)
})
test('L06 preserves dose and developed geometry across playback rates and seeks', async ({
  page
}) => {
  let workers = 0

  page.on('worker', (w) => {
    if (w.url().includes('lithography.worker')) {
      workers++
    }
  })
  await open(page)
  await solve(page)
  const geometry = await page.getByTestId('developed-resist').getAttribute('d')

  if (!geometry) {
    throw new Error('Missing developed boundary')
  }

  await page.getByRole('button', { name: 'Exposure', exact: true }).click()
  const dose = await page.getByLabel('Optical reading').innerText()

  await page.getByLabel('Optical playback speed').selectOption('4')
  await page.getByRole('button', { name: 'Play process', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Replay process' })
  ).toBeVisible()
  await expect(page.getByTestId('developed-resist')).toHaveAttribute(
    'd',
    geometry
  )
  await page.getByRole('button', { name: 'Exposure', exact: true }).click()
  await expect(page.getByLabel('Optical reading')).toHaveText(dose)
  expect(workers).toBe(1)
})
test('L06 reopens stationary and scanned results inside the encoded project budget', async ({
  page
}) => {
  await open(page)
  await solve(page)
  await page.getByText('Projection heads and scan', { exact: true }).click()
  await edit(page, 'Scan speed (µm/s)', '0.5')
  await solve(page)
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await expect(
    page.getByLabel('Retained exposure').locator('option')
  ).toHaveCount(3)
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  const download = page.waitForEvent('download')

  await page
    .getByRole('button', { name: 'Export project', exact: true })
    .click()
  const path = await (await download).path()

  if (!path) {
    throw new Error('Project download failed')
  }

  const bytes = await readFile(path)

  expect(bytes.length).toBeLessThan(64 * 1024 ** 2)
  const raw = JSON.parse(bytes.toString())

  expect(raw.version).toBe(4)
})
test('L06 preserves earlier evidence through cancelled runs and failed storage writes', async ({
  page
}) => {
  await open(page)
  await solve(page)
  const retained = await page.getByLabel('Retained exposure').inputValue()

  let release: () => void = () => undefined

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route(/lithography\.worker/, async (route) => {
    await gate
    await route.continue().catch(() => undefined)
  })
  try {
    await page.getByRole('button', { name: 'Run lithography' }).click()
    await page.getByRole('button', { name: 'Cancel run' }).click()
    await expect(page.getByRole('alert')).toContainText(/cancel/i)
  } finally {
    release()
    await page.unrouteAll({ behavior: 'wait' })
  }

  await expect(page.getByLabel('Retained exposure')).toHaveValue(retained)
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add

    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'publications') {
        IDBObjectStore.prototype.add = add
        throw new DOMException('Injected quota failure', 'QuotaExceededError')
      }

      return add.apply(this, args)
    }
  })
  await page.getByRole('button', { name: 'Run lithography' }).click()
  await expect(page.getByRole('button', { name: 'Retry saving' })).toBeVisible()
  await page.getByRole('button', { name: 'Retry saving' }).click()
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await expect(
    page.getByLabel('Retained exposure').locator('option')
  ).toHaveCount(3)
  await page.getByLabel('Retained exposure').selectOption(retained)
  await expect(page.getByLabel('Retained exposure')).toHaveValue(retained)
})

test('inspects a developed line on a narrow touch viewport', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await solve(page)
  const line = page.getByTestId('through-opening')

  await expect(line).toBeVisible()
  expect(await line.count()).toBe(1)
  expect(
    await line.evaluate((el) => el.getBoundingClientRect().width)
  ).toBeGreaterThan(6)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
  await page.screenshot({
    path: info.outputPath('mobile-pattern.png'),
    fullPage: true
  })
})

test('unrecognized example names still open the default wafer workflow', async ({
  page
}) => {
  await page.goto('/?example=constructor')
  await expect(
    page.getByRole('heading', { name: 'Wafer oxide etch', exact: true })
  ).toBeVisible()
})

test('keeps the start action, head labels and playback in reach from the narrow recipe', async ({
  page
}, info) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  const size = { width: 320, height: 568 }

  await page.setViewportSize(size)
  await open(page)
  const start = page.getByRole('button', { name: 'Run lithography' })

  await expect(start).toBeInViewport({ ratio: 1, timeout: 1200 })
  const head = page.getByRole('button', { name: 'Move head 1' }).locator('text')
  const pixels = await head.evaluate(
    (el) =>
      parseFloat(getComputedStyle(el).fontSize) *
      ((el as unknown as SVGGraphicsElement).getScreenCTM()?.a ?? 0)
  )

  expect(pixels).toBeGreaterThanOrEqual(10)
  const plot = page.getByLabel('Light projection and resist cross-section')
  const axis = await plot
    .getByText('Die position (µm)', { exact: true })
    .boundingBox()
  const tick = await plot.getByText('0', { exact: true }).boundingBox()

  if (!axis || !tick) {
    throw new Error('Missing wafer axis')
  }

  expect(axis.y).toBeGreaterThanOrEqual(tick.y + tick.height)

  await page.getByText('Projection heads and scan', { exact: true }).click()
  const shutter = page.getByLabel('Shutter open (%)')

  await shutter.scrollIntoViewIfNeeded()
  await expect(start).toBeInViewport({ ratio: 1 })
  await start.click()
  await expect(
    page.getByRole('button', { name: 'Pause', exact: true })
  ).toBeEnabled()
  await expect(
    page.getByLabel('Light projection and resist cross-section')
  ).toBeInViewport({ ratio: 0.85 })
  await page.getByRole('button', { name: 'Development', exact: true }).click()
  await expect(page.getByLabel('Developed widths')).toContainText('1.27 µm')
  await expect(page.getByTestId('through-opening')).toBeInViewport()
  await page.screenshot({
    path: info.outputPath('narrow-development.png'),
    animations: 'disabled'
  })
  const next = page
    .getByLabel('Process viewer')
    .getByRole('button', { name: 'Transfer developed pattern' })

  await expect(next).toBeVisible({ timeout: 1200 })
  await next.click()
  await page.getByRole('button', { name: 'Create wafer mask' }).click()
  await expect(
    page.getByRole('button', { name: 'Open wafer etch' })
  ).toBeEnabled()
})

test('shows the saved settings when revisiting an exposure and can reuse them for the next run', async ({
  page
}) => {
  await open(page)
  await solve(page)
  const original = await page.getByLabel('Retained exposure').inputValue()

  await edit(page, 'Exposure (s)', '5')
  await solve(page)
  await page.getByLabel('Retained exposure').selectOption(original)
  const exposure = page.getByLabel('Exposure (s)', { exact: true })

  await expect(exposure).toHaveValue('3', { timeout: 1200 })
  await expect(exposure).toBeDisabled()
  await page.getByRole('button', { name: 'Use this recipe' }).click()
  await expect(exposure).toBeEnabled()
  await expect(exposure).toHaveValue('3')
  await solve(page)
  await expect(
    page.getByLabel('Retained exposure').locator('option:checked')
  ).toContainText('3 s')
})

for (const screen of [
  { width: 473, height: 676, theme: 'dark', stage: 'Projection', unit: 'W/m²' },
  {
    width: 768,
    height: 1024,
    theme: 'light',
    stage: 'Absorption',
    unit: 'MW/m³'
  },
  { width: 1366, height: 768, theme: 'dark', stage: 'Exposure', unit: 'J/m²' },
  { width: 1728, height: 878, theme: 'light', stage: 'Development', unit: 'nm' }
] as const) {
  test(
    'reaches ' + screen.stage + ' by keyboard at ' + screen.width + ' px',
    async ({ page }, info) => {
      await page.setViewportSize({ width: screen.width, height: screen.height })
      await page.emulateMedia({ colorScheme: screen.theme })
      await open(page)
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme',
        screen.theme
      )
      const start = page.getByRole('button', { name: 'Run lithography' })
      const scene = page.getByLabel('Light projection and resist cross-section')

      await expect(start).toBeInViewport({ ratio: 1 })
      await expect(scene).toBeInViewport({ ratio: 1 })
      if (screen.width === 473) {
        await page.screenshot({ path: info.outputPath('projection-setup.png') })
      }

      await page.keyboard.press('Tab')
      await expect(
        page.getByRole('link', { name: 'Wafer example' })
      ).toBeFocused()
      for (
        let i = 0;
        i < 12 &&
        !(await start.evaluate((el) => el === document.activeElement));
        i++
      ) {
        await page.keyboard.press('Tab')
      }

      await expect(start).toBeFocused()
      await page.keyboard.press('Enter')
      const stage = page.getByRole('button', {
        name: screen.stage,
        exact: true
      })

      await stage.focus()
      await page.keyboard.press('Space')
      await expect(stage).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByLabel('Optical reading')).toContainText(
        screen.unit
      )
      await expect(scene).toBeInViewport({ ratio: 0.9 })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(screen.width)
      await page.screenshot({
        path: info.outputPath(screen.stage.toLowerCase() + '.png'),
        animations: 'disabled'
      })
      const playhead = page.getByRole('slider', { name: 'Process playback' })

      await playhead.focus()
      const before = await playhead.inputValue()

      await page.keyboard.press(
        screen.stage === 'Development' ? 'ArrowLeft' : 'ArrowRight'
      )
      await expect(playhead).not.toHaveValue(before)
    }
  )
}
