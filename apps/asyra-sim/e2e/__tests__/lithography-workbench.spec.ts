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
