import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('W03 runs the patterned wafer, inspects two sites, strips resist and reopens immutable results', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Wafer oxide etch' })
  ).toBeVisible()
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  const runs = page.getByRole('combobox', { name: 'Retained wafer run' })

  await expect(runs.locator('option')).toHaveCount(1)
  const first = await runs.inputValue()

  await page.getByRole('button', { name: 'After strip' }).click()
  await expect(page.getByTestId('site-material')).toHaveText('Exposed silicon')
  await page
    .getByLabel('Inspect die', { exact: true })
    .selectOption({ index: 0 })
  await expect(page.getByTestId('site-material')).toHaveText('Residual oxide')
  await page.getByRole('button', { name: 'Center die' }).click()
  await page.screenshot({
    path: info.outputPath('wafer-pattern-transfer.png'),
    fullPage: true
  })
  await page.getByRole('button', { name: 'Patterned resist' }).click()
  await page.screenshot({
    path: info.outputPath('wafer-before-etch.png'),
    fullPage: true
  })
  await page.getByRole('button', { name: 'Wet etch', exact: true }).click()
  await page.getByRole('slider', { name: 'Bath exposure' }).fill('0.5')
  await expect(page.getByText('160 s of wet etching')).toBeVisible()
  await expect(page.getByText('233.33 nm', { exact: true })).toBeVisible()
  await page.screenshot({
    path: info.outputPath('wafer-in-bath.png'),
    fullPage: true
  })
  await page.getByRole('button', { name: 'After strip' }).click()
  const exported = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export stripped wafer' }).click()
  const path = await (await exported).path()

  if (!path) {
    throw new Error('Missing material state file')
  }

  const state = JSON.parse(await readFile(path, 'utf8'))

  expect(state.run.id).toBe(first)
  expect(state.run.sites).toHaveLength(57)
  expect(state.stage).toBe('after-strip')
  await page.getByLabel('Etch time (s)', { exact: true }).fill('60')
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  await expect(runs.locator('option')).toHaveCount(2)
  await expect(page.getByTestId('site-material')).toHaveText('Residual oxide')
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await expect(runs.locator('option')).toHaveCount(2)
  await runs.selectOption(first)
  await page.getByRole('button', { name: 'After strip' }).click()
  await expect(page.getByTestId('site-material')).toHaveText('Exposed silicon')
})

test('calibrates a recipe from two partial losses and exports independent point residuals', async ({
  page
}) => {
  await page.goto('/')
  await page.getByText('Fit rates from blanket wafers').click()
  await page
    .getByLabel('Measurement reference', { exact: true })
    .fill('Test coupons A')
  await page
    .getByLabel('Blanket coupon measurements')
    .fill('0,500,300,120\n24,500,310,120')
  await page.getByRole('button', { name: 'Apply measured rates' }).click()
  await expect(page.getByLabel('Edge rate (nm/min)')).toHaveValue('80')
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  await page.getByText('Compare measured oxide thickness').click()
  await page.getByLabel('Holdout reference').fill('Independent test B')
  await page.getByLabel('Film thickness measurements').fill('0,0,-9,-5,60,397')
  await page.getByRole('button', { name: 'Compare measurements' }).click()
  await expect(page.getByText(/RMS residual 3 nm/)).toBeVisible()
  const exported = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export comparison' }).click()
  const path = await (await exported).path()

  if (!path) {
    throw new Error('Missing holdout report')
  }

  const report = JSON.parse(await readFile(path, 'utf8'))

  expect(report.points[0]).toMatchObject({
    predictedNm: 400,
    remainingNm: 397,
    residualNm: 3
  })
  expect(report.rateSource).toContain('Test coupons A')
  expect(report.reference).toBe('Independent test B')
  await page.getByLabel('Center rate (nm/min)').fill('140')
  await page.getByLabel('Center rate (nm/min)').press('Tab')
  await expect(page.getByLabel('Rate provenance')).toHaveValue(
    'Engineering assumption'
  )
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  const portable = page.waitForEvent('download')

  await page
    .getByRole('button', { name: 'Export project', exact: true })
    .click()
  const archive = await (await portable).path()

  if (!archive) {
    throw new Error('Missing portable wafer')
  }

  const text = await readFile(archive, 'utf8')
  const corrupt = JSON.parse(text)

  expect(corrupt.version).toBe(3)
  const record = Object.values(corrupt.document.props).find(
    (p): p is { processEvidence: { sites: { travelNm: number }[] } } =>
      typeof p === 'object' && p !== null && 'processEvidence' in p
  )

  if (!record) {
    throw new Error('Missing wafer evidence')
  }

  record.processEvidence.sites[0].travelNm += 1
  const file = page.getByLabel('Portable project file', { exact: true })

  await file.setInputFiles({
    name: 'corrupt.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(corrupt))
  })
  await expect(page.getByRole('alert')).toContainText(
    'Invalid retained etching run'
  )
  await file.setInputFiles({
    name: 'wafer.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text)
  })
  await expect(page.getByTestId('project-import-preview')).toContainText(
    '1 retained run'
  )
  page.once('dialog', (d) => d.accept())
  await page
    .getByRole('button', { name: 'Import and replace current project' })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByLabel('Retained wafer run')).toHaveValue(report.runId)
})
