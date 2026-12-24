import { test, expect, type Page } from './render-test.js'
import { createColumn } from './member-input.js'

async function inspectSurface(page: Page, scale = 0.001) {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await page.evaluate(async (scale) => {
    const r = window.modelStudio
    const first = [...r.model.rows.values()][0]

    r.actions.view('front')
    r.actions.fit([first.id])
    r.actions.add([
      {
        ...first.member,
        name: 'Distant surface',
        position: [0, -40, -20],
        geometry: {
          kind: 'prism',
          width: 100,
          depth: 1,
          height: 100,
          topWidth: 100,
          topDepth: 1
        }
      }
    ])
    r.actions.remove([first.id])
    r.actions.select(null)
    await r.actions.setTool('select')
    r.actions.zoom(scale)
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    )
  }, scale)
  const box = await page.locator('#viewport').boundingBox()

  if (!box) {
    throw new Error('Missing viewport')
  }

  return {
    x: Math.round(box.x + box.width / 2 + 45),
    y: Math.round(box.y + box.height / 2 + 30)
  }
}

async function hitAt(page: Page, point: { x: number; y: number }) {
  return page.evaluate((point) => {
    const r = window.modelStudio
    const ray = r.core.getSpatialRayAtClientPoint(point)
    const hit = ray && r.core.raycastSpatial(ray)[0]

    if (!hit) {
      throw new Error('Expected visible surface')
    }

    return {
      point: hit.point,
      camera: r.getCamera(),
      renderUpdates: window.renderCounters.elementUpdates,
      builds: r.model.preparation.builds,
      revision: r.getRevision()
    }
  }, point)
}

for (const scale of [1, 0.1, 0.001]) {
  test(`zoom-aware pan tracks the grabbed surface at scale ${scale}`, async ({
    page
  }) => {
    const start = await inspectSurface(page, scale)
    const before = await hitAt(page, start)

    await page.mouse.move(start.x, start.y)
    await page.keyboard.down('Alt')
    await page.keyboard.down('Shift')
    await page.mouse.down()
    for (const [dx, dy] of [
      [6, 4],
      [65, -30],
      [-25, 40]
    ]) {
      await page.mouse.move(start.x + dx, start.y + dy, { steps: 3 })
      const after = await page.evaluate((before) => {
        const r = window.modelStudio
        const p = r.core.projectSpatialPoint(before.point).point
        const box = document.querySelector('#viewport')?.getBoundingClientRect()

        if (!p || !box) {
          throw new Error('Missing projected grab point')
        }

        return {
          x: p.x + box.x,
          y: p.y + box.y,
          renderUpdates: window.renderCounters.elementUpdates,
          builds: r.model.preparation.builds,
          revision: r.getRevision()
        }
      }, before)

      expect(after.x).toBeCloseTo(start.x + dx, 1)
      expect(after.y).toBeCloseTo(start.y + dy, 1)
      expect(after.renderUpdates).toBe(before.renderUpdates)
      expect(after.builds).toBe(before.builds)
      expect(after.revision).toBe(before.revision)
    }

    await page.mouse.up()
    await page.keyboard.up('Shift')
    await page.keyboard.up('Alt')
  })
}

async function afterWheel(
  page: Page,
  before: Awaited<ReturnType<typeof hitAt>>,
  send: () => Promise<void>
) {
  // The camera changes before the renderer can project the new view.
  const frame = await page.evaluateHandle((eye) => {
    const r = window.modelStudio

    return {
      done: new Promise<void>((resolve) => {
        const off = r.core.subscribeToFrameComplete(() => {
          if (r.getCamera().position.some((v, i) => v !== eye[i])) {
            off()
            resolve()
          }
        })
      })
    }
  }, before.camera.position)

  try {
    await send()
    await frame.evaluate(({ done }) => done)
  } finally {
    await frame.dispose()
  }

  return page.evaluate((before) => {
    const r = window.modelStudio
    const p = r.core.projectSpatialPoint(before.point).point
    const box = document.querySelector('#viewport')?.getBoundingClientRect()

    if (!p || !box) {
      throw new Error('Missing wheel reference')
    }

    const camera = r.getCamera()

    const distance = (eye: readonly number[]) =>
      Math.hypot(...before.point.map((v, i) => v - eye[i]))

    return {
      x: p.x + box.x,
      y: p.y + box.y,
      camera,
      ratio: distance(camera.position) / distance(before.camera.position),
      revision: r.getRevision(),
      builds: r.model.preparation.builds
    }
  }, before)
}

test('wheel pans both axes without zooming or editing the model', async ({
  page
}) => {
  const point = await inspectSurface(page)
  const before = await hitAt(page, point)

  await page.mouse.move(point.x, point.y)
  const after = await afterWheel(page, before, () => page.mouse.wheel(24, -16))

  expect(after.x).toBeCloseTo(point.x - 24, 1)
  expect(after.y).toBeCloseTo(point.y + 16, 1)
  after.camera.position.forEach((v, i) =>
    expect(v - after.camera.target[i]).toBeCloseTo(
      before.camera.position[i] - before.camera.target[i],
      8
    )
  )
  expect(after.revision).toBe(before.revision)
  expect(after.builds).toBe(before.builds)
})

test('pixel wheel pinch doubles the view at the cursor and reverses without drift', async ({
  page
}) => {
  const point = await inspectSurface(page)
  const before = await hitAt(page, point)
  const canvas = page.locator('#viewport canvas').first()

  const pinch = (scale: number) =>
    canvas.dispatchEvent('wheel', {
      clientX: point.x,
      clientY: point.y,
      ctrlKey: true,
      deltaMode: 0,
      deltaY: -100 * Math.log(scale)
    })

  const closer = await afterWheel(page, before, () => pinch(2))

  expect(closer.ratio).toBeCloseTo(0.5, 4)
  expect(closer.x).toBeCloseTo(point.x, 1)
  expect(closer.y).toBeCloseTo(point.y, 1)
  const restored = await afterWheel(
    page,
    { ...before, camera: closer.camera },
    () => pinch(0.5)
  )

  expect(restored.ratio).toBeCloseTo(2, 4)
  restored.camera.position.forEach((v, i) =>
    expect(v).toBeCloseTo(before.camera.position[i], 6)
  )
  expect(restored.x).toBeCloseTo(point.x, 1)
  expect(restored.y).toBeCloseTo(point.y, 1)
  expect(restored.revision).toBe(before.revision)
})

for (const modifier of ['ctrlKey', 'metaKey'] as const) {
  test(`zoom-aware wheel with ${modifier} preserves the cursor anchor and uses visible depth`, async ({
    page
  }) => {
    const point = await inspectSurface(page)
    const before = await hitAt(page, point)
    const canvas = page.locator('#viewport canvas').first()
    const cursor = { clientX: point.x, clientY: point.y }

    const after = await afterWheel(page, before, () =>
      canvas.dispatchEvent('wheel', {
        ...cursor,
        [modifier]: true,
        deltaMode: 1,
        deltaY: -5
      })
    )

    expect(after.x).toBeCloseTo(point.x, 1)
    expect(after.y).toBeCloseTo(point.y, 1)
    expect(after.ratio).toBeCloseTo(Math.exp(-80 * 0.002), 4)

    const pan = await afterWheel(
      page,
      { ...before, camera: after.camera },
      () => canvas.dispatchEvent('wheel', { ...cursor, deltaY: 12 })
    )

    expect(pan.y).toBeCloseTo(point.y - 12, 1)
    expect(pan.revision).toBe(before.revision)
  })
}

test('zoom-aware orbit uses visible depth without moving the initial view', async ({
  page
}) => {
  const point = await inspectSurface(page)
  const before = await hitAt(page, point)
  const box = await page.locator('#viewport').boundingBox()

  if (!box) {
    throw new Error('Missing viewport')
  }

  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const pivot = await hitAt(page, center)

  await page.mouse.move(point.x, point.y)
  await page.keyboard.down('Alt')
  await page.mouse.down()
  await page.mouse.move(point.x + 8, point.y + 4)
  await page.mouse.up()
  await page.keyboard.up('Alt')
  const after = await page.evaluate((pivot) => {
    const r = window.modelStudio
    const c = r.getCamera()

    return {
      error: Math.hypot(...c.target.map((v, i) => v - pivot[i])),
      renderUpdates: window.renderCounters.elementUpdates,
      builds: r.model.preparation.builds,
      revision: r.getRevision()
    }
  }, pivot.point)

  expect(after.error).toBeLessThan(1e-5)
  expect(after.renderUpdates).toBe(before.renderUpdates)
  expect(after.builds).toBe(before.builds)
  expect(after.revision).toBe(before.revision)
})

for (const scale of [1, 0.1, 0.001]) {
  for (const drag of [false, true]) {
    test(`zoom-aware creation ${drag ? 'drag' : 'click'} uses the camera reference plane at scale ${scale}`, async ({
      page
    }) => {
      await page.goto('/')
      await expect(page.locator('#status')).toContainText('Ready')
      await createColumn(page)
      const before = await page.evaluate(async (scale) => {
        const r = window.modelStudio
        const row = [...r.model.rows.values()][0]

        r.actions.edit(row.id, {
          position: [0, 100, 0],
          geometry: {
            kind: 'prism',
            width: 20,
            depth: 20,
            height: 1,
            topWidth: 20,
            topDepth: 20
          }
        })
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
        r.actions.view('top')
        r.actions.fit([row.id])
        r.actions.zoom(scale)
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )

        return {
          id: row.id,
          count: r.model.rows.size,
          elevation: r.getCamera().target[1]
        }
      }, scale)

      await page.click('#create-box')
      const box = await page.locator('#viewport').boundingBox()

      if (!box) {
        throw new Error('Missing viewport')
      }

      const start = {
        x: Math.round(box.x + box.width / 2),
        y: Math.round(box.y + box.height / 2)
      }

      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      if (drag) {
        await page.mouse.move(start.x + 50, start.y + 40, { steps: 4 })
      }

      await page.mouse.up()
      const added = await page.evaluate(
        (id) =>
          [...window.modelStudio.model.rows.values()].find(
            (row) => row.id !== id
          )?.member,
        before.id
      )

      expect(added?.position[1]).toBeCloseTo(before.elevation, 5)
      await page.keyboard.press('Meta+z')
      expect(
        await page.evaluate(() => window.modelStudio.model.rows.size)
      ).toBe(before.count)
    })
  }
}

for (const scale of [1, 0.1, 0.001]) {
  test(`zoom-aware member drag tracks pixels without geometry work at scale ${scale}`, async ({
    page
  }) => {
    const start = await inspectSurface(page, scale)
    const before = await page.evaluate((point) => {
      const r = window.modelStudio
      const ray = r.core.getSpatialRayAtClientPoint(point)
      const hit = ray && r.core.raycastSpatial(ray)[0]
      const row = hit?.elementId && r.model.rows.get(hit.elementId)

      if (!row || !hit) {
        throw new Error('Missing draggable surface')
      }

      return {
        id: row.id,
        position: row.member.position,
        grabbed: hit.point,
        builds: r.model.preparation.builds
      }
    }, start)

    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    for (const [dx, dy] of [
      [6, 4],
      [40, -20],
      [-30, 25]
    ]) {
      await page.mouse.move(start.x + dx, start.y + dy, { steps: 3 })
      const tracked = await page.evaluate((before) => {
        const r = window.modelStudio
        const row = r.model.rows.get(before.id)
        const box = document.querySelector('#viewport')?.getBoundingClientRect()

        if (!row || !box) {
          throw new Error('Missing moved surface')
        }

        const p = r.core.projectSpatialPoint(
          before.grabbed.map(
            (v, i) => v + row.member.position[i] - before.position[i]
          ) as [number, number, number]
        ).point

        if (!p) {
          throw new Error('Missing moved projection')
        }

        return {
          x: p.x + box.x,
          y: p.y + box.y,
          builds: r.model.preparation.builds
        }
      }, before)

      expect(tracked.x).toBeCloseTo(start.x + dx, 1)
      expect(tracked.y).toBeCloseTo(start.y + dy, 1)
      expect(tracked.builds).toBe(before.builds)
    }

    await page.mouse.up()
    const moved = await page.evaluate(
      (id) => window.modelStudio.model.rows.get(id)?.member.position,
      before.id
    )

    await page.keyboard.press('Meta+z')
    expect(
      await page.evaluate(
        (id) => window.modelStudio.model.rows.get(id)?.member.position,
        before.id
      )
    ).toEqual(before.position)
    await page.keyboard.press('Meta+Shift+z')
    expect(
      await page.evaluate(
        (id) => window.modelStudio.model.rows.get(id)?.member.position,
        before.id
      )
    ).toEqual(moved)
  })
}

test('zoom-aware framing retires an active navigation reference before further orbit', async ({
  page
}) => {
  const point = await inspectSurface(page)
  const result = await page.evaluate((point) => {
    const r = window.modelStudio

    r.actions.beginNavigation(point)
    r.actions.fit()
    const target = r.getCamera().target

    r.actions.orbit(0.1, 0.1)

    return { target, actual: r.getCamera().target }
  }, point)

  result.actual.forEach((value, i) =>
    expect(value).toBeCloseTo(result.target[i], 6)
  )
})
