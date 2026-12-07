import { test, expect } from '@playwright/test'

for (const view of [
  'top',
  'front',
  'right',
  'close-front',
  'oblique',
  'zoomed'
] as const) {
  for (const tool of ['box', 'cylinder']) {
    test(`drag creation ${view} ${tool} sizes from the anchor before one release commit`, async ({
      page
    }, info) => {
      await page.goto('/')
      await expect(page.locator('#status')).toContainText('Ready')
      if (view === 'top') {
        await page.keyboard.press('7')
      }

      if (view === 'front' || view === 'close-front') {
        await page.keyboard.press('1')
      }

      if (view === 'right') {
        await page.keyboard.press('3')
      }

      if (view === 'close-front') {
        await page.evaluate(() => window.modelStudio.actions.zoom(20))
      }

      if (view === 'zoomed') {
        await page.evaluate(() => window.modelStudio.actions.zoom(2))
      }

      await page.click(`#create-${tool}`)
      const box = await page.locator('#viewport').boundingBox()

      if (!box) {
        throw new Error('Missing viewport')
      }

      const read = () =>
        page.evaluate(() => {
          const r = window.modelStudio

          return {
            members: [...r.model.rows.values()].map((row) => ({
              id: row.id,
              member: row.member
            })),
            history: r.core.getUndoHistoryDepth()
          }
        })

      await page.mouse.move(box.x + 250, box.y + 250)
      await page.mouse.down()
      expect((await read()).members).toHaveLength(1)
      expect((await read()).history).toBe(0)
      await page.mouse.move(box.x + 310, box.y + 290, { steps: 8 })
      const first = await read()

      expect(first.members).toHaveLength(1)
      expect(first.history).toBe(0)
      await page.screenshot({ path: info.outputPath('first-preview.png') })
      await page.mouse.move(box.x + 370, box.y + 330, { steps: 8 })
      const second = await read()

      expect(second.members).toHaveLength(1)
      expect(second.members[0].id).toBe(first.members[0].id)
      expect(second.history).toBe(0)
      expect(second.members[0].member.geometry).toEqual(
        first.members[0].member.geometry
      )
      expect(second.members[0].member.position).toEqual(
        first.members[0].member.position
      )
      let hiddenAxis: number | null = null

      if (view === 'top') {
        hiddenAxis = 1
      }

      if (view === 'front' || view === 'close-front') {
        hiddenAxis = 2
      }

      if (view === 'right') {
        hiddenAxis = 0
      }

      const projection = await page.evaluate((hiddenAxis) => {
        const r = window.modelStudio
        const row = [...r.model.rows.values()][0]
        const {
          geometry: g,
          deformation: m,
          rotation: q,
          position
        } = row.member
        let width = 0,
          depth = 0

        if (g.kind === 'prism') {
          width = g.width
          depth = g.depth
        }

        if (g.kind === 'wall') {
          width = g.width
          depth = g.thickness
        }

        if (g.kind === 'round') {
          width = g.radius * 2
          depth = g.radius * 2
        }

        const project = (source: readonly number[]) => {
          const local = [0, 1, 2].map(
            (i) =>
              m[i * 4] * source[0] +
              m[i * 4 + 1] * source[1] +
              m[i * 4 + 2] * source[2] +
              m[i * 4 + 3]
          )
          const [x, y, z] = local
          const tx = 2 * (q[1] * z - q[2] * y),
            ty = 2 * (q[2] * x - q[0] * z),
            tz = 2 * (q[0] * y - q[1] * x)

          return r.core.projectSpatialPoint([
            x + q[3] * tx + q[1] * tz - q[2] * ty + position[0],
            y + q[3] * ty + q[2] * tx - q[0] * tz + position[1],
            z + q[3] * tz + q[0] * ty - q[1] * tx + position[2]
          ]).point
        }

        const minimum =
          g.kind === 'wall' ? [0, 0, 0] : [-width / 2, 0, -depth / 2]
        const maximum =
          g.kind === 'wall'
            ? [width, g.height, depth]
            : [width / 2, g.height, depth / 2]

        return {
          anchor: project(minimum),
          handle: project(
            maximum.map((value, index) =>
              index === hiddenAxis ? minimum[index] : value
            )
          ),
          center: project(
            g.kind === 'wall'
              ? [width / 2, g.height / 2, depth / 2]
              : [0, g.height / 2, 0]
          )
        }
      }, hiddenAxis)

      expect(Math.abs((projection.anchor?.x ?? Infinity) - 250)).toBeLessThan(1)
      expect(Math.abs((projection.anchor?.y ?? Infinity) - 250)).toBeLessThan(1)
      expect(Math.abs((projection.handle?.x ?? Infinity) - 370)).toBeLessThan(1)
      expect(Math.abs((projection.handle?.y ?? Infinity) - 330)).toBeLessThan(1)
      if (!projection.center) {
        throw new Error('Missing solid center')
      }

      const hit = await page.evaluate(
        ({ x, y }) => {
          const r = window.modelStudio,
            ray = r.core.getSpatialRayAtClientPoint({ x, y })

          return ray ? r.core.raycastSpatial(ray)[0]?.elementId : null
        },
        { x: box.x + projection.center.x, y: box.y + projection.center.y }
      )

      expect(hit).toBe(second.members[0].id)

      await page.screenshot({ path: info.outputPath('grown-preview.png') })
      await page.mouse.up()
      expect((await read()).history).toBe(1)
      await expect(page.locator('#mode-select')).toHaveAttribute(
        'aria-pressed',
        'true'
      )
      await page.click('#undo')
      expect((await read()).members).toEqual([])
      await page.click('#redo')
      await expect(page.locator('#saved')).toHaveText('Saved')
      await page.reload()
      await expect(page.locator('#count')).toHaveText('1')
      expect((await read()).members).toEqual(second.members)
    })
  }
}
