import { writeFile } from 'node:fs/promises'
import { test, expect } from './raster-test.js'

/** Keep the occluder fixed while locating the admitted hidden contributor. */
test(
  'exposed slab occludes a hidden contributor with bisection evidence on failure',
  { tag: '@full-model' },
  async ({ page }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click('#taipei')
    await page.waitForFunction(() =>
      [...window.modelStudio.model.rows.values()].some(
        (r) => r.member.name === 'Podium - horizontal course 0'
      )
    )
    const result = await page.evaluate(async () => {
      const r = window.modelStudio,
        base = [...r.model.rows.values()].find(
          (row) => row.member.name === 'Podium - horizontal course 0'
        )

      if (!base) {
        throw new Error('Missing slab')
      }

      r.actions.view('bottom')
      r.actions.fit(base.id)
      r.actions.zoom(0.5)

      const frame = (change: () => void) =>
        new Promise<void>((resolve) => {
          const release = r.core.subscribeToFrameComplete(() => {
            release()
            resolve()
          })

          change()
        })

      // Resolve the same lower-left source pixel on the native surface before
      // presentation, including each change in the diagnostic bisection.
      const inspect = (change: () => void) =>
        new Promise<{ color: number[]; x: number; y: number }>(
          (resolve, reject) => {
            window.inspectFrame(({ canvas, read }) => {
              const position = r.core.projectSpatialPoint([
                -16.9677342234524, 0, -23.939452662505893
              ]).point

              if (!position) {
                throw new Error('Missing projection')
              }

              const x = Math.floor(
                (position.x * canvas.width) / canvas.clientWidth
              )
              const y = Math.floor(
                canvas.height -
                  (position.y * canvas.height) / canvas.clientHeight
              )

              resolve({ color: [...read(x, y, 1, 1)], x, y })
            }, reject)
            change()
          }
        )

      const orbit = () => r.actions.orbit(0.03, 0.025)

      for (let i = 0; i < 15; i++) {
        await frame(orbit)
      }

      const { color: before, x, y } = await inspect(orbit)
      const steps: unknown[] = []
      let withContributor = before

      if (before[0] <= 19) {
        return {
          before,
          steps,
          camera: r.getCamera(),
          pixel: [x, y],
          url: location.origin
        }
      }

      let candidates = [...r.model.rows.keys()].filter((id) => id !== base.id)

      while (candidates.length > 1) {
        const half = candidates.slice(0, Math.floor(candidates.length / 2)),
          other = candidates.slice(half.length)

        const { color } = await inspect(() => r.actions.remove(half))

        steps.push({ remaining: other.length, color })
        if (color[0] <= 19) {
          await frame(() => r.actions.undo())
          withContributor = (await inspect(() => r.actions.remove(other))).color
          candidates = half
        } else {
          withContributor = color
          candidates = other
        }
      }

      const member = r.model.rows.get(candidates[0])?.member
      const { color: withoutContributor } = await inspect(() =>
        r.actions.remove(candidates)
      )

      return {
        before,
        withContributor,
        withoutContributor,
        member,
        base: base.member,
        steps,
        camera: r.getCamera(),
        pixel: [x, y],
        url: location.origin
      }
    })

    await writeFile(
      info.outputPath('isolation.json'),
      JSON.stringify(result, null, 2)
    )
    expect(result.before[3]).toBe(255)
    expect(result.before[0], JSON.stringify(result)).toBeLessThanOrEqual(19)
  }
)
