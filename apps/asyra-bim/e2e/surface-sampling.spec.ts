import { writeFile } from 'node:fs/promises'
import { test, expect } from './raster-test.js'

for (const scene of ['isolated', 'landmark'] as const) {
  test(
    `${scene} planar underside has no interior raster speckles during orbit`,
    { tag: '@full-model' },
    async ({ page }, info) => {
      await page.goto('/')
      await expect(page.locator('#status')).toContainText('Ready')
      if (scene === 'landmark') {
        await page.click('#taipei')
        await page.waitForFunction(() =>
          [...window.modelStudio.model.rows.values()].some(
            (row) => row.member.name === 'Podium - horizontal course 0'
          )
        )
      }

      const evidence = await page.evaluate(async (scene) => {
        const r = window.modelStudio
        const id =
          scene === 'landmark'
            ? [...r.model.rows.values()].find(
                (row) => row.member.name === 'Podium - horizontal course 0'
              )?.id
            : r.actions.add([
                {
                  name: 'Exposed slab',
                  role: 'slab',
                  position: [0, 0, 0],
                  rotation: [0, 0, 0, 1],
                  scale: [1, 1, 1],
                  geometry: {
                    kind: 'prism',
                    width: 117,
                    depth: 95,
                    height: 0.45,
                    topWidth: 117,
                    topDepth: 95
                  },
                  fill: { kind: 'solid', color: '#93aaa7', opacity: 1 }
                }
              ])[0]

        if (!id) {
          throw new Error('Missing exposed slab')
        }

        r.actions.fit(id)
        r.actions.view('bottom')
        r.actions.zoom(0.5)
        const shape = r.model.rows.get(id)?.shape
        const revision = r.getRevision()
        let backend: unknown
        const frames: {
          frame: number
          inspected: number
          speckles: number
          colors: number[]
          examples: number[][]
          hits: unknown[]
        }[] = []

        for (let frame = 0; frame < 16; frame++) {
          await new Promise<void>((resolve, reject) => {
            window.inspectFrame(
              ({ canvas, read, samples, renderer, depthFormat }) => {
                backend = {
                  renderer,
                  samples,
                  depthFormat,
                  width: canvas.width,
                  height: canvas.height,
                  cssWidth: canvas.clientWidth,
                  cssHeight: canvas.clientHeight
                }
                const w = canvas.width,
                  h = canvas.height,
                  ratio = w / canvas.clientWidth
                const quad = [
                  [-58.5, 0, -47.5],
                  [58.5, 0, -47.5],
                  [58.5, 0, 47.5],
                  [-58.5, 0, 47.5]
                ].map((p) => {
                  const v = r.core.projectSpatialPoint(
                    p as [number, number, number]
                  ).point

                  if (!v) {
                    throw new Error('Missing slab projection')
                  }

                  return [v.x * ratio, h - v.y * ratio]
                })
                const data = read(0, 0, w, h)
                const counts = new Map<number, number>()

                const inside = (x: number, y: number) => {
                  let sign = 0

                  for (let edge = 0; edge < 4; edge++) {
                    const a = quad[edge],
                      b = quad[(edge + 1) % 4]
                    const cross =
                      (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])

                    // Entire pixel footprint is inside the exposed planar face.
                    if (
                      Math.abs(cross) / Math.hypot(b[0] - a[0], b[1] - a[1]) <
                      2
                    ) {
                      return false
                    }

                    if (sign && Math.sign(cross) !== sign) {
                      return false
                    }

                    sign = Math.sign(cross)
                  }

                  return true
                }

                let inspected = 0

                for (let y = 0; y < h; y++) {
                  for (let x = 0; x < w; x++) {
                    if (inside(x + 0.5, y + 0.5)) {
                      const v = data[(y * w + x) * 4]

                      counts.set(v, (counts.get(v) ?? 0) + 1)
                      inspected++
                    }
                  }
                }

                const mode = [...counts].sort((a, b) => b[1] - a[1])[0][0]
                let speckles = 0
                const examples: number[][] = []

                for (let y = 0; y < h; y++) {
                  for (let x = 0; x < w; x++) {
                    if (
                      inside(x + 0.5, y + 0.5) &&
                      Math.abs(data[(y * w + x) * 4] - mode) > 4
                    ) {
                      speckles++
                      if (examples.length < 12) {
                        examples.push([x, y, data[(y * w + x) * 4]])
                      }
                    }
                  }
                }

                const rect = canvas.getBoundingClientRect()
                const hits = examples.slice(0, 2).map(([x, y]) => {
                  const ray = r.core.getSpatialRayAtClientPoint({
                    x: rect.left + (x + 0.5) / ratio,
                    y: rect.top + (h - y - 0.5) / ratio
                  })

                  return ray
                    ? r.core
                        .raycastSpatial(ray)
                        .slice(0, 5)
                        .map((hit) => ({
                          name: hit.elementId
                            ? r.model.rows.get(hit.elementId)?.member.name
                            : undefined,
                          point: hit.point,
                          distance: hit.distance
                        }))
                    : []
                })

                frames.push({
                  frame,
                  inspected,
                  speckles,
                  colors: [...counts.keys()],
                  examples,
                  hits
                })
                resolve()
              },
              reject
            )

            r.actions.orbit(0.03, 0.025)
          })
        }

        return {
          scene,
          backend,
          frames,
          unchangedShape: r.model.rows.get(id)?.shape === shape,
          unchangedRevision: r.getRevision() === revision,
          camera: r.getCamera(),
          url: location.origin
        }
      }, scene)

      await writeFile(
        info.outputPath('surface.json'),
        JSON.stringify(evidence, null, 2)
      )
      await page.screenshot({ path: info.outputPath('surface.png') })
      expect(evidence.unchangedShape).toBe(true)
      expect(evidence.unchangedRevision).toBe(true)
      for (const f of evidence.frames) {
        expect(f.inspected).toBeGreaterThan(10000)
        expect(f.speckles, JSON.stringify(f)).toBe(0)
      }
    }
  )
}
