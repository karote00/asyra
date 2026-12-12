import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.setTimeout(0)

const action = (p: Page, name: string) =>
  p.getByRole('button', { name, exact: true })

async function open(page: Page) {
  await page.goto('/?example=pattern')
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await expect(page.locator('.ps-host canvas')).toBeVisible()
  await action(page, 'Flow').click()
  await expect(
    page.getByRole('heading', { name: 'Process flow' })
  ).toBeVisible()
}

test('edits and replays a split process, optimizes and restores the same flow', async ({
  page
}, info) => {
  await open(page)
  await action(page, 'Edit step 3 - Wet etch').click()
  await action(page, '↑ Up').click()
  await expect(page.getByRole('alert')).toContainText('after development')
  await expect(action(page, 'Apply flow')).toBeDisabled()
  await action(page, 'Discard').click()
  await action(page, 'Edit step 3 - Wet etch').click()
  const portion = page.getByLabel('Wet etch - recipe time (%)')

  await portion.fill('50')
  await portion.press('Enter')
  await action(page, 'Edit step 4 - Rinse').click()
  await action(page, '+ Add').click()
  await page.getByLabel('Insert after step 5').selectOption('etch@1')
  await action(page, '+ Add').click()
  await portion.fill('50')
  await portion.press('Enter')
  await page.getByLabel('Insert after step 6').selectOption('rinse@1')
  await action(page, '+ Add').click()
  await expect(action(page, 'Apply flow')).toBeEnabled()
  await action(page, 'Apply flow').click()
  const steps = page.locator('.ps-steps button')

  await expect(steps).toHaveCount(9)
  await action(page, 'Undo').click()
  await expect(steps).toHaveCount(6)
  await action(page, 'Redo').click()
  await expect(steps).toHaveCount(9)
  await action(page, 'Measure').click()
  const reading = await page.locator('.ps-readings').innerText()

  await expect(steps.nth(2)).toContainText('Wet etch 1')
  await expect(steps.nth(5)).toContainText('Wet etch 2')
  await expect(page.getByText('Editing step 7')).toBeVisible()
  await steps.nth(5).click()
  await expect(page.locator('.ps-readings')).toHaveText(reading, {
    useInnerText: true
  })
  await expect(page.locator('.ps-play output')).toContainText('175.00')
  await steps.nth(6).click()
  await expect(page.locator('.ps-readings')).not.toHaveText(reading, {
    useInnerText: true
  })
  await action(page, 'Measure').click()
  await page.screenshot({ path: info.outputPath('split.png') })
  await expect(page.locator('.ps-caption')).toContainText('Step 5')
  await page.getByText('Equipment and methods', { exact: true }).click()
  await page.getByLabel('Etch solver').selectOption('limited-rate@1')
  await action(page, 'Apply flow').click()
  await expect(action(page, 'Apply flow')).toBeDisabled()
  await action(page, 'Search').click()
  await page.getByLabel('Optimize for').selectOption('duration')
  await action(page, 'Search 27 recipes').click()
  await expect(page.getByText('Goal - Shortest active time')).toBeVisible()
  await page.getByText('Methods and validation').click()
  await expect(
    page.getByText(/bath@1, thermal@1, limited-rate@1,/)
  ).toBeVisible()
  await page.getByText('Sampled sensitivity').click()
  await expect(page.getByText('Δ lateral (nm)')).toBeVisible()
  const records = page.getByLabel('Candidate comparison')
  const values = await records.innerText()

  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await action(page, 'Results').click()
  await page
    .getByRole('combobox', { name: 'Study', exact: true })
    .selectOption({ index: 1 })
  await expect(records).toHaveText(values, { useInnerText: true })
  await expect(steps).toHaveCount(9)
  await action(page, 'Projects').click()
  const downloading = page.waitForEvent('download')

  await action(page, 'Export project').click()
  const file = await (await downloading).path()
  const data = await readFile(file, 'utf8')

  expect(data).toContain('limited-rate@1')
  const buffer = Buffer.from(data.replaceAll('limited-rate@1', 'uninstalled@2'))

  await page
    .getByLabel('Portable project file', { exact: true })
    .setInputFiles({
      name: 'private.json',
      mimeType: 'application/json',
      buffer
    })
  await expect(page.getByTestId('project-import-preview')).toContainText(
    '1 retained run'
  )
  page.once('dialog', (d) => d.accept())
  await action(page, 'Import and replace current project').click()
  await expect(page.getByRole('alert')).toContainText('uninstalled@2')
  await page.getByText(/27 candidates/).click()
  await page.getByText('Recorded method conditions').click()
  await expect(page.getByText(/Isotropic front limited to 85/)).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(27)
  await expect(action(page, 'Search')).toHaveCount(0)
})

test('uses the retained recipe with its own methods and file adapter', async ({
  page
}) => {
  await open(page)
  await action(page, 'Search').click()
  await action(page, 'Search 27 recipes').click()
  await expect(action(page, 'Use this recipe')).toBeVisible()
  await action(page, 'Flow').click()
  const methods = page.getByText('Equipment and methods', { exact: true })

  await methods.click()
  await page.getByLabel('File adapter').selectOption('tabs@1')
  await page.getByLabel('Etch solver').selectOption('limited-rate@1')
  await action(page, 'Apply flow').click()
  await expect(action(page, 'Apply flow')).toBeDisabled()
  await action(page, 'Recipe').click()
  await page.getByText('Calibrate from a wafer map', { exact: true }).click()
  const input = page.getByLabel('Measurement TSV file')

  await expect(input).toHaveAttribute('accept', /\.tsv/)
  const csv =
    'wafer,x_mm,y_mm,before_nm,after_nm,seconds,use,side_etch_nm\nA,0,0,500,400,60,fit,'

  await input.setInputFiles({
    name: 'wafer.tsv',
    mimeType: 'text/tab-separated-values',
    buffer: Buffer.from(csv.replaceAll(',', '\t'))
  })
  await page.getByText('View or paste CSV').click()
  await expect(page.getByLabel('Measurement CSV rows')).toHaveValue(csv)
  await action(page, 'Results').click()
  await page
    .getByRole('combobox', { name: 'Study', exact: true })
    .selectOption({ index: 1 })
  await action(page, 'Use this recipe').click()
  await action(page, 'Flow').click()
  await methods.click()
  await expect(page.getByLabel('Etch solver')).toHaveValue('isotropic@1')
  await expect(page.getByLabel('File adapter')).toHaveValue('csv@1')
})

test('checks private measurements locally and retains the error on reopen', async ({
  page,
  context
}, info) => {
  const external: string[] = []
  const origin = new URL(info.project.use.baseURL ?? '').origin

  await context.route('**/*', async (route) => {
    const url = route.request().url()

    if (new URL(url).origin === origin) {
      await route.continue()
    } else {
      external.push(url)
      await route.abort()
    }
  })
  await open(page)
  await page.getByText('Equipment and methods', { exact: true }).click()
  await page.getByLabel('Calibration').selectOption('constant@1')
  await page.getByLabel('Validation').selectOption('ten-nm@1')
  await action(page, 'Apply flow').click()
  await expect(action(page, 'Apply flow')).toBeDisabled()
  await action(page, 'Recipe').click()
  await page.getByText('Calibrate from a wafer map', { exact: true }).click()
  const panel = page.getByRole('region', {
    name: 'Coordinate measurement study'
  })

  await panel.getByText('View or paste CSV').click()
  await panel
    .getByLabel('Measurement CSV rows')
    .fill(
      [
        'wafer,x_mm,y_mm,before_nm,after_nm,seconds,use,side_etch_nm',
        'A,0,0,500,400,60,fit,',
        'A,24,0,500,400,60,fit,',
        'A,-24,0,500,400,60,fit,',
        'A,0,24,500,400,60,fit,',
        'A,0,-24,500,400,60,fit,',
        'B,0,0,500,415,60,check,'
      ].join('\n')
    )
  await panel.getByLabel('Study reference').fill('Synthetic reference')
  await action(page, 'Analyze measurements').click()
  await action(page, 'Apply field to recipe').click()
  await expect(panel.getByText('Applied to current recipe')).toBeVisible()
  await action(page, 'Search').click()
  await action(page, 'Search 27 recipes').click()
  const methods = page.getByText('Methods and validation')

  await methods.click()
  await expect(
    page.getByText('The selected validation limit was exceeded.')
  ).toBeVisible()
  await expect(page.getByText('-15.00', { exact: true })).toBeVisible()
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await action(page, 'Results').click()
  await page
    .getByRole('combobox', { name: 'Study', exact: true })
    .selectOption({ index: 1 })
  await methods.click()
  await expect(page.getByText('-15.00', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('validation.png') })
  expect(external).toEqual([])
})

test('keeps flow controls and the active step usable on a phone', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await action(page, 'Edit step 1 - Expose').click()
  await page.getByLabel('Insert after step 1').selectOption('coat@1')
  await action(page, '+ Add').click()
  await action(page, '↑ Up').focus()
  await page.keyboard.press('Enter')
  await action(page, 'Apply flow').click()
  await expect(action(page, 'Coat')).toHaveAttribute('aria-current', 'step')
  await expect(page.locator('.ps-readings')).toContainText('Resist 0.00 nm')
  await action(page, 'Expose').click()
  await expect(page.locator('.ps-readings')).toContainText('Resist 800.00 nm')
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390)
  await page.screenshot({ path: info.outputPath('phone.png'), fullPage: true })
})
