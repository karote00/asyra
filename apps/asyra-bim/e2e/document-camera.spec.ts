import { test, expect } from '@playwright/test'

for (const operation of ['shortcut', 'toolbar', 'reopen', 'import', 'reload']) {
  test(`whole-model ${operation} resets orientation and frames without persisting camera`, async ({
    page
  }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click('#component-column')
    await page
      .getByRole('button', { name: 'Create component', exact: true })
      .click()
    await expect(page.locator('#saved')).toHaveText('Saved')
    const serialized = await page.evaluate(() =>
      localStorage.getItem('building-model.document.v1')
    )

    if (!serialized) {
      throw new Error('Missing saved model')
    }

    await page.evaluate(async () => {
      const r = window.modelStudio

      r.actions.view('perspective')
      r.actions.fit()
    })
    const baseline = await page.evaluate(() => window.modelStudio.getCamera())

    await page.evaluate(async () => {
      const r = window.modelStudio

      r.actions.orbit(1.2, 2.4)
      r.actions.pan(180, -120)
      r.actions.zoom(3)
      await r.actions.save()
    })
    expect(
      await page.evaluate(() =>
        localStorage.getItem('building-model.document.v1')
      )
    ).toBe(serialized)
    if (operation === 'shortcut') {
      await page.locator('#viewport').focus()
      await page.keyboard.press('Meta+1')
    } else if (operation === 'toolbar') {
      await page.click('#fit')
    } else if (operation === 'reopen') {
      await page.click('#reopen')
      await expect(page.locator('#status')).toHaveText('Saved model reopened')
    } else if (operation === 'import') {
      await page.locator('#import').setInputFiles({
        name: 'model.json',
        mimeType: 'application/json',
        buffer: Buffer.from(serialized)
      })
      // The previous document has the same member count until replacement.
      await expect(page.locator('#status')).toHaveText('Model file opened')
    } else {
      await page.reload()
      await expect(page.locator('#status')).toContainText('Ready')
    }

    await expect(page.locator('#count')).toHaveText('1')
    const current = await page.evaluate(() => {
      const r = window.modelStudio
      const row = [...r.model.rows.values()][0]
      const points = []

      for (const x of [row.bounds.min[0], row.bounds.max[0]]) {
        for (const y of [row.bounds.min[1], row.bounds.max[1]]) {
          for (const z of [row.bounds.min[2], row.bounds.max[2]]) {
            points.push(r.core.projectSpatialPoint([x, y, z]).point)
          }
        }
      }

      const viewport = document
        .querySelector('#viewport')
        ?.getBoundingClientRect()

      return {
        camera: r.getCamera(),
        points,
        width: viewport?.width,
        height: viewport?.height
      }
    })

    for (const key of ['position', 'target', 'up'] as const) {
      current.camera[key]?.forEach((v, i) =>
        expect(v).toBeCloseTo(baseline[key]?.[i] ?? NaN, 8)
      )
    }

    if (operation === 'toolbar') {
      await page.screenshot({ path: info.outputPath('fit-reset.png') })
    }

    for (const point of current.points) {
      expect(point?.x).toBeGreaterThanOrEqual(40)
      expect(point?.y).toBeGreaterThanOrEqual(40)
      expect(point?.x).toBeLessThanOrEqual((current.width ?? 0) - 40)
      expect(point?.y).toBeLessThanOrEqual((current.height ?? 0) - 40)
    }
  })
}

test('selection Focus preserves inspection orientation and invalid import preserves camera', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#component-column')
  await page
    .getByRole('button', { name: 'Create component', exact: true })
    .click()
  await page.keyboard.press('3')
  const before = await page.evaluate(() => window.modelStudio.getCamera())

  await page.click('#focus')
  const focused = await page.evaluate(() => window.modelStudio.getCamera())

  expect(focused.position[1] - focused.target[1]).toBeCloseTo(0, 10)
  expect(focused.position[2] - focused.target[2]).toBeCloseTo(0, 10)
  expect(focused.up).toEqual(before.up)
  await page.locator('#import').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}')
  })
  await expect(page.locator('#status')).toContainText('Not applied')
  expect(await page.evaluate(() => window.modelStudio.getCamera())).toEqual(
    focused
  )
})

test('whole-model Fit resets an empty viewport without document writes', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#fit')
  const initial = await page.evaluate(() => ({
    camera: window.modelStudio.getCamera(),
    revision: window.modelStudio.getRevision()
  }))

  await page.evaluate(() => {
    const r = window.modelStudio

    r.actions.orbit(2, 3)
    r.actions.pan(200, 100)
    r.actions.zoom(4)
  })
  await page.click('#fit')
  expect(
    await page.evaluate(() => ({
      camera: window.modelStudio.getCamera(),
      revision: window.modelStudio.getRevision()
    }))
  ).toEqual(initial)
  expect(
    await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
  ).toBe(0)
})
