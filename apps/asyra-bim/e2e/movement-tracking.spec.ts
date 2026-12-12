import { test, expect } from '@playwright/test'
import { createColumn } from './member-input.js'

for (const view of ['perspective', 'front', 'bottom'] as const) {
  test(`member drag follows the grabbed pixel in ${view} including small pointer motion`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await createColumn(page)
    const start = await page.evaluate(async (view) => {
      const r = window.modelStudio

      r.actions.view(view)
      await new Promise<void>((resolve) => {
        const release = r.core.subscribeToFrameComplete(() => {
          release()
          resolve()
        })

        r.actions.orbit(0.32, view === 'front' ? 0.001 : 0.14)
      })
      await r.actions.setTool('select')
      const row = [...r.model.rows.values()][0]
      const center = row.bounds.min.map(
        (v, i) => (v + row.bounds.max[i]) / 2
      ) as [number, number, number]
      const projection = r.core.projectSpatialPoint(center).point
      const box = document.querySelector('#viewport')?.getBoundingClientRect()

      if (!projection || !box) {
        throw new Error('Missing initial projection')
      }

      const point = { x: projection.x + box.x + 5, y: projection.y + box.y + 5 }
      const ray = r.core.getSpatialRayAtClientPoint(point)

      if (!ray) {
        throw new Error('Missing drag ray')
      }

      const hit = r.core
        .raycastSpatial(ray)
        .find((hit) => hit.elementId === row.id)

      if (!hit) {
        throw new Error('Expected actual surface hit')
      }

      return {
        point,
        grabbed: hit.point,
        id: row.id,
        position: row.member.position
      }
    }, view)

    await page.mouse.move(start.point.x, start.point.y)
    await page.mouse.down()
    for (const [dx, dy] of [
      [6, 2],
      [16, 14],
      [-12, 5],
      [20, -16]
    ]) {
      await page.mouse.move(start.point.x + dx, start.point.y + dy)
      const tracked = await page.evaluate((start) => {
        const r = window.modelStudio
        const member = r.model.rows.get(start.id)?.member

        if (!member) {
          throw new Error('Missing dragged member')
        }

        const point = r.core.projectSpatialPoint(
          start.grabbed.map(
            (v, i) => v + member.position[i] - start.position[i]
          ) as [number, number, number]
        ).point
        const box = document.querySelector('#viewport')?.getBoundingClientRect()

        if (!point || !box) {
          throw new Error('Missing moved projection')
        }

        return { x: point.x + box.x, y: point.y + box.y }
      }, start)

      expect(Math.abs(tracked.x - start.point.x - dx)).toBeLessThan(0.25)
      expect(Math.abs(tracked.y - start.point.y - dy)).toBeLessThan(0.25)
    }

    await page.mouse.up()
    await page.keyboard.press('Meta+z')
    expect(
      await page.evaluate(
        (id) => window.modelStudio.model.rows.get(id)?.member.position,
        start.id
      )
    ).toEqual(start.position)
  })
}
