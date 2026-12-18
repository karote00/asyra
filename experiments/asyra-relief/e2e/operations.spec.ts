import { test, expect, type Page } from '@playwright/test'
import { ready } from './desk'

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

test('reviewed reports remain undoable across playback without generating history for frames', async ({
  page
}) => {
  await ready(page)
  await expect(button(page, 'Undo response')).toBeDisabled()
  await button(page, 'Open Rooftop assistance').click()
  await page.getByLabel('Exercise note').fill('Check the mill roster')
  await button(page, 'Mark reviewed').click()
  await expect(page.getByText('3 open')).toBeVisible()
  await button(page, 'Back 30 seconds').click()
  await expect(page.getByText('PAUSED', { exact: true }).last()).toBeVisible()
  await expect(button(page, 'Open Rooftop assistance')).toBeHidden()
  await button(page, 'Return to live').click()
  await button(page, 'Undo response').click()
  await expect(page.getByText('4 open')).toBeVisible()
  await expect(button(page, 'Undo response')).toBeDisabled()
  await button(page, 'Redo response').click()
  await expect(page.getByText('3 open')).toBeVisible()
  await page
    .getByRole('button', { name: /Rooftop assistance Eastbank/ })
    .click()
  await expect(page.getByLabel('Exercise note')).toHaveValue(
    'Check the mill roster'
  )
  await button(page, 'Replay event').click()
  await expect(page.getByRole('region', { name: 'Playback' })).toContainText(
    '09:05:55'
  )
  const download = page.waitForEvent('download')

  await button(page, 'Export exercise log').click()
  const file = await download
  const stream = await file.createReadStream()
  const chunks = []

  for await (const chunk of stream) {
    chunks.push(chunk)
  }

  const log = JSON.parse(Buffer.concat(chunks).toString())

  expect(log.simulation).toBe(true)
  expect(log.reports[0].response).toMatchObject({
    reviewed: true,
    note: 'Check the mill roster'
  })
})

test('map navigation is scoped, reversible and independent of the timeline', async ({
  page
}) => {
  await ready(page)
  const surface = page.locator('#map canvas')
  const raster = page.locator('#base canvas')

  const view = () => raster.evaluate((el) => el.style.transform)

  const start = await view()

  await surface.hover({ position: { x: 310, y: 200 } })
  await page.mouse.wheel(0, -190)
  await expect.poll(view).not.toBe(start)
  const enlarged = await view()

  await page.mouse.down()
  await page.mouse.move(410, 310, { steps: 4 })
  await page.mouse.up()
  await expect.poll(view).not.toBe(enlarged)
  await button(page, 'Reset map').click()
  await expect.poll(view).toBe(start)
  await button(page, 'Map layers').click()
  await page.getByLabel('Flight paths').uncheck()
  await page.getByLabel('Flood extent').uncheck()
  await expect(page.getByLabel('Flood extent')).not.toBeChecked()
  const timeline = page.frameLocator('#trace iframe').locator('canvas')

  await timeline.click()
  await expect(button(page, 'Play')).toBeVisible()
  await expect(page.getByText('2 open')).toBeVisible()
  await expect.poll(view).toBe(start)
  await expect(button(page, 'Undo response')).toBeDisabled()
})

test('holding an image leaves the map clock running, switching aircraft releases it', async ({
  page
}) => {
  await ready(page, '/?exercise=fire')
  await button(page, 'Hold image').click()
  const camera = page.getByRole('region', { name: 'Aerial camera' })
  const clock = page
    .getByRole('region', { name: 'Playback' })
    .locator('span')
    .filter({ hasText: /^\d\d:\d\d:\d\d$/ })
    .first()
  const held = await camera.innerText()

  await expect(clock).not.toHaveText(await clock.innerText())
  await expect(camera).toHaveText(/HELD/)
  expect(await camera.innerText()).toBe(held)
  await expect(button(page, 'Scout 05')).toBeVisible()
  await button(page, 'Scout 05').click()
  await expect(camera).toContainText('Scout 05')
  await expect(camera).toContainText('LIVE')
  await button(page, 'Overhead view').click()
  await expect(button(page, 'Oblique view')).toBeVisible()
  await button(page, 'Expand view').click()
  await expect(camera).toHaveCSS('position', 'fixed')
  await button(page, 'Restore view').click()
  await expect(camera).not.toHaveCSS('position', 'fixed')
})

test('opening and hiding cameras reuses the original Core lifetimes without cold starts', async ({
  page
}) => {
  await ready(page)
  const first = page.frames()

  expect(first).toHaveLength(6)
  await expect(page.locator('iframe:visible')).toHaveCount(2)

  for (let cycle = 0; cycle < 2; cycle++) {
    await button(page, 'All cameras').click()
    await expect(button(page, 'Single camera')).toBeEnabled()
    await expect(page.locator('iframe:visible')).toHaveCount(4)
    expect(page.frames().every((frame) => first.includes(frame))).toBe(true)
    await button(page, 'Follow Scout 02').click()
    await expect(
      page.getByRole('region', { name: 'Aerial camera' }).getByRole('heading')
    ).toHaveText('Scout 02')
    await button(page, 'Helix 01').click()
    await button(page, 'Single camera').click()
    await expect(button(page, 'All cameras')).toBeEnabled()
    await expect(page.locator('iframe:visible')).toHaveCount(2)
    expect(page.frames()).toHaveLength(6)
    expect(first.every((frame) => !frame.isDetached())).toBe(true)
  }

  await button(page, 'Pause').click()
  await expect(button(page, 'Play')).toBeVisible()
})

test('live comparison stays active while the replay is paused and hides independently', async ({
  page
}, info) => {
  await ready(page)
  await button(page, 'All cameras').click()
  await expect(button(page, 'Single camera')).toBeEnabled()
  await button(page, 'Compare with live').click()
  await expect(button(page, 'Close comparison')).toBeEnabled()
  await expect(page.locator('iframe:visible')).toHaveCount(5)
  const panel = page.locator('#comparison').locator('..')
  const timeline = page.getByRole('region', { name: 'Playback' })

  await expect(timeline).toContainText('REPLAY')
  await button(page, 'Pause').click()
  await expect(timeline).toContainText('PAUSED')
  const before = await panel.innerText()
  const fixed = await timeline.innerText()

  await expect(panel).not.toHaveText(before)
  expect(await timeline.innerText()).toBe(fixed)
  await page.screenshot({ path: info.outputPath('comparison.png') })
  await button(page, 'Return to live').click()
  await button(page, 'Pause').click()
  await expect(panel).not.toHaveText(await panel.innerText())
  await button(page, 'Close comparison').click()
  await expect(page.locator('iframe:visible')).toHaveCount(4)
  await button(page, 'Return to live').click()
  await expect(timeline).toContainText('LIVE')
})

test('every 3D monitor renders the actual landscape before readiness and hidden views then stop', async ({
  page
}) => {
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype
    const original = gl.drawElementsInstanced
    let batches = 0

    gl.drawElementsInstanced = function (...args) {
      const instances = args[4]

      if (instances > 1) {
        batches++
      }

      original.apply(this, args)
    }

    Object.assign(window, { readBatches: () => batches })
  })
  await ready(page)

  const counts = () =>
    page.evaluate(() => {
      return ['flight', 'left', 'right', 'comparison'].map((id) => {
        const frame = document.querySelector<HTMLIFrameElement>(
          '#' + id + ' iframe'
        )
        const view = frame?.contentWindow as
          (Window & { readBatches: () => number }) | undefined

        return view?.readBatches() ?? 0
      })
    })

  const sizes = () =>
    page.evaluate(() =>
      ['left', 'right', 'comparison'].map((id) => {
        const canvas = document
          .querySelector<HTMLIFrameElement>('#' + id + ' iframe')
          ?.contentDocument?.querySelector('canvas')

        return [canvas?.width, canvas?.height]
      })
    )

  const initial = await sizes()

  expect(
    initial.flat().every((value) => value !== undefined && value > 1)
  ).toBe(true)
  const first = await counts()

  for (const count of first) {
    expect(count).toBeGreaterThan(0)
  }

  await expect
    .poll(async () => (await counts())[0])
    .toBeGreaterThan(first[0] + 10)
  expect((await counts()).slice(1)).toEqual(first.slice(1))
  await button(page, 'All cameras').click()
  await button(page, 'Compare with live').click()
  await expect
    .poll(async () => (await counts()).every((n, i) => n > first[i]))
    .toBe(true)
  expect(await sizes()).toEqual(initial)
})
