import { test, expect } from '@playwright/test'
import { createColumn } from './member-input.js'

test('drag creation sizes a slab and commits one reversible action', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await page.keyboard.press('7')
  await page.click('#create-box')
  const box = await page.locator('#viewport').boundingBox()

  if (!box) {
    throw new Error('Missing viewport')
  }

  await page.mouse.move(box.x + 360, box.y + 320)
  await page.mouse.down()
  await page.mouse.move(box.x + 520, box.y + 440, { steps: 8 })
  await page.mouse.up()
  await expect(page.locator('#count')).toHaveText('1')
  const result = await page.evaluate(() => ({
    member: [...window.modelStudio.model.rows.values()][0].member,
    history: window.modelStudio.core.getUndoHistoryDepth()
  }))

  expect(result.member.geometry).not.toMatchObject({ width: 8, depth: 6 })
  expect(result.history).toBe(1)
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.click('#undo')
  await expect(page.locator('#count')).toHaveText('0')
  await page.click('#redo')
  await expect(page.locator('#count')).toHaveText('1')
})

test('dragging a visible selected member moves it without rebuilding geometry', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await page.click('#mode-select')
  const before = await page.evaluate(() => {
    const row = [...window.modelStudio.model.rows.values()][0]
    const b = row.bounds
    const point = window.modelStudio.core.projectSpatialPoint(
      b.min.map((n, i) => (n + b.max[i]) / 2) as [number, number, number]
    ).point
    const viewport = document
      .querySelector('#viewport')
      ?.getBoundingClientRect()

    if (!point || !viewport) {
      throw new Error('Missing member projection')
    }

    return {
      position: row.member.position,
      point: { x: viewport.x + point.x, y: viewport.y + point.y },
      builds: window.modelStudio.model.preparation.builds,
      history: window.modelStudio.core.getUndoHistoryDepth()
    }
  })

  await page.mouse.move(before.point.x, before.point.y)
  await page.mouse.down()
  await page.mouse.move(before.point.x + 80, before.point.y + 30, { steps: 8 })
  await page.mouse.up()
  const after = await page.evaluate(() => ({
    position: [...window.modelStudio.model.rows.values()][0].member.position,
    builds: window.modelStudio.model.preparation.builds,
    history: window.modelStudio.core.getUndoHistoryDepth()
  }))

  expect(after.position).not.toEqual(before.position)
  expect(after.builds).toBe(before.builds)
  expect(after.history).toBe(before.history + 1)
  await page.click('#undo')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member.position
    )
  ).toEqual(before.position)
})

test('visible facade glass owns its spatial hit between mullions', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await page.click('#taipei')
  await expect(page.locator('#count')).toHaveText('9125')
  await expect(page.locator('#saved')).toHaveText('Saved')
  const hits = await page.evaluate(() =>
    window.modelStudio.core
      .raycastSpatial({ origin: [0.5, 130.5, 100], direction: [0, 0, -1] })
      .map((hit) => ({
        ...hit,
        name: window.modelStudio.model.rows.get(hit.elementId ?? '')?.member
          .name
      }))
  )

  expect(hits[0]?.name).toContain('Tier 1 - estimated')
  expect(hits[0]?.name).not.toMatch(/mullion|transom|band/)
})

test('glass is selectable through normal pointer input and Tab cycles actual intersected members', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await page.click('#taipei')
  await expect(page.locator('#count')).toHaveText('9125')
  await expect(page.locator('#saved')).toHaveText('Saved')
  const target = await page.evaluate(async () => {
    const r = window.modelStudio
    const row = [...r.model.rows.values()].find(
      (row) => row.member.name === 'Tier 1 - estimated'
    )

    if (!row) {
      throw new Error('Missing facade')
    }

    await new Promise<void>((resolve) => {
      const release = r.core.subscribeToFrameComplete(() => {
        release()
        resolve()
      })

      r.actions.view('front')
      r.actions.fit(row.id)
    })

    return row.id
  })
  const point = await page.evaluate(() => {
    const p = window.modelStudio.core.projectSpatialPoint([
      0.5, 130.5, 24.374
    ]).point
    const box = document.querySelector('#viewport')?.getBoundingClientRect()

    if (!p || !box) {
      throw new Error('Missing projection')
    }

    return { x: p.x + box.x, y: p.y + box.y }
  })

  const evidence = await page.evaluate(({ x, y }) => {
    const r = window.modelStudio
    const ray = r.core.getSpatialRayAtClientPoint({ x, y })

    return {
      ray,
      hits: ray
        ? r.core
            .raycastSpatial(ray)
            .slice(0, 5)
            .map((hit) => ({
              point: hit.point,
              name: r.model.rows.get(hit.elementId ?? '')?.member.name
            }))
        : [],
      canvas: document
        .querySelector('#viewport canvas')
        ?.getBoundingClientRect()
        .toJSON(),
      host: document
        .querySelector('#viewport')
        ?.getBoundingClientRect()
        .toJSON()
    }
  }, point)

  await test.info().attach('glass-ray', {
    body: JSON.stringify({ point, evidence }),
    contentType: 'application/json'
  })
  expect(evidence.hits[0]?.name, JSON.stringify({ point, evidence })).toBe(
    'Tier 1 - estimated'
  )
  await page.mouse.move(point.x, point.y)
  await page.mouse.click(point.x, point.y)
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.selected')
      )
    )
    .toBe(target)
  await page.screenshot({ path: test.info().outputPath('glass-selection.png') })
  const framePoint = await page.evaluate(() => {
    const p = window.modelStudio.core.projectSpatialPoint([
      0, 130.5, 24.5
    ]).point
    const box = document.querySelector('#viewport')?.getBoundingClientRect()

    if (!p || !box) {
      throw new Error('Missing projection')
    }

    return { x: p.x + box.x, y: p.y + box.y }
  })

  await page.mouse.move(framePoint.x, framePoint.y)
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.hovered')
      )
    )
    .not.toBe(target)
  await page.keyboard.press('Tab')
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.hovered')
      )
    )
    .toBe(target)
  await page.mouse.click(framePoint.x, framePoint.y)
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.selected')
      )
    )
    .toBe(target)
})

for (const cancel of ['Escape', 'pointercancel', 'tool']) {
  test(`drag creation commits its current size on ${cancel}`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toHaveText(
      'Ready - dimensions in metres'
    )
    await page.keyboard.press('7')
    await page.click('#create-box')
    const box = await page.locator('#viewport').boundingBox()

    if (!box) {
      throw new Error('Missing viewport')
    }

    await page.mouse.move(box.x + 360, box.y + 320)
    await page.mouse.down()
    await page.mouse.move(box.x + 520, box.y + 440, { steps: 4 })
    await expect(page.locator('#count')).toHaveText('1')
    if (cancel === 'Escape') {
      await page.keyboard.press('Escape')
    } else if (cancel === 'tool') {
      await page.keyboard.press('h')
    } else {
      await page
        .locator('#viewport')
        .dispatchEvent('pointercancel', { pointerId: 1 })
    }

    await page.mouse.up()
    await expect(page.locator('#count')).toHaveText('1')
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(1)
    await expect(page.locator('#saved')).toHaveText('Saved')
    await page.reload()
    await expect(page.locator('#count')).toHaveText('1')
  })
}

test('moving multiple members commits once and survives Undo, Redo and reload', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  await page.keyboard.press('ControlOrMeta+d')
  await page.keyboard.press('ControlOrMeta+a')
  await page.click('#mode-select')
  const before = await page.evaluate(async () => {
    const r = window.modelStudio

    await new Promise<void>((resolve) => {
      const release = r.core.subscribeToFrameComplete(() => {
        release()
        resolve()
      })

      r.actions.fit()
    })
    const row = [...r.model.rows.values()][0]
    const p = r.core.projectSpatialPoint(
      row.bounds.min.map((v, i) => (v + row.bounds.max[i]) / 2) as [
        number,
        number,
        number
      ]
    ).point
    const rect = document.querySelector('#viewport')?.getBoundingClientRect()

    if (!p || !rect) {
      throw new Error('Missing projection')
    }

    return {
      point: { x: rect.x + p.x, y: rect.y + p.y },
      positions: [...r.model.rows.values()].map((row) => row.member.position),
      history: r.core.getUndoHistoryDepth(),
      builds: r.model.preparation.builds
    }
  })

  await page.mouse.move(before.point.x, before.point.y)
  await page.mouse.down()
  await page.mouse.move(before.point.x + 45, before.point.y + 20, { steps: 6 })
  await page.mouse.up()
  const after = await page.evaluate(() => ({
    positions: [...window.modelStudio.model.rows.values()].map(
      (row) => row.member.position
    ),
    history: window.modelStudio.core.getUndoHistoryDepth(),
    builds: window.modelStudio.model.preparation.builds
  }))

  expect(after.positions).toHaveLength(2)
  expect(after.history).toBe(before.history + 1)
  expect(after.builds).toBe(before.builds)
  const deltas = after.positions.map((p, i) =>
    p.map((v, axis) => v - before.positions[i][axis])
  )

  for (let axis = 0; axis < 3; axis++) {
    expect(deltas[0][axis]).toBeCloseTo(deltas[1][axis], 10)
  }

  expect(after.positions).not.toEqual(before.positions)
  await page.click('#undo')
  expect(
    await page.evaluate(() =>
      [...window.modelStudio.model.rows.values()].map(
        (row) => row.member.position
      )
    )
  ).toEqual(before.positions)
  await page.click('#redo')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.reload()
  await expect(page.locator('#count')).toHaveText('2')
  expect(
    await page.evaluate(() =>
      [...window.modelStudio.model.rows.values()].map(
        (row) => row.member.position
      )
    )
  ).toEqual(after.positions)
})
