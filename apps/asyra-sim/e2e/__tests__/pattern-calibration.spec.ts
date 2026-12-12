import { expect, test, type Page } from '@playwright/test'

test.setTimeout(0)

const csv = [
  'wafer,x_mm,y_mm,before_nm,after_nm,seconds,use,side_etch_nm',
  'A,0,0,500,400,60,fit,',
  'A,24,0,500,396,60,fit,',
  'A,-24,0,500,412,60,fit,',
  'A,0,24,500,408,60,fit,',
  'A,0,-24,500,400,60,fit,',
  'B,-24,24,500,422,60,fit,79',
  'B,24,-24,500,394,60,check,106'
].join('\n')

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })

async function open(page: Page) {
  await page.goto('/?example=pattern')
  await expect(page.locator('.ps-host canvas')).toBeVisible()
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
}

test('maps positive wafer Y upward without flipping the die pattern', async ({
  page
}) => {
  await open(page)
  await button(page, 'Wafer').click()
  const map = page.getByLabel('Die map')
  const upper = map.locator('rect').filter({ hasText: 'Die (-20, 20)' })
  const lower = map.locator('rect').filter({ hasText: 'Die (-20, -20)' })
  const center = map.locator('rect').filter({ hasText: 'Die (0, 0)' })

  const mid = async (locator: typeof map) =>
    locator.evaluate(
      (el) =>
        Number(el.getAttribute('y')) + Number(el.getAttribute('height')) / 2
    )

  expect(await mid(upper)).toBe(-20)
  expect(await mid(lower)).toBe(20)
  expect(await mid(center)).toBe(0)
  await expect(upper.locator('..').locator('use')).toHaveAttribute('y', '-20')
  await upper.click()
  await expect(
    page.getByLabel('Inspect die').locator('option:checked')
  ).toHaveText('(-20, 20) mm')
})

test('keeps held-out evidence with the applied field through edits and recovery', async ({
  page
}, info) => {
  await open(page)
  const calibrate = page.getByText('Calibrate from a wafer map', {
    exact: true
  })

  await calibrate.click()
  const panel = page.getByRole('region', {
    name: 'Coordinate measurement study'
  })
  const rows = panel.getByLabel('Measurement CSV rows')
  const reference = panel.getByLabel('Study reference')
  const reserved = panel.getByLabel('Reserve entire wafer')
  const report = panel.getByRole('table', {
    name: 'Prediction errors in nanometres'
  })
  const analysis = button(page, 'Analyze measurements')

  await panel.getByLabel('Measurement CSV file').setInputFiles({
    name: 'test-lot.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv)
  })
  await panel.getByText('View or paste CSV').click()
  await expect(rows).toHaveValue(csv)
  await reference.fill('Synthetic lot A')
  await reserved.fill('B')
  await analysis.click()
  await expect(panel.getByText('5 fit sites - 2 check sites')).toBeVisible()
  await expect(
    report.getByRole('row', { name: /Opening oxide/ }).getByRole('cell')
  ).toHaveText(['2', '0.00', '2.00', '2.00'])
  await expect(
    report.getByRole('row', { name: /Lateral recession/ }).getByRole('cell')
  ).toHaveText(['2', '-0.50', '1.58', '2.00'])
  await button(page, 'Apply field to recipe').click()
  await expect(panel.getByText('Applied to current recipe')).toBeVisible()
  await panel.getByText('Inspect check sites (2)').click()
  await expect(panel.getByText(/420.00 predicted/)).toContainText('-2.00 error')
  const wafer = button(page, 'Wafer')

  await wafer.click()
  const die = page.getByLabel('Inspect die')

  const at = async (x: number, y: number, rate: string) => {
    await die.selectOption({ label: '(' + x + ', ' + y + ') mm' })
    await expect(page.locator('.ps-wafer')).toContainText(
      'Rate ' + rate + ' nm/min'
    )
  }

  await button(page, 'Result').click()
  await at(-20, 20, '84.44')
  await expect(page.locator('.ps-readings')).toContainText('7.41 nm')
  await at(20, -20, '104.44')
  await expect(page.locator('.ps-readings')).toContainText('Oxide 0.00 nm')
  await at(0, 0, '100.00')
  for (const width of [1380, 390]) {
    await page.setViewportSize({ width, height: 850 })
    await report.scrollIntoViewIfNeeded()
    const scroll = page.locator('.ps-scroll')

    expect(
      await scroll.evaluate((el) => el.scrollWidth <= el.clientWidth)
    ).toBe(true)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width)
    await page.screenshot({
      path: info.outputPath('calibration-' + width + '.png')
    })
  }

  await page.setViewportSize({ width: 1380, height: 850 })
  await rows.fill('invalid')
  await analysis.click()
  await expect(panel.getByRole('alert')).toContainText('template headers')
  await expect(report).toHaveCount(0)
  await expect(button(page, 'Apply field to recipe')).toHaveCount(0)
  await expect(
    page.getByText('Applied wafer map - Synthetic lot A')
  ).toBeVisible()
  await at(-20, 20, '84.44')
  await button(page, 'Undo').click()
  await expect(
    page.getByText('Applied wafer map - Synthetic lot A')
  ).toHaveCount(0)
  await button(page, 'Redo').click()
  await expect(
    page.getByText('Applied wafer map - Synthetic lot A')
  ).toBeVisible()
  await button(page, 'Search').click()
  await button(page, 'Search 27 recipes').click()
  await expect(page.getByText('Rate source - Synthetic lot A')).toBeVisible()
  const values = page
    .getByLabel('Candidate comparison')
    .locator('tbody tr td:nth-child(2)')
  const original = await values.allTextContents()

  expect(original).toHaveLength(11)
  expect(original.slice(0, 4)).toEqual([
    '3.00 s',
    '5.00 s',
    '350.00 s',
    '358.00 s'
  ])
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await calibrate.click()
  await expect(panel.getByText('Applied to current recipe')).toBeVisible()
  await expect(reference).toHaveValue('Synthetic lot A')
  await expect(reserved).toHaveValue('B')
  await expect(rows).toHaveValue(csv)
  await button(page, 'Use manual rates').click()
  await expect(
    page.getByText('Applied wafer map - Synthetic lot A')
  ).toHaveCount(0)
  await button(page, 'Results').click()
  await page
    .getByRole('combobox', { name: 'Study', exact: true })
    .selectOption({ index: 1 })
  await expect(page.getByText('Rate source - Synthetic lot A')).toBeVisible()
  await expect(values).toHaveText(original)
  await wafer.click()
  await at(-20, 20, '84.44')
})
