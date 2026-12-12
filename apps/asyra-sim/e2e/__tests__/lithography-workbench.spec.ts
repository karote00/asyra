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
  await page.getByText('Measurements and views', { exact: true }).click()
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
  await page.getByText('Measurements and views', { exact: true }).click()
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
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true })
  ).toBeInViewport({ ratio: 1 })
  const title = page.locator('.sim-examples summary span:visible').first()

  expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  )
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
  await expect(page.getByTestId('through-opening')).toBeInViewport()
  await page.getByText('Measurements and views', { exact: true }).click()
  await expect(page.getByLabel('Developed widths')).toContainText('1.27 µm')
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

  await expect(exposure).toHaveValue('3.00', { timeout: 1200 })
  await expect(exposure).toBeDisabled()
  await page.getByRole('button', { name: 'Use this recipe' }).click()
  await expect(exposure).toBeEnabled()
  await expect(exposure).toHaveValue('3.00')
  await solve(page)
  await expect(
    page.getByLabel('Retained exposure').locator('option:checked')
  ).toContainText('3.00 s')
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
      test.setTimeout(0)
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

      const menu = page.getByLabel('Simulations - Interference lithography')

      await page.keyboard.press('Tab')
      await expect(menu).toBeFocused()
      await page.keyboard.press('Enter')
      await page.keyboard.press('Tab')
      await expect(
        page.getByRole('link', { name: 'Process design', exact: true })
      ).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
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

      await expect(stage).toBeEnabled()
      await stage.focus()
      await page.keyboard.press('Space')
      await expect(stage).toHaveAttribute('aria-pressed', 'true')
      await expect(scene).toBeInViewport({ ratio: 0.9 })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(screen.width)
      await page.screenshot({
        path: info.outputPath(screen.stage.toLowerCase() + '.png'),
        animations: 'disabled'
      })
      const measurements = page.getByText('Measurements and views', {
        exact: true
      })

      await measurements.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByLabel('Optical reading')).toContainText(
        screen.unit
      )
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

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1366, height: 900 }
]) {
  test(
    'keeps the workbench in place from setup to replay at ' +
      viewport.width +
      ' px',
    async ({ page }, info) => {
      await page.setViewportSize(viewport)
      await open(page)
      const viewer = page.getByRole('region', { name: 'Process viewer' })
      const scene = page.getByLabel('Light projection and resist cross-section')

      const takeLayout = async () => ({
        scene: await scene.boundingBox(),
        viewerHeight: await viewer.evaluate(
          (el) => el.getBoundingClientRect().height
        ),
        recipeTop: await page
          .getByRole('heading', { name: 'Exposure recipe' })
          .evaluate((el) => el.getBoundingClientRect().top),
        scroll: await page.evaluate(() => window.scrollY)
      })

      const setup = await takeLayout()

      await page.screenshot({ path: info.outputPath('setup.png') })
      await page.getByRole('button', { name: 'Run lithography' }).click()
      const pause = page.getByRole('button', { name: 'Pause', exact: true })

      await expect(pause).toBeEnabled()
      await page.screenshot({ path: info.outputPath('playing.png') })

      const checkLayout = async () => {
        const layout = await takeLayout()

        const labelsFit = await page
          .getByRole('group', { name: 'Process stages' })
          .getByRole('button')
          .evaluateAll((buttons) =>
            buttons.every((button) => {
              const range = document.createRange()

              range.selectNodeContents(button)
              const text = range.getBoundingClientRect()
              const bounds = button.getBoundingClientRect()

              return (
                text.left >= bounds.left + 1 && text.right <= bounds.right - 1
              )
            })
          )

        expect(labelsFit).toBe(true)
        expect(layout.scroll).toBe(setup.scroll)
        expect(layout.scene).toEqual(setup.scene)
        expect(
          Math.abs(layout.viewerHeight - setup.viewerHeight)
        ).toBeLessThanOrEqual(2)
        expect(
          Math.abs(layout.recipeTop - setup.recipeTop)
        ).toBeLessThanOrEqual(2)
      }

      await checkLayout()
      const timeline = page.getByRole('slider', { name: 'Process playback' })

      for (const time of ['2', '5', '9.2']) {
        await timeline.fill(time)
        await checkLayout()
      }

      await page.getByRole('button', { name: 'Replay process' }).click()
      await expect(pause).toBeEnabled()
      await checkLayout()
      await timeline.fill('9.2')
      await expect(page.getByLabel('Developed widths')).toBeHidden()
      await page.getByText('Measurements and views', { exact: true }).click()
      await expect(page.getByLabel('Developed widths')).toBeVisible()
      await expect(page.getByLabel('Developed widths')).toContainText('1.27 µm')
    }
  )
}

test('starts and pauses the first run from the same keyboard control', async ({
  page
}) => {
  await open(page)
  const play = page.getByRole('button', { name: 'Play process', exact: true })
  const pause = page.getByRole('button', { name: 'Pause', exact: true })

  await expect(play).toBeEnabled({ timeout: 1500 })
  await expect(page.getByLabel('Process playback')).toBeDisabled()
  const startup = await page
    .getByRole('heading', { name: 'Projection setup' })
    .evaluateHandle((heading) => {
      const stages = new Set<string | null>()
      const observer = new MutationObserver((changes) => {
        for (const change of changes) {
          stages.add(change.oldValue)
        }

        stages.add(heading.textContent)
      })

      observer.observe(heading, {
        subtree: true,
        characterData: true,
        characterDataOldValue: true
      })

      return { stages, observer }
    })

  await play.focus()
  await page.keyboard.press('Enter')
  await expect(pause).toBeFocused()
  await page.keyboard.press('Space')
  await expect(play).toBeFocused()
  expect(
    await startup.evaluate(({ stages, observer }) => {
      observer.disconnect()

      return Array.from(stages)
    })
  ).not.toContain('Development')
  await expect(page.getByLabel('Process playback')).toBeEnabled()
  await expect(
    page.getByLabel('Retained exposure').locator('option')
  ).toHaveCount(2)
})

test('keeps the optical transport and cross-section together through each material stage', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page)
  await page.getByRole('button', { name: 'Run lithography' }).click()
  const pause = page.getByRole('button', { name: 'Pause', exact: true })
  const timeline = page.getByRole('slider', { name: 'Process playback' })

  await expect(pause).toBeInViewport({ ratio: 1, timeout: 1500 })
  await pause.click()
  const initial = await timeline.boundingBox()

  if (!initial) {
    throw new Error('Missing playback timeline')
  }

  for (const [value, stage] of [
    ['0', 'Projection'],
    ['2', 'Absorption'],
    ['5', 'Exposure'],
    ['9.2', 'Development']
  ]) {
    await timeline.fill(value)
    await expect(timeline).toHaveAccessibleName('Process playback')
    await expect(timeline).toHaveAttribute('aria-valuetext', new RegExp(stage))
    await expect(timeline).toBeInViewport({ ratio: 1 })
    await expect(
      page.getByLabel('Light projection and resist cross-section')
    ).toBeInViewport({ ratio: 1 })
    const current = await timeline.boundingBox()

    expect(current?.y).toBe(initial.y)
    expect(current?.x).toBe(initial.x)
  }

  await page.screenshot({ path: info.outputPath('mobile-playback.png') })
})

test('follows one resist film continuously from illumination through dissolution', async ({
  page
}, info) => {
  await page.addInitScript(() => {
    const paint = CanvasRenderingContext2D.prototype.putImageData

    CanvasRenderingContext2D.prototype.putImageData = function (
      ...args: [ImageData, number, number]
    ) {
      if (this.canvas.width === 96 && this.canvas.height === 9) {
        const root = document.documentElement

        root.dataset.fieldWrites = String(
          Number(root.dataset.fieldWrites ?? 0) + 1
        )
      }

      return Reflect.apply(paint, this, args)
    }
  })
  await open(page)
  await solve(page)
  const plot = page.getByLabel('Light projection and resist cross-section')
  const slider = page.getByRole('slider', { name: 'Process playback' })

  async function pixels(time: string) {
    await slider.fill(time)
    const points = await plot.evaluate((el) => {
      const matrix = (el as unknown as SVGSVGElement).getScreenCTM()

      if (!matrix) {
        throw Error('Missing wafer coordinates')
      }

      const rect = el.getBoundingClientRect()

      return [90, 384].map((x) => {
        const p = new DOMPoint(x, 280).matrixTransform(matrix)

        return [Math.floor(p.x - rect.left), Math.floor(p.y - rect.top)]
      })
    })
    const png = (await plot.screenshot()).toString('base64')

    return page.evaluate(
      async ({ png, points }) => {
        const raw = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
        const bitmap = await createImageBitmap(
          new Blob([raw], { type: 'image/png' })
        )
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const ctx = canvas.getContext('2d')

        if (!ctx) {
          throw Error('Could not read rendered pixels')
        }

        ctx.drawImage(bitmap, 0, 0)
        bitmap.close()

        return points.map(([x, y]) =>
          Array.from(ctx.getImageData(x, y, 1, 1).data).slice(0, 3)
        )
      },
      { png, points }
    )
  }

  const [amber] = await pixels('1.5')

  expect(amber[0]).toBeGreaterThan(amber[2] + 60)
  const head = plot.getByRole('button', { name: 'Move head 1' })
  const position = await head.boundingBox()

  const writes = () => page.locator('html').getAttribute('data-field-writes')

  const transitions = []

  await pixels('1.61')
  const initialWrites = Number(await writes())

  for (const time of ['1.7', '1.82', '1.94', '2.06', '2.18', '2.3']) {
    const [edge, center] = await pixels(time)

    expect(edge).toEqual(amber)
    transitions.push(center.join(','))
  }

  expect(new Set(transitions).size).toBeGreaterThanOrEqual(5)
  expect(Number(await writes()) - initialWrites).toBe(0)
  const [, exposedCenter] = await pixels('6.19')

  for (const time of ['3.19', '3.21', '6.21', '9.2']) {
    const [edge, center] = await pixels(time)

    if (time === '6.21') {
      center.forEach((value, i) =>
        expect(Math.abs(value - exposedCenter[i])).toBeLessThanOrEqual(2)
      )
    }

    expect(edge).toEqual(amber)
    expect(await head.boundingBox()).toEqual(position)
    await expect(page.getByLabel('Developed line plan view')).toHaveCount(0)
  }

  await page.getByText('Measurements and views', { exact: true }).click()
  await expect(page.getByLabel('Developed widths')).toContainText('1.27 µm')
  await page.screenshot({
    path: info.outputPath('continuous-development.png'),
    animations: 'disabled'
  })
  await page.getByRole('button', { name: 'Show plan view' }).click()
  await expect(page.getByLabel('Developed line plan view')).toBeVisible()
  await page.getByRole('button', { name: 'Absorption', exact: true }).click()
  await page.getByLabel('Show optical fields').check()
  await expect(page.getByText(/Brighter teal/)).toBeVisible()
  const [mapped] = await pixels('2.3')

  expect(mapped).not.toEqual(amber)
  await page.getByLabel('Show optical fields').uncheck()
  expect((await pixels('2.3'))[0]).toEqual(amber)
})

test('holds the reacted film after a partial shutter while the projection heads finish scanning', async ({
  page
}) => {
  await open(page)
  await page.getByText('Projection heads and scan', { exact: true }).click()
  await edit(page, 'Scan speed (µm/s)', '0.5')
  await edit(page, 'Shutter open (%)', '25')
  await solve(page)
  const slider = page.getByLabel('Process playback')
  const plot = page.getByLabel('Light projection and resist cross-section')
  const film = plot.locator('foreignObject')
  const head = plot.getByRole('button', { name: 'Move head 1' })

  await slider.fill('2.8')
  const closed = await film.screenshot()
  const position = await head.getAttribute('transform')

  await slider.fill('5.9')
  expect(await film.screenshot()).toEqual(closed)
  expect(await head.getAttribute('transform')).not.toEqual(position)
  await page.getByText('Measurements and views', { exact: true }).click()
  await page.getByLabel('Show optical fields').check()
  await slider.fill('2.8')
  await expect(page.getByLabel('Optical reading')).toContainText('0 MW/m³')
})
