import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { optics } from '../../src/analysis/lithography/model'
import { clearedIntervals } from '../../src/analysis/lithography/development'

import type { OpticalRun } from '../../src/analysis/lithography/process'
import type { WaferRun, WaferRecipe } from '../../src/analysis/wafer/process'

interface ExportedProps {
  exposureEvidence?: OpticalRun
  processEvidence?: WaferRun
  processRecipe?: WaferRecipe
}

async function source(page: Page) {
  await page.goto('/?example=lithography')
  await page.getByRole('button', { name: 'Run lithography' }).click()
  await page.getByRole('button', { name: 'Development', exact: true }).click()
}

async function transfer(page: Page) {
  await page.getByRole('button', { name: 'Transfer developed pattern' }).click()
  await page.getByRole('button', { name: 'Create wafer mask' }).click()
}

async function portable(page: Page) {
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  const download = page.waitForEvent('download')

  await page
    .getByRole('button', { name: 'Export project', exact: true })
    .click()

  const path = await (await download).path()

  if (!path) {
    throw new Error('Project download failed')
  }

  return JSON.parse(await readFile(path, 'utf8'))
}

test('B01 transfers one cleared interval and repeats the linked run after export and reopen', async ({
  page
}, info) => {
  await source(page)
  const maskColor = await page
    .getByText('Transfer mask', { exact: true })
    .locator('i')
    .evaluate((swatch) => getComputedStyle(swatch).backgroundColor)
  const runId = await page.getByLabel('Retained exposure').inputValue()

  await page.getByText('Measurements and views', { exact: true }).click()
  const width = await page
    .getByText('Bottom opening', { exact: false })
    .locator('b')
    .innerText()
  const dimensions =
    width.replace(' µm', '') + ' × ' + optics.lineLength.toFixed(2) + ' µm'

  await page.getByRole('button', { name: 'Transfer developed pattern' }).click()
  await expect(page.getByLabel('Transferred opening size')).toHaveText(
    dimensions,
    { timeout: 1500 }
  )
  await page.getByRole('button', { name: 'Create wafer mask' }).click()
  await page.getByRole('button', { name: 'Open wafer etch' }).click()
  await expect(page.getByLabel('Transferred opening size')).toHaveText(
    dimensions
  )
  await expect(page).toHaveURL(/example=wafer/)
  await expect(
    page.getByText('Transfer mask', { exact: true }).locator('i')
  ).toHaveCSS('background-color', maskColor)

  await page.getByText('Recipe and saved runs', { exact: true }).click()
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  await expect(
    page.getByLabel('Retained wafer run').locator('option')
  ).toHaveCount(1)
  await page.getByRole('button', { name: 'After strip', exact: true }).click()
  await page.screenshot({
    path: info.outputPath('linked-wafer.png'),
    animations: 'disabled'
  })
  const raw = await portable(page)

  expect(raw.version).toBe(4)
  const props = Object.values(raw.document.props) as ExportedProps[]
  const origin = props.find(
    (p) => p.exposureEvidence?.id === runId
  )?.exposureEvidence
  const etch = props.find(
    (p) => p.processEvidence?.source?.opticalTransfer
  )?.processEvidence

  if (!origin || !etch?.source.opticalTransfer) {
    throw new Error('Missing transferred source evidence')
  }

  const [left, right] = clearedIntervals(
    origin.arrival,
    origin.source.development
  )[0]

  expect(etch.source.opticalTransfer.runId).toBe(runId)
  expect(etch.source.mask).toHaveLength(1)
  expect(etch.source.mask[0].x).toBeCloseTo(left, 8)
  expect(etch.source.mask[0].w).toBeCloseTo(right - left, 8)
  expect(etch.source.mask[0].h).toBeCloseTo(optics.lineLength)
  await page
    .getByLabel('Portable project file', { exact: true })
    .setInputFiles({
      name: 'chain.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(raw))
    })
  await expect(page.getByTestId('project-import-preview')).toContainText(
    '2 retained runs'
  )
  page.once('dialog', (d) => d.accept())
  await page
    .getByRole('button', { name: 'Import and replace current project' })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const summary = page.getByText('Recipe and saved runs', { exact: true })

  if (
    !(await summary
      .locator('xpath=ancestor::details[1]')
      .evaluate((el) => el.hasAttribute('open')))
  ) {
    await summary.click()
  }

  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  await expect(
    page.getByLabel('Retained wafer run').locator('option')
  ).toHaveCount(2)
})
test('B01 rejects residual film, multiple openings and incompatible frames or scales', async ({
  page
}) => {
  await source(page)
  const dev = page.getByLabel('Development (s)', { exact: true })

  await dev.fill('0')
  await dev.press('Enter')
  await page.getByRole('button', { name: 'Run lithography' }).click()
  await expect(page.getByText(/Residual resist covers the wafer/)).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Transfer developed pattern' })
  ).toHaveCount(0)
  const phase = page.getByLabel('Relative phase (°)', { exact: true })

  await phase.fill('180')
  await phase.press('Enter')
  await dev.fill('8')
  await dev.press('Enter')
  await page.getByRole('button', { name: 'Run lithography' }).click()
  await expect(page.getByText(/requires one connected opening/)).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Transfer developed pattern' })
  ).toHaveCount(0)
  await page.getByLabel('Retained exposure').selectOption({ index: 1 })
  await transfer(page)
  const raw = await portable(page)
  const props = Object.values(raw.document.props) as ExportedProps[]
  const recipe = props.find(
    (p) => p.processRecipe?.opticalTransfer
  )?.processRecipe

  if (!recipe?.opticalTransfer) {
    throw new Error('Missing transfer metadata')
  }

  Object.assign(recipe.opticalTransfer, { unit: 'nm' })
  await page
    .getByLabel('Portable project file', { exact: true })
    .setInputFiles({
      name: 'wrong-frame.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(raw))
    })
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByTestId('project-import-preview')).toHaveCount(0)
})
test('B01 preserves the source run through transfer cancellation and undo', async ({
  page
}) => {
  await source(page)
  const id = await page.getByLabel('Retained exposure').inputValue()

  await page.getByRole('button', { name: 'Transfer developed pattern' }).click()
  await page.getByRole('button', { name: 'Cancel transfer' }).click()
  await expect(
    page.getByRole('button', { name: 'Open wafer etch' })
  ).toHaveCount(0)
  await transfer(page)
  await expect(
    page.getByRole('button', { name: 'Open wafer etch' })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Transfer developed pattern' })
  ).toBeVisible()
  await expect(page.getByLabel('Retained exposure')).toHaveValue(id)
})

test('the example links preserve the project and return to the exposure that produced the mask', async ({
  page
}) => {
  await source(page)
  const origin = await page.getByLabel('Retained exposure').inputValue()

  await transfer(page)
  const project = new URL(page.url()).searchParams.get('projectId')
  const time = page.getByLabel('Exposure (s)', { exact: true })

  await time.fill('5')
  await time.press('Enter')
  await page.getByRole('button', { name: 'Run lithography' }).click()
  await expect(page.getByLabel('Retained exposure')).not.toHaveValue(origin)
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  const wafer = page.getByRole('link', { name: 'Wafer etch', exact: true })

  await expect(wafer).toHaveAttribute(
    'href',
    new RegExp('projectId=' + project),
    { timeout: 1200 }
  )
  await wafer.click()
  await expect(page.getByText('Transfer mask', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Lithography', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Retained exposure')).toHaveValue(origin)
})
