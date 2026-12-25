import { test, expect as baseExpect, type Page } from '@playwright/test'
import { createColumn } from './member-input.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

// Count across hover, press and movement, including an empty selection gap.
async function observeGrab(page: Page, point: { x: number; y: number }) {
  const probe = await page.evaluateHandle(({ x, y }) => {
    const { core } = window.modelStudio
    const pick = core.pickSpatialAtClientPoint
    const raycast = core.raycastSpatial
    let picks = 0,
      raycasts = 0

    core.pickSpatialAtClientPoint = (p) => {
      if (picks > 0 || (Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1)) {
        picks++
      }

      return pick.call(core, p)
    }

    core.raycastSpatial = (ray) => {
      raycasts++

      return raycast.call(core, ray)
    }

    return {
      ready: () => picks > 0,

      stop: () => {
        core.pickSpatialAtClientPoint = pick
        core.raycastSpatial = raycast

        return { picks, raycasts }
      }
    }
  }, point)

  await page.mouse.move(point.x, point.y)
  await page.waitForFunction((handle) => handle.ready(), probe, { timeout: 0 })

  return probe
}

async function verifyGrab(probe: Awaited<ReturnType<typeof observeGrab>>) {
  const counts = await probe.evaluate((handle) => handle.stop())

  await probe.dispose()
  expect(counts).toEqual({ picks: 1, raycasts: 0 })
}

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

  const probe = await observeGrab(page, before)

  await page.mouse.down()
  await page.mouse.move(before.x + 40, before.y, { steps: 4 })
  await verifyGrab(probe)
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

  const probe = await observeGrab(page, point)

  await page.mouse.down()
  await page.mouse.move(point.x + 40, point.y + 20, { steps: 6 })
  await verifyGrab(probe)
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

async function drag(page: Page, point: { x: number; y: number }) {
  await page.mouse.move(point.x, point.y)
  await page.mouse.down()
  await page.mouse.move(point.x + 24, point.y - 12, { steps: 5 })
  await page.mouse.up()
}

for (const inside of [false, true]) {
  test(`dragging a cylinder ${inside ? 'inside' : 'outside'} the sloping edge of a selected box moves only the ${inside ? 'box' : 'cylinder'}`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const ids = await page.evaluate(() => {
      const r = window.modelStudio
      const base = {
        role: 'geometry',
        scale: [1, 1, 1] as const,
        rotation: [0, 0, 0, 1] as const
      }
      const [box, cylinder] = r.actions.add([
        {
          ...base,
          name: 'Box',
          position: [0, 0, 0],
          geometry: {
            kind: 'prism',
            width: 3,
            depth: 3,
            height: 3,
            topWidth: 3,
            topDepth: 3
          },
          fill: { kind: 'solid', color: '#aab5bc', opacity: 1 }
        },
        {
          ...base,
          name: 'Cylinder',
          position: [0.6, -0.75, 3],
          geometry: {
            kind: 'round',
            radius: 1.3,
            topRadius: 1.3,
            height: 3,
            tolerance: 0.001
          },
          fill: { kind: 'solid', color: '#7f9caa', opacity: 1 }
        }
      ])

      r.actions.fit()
      r.actions.select(box)

      return { box, cylinder }
    })
    const viewport = await page.locator('#viewport').boundingBox()

    if (!viewport) {
      throw new Error('Missing viewport')
    }

    const start = await page.evaluate(
      () => window.modelStudio.core.projectSpatialPoint([0, 1.5, 0]).point
    )

    if (!start) {
      throw new Error('Missing box center')
    }

    await drag(page, { x: viewport.x + start.x, y: viewport.y + start.y })
    const before = await page.evaluate(
      ({ ids, viewport, inside }) => {
        const r = window.modelStudio
        const box = r.model.rows.get(ids.box)
        const cylinder = r.model.rows.get(ids.cylinder)

        if (!box || !cylinder) {
          throw new Error('Missing drag targets')
        }

        const { min, max } = box.bounds
        // In the perspective view, the lower front edge slopes down to the right.
        const left = r.core.projectSpatialPoint([min[0], min[1], max[2]]).point
        const right = r.core.projectSpatialPoint([max[0], min[1], max[2]]).point

        if (!left || !right) {
          throw new Error('Missing projected edge')
        }

        const y = (left.y + right.y) / 2 + (inside ? -12 : 12)
        const point = {
          x: viewport.x + (left.x + right.x) / 2,
          y: viewport.y + y
        }
        const hit = r.core.pickSpatialAtClientPoint(point)

        return {
          point,
          withinRectangle: y > left.y && y < right.y,
          hit: hit?.kind === 'spatial' && hit.hit.elementId,
          box: box.member.position,
          cylinder: cylinder.member.position,
          selected: r.core.getUIProperty('model.selected-ids'),
          history: r.core.getUndoHistoryDepth()
        }
      },
      { ids, viewport, inside }
    )

    expect(before.box).not.toEqual([0, 0, 0])
    expect(before.selected).toEqual([ids.box])
    expect(before.withinRectangle).toBe(true)
    expect(before.hit).toBe(ids.cylinder)
    await drag(page, before.point)
    const after = await page.evaluate(({ box, cylinder }) => {
      const r = window.modelStudio

      const first = r.model.rows.get(box)
      const second = r.model.rows.get(cylinder)

      if (!first || !second) {
        throw new Error('Missing drag targets after move')
      }

      return {
        box: first.member.position,
        cylinder: second.member.position,
        selected: r.core.getUIProperty('model.selected-ids'),
        history: r.core.getUndoHistoryDepth()
      }
    }, ids)
    const moved = inside ? 'box' : 'cylinder'
    const stationary = inside ? 'cylinder' : 'box'

    expect(after[stationary]).toEqual(before[stationary])
    expect(after[moved]).not.toEqual(before[moved])
    expect(after.selected).toEqual([ids[moved]])
    expect(after.history).toBe(before.history + 1)
  })
}
