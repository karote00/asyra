import { createColumn } from './member-input.js'
import { test, expect } from './render-test.js'

test('editor selection supports repeated modifiers and hover feedback', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  for (let i = 0; i < 3; i++) {
    await createColumn(page)
  }

  const rows = page.locator('#members [data-id]')

  await rows.nth(0).click()
  await rows.nth(1).click({ modifiers: ['Control'] })
  await expect(
    page.locator('#members [data-id][aria-pressed="true"]')
  ).toHaveCount(2)
  await rows.nth(1).click({ modifiers: ['Control'] })
  await expect(
    page.locator('#members [data-id][aria-pressed="true"]')
  ).toHaveCount(1)
  await rows.nth(2).click({ modifiers: ['Shift'] })
  await expect(
    page.locator('#members [data-id][aria-pressed="true"]')
  ).toHaveCount(3)
  await rows.nth(1).hover()
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.hovered')
      )
    )
    .toBe(await rows.nth(1).getAttribute('data-id'))
})

test('editor selection renders a registered feedback overlay', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await expect
    .poll(() => page.evaluate(() => window.modelStudio.getSelectionFeedback()))
    .toMatchObject({ selected: 1, edges: 12 })
})

const selectedCount = (page: import('@playwright/test').Page) =>
  page.evaluate(
    () =>
      window.modelStudio.core.getSelection('element')?.getSelectedIds().size ??
      0
  )

test('editor selection bulk commands preserve one undo and automatic storage', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  for (let i = 0; i < 3; i++) {
    await createColumn(page)
  }

  await page.locator('#members [data-id]').first().click()
  await page
    .locator('#members [data-id]')
    .nth(1)
    .click({ modifiers: ['Meta'] })
  await expect.poll(() => selectedCount(page)).toBe(2)
  await expect(page.locator('#properties')).toBeVisible()
  await expect(page.locator('#selection-summary')).toHaveCount(0)
  await page.locator('#viewport').focus()
  await page.keyboard.press('Control+d')
  await expect(page.locator('#members [data-id]')).toHaveCount(5)
  await expect.poll(() => selectedCount(page)).toBe(2)
  await page.click('#undo')
  await expect(page.locator('#members [data-id]')).toHaveCount(3)
  await page.click('#redo')
  await expect(page.locator('#members [data-id]')).toHaveCount(5)
  await page.locator('#viewport').focus()
  await page.keyboard.press('Control+a')
  await expect.poll(() => selectedCount(page)).toBe(5)
  await page.keyboard.press('Delete')
  await expect(page.locator('#members [data-id]')).toHaveCount(0)
  await page.click('#undo')
  await expect(page.locator('#members [data-id]')).toHaveCount(5)
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.core.getUIProperty('model.dirty'))
    )
    .toBe(false)
  await page.reload()
  await expect(page.locator('#members [data-id]')).toHaveCount(5)
  await expect.poll(() => selectedCount(page)).toBe(0)
})

test('editor selection canvas modifiers marquee and hover remain document-neutral', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  for (let i = 0; i < 2; i++) {
    await createColumn(page)
  }

  await page.evaluate(() => {
    const r = window.modelStudio
    const rows = [...r.model.rows.values()]

    rows.forEach((row, i) =>
      r.actions.edit(row.id, { ...row.member, position: [i * 4 - 2, 0, 0] })
    )
    r.actions.select(null)
    r.actions.fit()
  })
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.core.getUIProperty('model.dirty'))
    )
    .toBe(false)
  const before = await page.evaluate(() => ({
    revision: window.modelStudio.getRevision(),
    renderUpdates: window.renderCounters.elementUpdates,
    builds: window.modelStudio.model.preparation.builds
  }))
  const viewport = page.locator('#viewport')
  const box = await viewport.boundingBox()

  if (!box) {
    throw new Error('Missing viewport')
  }

  const projected = await page.evaluate(async () => {
    const read = () =>
      [...window.modelStudio.model.rows.values()].map((row) => {
        const b = row.bounds

        return window.modelStudio.core.projectSpatialPoint([
          (b.min[0] + b.max[0]) / 2,
          (b.min[1] + b.max[1]) / 2,
          (b.min[2] + b.max[2]) / 2
        ]).point
      })

    const beforeFrame = read()

    // Projection queries observe rendered state; persistence acknowledgement is not a frame boundary.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    )

    return { beforeFrame, afterFrame: read() }
  })

  await test.info().attach('camera-frame-projection', {
    body: JSON.stringify(projected),
    contentType: 'application/json'
  })
  const centers = projected.afterFrame

  if (!centers[0] || !centers[1]) {
    throw new Error('Missing projection')
  }

  await page.mouse.move(box.x + centers[0].x, box.y + centers[0].y)
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().hovered)
    )
    .toBe(1)
  await expect(page.locator('#mode-orbit')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.mouse.click(box.x + centers[0].x, box.y + centers[0].y)
  await expect.poll(() => selectedCount(page)).toBe(1)
  await page.keyboard.down('Meta')
  await page.mouse.click(box.x + centers[1].x, box.y + centers[1].y)
  await page.keyboard.up('Meta')
  await expect.poll(() => selectedCount(page)).toBe(2)
  await page.keyboard.down('Shift')
  await page.mouse.click(box.x + centers[1].x, box.y + centers[1].y)
  await page.keyboard.up('Shift')
  await expect.poll(() => selectedCount(page)).toBe(1)
  await page.keyboard.press('Escape')
  await expect.poll(() => selectedCount(page)).toBe(0)
  await page.click('#mode-select')
  await page.mouse.move(box.x + 2, box.y + 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 2, box.y + box.height - 2, {
    steps: 4
  })
  await page.mouse.up()
  await expect.poll(() => selectedCount(page)).toBe(2)
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().edges)
    )
    .toBe(12)
  await page.screenshot({ path: test.info().outputPath('selection-boxes.png') })
  const after = await page.evaluate(() => ({
    revision: window.modelStudio.getRevision(),
    renderUpdates: window.renderCounters.elementUpdates,
    builds: window.modelStudio.model.preparation.builds
  }))

  expect(after).toEqual(before)
})

test('editor selection keeps filtered ranges, keyboard modifiers and hover lifecycle coherent', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  for (let i = 0; i < 4; i++) {
    await createColumn(page)
  }

  await page.evaluate(() => {
    const r = window.modelStudio

    ;[...r.model.rows.values()].forEach((row, i) =>
      r.actions.edit(row.id, {
        ...row.member,
        name: i === 1 ? 'Hidden row' : `Visible ${i}`
      })
    )
  })
  await page.locator('#search').fill('Visible')
  const visible = page.locator('#members [data-id]:visible')

  await visible.nth(0).click()
  await visible.nth(1).press('Shift+ArrowDown')
  await expect.poll(() => selectedCount(page)).toBe(3)
  await visible.nth(2).press('Control+a')
  await expect.poll(() => selectedCount(page)).toBe(3)
  await visible.nth(1).hover()
  await page.screenshot({
    path: test.info().outputPath('tree-selected-range.png')
  })
  await page.locator('#viewport').focus()
  await page.keyboard.press('Escape')
  await visible.nth(1).hover()
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().hovered)
    )
    .toBe(1)
  await page.screenshot({ path: test.info().outputPath('tree-hover.png') })
  await page.locator('#search').hover()
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().hovered)
    )
    .toBe(0)
  await page.locator('#search').focus()
  await page.keyboard.press('Control+a')
  await expect.poll(() => selectedCount(page)).toBe(0)
})

test('editor selection 1000-member feedback preserves geometry and bounded latency', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  const before = await page.evaluate(() => {
    const r = window.modelStudio,
      row = [...r.model.rows.values()][0]

    r.actions.add(
      Array.from({ length: 1000 }, (_, i) => ({
        ...row.member,
        position: [(i % 40) * 2, 0, Math.floor(i / 40) * 2] as [
          number,
          number,
          number
        ]
      })),
      true
    )
    r.actions.fit()

    return {
      renderUpdates: window.renderCounters.elementUpdates,
      builds: r.model.preparation.builds,
      revision: r.getRevision()
    }
  })
  const mounted = page.locator('#members [data-id]')

  await expect.poll(() => mounted.count()).toBeLessThan(80)
  await mounted.first().focus()
  await page.keyboard.press('End')
  await expect
    .poll(() =>
      page.evaluate(() => document.activeElement?.getAttribute('aria-posinset'))
    )
    .toBe('1000')
  await page.keyboard.press('Shift+Home')
  await expect.poll(() => selectedCount(page)).toBe(1000)
  await expect
    .poll(() => page.evaluate(() => window.modelStudio.getSelectionFeedback()))
    .toMatchObject({ selected: 1000, edges: 12 })
  await page.keyboard.press('Escape')
  await expect.poll(() => selectedCount(page)).toBe(0)
  await expect
    .poll(() => page.evaluate(() => window.modelStudio.getSelectionFeedback()))
    .toMatchObject({ selected: 0, edges: 0 })
  await page.locator('#viewport').focus()

  // Render completion submits the cleared overlay. Wait for the viewport to
  // finish that work before issuing the shortcut, especially on software GPUs.
  const measurement = await page.evaluateHandle(async () => {
    const runtime = window.modelStudio
    const canvas = document.querySelector<HTMLCanvasElement>('#viewport canvas')
    const device = canvas?.getContext('webgpu')?.getConfiguration()?.device

    if (!device) {
      throw new Error('Missing configured WebGPU viewport')
    }

    const setupStart = performance.now()

    await device.queue.onSubmittedWorkDone()
    const ready = performance.now()
    const before = runtime.getSelectionFeedback().draws
    const frame = new Promise<{
      elapsed: number
      edges: number
      setupGapMs: number
    }>((resolve) => {
      const start = (event: KeyboardEvent) => {
        if (!event.isTrusted || !event.ctrlKey || event.code !== 'KeyA') {
          return
        }

        window.removeEventListener('keydown', start, true)
        const release = runtime.core.subscribeToFrameComplete(() => {
          const feedback = runtime.getSelectionFeedback()

          if (feedback.draws > before && feedback.selected === 1000) {
            release()
            resolve({
              setupGapMs: event.timeStamp - ready,
              elapsed: performance.now() - event.timeStamp,
              edges: feedback.edges
            })
          }
        })
      }

      window.addEventListener('keydown', start, true)
    })

    return { frame, setupMs: ready - setupStart }
  })

  await page.keyboard.press('Control+a')
  const { elapsed, edges, setupMs, setupGapMs } = await measurement.evaluate(
    async ({ frame, setupMs }) => ({ ...(await frame), setupMs })
  )

  await measurement.dispose()
  expect(setupGapMs).toBeGreaterThanOrEqual(0)
  expect(await selectedCount(page)).toBe(1000)
  expect(edges).toBe(12)
  expect(elapsed).toBeGreaterThanOrEqual(0)
  expect(elapsed).toBeLessThan(2000)
  expect(
    await page.evaluate(() => ({
      renderUpdates: window.renderCounters.elementUpdates,
      builds: window.modelStudio.model.preparation.builds,
      revision: window.modelStudio.getRevision()
    }))
  ).toEqual(before)
  await test.info().attach('selection-performance', {
    body: JSON.stringify({
      members: 1000,
      edges,
      elapsedMs: elapsed,
      setupMs,
      setupGapMs,
      ...before
    }),
    contentType: 'application/json'
  })
})

test('editor selection feedback follows camera resize and removal', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().edges)
    )
    .toBe(12)
  const before = await page.evaluate(() => ({
    draws: window.modelStudio.getSelectionFeedback().draws,
    renderUpdates: window.renderCounters.elementUpdates,
    builds: window.modelStudio.model.preparation.builds
  }))

  await page
    .locator('#view-cube')
    .getByRole('button', { name: 'Front view', exact: true })
    .click()
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().draws)
    )
    .toBeGreaterThan(before.draws)
  await page.setViewportSize({ width: 473, height: 800 })
  await page.click('#pane-model')
  await page.click('#fit')
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().edges)
    )
    .toBe(12)
  await page.screenshot({
    path: test.info().outputPath('selection-narrow-front.png')
  })
  await page.click('#theme')
  await page.screenshot({
    path: test.info().outputPath('selection-narrow-dark.png')
  })
  expect(
    await page.evaluate(() => ({
      renderUpdates: window.renderCounters.elementUpdates,
      builds: window.modelStudio.model.preparation.builds
    }))
  ).toEqual({ renderUpdates: before.renderUpdates, builds: before.builds })
  await page.locator('#viewport').focus()
  await page.keyboard.press('Delete')
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().edges)
    )
    .toBe(0)
  await page.keyboard.press('Control+z')
  await expect(page.locator('#members [data-id]')).toHaveCount(1)
})

test('editor selection refreshes stationary pointer hover after camera changes', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  const point = await page.evaluate(async () => {
    const r = window.modelStudio

    r.actions.select(null)
    r.actions.fit()
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    )
    const b = [...r.model.rows.values()][0].bounds

    return r.core.projectSpatialPoint([
      (b.min[0] + b.max[0]) / 2,
      (b.min[1] + b.max[1]) / 2,
      (b.min[2] + b.max[2]) / 2
    ]).point
  })
  const bounds = await page.locator('#viewport').boundingBox()

  if (!point || !bounds) {
    throw new Error('Missing projected fixture')
  }

  await page.mouse.move(bounds.x + point.x, bounds.y + point.y)
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().hovered)
    )
    .toBe(1)
  await page.evaluate(() => window.modelStudio.actions.pan(3000, 0))
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().hovered)
    )
    .toBe(0)
})

test('editor selection observes canonical channel writes without an action refresh', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await page.evaluate(() =>
    window.modelStudio.core.selectByChannel('element', [], {
      undoable: false
    })
  )
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().selected)
    )
    .toBe(0)
  await expect(
    page.locator('#members [data-id][aria-pressed="true"]')
  ).toHaveCount(0)
})

test('editor selection projects direct canonical edits before another command reads them', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  const observed = await page.evaluate(() => {
    const r = window.modelStudio
    const row = [...r.model.rows.values()][0]

    r.core.updateElementData(row.id, { name: 'Direct canonical edit' })

    return r.model.rows.get(row.id)?.member.name
  })

  expect(observed).toBe('Direct canonical edit')
})
