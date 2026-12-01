import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function openTools(page: Page, name: string) {
  const summary = page.locator('summary').getByText(name, { exact: true })
  const details = summary.locator('xpath=ancestor::details[1]')

  if (!(await details.evaluate((element) => element.hasAttribute('open')))) {
    await summary.click()
  }
}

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
  await openTools(page, 'Recipe and saved runs')
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  const runs = page.getByRole('combobox', { name: 'Retained wafer run' })

  await expect(runs.locator('option')).toHaveCount(1)
  const first = await runs.inputValue()

  await page.getByRole('button', { name: 'After strip' }).click()
  await expect(page.getByTestId('site-material')).toHaveText('Exposed silicon')
  await openTools(page, 'Wafer map and measurements')
  await page
    .getByLabel('Inspect die', { exact: true })
    .selectOption({ index: 0 })
  await expect(page.getByTestId('site-material')).toHaveText('Residual oxide')
  await page.getByRole('button', { name: 'Immerse wafer' }).click()
  const selected = page.getByLabel('Selected die', { exact: true })
  const outerSite = await selected.getAttribute('y')

  await page.getByRole('button', { name: 'Center die' }).click()
  await expect(selected).not.toHaveAttribute('y', outerSite ?? '')
  await page.getByRole('button', { name: 'After strip' }).click()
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
  await openTools(page, 'Recipe and saved runs')
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  await expect(runs.locator('option')).toHaveCount(2)
  await expect(page.getByTestId('site-material')).toHaveText('Residual oxide')
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await openTools(page, 'Recipe and saved runs')
  await expect(runs.locator('option')).toHaveCount(2)
  await runs.selectOption(first)
  await page.getByRole('button', { name: 'After strip' }).click()
  await expect(page.getByTestId('site-material')).toHaveText('Exposed silicon')
})

test('calibrates a recipe from two partial losses and exports independent point residuals', async ({
  page
}) => {
  await page.goto('/')
  await openTools(page, 'Recipe and saved runs')
  await page.getByText('Fit rates from blanket wafers').click()
  await page
    .getByLabel('Measurement reference', { exact: true })
    .fill('Test coupons A')
  await page
    .getByLabel('Blanket coupon measurements')
    .fill('0,500,300,120\n24,500,310,120')
  await page.getByRole('button', { name: 'Apply measured rates' }).click()
  await expect(page.getByLabel('Edge rate (nm/min)')).toHaveValue('80')
  await openTools(page, 'Recipe and saved runs')
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  await openTools(page, 'Wafer map and measurements')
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
  await openTools(page, 'Recipe and saved runs')
  await expect(page.getByLabel('Retained wafer run')).toHaveValue(report.runId)
})

test('W04 animates wafer removal, pauses the moving interface and replays the retained process', async ({
  page
}) => {
  const jobs: string[] = []

  page.on('worker', (worker) => {
    if (worker.url().includes('wafer.worker')) {
      jobs.push(worker.url())
    }
  })
  await page.goto('/')
  const resist = page
    .getByRole('img', { name: 'Three-dimensional material topography' })
    .locator('path[fill="#e5ad61"]')

  const maskShape = () =>
    resist.evaluateAll((paths) => paths.map((p) => p.getAttribute('d')))

  const bath = page.getByRole('img', { name: 'Wafer immersion' })

  await expect(
    page.getByRole('button', { name: 'Wet etch', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  const initialMask = await maskShape()

  expect(initialMask.length).toBeGreaterThan(0)
  await openTools(page, 'Recipe and saved runs')
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  const pause = page.getByRole('button', { name: 'Pause process' })
  const output = page.getByLabel('Wet etch time', { exact: true })
  const front = page.getByTestId('oxide-interface')

  await expect(pause).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Wet etch', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Play full process' }).click()
  await expect(
    page.getByRole('button', { name: 'Immerse wafer' })
  ).toHaveAttribute('aria-pressed', 'true')
  const holder = bath.getByLabel('Wafer holder')
  const position = await holder.getAttribute('transform')

  await expect.poll(() => holder.getAttribute('transform')).not.toBe(position)
  await pause.click()
  const held = await holder.getAttribute('transform')

  await page.waitForTimeout(180)
  expect(await holder.getAttribute('transform')).toBe(held)
  await expect(output).toHaveText('0 s of wet etching')
  await page.getByRole('button', { name: 'Resume process' }).click()
  await expect(
    page.getByRole('button', { name: 'Wet etch', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  const first = await front.getAttribute('d')

  await expect.poll(() => front.getAttribute('d')).not.toEqual(first)
  await pause.click()
  const frozen = await front.getAttribute('d'),
    time = await output.textContent()

  await page.waitForTimeout(220)
  expect(await front.getAttribute('d')).toBe(frozen)
  expect(await output.textContent()).toBe(time)
  const slider = page.getByRole('slider', { name: 'Bath exposure' })

  await slider.fill('0.5')
  await expect(output).toHaveText('160 s of wet etching')
  await expect(page.getByText('233.33 nm', { exact: true })).toBeVisible()
  const halfway = await front.getAttribute('d')

  expect(await maskShape()).toEqual(initialMask)

  await page.getByLabel('Playback speed').selectOption('4')
  await slider.fill('0.95')
  await page.getByRole('button', { name: 'Resume process' }).click()
  const rinse = page.getByRole('button', { name: 'Rinse', exact: true })

  await expect
    .poll(() => rinse.getAttribute('aria-pressed'), { intervals: [50, 80] })
    .toBe('true')
  await expect(
    page.getByRole('button', { name: 'After strip' })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('site-material')).toHaveText('Exposed silicon')
  await expect(resist).toHaveCount(0)
  await page.getByRole('button', { name: 'Replay etch' }).click()
  await expect(pause).toBeVisible()
  await expect.poll(() => output.textContent()).not.toBe('320 s of wet etching')
  await slider.fill('0.5')
  await expect(front).toHaveAttribute('d', halfway ?? 'missing interface')
  await page.getByRole('button', { name: 'After strip' }).click()
  await expect(page.getByRole('button', { name: 'Replay etch' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Replay etch' })).toBeVisible()
  expect(jobs).toHaveLength(1)
})

test('W05 orbits the die at fixed exposure and restores its cutaway camera', async ({
  page
}, info) => {
  const workers: string[] = []

  page.on('worker', (worker) => workers.push(worker.url()))

  let finishWorker = () => {
    /* assigned by the promise */
  }

  const gate = new Promise<void>((resolve) => {
    finishWorker = resolve
  })

  await page.context().route(/wafer\.worker[^/]*$/, async (route) => {
    await gate
    await route.continue()
  })
  await page.goto('/?example=wafer')
  const slider = page.getByRole('slider', { name: 'Bath exposure' })

  await expect(slider).toBeEnabled()
  await openTools(page, 'Recipe and saved runs')
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  try {
    await expect(
      page.getByRole('button', { name: 'Cancel', exact: true })
    ).toBeVisible()
    await expect(slider).toBeDisabled()
  } finally {
    finishWorker()
  }

  await slider.fill('0.5')
  const panel = page
    .getByRole('heading', { name: 'Etching the oxide' })
    .locator('xpath=ancestor::section[1]')
  const plot = panel.getByRole('img', {
    name: 'Three-dimensional material topography'
  })
  const reset = panel.getByRole('button', { name: 'Reset view' })
  const face = page.getByTestId('oxide-interface')

  await openTools(page, 'Wafer map and measurements')
  const map = page.getByRole('img', { name: 'Wafer map of printable dies' })
  const before = await face.getAttribute('d')
  const tiles = await map.innerHTML()

  await expect(reset).toBeDisabled()
  await plot.scrollIntoViewIfNeeded()
  await panel.screenshot({ path: info.outputPath('die-default.png') })
  const box = await plot.boundingBox()

  if (!box) {
    throw new Error('Die surface is missing')
  }

  const x = box.x + box.width / 2,
    y = box.y + box.height / 2

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + box.width * 0.11, y - box.height * 0.25, {
    steps: 8
  })
  await page.mouse.up()
  await expect(reset).toBeEnabled()
  await expect(face).not.toHaveAttribute('d', before ?? '')
  await panel.screenshot({ path: info.outputPath('die-low.png') })
  await plot.focus()
  for (let i = 0; i < 12; i++) {
    await plot.press('ArrowRight')
  }

  await expect(face).toHaveCount(0)
  await panel.screenshot({ path: info.outputPath('die-rear.png') })
  await expect(page.getByLabel('Wet etch time', { exact: true })).toHaveText(
    '160 s of wet etching'
  )
  await expect(page.getByText('233.33 nm', { exact: true })).toBeVisible()
  expect(await map.innerHTML()).toBe(tiles)
  await reset.click()
  await expect(face).toHaveAttribute('d', before ?? '')
  await expect(reset).toBeDisabled()
  expect(workers.filter((url) => url.includes('wafer.worker'))).toHaveLength(1)
})

test.describe('Touch die inspection', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('orbits a full die with a finger and returns to the same cutaway', async ({
    page
  }, info) => {
    await page.goto('/?example=wafer')
    await expect(
      page.getByRole('img', { name: 'Three-dimensional material topography' })
    ).toBeInViewport({ ratio: 0.95 })
    await expect(
      page.getByRole('button', { name: 'Play etch' })
    ).toBeInViewport()
    await expect(page.getByLabel('Etch time (s)')).toBeHidden()
    await page.screenshot({ path: info.outputPath('mobile-opening.png') })
    await page.getByRole('button', { name: 'Wet etch', exact: true }).tap()
    const plot = page.getByRole('img', {
      name: 'Three-dimensional material topography'
    })
    const toggle = page.getByRole('button', { name: 'Cutaway' })
    const reset = page.getByRole('button', { name: 'Reset view' })
    const front = page.getByTestId('oxide-interface')
    const before = await front.getAttribute('d')

    await toggle.tap()
    await expect(front).toHaveCount(0)
    await plot.scrollIntoViewIfNeeded()
    const box = await plot.boundingBox()

    if (!box) {
      throw new Error('Die surface is missing')
    }

    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    const touch = await page.context().newCDPSession(page)

    try {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y }]
      })
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + box.width / 4, y: y + box.height / 4 }]
      })
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: []
      })
    } finally {
      await touch.detach()
    }

    await expect(reset).toBeEnabled()
    await plot.screenshot({ path: info.outputPath('die-touch.png') })
    // A native touch release must reset the camera even if the browser delays
    // or suppresses the synthesized click after a drag.
    await reset.evaluate((button) =>
      button.addEventListener(
        'click',
        (event) => event.stopImmediatePropagation(),
        { capture: true, once: true }
      )
    )
    await reset.tap()
    await expect(reset).toBeDisabled()
    await toggle.tap()
    await expect(front).toHaveAttribute('d', before ?? '')
  })
})

test('W06 previews the current recipe and confines each drag to its visible scene', async ({
  page
}, info) => {
  const workers: string[] = []

  page.on('worker', (worker) => workers.push(worker.url()))
  await page.goto('/?example=wafer')
  const play = page.getByRole('button', { name: 'Play etch' })
  const speed = page.getByLabel('Playback speed')
  const slider = page.getByRole('slider', { name: 'Bath exposure' })
  const reset = page.getByRole('button', { name: 'Reset view' })

  await expect(play).toBeEnabled()
  await expect(page.getByLabel('Inspect die')).toBeHidden()
  await expect(page.getByLabel('Etch time (s)')).toBeHidden()
  await expect(play).toBeInViewport()
  await page.screenshot({ path: info.outputPath('desktop-opening.png') })
  await speed.selectOption('0.5')
  await play.click()
  await expect(
    page.getByRole('button', { name: 'Pause process' })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Immerse wafer' }).click()
  const bath = page.getByRole('img', {
    name: 'Wafer immersion'
  })

  await bath.scrollIntoViewIfNeeded()
  const box = await bath.boundingBox()

  if (!box) {
    throw new Error('Missing bath view')
  }

  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  const shape = bath.getByLabel('Bath vessel')
  const before = await shape.getAttribute('d')

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 80, y - 20, { steps: 4 })
  await expect(shape).not.toHaveAttribute('d', before ?? '')
  await page.mouse.up()
  const rotated = await shape.getAttribute('d')

  await speed.selectOption('1')
  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 80))
  await page.getByRole('button', { name: 'Resume process' }).click()
  await page.mouse.move(x, y)
  await page.mouse.down()
  const viewport = await bath.elementHandle()

  await page.clock.runFor(2100)
  const detail = bath.getByLabel('Die magnification')

  const scale = () =>
    detail.evaluate(
      (g) =>
        (g as unknown as SVGGraphicsElement).transform.baseVal.getItem(1).matrix
          .a
    )

  const early = await scale()

  await expect(page.getByLabel('Wet etch time', { exact: true })).toHaveText(
    '0 s of wet etching'
  )
  await page.clock.runFor(400)
  expect(await scale()).toBeGreaterThan(early)
  expect(await shape.getAttribute('d')).toBe(rotated)
  await bath.screenshot({ path: info.outputPath('zoom-to-die.png') })
  await page.clock.runFor(950)
  expect(
    await viewport?.evaluate(
      (svg) =>
        svg ===
        document.querySelector(
          'svg[aria-label="Three-dimensional material topography"]'
        )
    )
  ).toBe(true)
  const front = page.getByTestId('oxide-interface')

  await slider.fill('0.5')
  const still = await front.getAttribute('d')

  await page.mouse.move(x + 100, y + 10)
  await page.mouse.up()
  await expect(front).toHaveAttribute('d', still ?? '')
  await expect(reset).toBeEnabled()
  await reset.click()
  const die = page.getByRole('img', {
    name: 'Three-dimensional material topography'
  })

  await expect(die.getByText('Buffered oxide etchant')).toHaveCount(0)
  await expect(
    page.getByText('Buffered oxide etchant', { exact: true })
  ).toBeVisible()
  await expect(page.getByText('233.33 nm', { exact: true })).toBeVisible()
  await page
    .getByRole('heading', { name: 'Etching the oxide' })
    .locator('xpath=ancestor::section[1]')
    .screenshot({ path: info.outputPath('wet-die.png') })
  const baseline = await page.getByTestId('oxide-interface').getAttribute('d')

  await die.scrollIntoViewIfNeeded()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.move(x + 70, y + 5)
  await page.mouse.up()
  await expect(page.getByTestId('oxide-interface')).toHaveAttribute(
    'd',
    baseline ?? ''
  )
  expect(await die.locator('path').count()).toBeLessThan(450)
  expect(workers.filter((url) => url.includes('wafer.worker'))).toHaveLength(0)
  await expect(page.getByLabel('Retained wafer run')).toHaveCount(0)
})

test('previews edited rates and durations without altering a retained result', async ({
  page
}) => {
  await page.goto('/?example=wafer')
  const etchant = page.getByRole('switch', {
    name: 'Show buffered oxide etchant'
  })

  await etchant.click()
  await openTools(page, 'Recipe and saved runs')
  await page.getByRole('button', { name: 'Run wafer etch and save' }).click()
  const source = page.getByRole('combobox', { name: 'Playback source' })
  const slider = page.getByRole('slider', { name: 'Bath exposure' })

  await expect(source).toHaveValue('retained')
  const duration = page.getByLabel('Etch time (s)', { exact: true })

  await duration.fill('60')
  await duration.press('Tab')
  await expect(source).toHaveValue('recipe')
  await expect(etchant).not.toBeChecked()
  await slider.fill('0.5')
  await expect(page.getByText('450 nm', { exact: true })).toBeVisible()
  await source.selectOption('retained')
  await expect(etchant).not.toBeChecked()
  await slider.fill('0.5')
  await expect(page.getByText('233.33 nm', { exact: true })).toBeVisible()
  await expect(
    page.getByLabel('Retained wafer run').locator('option')
  ).toHaveCount(1)
})

test('W07 follows rinse and strip continuously and holds the final view', async ({
  page
}, info) => {
  await page.goto('/?example=wafer')
  const slider = page.getByRole('slider', { name: 'Bath exposure' })

  await slider.fill('1')
  const plot = page.getByRole('img', {
    name: 'Three-dimensional material topography'
  })
  const front = plot.getByTestId('oxide-interface')

  await plot.press('ArrowLeft')
  const bounds = await plot.boundingBox()
  const shape = await front.getAttribute('d')
  const liquid = plot.getByLabel('Etchant bath')
  const mask = plot.getByLabel('Patterned photoresist')

  const opacity = async (element: typeof mask) =>
    element.evaluate((el) => Number(getComputedStyle(el).opacity))

  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  await page.getByRole('button', { name: 'Resume process' }).click()
  await page.clock.runFor(850)
  await expect(liquid).toHaveCount(1)
  const rinse = await opacity(liquid)

  expect(rinse).toBeGreaterThan(0)
  expect(rinse).toBeLessThan(1)
  await page.getByRole('button', { name: 'Pause process' }).click()
  await page.clock.runFor(500)
  expect(await opacity(liquid)).toBe(rinse)
  await expect(page.getByLabel('Wet etch time', { exact: true })).toHaveText(
    '320 s of wet etching'
  )
  const wet = page.getByRole('switch', { name: 'Show buffered oxide etchant' })

  await wet.click()
  expect(await opacity(liquid)).toBe(0)
  await wet.click()
  expect(await opacity(liquid)).toBe(rinse)
  await page.getByLabel('Playback speed').selectOption('2')
  await page.getByRole('button', { name: 'Resume process' }).click()
  await page.clock.runFor(1000)
  const stripping = await opacity(mask)

  expect(stripping).toBeGreaterThan(0)
  expect(stripping).toBeLessThan(1)
  await page.clock.runFor(1200)
  await expect(page.getByRole('button', { name: 'Replay etch' })).toBeVisible()
  await expect(mask).toHaveCount(0)
  await expect(liquid).toHaveCount(0)

  await page.clock.runFor(4000)
  await expect(front).toHaveAttribute('d', shape ?? '')
  expect(await plot.boundingBox()).toEqual(bounds)
  await plot.screenshot({ path: info.outputPath('held-endpoint.png') })
  await wet.click()
  await page.getByRole('button', { name: 'Play full process' }).click()
  await expect(page.getByTestId('etchant-level')).toHaveCSS('opacity', '0')
})

test('touch inspection hides etchant in the bath, cutaway and section without changing exposure', async ({
  browser
}, info) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    baseURL: info.project.use.baseURL
  })

  try {
    const page = await context.newPage()

    await page.goto('/?example=wafer')
    const toggle = page.getByRole('switch', {
      name: 'Show buffered oxide etchant'
    })

    await expect(toggle).toBeChecked()
    await toggle.tap()
    await expect(toggle).not.toBeChecked()
    await page.getByRole('button', { name: 'Patterned resist' }).tap()
    const level = page.getByTestId('etchant-level')

    await expect(level).toHaveCSS('opacity', '0')
    await page.getByRole('slider', { name: 'Bath exposure' }).fill('0.5')
    await expect(page.getByLabel('Wet etch time', { exact: true })).toHaveText(
      '160 s of wet etching'
    )
    const plot = page.getByRole('img', {
      name: 'Three-dimensional material topography'
    })
    const front = plot.getByTestId('oxide-interface')
    const shape = await front.getAttribute('d')

    await expect(plot.getByLabel('Etchant bath')).toHaveCSS('opacity', '0')
    await openTools(page, 'Wafer map and measurements')
    const section = page.getByRole('img', {
      name: 'Modeled section through the selected die'
    })

    await expect(section.getByLabel('Etchant in section')).toHaveCSS(
      'opacity',
      '0'
    )
    await toggle.tap()
    await expect(section.getByLabel('Etchant in section')).toHaveCSS(
      'opacity',
      '1'
    )
    await expect(plot.getByLabel('Etchant bath')).toHaveCSS('opacity', '1')
    await expect(front).toHaveAttribute('d', shape ?? '')
    await expect(page.getByLabel('Wet etch time', { exact: true })).toHaveText(
      '160 s of wet etching'
    )
  } finally {
    await context.close()
  }
})

test('W09 keeps wafer controls within reach across wide and narrow workspaces', async ({
  page
}, info) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/?example=wafer')
  const slider = page.getByRole('slider', { name: 'Bath exposure' })
  const time = page.getByLabel('Wet etch time', { exact: true })
  const plot = page.getByRole('group', { name: 'Wafer viewport' })
  const play = page.getByRole('button', { name: 'Play etch' })

  const box = (loc: typeof slider) =>
    loc.evaluate((el) => el.getBoundingClientRect().toJSON())

  for (const [width, height] of [
    [1728, 878],
    [3456, 1756],
    [1024, 768],
    [768, 900],
    [390, 844],
    [320, 740]
  ]) {
    await page.setViewportSize({ width, height })
    const scrub = await box(slider),
      view = await box(plot),
      action = await box(play),
      reading = await box(time)

    expect(scrub.width).toBeLessThanOrEqual(520)
    expect(Math.abs(reading.x - action.x)).toBeLessThan(420)
    if (width >= 1024) {
      expect(scrub.x).toBeGreaterThanOrEqual(view.right)
      expect(scrub.bottom).toBeLessThanOrEqual(view.bottom)
      const inspect = await box(
        page
          .locator('summary')
          .filter({ hasText: 'Wafer map and measurements' })
      )
      const recipe = await box(
        page.locator('summary').filter({ hasText: 'Recipe and saved runs' })
      )

      expect(inspect.width).toBeLessThan(250)
      expect(recipe.width).toBeLessThan(250)
      expect(Math.abs(inspect.y - recipe.y)).toBeLessThan(2)
    } else {
      expect(action.y).toBeGreaterThanOrEqual(view.bottom)
      await expect(play).toBeInViewport()
    }

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width)
    if (width === 1728 || width === 390) {
      await page.screenshot({
        path: info.outputPath('wafer-' + width + '.png')
      })
    }
  }

  await slider.fill('0.5')
  await expect(time).toHaveText('160 s of wet etching')
  await openTools(page, 'Wafer map and measurements')
  await expect(page.getByLabel('Inspect die')).toBeVisible()
  await openTools(page, 'Recipe and saved runs')
  await expect(page.getByLabel('Etch time (s)')).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(320)
})

test('W10 starts at wet etch and compares radial wafer sites at one exposure', async ({
  page
}, info) => {
  const workers: string[] = []

  page.on('worker', (worker) => workers.push(worker.url()))
  await page.goto('/?example=wafer')
  const time = page.getByLabel('Wet etch time', { exact: true })
  const stage = page.getByRole('button', { name: 'Wet etch', exact: true })

  await expect(stage).toHaveAttribute('aria-pressed', 'true')
  await expect(time).toHaveText('0 s of wet etching')
  await expect(page.getByTestId('oxide-interface')).toBeVisible()
  await page.getByRole('button', { name: 'Play etch', exact: true }).click()
  await expect(time).not.toHaveText('0 s of wet etching')
  await page.getByRole('button', { name: 'Pause process' }).click()
  await page.getByRole('slider', { name: 'Bath exposure' }).fill('0.5')
  await openTools(page, 'Wafer map and measurements')
  const die = page.getByLabel('Inspect die', { exact: true })
  const map = page.getByRole('img', { name: 'Wafer map of printable dies' })

  const tile = (x: number, y: number) =>
    map.locator('rect').filter({
      has: page.getByText('Die ' + x + ', ' + y + ' mm', { exact: true })
    })

  const color = (x: number, y: number) =>
    tile(x, y).evaluate((el) => getComputedStyle(el).fill)

  await tile(-20, 30).click()
  await expect(die.locator('option:checked')).toHaveText('X -20, Y 30 mm')
  const compare = page.getByLabel('Opening oxide comparison', { exact: true })

  await expect(compare).toHaveText('Selected 270.95 nm - Center 233.33 nm')
  expect(await color(-20, 30)).not.toBe(await color(0, 0))
  expect(await color(-20, 30)).toBe(await color(20, -30))
  await expect(time).toHaveText('160 s of wet etching')
  await map.screenshot({ path: info.outputPath('wafer-map.png') })
  await die.selectOption({ label: 'X 20, Y -30 mm' })
  await expect(compare).toHaveText('Selected 270.95 nm - Center 233.33 nm')
  await page.getByRole('button', { name: 'After strip' }).click()
  await page.getByRole('button', { name: 'Replay etch' }).click()
  await expect(stage).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Play full process' }).click()
  await expect(
    page.getByRole('img', { name: 'Wafer immersion' })
  ).toBeInViewport()
  await expect(time).toHaveText('0 s of wet etching')
  expect(workers.filter((url) => url.includes('wafer.worker'))).toHaveLength(0)
})

test('W11 screens whole-second times against clearance and lateral travel without another run', async ({
  page
}, info) => {
  const workers: string[] = []

  page.on('worker', (w) => workers.push(w.url()))
  await page.goto('/?example=wafer')
  await openTools(page, 'Find etch time')
  const result = page.getByLabel('Modeled exposure window')
  const limit = page.getByLabel('Maximum lateral etch per side (nm)')
  const spread = page.getByLabel('Rate variation (±%)')

  await expect(result).toContainText('368 s')
  await limit.press('e')
  await expect(result).toHaveCount(0)
  await page.locator('summary').filter({ hasText: 'Find etch time' }).click()
  await openTools(page, 'Find etch time')
  await expect(result).toHaveCount(0)
  await limit.press('Backspace')
  await expect(result).toContainText('368 s')
  await limit.fill('650')
  await expect(result).toHaveText('368–390 s')
  await spread.fill('2')
  await expect(result).toHaveText('376–382 s')
  await page.getByRole('slider', { name: 'Bath exposure' }).fill('0.5')
  await expect(result).toHaveText('376–382 s')
  await spread.fill('5')
  await expect(result).toContainText('No feasible time')
  await expect(page.getByLabel('Clearance requires')).toHaveText(
    '388 s or longer'
  )
  await expect(page.getByLabel('Lateral limit allows')).toHaveText(
    '371 s or shorter'
  )
  await spread.fill('100')
  await expect(result).toHaveCount(0)
  await spread.fill('0')
  await limit.fill('650')
  await page
    .locator('details[open]')
    .filter({ has: limit })
    .screenshot({ path: info.outputPath('modeled-window.png') })
  await expect(page.getByLabel('Wet etch time', { exact: true })).toHaveText(
    '160 s of wet etching'
  )
  expect(workers.filter((url) => url.includes('wafer.worker'))).toHaveLength(0)
  await openTools(page, 'Recipe and saved runs')
  await page.getByLabel('Etch time (s)', { exact: true }).fill('360')
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  await expect(
    page.getByLabel('Retained wafer run').locator('option')
  ).toHaveCount(1)
  await openTools(page, 'Find etch time')
  await limit.fill('650')
  await expect(result).toHaveText('368–390 s')
})

test('W12 imports coordinate measurements, reserves a wafer and reopens its fitted field', async ({
  page
}, info) => {
  await page.goto('/?example=wafer')
  await openTools(page, 'Recipe and saved runs')
  await openTools(page, 'Calibrate from a wafer map')
  const panel = page.getByRole('region', {
    name: 'Coordinate measurement study'
  })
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
  const file = panel.getByLabel('Measurement CSV file')

  await file.setInputFiles({
    name: 'lot-study.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv)
  })
  await panel.getByLabel('Study reference').fill('Fixture lot study')
  await panel.getByLabel('Reserve entire wafer').fill('B')
  await panel.getByRole('button', { name: 'Analyze measurements' }).click()
  await expect(panel.getByText('5 fit sites - 2 check sites')).toBeVisible()
  await expect(panel.getByRole('row', { name: /Opening oxide/ })).toContainText(
    '2.00'
  )
  await expect(
    panel.getByRole('row', { name: /Lateral recession/ })
  ).toContainText('1.58')
  const download = page.waitForEvent('download')

  await panel.getByRole('button', { name: 'Export measurement report' }).click()
  const path = await (await download).path()

  if (!path) {
    throw new Error('Missing coordinate measurement report')
  }

  const report = JSON.parse(await readFile(path, 'utf8'))

  expect(report.input).toEqual({ csv, holdoutWafer: 'B' })
  expect(
    report.analysis.checks.map((s: { residualNm: number }) => s.residualNm)
  ).toEqual([-2, 2])
  await panel.getByRole('button', { name: 'Apply field to recipe' }).click()
  await expect(page.getByLabel('Rate provenance')).toHaveValue(
    'Fixture lot study'
  )
  await panel.getByText('Inspect check sites (2)').click()
  await expect(
    panel.getByRole('img', { name: 'Oxide residual map for wafer B' })
  ).toBeVisible()
  await expect(panel.getByText(/14.00 nm RMS oxide error/)).toBeVisible()
  await panel.screenshot({ path: info.outputPath('coordinate-study.png') })
  await openTools(page, 'Find etch time')
  await page.getByLabel('Maximum lateral etch per side (nm)').fill('650')
  await expect(page.getByLabel('Modeled exposure window')).toHaveText(
    'No feasible time'
  )
  await expect(page.getByLabel('Clearance requires')).toHaveText(
    '410 s or longer'
  )
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Rate provenance')).toHaveValue(
    'Engineering assumption'
  )
  await expect(page.getByLabel('Modeled exposure window')).toHaveText(
    '368–390 s'
  )
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(page.getByLabel('Clearance requires')).toHaveText(
    '410 s or longer'
  )
  await page.getByRole('button', { name: 'Run wafer etch' }).click()
  await expect(
    page.getByLabel('Retained wafer run').locator('option')
  ).toHaveCount(1)
  await page.getByRole('button', { name: 'After strip' }).click()
  await openTools(page, 'Wafer map and measurements')
  const selected = page.getByLabel('Inspect die', { exact: true })

  await selected.selectOption({ label: 'X -20, Y 20 mm' })
  await expect(page.getByTestId('site-material')).toHaveText('Residual oxide')
  await selected.selectOption({ label: 'X 20, Y -20 mm' })
  await expect(page.getByTestId('site-material')).toHaveText('Exposed silicon')
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await openTools(page, 'Recipe and saved runs')
  await openTools(page, 'Calibrate from a wafer map')
  await expect(panel.getByText('5 fit sites - 2 check sites')).toBeVisible()
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  const projectDownload = page.waitForEvent('download')

  await page
    .getByRole('button', { name: 'Export project', exact: true })
    .click()
  const archive = await (await projectDownload).path()

  if (!archive) {
    throw new Error('Missing portable measurement project')
  }

  await page
    .getByLabel('Portable project file', { exact: true })
    .setInputFiles({
      name: 'measured.json',
      mimeType: 'application/json',
      buffer: await readFile(archive)
    })
  await expect(page.getByTestId('project-import-preview')).toContainText(
    '1 retained run'
  )
  page.once('dialog', (dialog) => dialog.accept())
  await page
    .getByRole('button', { name: 'Import and replace current project' })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await openTools(page, 'Recipe and saved runs')
  await openTools(page, 'Calibrate from a wafer map')
  await expect(panel.getByText('5 fit sites - 2 check sites')).toBeVisible()
  await file.setInputFiles({
    name: 'broken.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('wrong,header')
  })
  await panel.getByRole('button', { name: 'Analyze measurements' }).click()
  await expect(panel.getByRole('alert')).toContainText('headers')
  await expect(
    panel.getByRole('button', { name: 'Apply field to recipe' })
  ).toHaveCount(0)
  await expect(page.getByLabel('Rate provenance')).toHaveValue(
    'Fixture lot study'
  )
})

test('W13 compares synthetic check sites on desktop and mobile', async ({
  page
}, info) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/?example=wafer')
    await openTools(page, 'Recipe and saved runs')
    await openTools(page, 'Calibrate from a wafer map')
    const panel = page.getByRole('region', {
      name: 'Coordinate measurement study'
    })

    await panel.getByRole('button', { name: 'Load synthetic example' }).click()
    await panel.getByRole('button', { name: 'Analyze measurements' }).click()
    await expect(panel.getByText(/14.00 nm RMS oxide error/)).toBeVisible()
    await panel.getByText('Inspect check sites (2)').click()
    const map = panel.getByRole('img', {
      name: 'Oxide residual map for wafer B'
    })

    await expect(map.locator('circle').nth(1)).toHaveAttribute('cx', '-24')
    await expect(map.locator('circle').nth(1)).toHaveAttribute('cy', '-24')
    await expect(
      panel.getByText(/422 measured, 420.00 predicted/)
    ).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    ).toBe(true)
    await panel.screenshot({
      path: info.outputPath('check-sites-' + width + '.png')
    })
  }
})

test('W14 zooms about a wafer edge and pans the scene independently of material exposure', async ({
  page
}, info) => {
  const workers: string[] = []

  page.on('worker', (worker) => workers.push(worker.url()))
  await page.goto('/?example=wafer')
  await page.getByRole('slider', { name: 'Bath exposure' }).fill('0.875')
  const plot = page.getByRole('img', {
    name: 'Three-dimensional material topography'
  })
  const face = page.getByTestId('oxide-interface')
  const reset = page.getByRole('button', { name: 'Reset view' })

  // Read the reference geometry from the settled material frame after seeking.
  await expect(page.getByLabel('Wet etch time', { exact: true })).toHaveText(
    '280 s of wet etching'
  )
  const geometry = await face.getAttribute('d')

  const matrix = () =>
    face.evaluate((node) => {
      const m = (node as unknown as SVGGraphicsElement).getScreenCTM()

      if (!m) {
        throw Error('Missing surface transform')
      }

      return { a: m.a, d: m.d, e: m.e, f: m.f }
    })

  await plot.scrollIntoViewIfNeeded()
  const base = await matrix()
  const anchor = await face.evaluate((node) => {
    const path = node as unknown as SVGPathElement
    const ctm = path.getScreenCTM()

    if (!ctm) {
      throw Error('Missing interface transform')
    }

    const p = path
      .getPointAtLength(path.getTotalLength() * 0.41)
      .matrixTransform(ctm)

    return { x: Math.round(p.x), y: Math.round(p.y) }
  })

  await page.mouse.move(anchor.x, anchor.y)
  await page.mouse.wheel(0, -160)
  await expect.poll(async () => (await matrix()).a).toBeGreaterThan(base.a)
  const zoom = await matrix()
  const ratio = zoom.a / base.a

  expect(zoom.e + (anchor.x - base.e) * ratio).toBeCloseTo(anchor.x, 1)
  expect(zoom.f + (anchor.y - base.f) * ratio).toBeCloseTo(anchor.y, 1)
  await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(anchor.x + 36, anchor.y - 22, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  const moved = await matrix()

  expect(moved.e - zoom.e).toBeCloseTo(36, 0)
  expect(moved.f - zoom.f).toBeCloseTo(-22, 0)
  await expect(face).toHaveAttribute('d', geometry ?? '')
  await expect(page.getByLabel('Wet etch time', { exact: true })).toHaveText(
    '280 s of wet etching'
  )
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  await plot.focus()
  await plot.press('+')
  await plot.press('Shift+ArrowLeft')
  const magnification = page.getByLabel('View magnification')
  const inspection = await magnification.innerText()

  const frame = () => plot.locator(':scope > g').getAttribute('transform')

  const framing = await frame()

  await page.getByRole('slider', { name: 'Bath exposure' }).fill('0.95')
  await expect(face).not.toHaveAttribute('d', geometry ?? '')
  expect(await frame()).toBe(framing)
  await plot.screenshot({ path: info.outputPath('wafer-zoom-pan.png') })
  await page.getByRole('button', { name: 'Immerse wafer' }).click()
  const bath = page.getByRole('img', { name: 'Wafer immersion' })

  await bath.focus()
  await expect(magnification).toHaveText(inspection)
  expect(await bath.locator(':scope > g').getAttribute('transform')).toBe(
    framing
  )
  await bath.press('Home')
  await expect(reset).toBeDisabled()
  await page.getByRole('button', { name: 'Wet etch', exact: true }).click()
  await page.getByRole('slider', { name: 'Bath exposure' }).fill('0.875')
  await expect(face).toHaveAttribute('d', geometry ?? '')
  const plus = page.getByRole('button', { name: 'Zoom in', exact: true })

  await plot.focus()
  for (let i = 0; i < 16; i++) {
    await plot.press('+')
  }

  await expect(plus).toBeDisabled()
  for (let i = 0; i < 20; i++) {
    await plot.press('-')
  }

  await expect(
    page.getByRole('button', { name: 'Zoom out', exact: true })
  ).toBeDisabled()
  await reset.click()
  await expect(reset).toBeDisabled()
  expect(workers.filter((url) => url.includes('wafer.worker'))).toHaveLength(0)
})

test.describe('Wafer multitouch inspection', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('W15 pinches and translates the wafer with two fingers without a residual orbit', async ({
    page
  }, info) => {
    await page.goto('/?example=wafer')
    const plot = page.getByRole('img', {
      name: 'Three-dimensional material topography'
    })

    await plot.scrollIntoViewIfNeeded()
    const face = page.getByTestId('oxide-interface')
    const before = await face.getAttribute('d')
    const box = await plot.boundingBox()

    if (!box) {
      throw Error('Missing wafer viewport')
    }

    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    const atCenter = await face.evaluate(
      (node, center) => {
        const ctm = (node as unknown as SVGGraphicsElement).getScreenCTM()

        if (!ctm) {
          throw Error('Missing interface transform')
        }

        const position = new DOMPoint(center.x, center.y).matrixTransform(
          ctm.inverse()
        )

        return { x: position.x, y: position.y }
      },
      { x, y }
    )
    const touch = await page.context().newCDPSession(page)

    try {
      const points = (d: number, dx: number, dy: number) => [
        { id: 1, x: x - d + dx, y: y + dy },
        { id: 2, x: x + d + dx, y: y + dy }
      ]

      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: points(35, 0, 0)
      })
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: points(70, 12, 8)
      })
      await expect(page.getByLabel('View magnification')).toHaveText('200%')
      const shifted = await face.evaluate((node, p) => {
        const ctm = (node as unknown as SVGGraphicsElement).getScreenCTM()

        if (!ctm) {
          throw Error('Missing interface transform')
        }

        const client = new DOMPoint(p.x, p.y).matrixTransform(ctm)

        return { x: client.x, y: client.y }
      }, atCenter)

      expect(shifted.x).toBeCloseTo(x + 12, 0)
      expect(shifted.y).toBeCloseTo(y + 8, 0)
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: []
      })
      await expect(face).toHaveAttribute('d', before ?? '')
      await plot.screenshot({ path: info.outputPath('wafer-pinch.png') })
      await page.getByRole('button', { name: 'Reset view' }).tap()
      await expect(page.getByLabel('View magnification')).toHaveText('100%')
    } finally {
      await touch.detach()
    }
  })
})
