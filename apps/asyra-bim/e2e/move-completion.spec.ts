import { test, expect } from '@playwright/test'
import { createColumn } from './member-input.js'

test('member move applies the release sample beyond the last pointermove', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await page.click('#mode-select')
  const before = await page.evaluate(() => {
    const r = window.modelStudio
    const row = [...r.model.rows.values()][0]
    const center = row.bounds.min.map(
      (v, i) => (v + row.bounds.max[i]) / 2
    ) as [number, number, number]
    const p = r.core.projectSpatialPoint(center).point
    const host = document.querySelector('#viewport')?.getBoundingClientRect()

    if (!p || !host) {
      throw new Error('Missing projection')
    }

    const hit = r.core.pickSpatialAtClientPoint({
      x: host.x + p.x,
      y: host.y + p.y
    })

    if (hit?.kind !== 'spatial') {
      throw new Error('Missing grabbed surface')
    }

    const local = hit.hit.point.map((v, i) => v - row.member.position[i])

    return {
      local,
      id: row.id,
      x: host.x + p.x,
      y: host.y + p.y,
      point: p,
      history: r.core.getUndoHistoryDepth()
    }
  })

  await page.mouse.move(before.x, before.y)
  await page.mouse.down()
  await page.mouse.move(before.x + 40, before.y, { steps: 4 })
  await page
    .locator('#viewport canvas')
    .first()
    .dispatchEvent('mouseup', {
      button: 0,
      clientX: before.x + 100,
      clientY: before.y + 20
    })
  await page.mouse.up()
  const after = await page.evaluate(
    ({ id, local }) => {
      const r = window.modelStudio
      const row = r.model.rows.get(id)

      if (!row) {
        throw new Error('Missing member')
      }

      return {
        point: r.core.projectSpatialPoint(
          row.member.position.map((v, i) => v + local[i]) as [
            number,
            number,
            number
          ]
        ).point,
        history: r.core.getUndoHistoryDepth()
      }
    },
    { id: before.id, local: before.local }
  )

  expect((after.point?.x ?? 0) - before.point.x).toBeCloseTo(100, 0)
  expect((after.point?.y ?? 0) - before.point.y).toBeCloseTo(20, 0)
  expect(after.history).toBe(before.history + 1)
})

test('dragging the gap inside selected bounds moves the selected members', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const before = await page.evaluate(() => {
    const r = window.modelStudio
    const first = [...r.model.rows.values()][0]
    const second = r.actions.add([
      {
        ...first.member,
        position: [
          first.member.position[0] + 4,
          first.member.position[1],
          first.member.position[2]
        ]
      }
    ])[0]
    const ids = [first.id, second]

    r.actions.selectMany(ids)
    r.actions.view('front')
    r.actions.fit(ids)

    return {
      ids,
      positions: ids.map((id) => r.model.rows.get(id)?.member.position),
      history: r.core.getUndoHistoryDepth()
    }
  })

  await page.click('#mode-select')
  await page.waitForTimeout(80)
  const point = await page.evaluate((ids) => {
    const r = window.modelStudio
    const a = r.model.rows.get(ids[0]),
      b = r.model.rows.get(ids[1])
    const host = document.querySelector('#viewport')?.getBoundingClientRect()

    if (!a || !b || !host) {
      throw new Error('Missing bounds')
    }

    const p = r.core.projectSpatialPoint(
      a.bounds.min.map((v, i) => (v + b.bounds.max[i]) / 2) as [
        number,
        number,
        number
      ]
    ).point

    if (!p) {
      throw new Error('Missing gap projection')
    }

    const point = { x: host.x + p.x, y: host.y + p.y }

    if (r.core.pickSpatialAtClientPoint(point)) {
      throw new Error('Expected empty gap')
    }

    return point
  }, before.ids)

  await page.mouse.move(point.x, point.y)
  await page.mouse.down()
  await page.mouse.move(point.x + 40, point.y + 20, { steps: 6 })
  await page.mouse.up()
  const after = await page.evaluate(
    (ids) => ({
      positions: ids.map(
        (id) => window.modelStudio.model.rows.get(id)?.member.position
      ),
      history: window.modelStudio.core.getUndoHistoryDepth(),
      selected: window.modelStudio.core.getUIProperty('model.selected-ids')
    }),
    before.ids
  )

  expect(after.positions[0]).not.toEqual(before.positions[0])
  expect(after.positions[1]).not.toEqual(before.positions[1])
  expect(after.selected).toEqual(before.ids)
  expect(after.history).toBe(before.history + 1)
})
