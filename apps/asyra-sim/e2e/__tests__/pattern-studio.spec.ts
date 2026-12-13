import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PropertyFields } from '../../src/constants'
import type { StudyRun } from '../../src/analysis/pattern/search'

test.setTimeout(0)

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })

async function open(page: Page) {
  await page.goto('/?example=pattern')
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await expect(page.locator('.ps-host canvas')).toBeVisible()
}

async function field(page: Page, name: string, value: string) {
  const control = page.getByLabel(name, { exact: true })

  await control.fill(value)
  await control.press('Enter')
}

async function drag(
  page: Page,
  x: number,
  y: number,
  toX: number,
  toY: number
) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(toX, toY, { steps: 8 })
  await page.mouse.up()
}

test('draws a mask, changes equipment, searches and reopens retained comparisons', async ({
  page
}, info) => {
  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  await page.clock.install()
  await open(page)
  await button(page, 'Mask').click()
  await button(page, 'Rectangle').click()
  const canvas = page.getByLabel('Contact mask drawing')
  const box = await canvas.boundingBox()

  if (!box) {
    throw Error('Missing mask surface')
  }

  const k = Math.min(box.width / 8.8, box.height / 4.7)
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2

  await drag(page, x + 1.6 * k, y - 0.65 * k, x + 2.45 * k, y + 0.65 * k)
  const openings = page
    .getByRole('combobox', { name: 'Opening', exact: true })
    .locator('option')

  await expect(openings).toHaveCount(3)
  await button(page, 'Undo').click()
  await expect(openings).toHaveCount(2)
  await button(page, 'Redo').click()
  await expect(openings).toHaveCount(3)
  await page.screenshot({ path: info.outputPath('mask.png') })
  await button(page, 'View process').click()
  await page.getByText('Light sources', { exact: true }).click()
  const surface = await page.locator('.ps-host canvas').boundingBox()

  if (!surface) {
    throw Error('Missing spatial canvas')
  }

  const hx = surface.x + surface.width / 2 - 0.04 * surface.height
  const hy = surface.y + surface.height * 0.114
  const coordinate = page.getByLabel('Position X (µm)')

  await drag(page, hx, hy, hx - 56, hy + 16)
  await expect(coordinate).not.toHaveValue('-0.48')
  await button(page, 'Undo').click()
  await expect(coordinate).toHaveValue('-0.48')
  await expect(page.getByLabel('Height (µm)')).toHaveValue('8.00')
  await field(page, 'Height (µm)', '8.25')
  await expect(page.getByLabel('Height (µm)')).toHaveValue('8.25')
  const pair = page.getByRole('combobox', {
    name: 'Light setting',
    exact: true
  })

  await button(page, 'Add phase variant').click()
  await expect(pair).toHaveValue('1')
  await field(page, 'Height (µm)', '7.75')
  await expect(pair).toHaveValue('1')
  await expect(page.getByLabel('Height (µm)')).toHaveValue('7.75')
  await button(page, 'Remove').click()
  await expect(page.getByLabel('Height (µm)')).toHaveValue('8.25')
  await page.getByText('Wafer and material stack', { exact: true }).click()
  await field(page, 'Oxide (nm)', '490')
  await button(page, 'Search').click()
  await field(page, 'Width (µm)', '0.85')
  await button(page, 'Search 27 recipes').click()
  await expect(
    page
      .getByRole('combobox', { name: 'Candidate', exact: true })
      .locator('option')
  ).toHaveCount(27)
  await page.getByText('Compare with another candidate').click()
  await page
    .getByRole('combobox', { name: 'Compare with', exact: true })
    .selectOption('2')
  await expect(
    page.getByLabel('Candidate comparison').locator('th')
  ).toHaveCount(3)
  const readings = page
    .getByLabel('Candidate comparison')
    .locator('tbody tr td:nth-child(2)')
  const metrics = await readings.allTextContents()
  const names = await page
    .getByLabel('Candidate comparison')
    .locator('tbody tr td:first-child')
    .allTextContents()

  expect(names).toContain('Nearby pass')
  expect(metrics[names.indexOf('Active time')]).toBe('358.00 s')

  await page.screenshot({ path: info.outputPath('comparison.png') })
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await button(page, 'Projects').click()
  const pending = page.waitForEvent('download')

  await button(page, 'Export project').click()
  const archive = await (await pending).path()

  if (!archive) {
    throw Error('Missing project download')
  }

  const buffer = await readFile(archive)
  const exported = JSON.parse(buffer.toString())

  expect(exported.version).toBe(5)
  const record = Object.values(
    exported.document.props as Record<string, Record<string, StudyRun>>
  ).find((p) => p[PropertyFields.PATTERN_RESULT])?.[
    PropertyFields.PATTERN_RESULT
  ]

  expect(record?.source.apertures).toHaveLength(3)
  expect(record?.source.substrate.oxideNm).toBe(490)
  expect(record?.source.widthUm).toBe(0.85)
  expect(record?.source.sources[0].heads[0].height).toBe(8.25)
  await page
    .getByLabel('Portable project file', { exact: true })
    .setInputFiles({ name: 'study.json', mimeType: 'application/json', buffer })
  await expect(page.getByTestId('project-import-preview')).toContainText(
    '1 retained run'
  )
  page.once('dialog', (d) => d.accept())
  await button(page, 'Import and replace current project').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await button(page, 'Results').click()
  await page
    .getByRole('combobox', { name: 'Study', exact: true })
    .selectOption({ index: 1 })
  await expect(
    page
      .getByRole('combobox', { name: 'Candidate', exact: true })
      .locator('option')
  ).toHaveCount(27)
  await expect(readings).toHaveText(metrics)
  await button(page, 'Recipe').click()
  const exposure = page.getByLabel('Exposure (s)', { exact: true })
  const original = await exposure.inputValue()

  await field(page, 'Exposure (s)', '4')
  await expect(exposure).toHaveValue('4.00')
  await expect(button(page, 'Undo')).toBeEnabled()
  await button(page, 'Undo').click()
  await expect(exposure).toHaveValue(original)
  await expect(button(page, 'Undo')).toBeDisabled()
  await button(page, 'Results').click()
  await page
    .getByRole('combobox', { name: 'Study', exact: true })
    .selectOption({ index: 1 })
  await button(page, 'Use this recipe').click()
  await expect(exposure).toHaveValue(metrics[0].replace(' s', ''))
  await page.getByLabel('Playback speed').selectOption('4')
  // At 4x the 19 second sequence takes 4750 ms. Drive its clock through
  // both ends of Strip independently of browser rendering speed.
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 1000)
  )
  await page.locator('.ps-play button').click()
  const progress = page.locator('.ps-play output')

  await page.clock.fastForward(4400)
  await expect(progress).toHaveText('Strip')
  await page.clock.fastForward(300)
  await expect(progress).toHaveText('Strip')
  await page.clock.runFor(100)
  await expect(progress).toHaveText('Complete')
  await page.clock.resume()
  await button(page, 'Search').click()
  await button(page, 'Search 1 recipe').click()
  await expect(readings).toHaveText(
    metrics.map((value, i) => (names[i] === 'Nearby pass' ? 'Untested' : value))
  )
  expect(errors).toEqual([])
})

test('keeps stage, playback and next actions stable on compact and wide screens', async ({
  page
}, info) => {
  await open(page)
  await page.emulateMedia({ colorScheme: 'light' })
  await button(page, 'Switch to dark mode').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.locator('.sim-examples summary').focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('link', { name: 'Process design', exact: true })
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.sim-examples summary')).toBeFocused()
  for (const width of [1728, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 905 })
    const play = page.locator('.ps-play button')

    const bounds = () =>
      play.evaluate((el) => [
        el.getBoundingClientRect().top,
        el.getBoundingClientRect().width
      ])

    const before = await bounds()
    const cutaway = page.getByLabel('Cutaway')

    await cutaway.check()
    for (const name of ['Mask', 'Section', 'Wafer', 'Process']) {
      await button(page, name).click()
    }

    expect(await cutaway.isChecked()).toBe(false)
    await expect(page.locator('.ps-caption')).toContainText('Die (')
    await cutaway.check()
    await expect(button(page, 'Section')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await expect(page.locator('.ps-caption')).toContainText('Section Y')
    await cutaway.uncheck()
    await expect(button(page, 'Process')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    const scene = await page.locator('.ps-host').boundingBox()
    const legend = await page.locator('.ps-legend').boundingBox()
    const camera = await page.locator('.ps-camera').boundingBox()

    if (!scene || !legend || !camera) {
      throw Error('Missing scene controls')
    }

    if (width === 390) {
      expect(legend.y + legend.height).toBeLessThanOrEqual(scene.y)
      expect(camera.y).toBeGreaterThanOrEqual(scene.y + scene.height)
    }

    await page.screenshot({ path: info.outputPath('setup-' + width + '.png') })
    await page.getByLabel('Playback speed').selectOption('4')
    await page.getByLabel('Pause at each step').check()
    await play.click()
    await expect(button(page, 'Develop')).toHaveAttribute(
      'aria-current',
      'step'
    )
    await expect(play).toContainText('Play')
    await expect(page.locator('.ps-reason')).toContainText('Developer')
    expect(await bounds()).toEqual(before)
    await page.getByLabel('Process position').fill('12')
    await expect(button(page, 'Wet etch')).toHaveAttribute(
      'aria-current',
      'step'
    )
    const timing = page.locator('.ps-play output')

    await expect(timing).toHaveText('200.00 / 350.00 s')
    expect(
      await timing.evaluate((el) => el.scrollWidth <= el.clientWidth)
    ).toBe(true)
    // Keep the step synchronized with the frame even immediately after seeking.
    expect(
      await button(page, 'Wet etch').evaluate(
        (el) => getComputedStyle(el).transitionDuration
      )
    ).toBe('0s')
    await page.screenshot({ path: info.outputPath('etch-' + width + '.png') })
    for (const position of ['16.75', '17.25', '17.75', '18.95']) {
      await page.getByLabel('Process position').fill(position)
      await expect(button(page, 'Strip')).toHaveAttribute(
        'aria-current',
        'step'
      )
      await expect(page.locator('.ps-caption')).toContainText('Wet strip')
      await expect(page.locator('.ps-reason')).toContainText('Solvent')
      if (position === '17.75') {
        const liquids = page.getByLabel('Show liquids')
        const readings = await page.locator('.ps-readings').innerText()

        await liquids.uncheck()
        await expect(liquids).not.toBeChecked()
        await expect(page.locator('.ps-legend')).not.toContainText('Solvent')
        expect(await page.locator('.ps-readings').innerText()).toBe(readings)
        await liquids.check()
        await expect(page.locator('.ps-legend')).toContainText('Solvent')
        await button(page, 'Section').click()
        await page.screenshot({
          path: info.outputPath('strip-section-' + width + '.png')
        })
        await button(page, 'Process').click()
        expect(await page.locator('.ps-readings').innerText()).toBe(readings)
      }

      expect(await bounds()).toEqual(before)
      await page.screenshot({
        path: info.outputPath('strip-' + position + '-' + width + '.png')
      })
    }

    await button(page, 'Result').click()
    await expect(
      page.locator(
        '.ps-steps [aria-current=step], .ps-steps [aria-pressed=true]'
      )
    ).toHaveCount(1)
    await expect(page.locator('.ps-reason')).toContainText('Silicon is exposed')
    expect(await bounds()).toEqual(before)
    await page.screenshot({ path: info.outputPath('result-' + width + '.png') })
    await button(page, 'Wafer').click()
    const wafer = page.locator('.ps-wafer')

    await expect(wafer.locator('use')).toHaveCount(
      await wafer.locator('option').count()
    )
    await expect(wafer).toContainText('Width spread')
    expect(
      await wafer.evaluate(
        (el) =>
          el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth
      )
    ).toBe(true)
    await page.screenshot({ path: info.outputPath('wafer-' + width + '.png') })
    await page.getByLabel('Inspect die').selectOption({ index: 0 })
    await button(page, 'Inspect section').click()
    await button(page, 'Zoom in').click()
    await page.screenshot({ path: info.outputPath('cut-' + width + '.png') })
    await button(page, 'Reset view').click()
    await button(page, 'Process').click()
    await button(page, 'Expose').click()
    await expect(page.locator('.ps-play output')).toContainText('0.00')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width)
    await page.getByLabel('Pause at each step').uncheck()
    await page.getByLabel('Playback speed').selectOption('1')
    if (width === 1728) {
      await button(page, 'Switch to light mode').click()
    } else {
      await button(page, 'Mask').click()
      await page.screenshot({
        path: info.outputPath('mask-390.png'),
        fullPage: true
      })
      await button(page, 'View process').click()
      await button(page, 'Search').click()
      await button(page, 'Search 27 recipes').click()
      await expect(page.getByLabel('Candidate comparison')).toBeVisible()
      await page.getByText('Compare with another candidate').click()
      await page
        .getByRole('combobox', { name: 'Compare with', exact: true })
        .selectOption('2')
      await page.screenshot({
        path: info.outputPath('compare-390.png'),
        fullPage: true
      })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width)
      await button(page, 'Back to design').click()
      await expect(button(page, 'Search 27 recipes')).toBeVisible()
    }
  }
})

test('explains unresolved, interrupted and infeasible searches without losing the design', async ({
  page
}) => {
  await open(page)
  await button(page, 'Search').click()
  await field(page, 'Tolerance ± (µm)', '0.005')
  await expect(page.getByRole('alert')).toContainText('0.125 µm')
  await field(page, 'Lateral limit (nm)', '50')
  await expect(page.getByRole('alert')).toContainText('requires at least')
  await button(page, 'Search 27 recipes').click()
  await expect(page.getByText(/No match in this search/)).toBeVisible()
  await button(page, 'Back to design').click()
  await expect(page.getByLabel('Lateral limit (nm)')).toHaveValue('50.00')
  await button(page, 'Recipe').click()
  await field(
    page,
    'Exposure (s)',
    Array.from({ length: 10 }, (_, i) => String(i / 2)).join(',')
  )
  await field(
    page,
    'Development (s)',
    Array.from({ length: 10 }, (_, i) => String(i + 1)).join(',')
  )
  await field(
    page,
    'Wet etch (s)',
    Array.from({ length: 10 }, (_, i) => String(i + 300)).join(',')
  )
  await button(page, 'Search').click()
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await button(page, 'Search').click()

  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/analysis/pattern/study.worker.ts*', async (route) => {
    await gate
    await route.continue().catch(() => undefined)
  })
  try {
    await button(page, 'Search 1000 recipes').click()
    const cancel = page.getByRole('button', { name: /Cancel search/ })

    await expect(cancel).toBeVisible()
    await cancel.click()
    await expect(page.getByText(/Cancelled/)).toBeVisible()
  } finally {
    release()
  }

  await expect(
    page.getByRole('combobox', { name: 'Study', exact: true }).locator('option')
  ).toHaveCount(3)
})
