import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'

/** Isolated silhouette evidence: no overlapping surface and no detail substitution. */
test('records actual sampling and thin diagonal coverage through orbit and zoom', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const evidence = await page.evaluate(async () => {
    const r = window.modelStudio
    const angle = Math.PI / 4
    const [id] = r.actions.add([
      {
        name: 'Sampling reference',
        role: 'member',
        scale: [1, 1, 1],
        position: [0, 0, 0],
        rotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)],
        geometry: {
          kind: 'prism',
          width: 0.005,
          depth: 0.005,
          height: 4,
          topWidth: 0.005,
          topDepth: 0.005
        },
        fill: { kind: 'solid', color: '#000000', opacity: 1 }
      }
    ])

    r.actions.view('front')
    r.actions.fit(id)
    const shape = r.model.rows.get(id)?.shape
    const revision = r.getRevision()
    const frames: {
      zoom: number
      angle: number
      ink: number
      fractional: number
      sampleCount: number
    }[] = []
    let sampling: unknown

    for (const zoom of [1, 1.5, 3]) {
      r.actions.view('front')
      r.actions.fit(id)
      r.actions.zoom(zoom)
      for (let angle = 0; angle < 6; angle++) {
        await new Promise<void>((resolve, reject) => {
          const release = r.core.subscribeToFrameComplete(() => {
            release()
            const canvas =
              document.querySelector<HTMLCanvasElement>('#viewport canvas')
            const gl = canvas?.getContext('webgl2')

            if (!canvas || !gl) {
              reject(new Error('Missing live canvas'))

              return
            }

            sampling = {
              antialias: gl.getContextAttributes()?.antialias,
              samples: gl.getParameter(gl.SAMPLES),
              ratio: canvas.width / canvas.clientWidth,
              renderer: gl.getParameter(gl.RENDERER)
            }
            const pixel = new Uint8Array(4)

            gl.readPixels(2, 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
            const background = pixel[0]
            const ends = [0.4, 3.6].map(
              (t) =>
                r.core.projectSpatialPoint([
                  -t * Math.SQRT1_2,
                  t * Math.SQRT1_2,
                  0
                ]).point
            )

            if (!ends[0] || !ends[1]) {
              reject(new Error('Missing silhouette projection'))

              return
            }

            const ratio = canvas.width / canvas.clientWidth
            const left = Math.max(
              0,
              Math.floor(Math.min(ends[0].x, ends[1].x) * ratio) - 3
            )
            const bottom = Math.max(
              0,
              Math.floor(
                canvas.height - Math.max(ends[0].y, ends[1].y) * ratio
              ) - 3
            )
            const width = Math.min(
              canvas.width - left,
              Math.ceil(Math.abs(ends[1].x - ends[0].x) * ratio) + 7
            )
            const height = Math.min(
              canvas.height - bottom,
              Math.ceil(Math.abs(ends[1].y - ends[0].y) * ratio) + 7
            )
            const pixels = new Uint8Array(width * height * 4)

            gl.readPixels(
              left,
              bottom,
              width,
              height,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              pixels
            )
            let ink = 0,
              fractional = 0

            for (let i = 0; i < pixels.length; i += 4) {
              const coverage = Math.max(0, 1 - pixels[i] / background)

              ink += coverage
              if (coverage > 0.01 && coverage < 0.99) {
                fractional++
              }
            }

            frames.push({
              zoom,
              angle,
              ink,
              fractional,
              sampleCount: width * height
            })
            resolve()
          })

          r.actions.orbit(0.005, 0.003)
        })
      }
    }

    return {
      sampling,
      frames,
      unchangedShape: r.model.rows.get(id)?.shape === shape,
      unchangedRevision: r.getRevision() === revision,
      url: location.origin,
      camera: r.getCamera()
    }
  })

  expect(evidence.sampling).toMatchObject({ antialias: true, ratio: 2 })
  expect(evidence.unchangedShape).toBe(true)
  expect(evidence.unchangedRevision).toBe(true)
  for (const frame of evidence.frames) {
    expect(frame.ink).toBeGreaterThan(0)
    expect(frame.fractional).toBeGreaterThan(0)
  }

  await writeFile(
    info.outputPath('sampling.json'),
    JSON.stringify(evidence, null, 2)
  )
  await page.screenshot({ path: info.outputPath('thin-diagonal.png') })
})

/** A translated silhouette has constant area; sampling phase must not erase it. */
test('thin diagonal retains integrated coverage across subpixel phases', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve('../../packages/preset/src/__tests__/fixtures/coverage-oracle.ts')
  const evidence = await page.evaluate(async (path) => {
    const { convexHull } = await import(/* @vite-ignore */ path)
    const r = window.modelStudio,
      angle = Math.PI / 4
    const [id] = r.actions.add([
      {
        name: 'Subpixel diagonal',
        role: 'member',
        position: [0, 0, 0],
        rotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)],
        scale: [1, 1, 1],
        geometry: {
          kind: 'prism',
          width: 0.001,
          depth: 0.001,
          height: 4,
          topWidth: 0.001,
          topDepth: 0.001
        },
        fill: { kind: 'solid', color: '#000000', opacity: 1 }
      }
    ])

    r.actions.view('front')
    r.actions.fit(id)
    r.actions.zoom(3)
    const shape = r.model.rows.get(id)?.shape,
      revision = r.getRevision(),
      frames: number[] = [],
      areas: number[] = []
    const descriptor = r.model.rows.get(id)?.descriptor

    if (!descriptor || descriptor.shape.kind !== 'triangles') {
      throw new Error('Missing source triangles')
    }

    const source = [...descriptor.shape.positions]
    let backend: unknown

    for (let phase = 0; phase < 16; phase++) {
      await new Promise<void>((resolve, reject) => {
        const release = r.core.subscribeToFrameComplete(() => {
          release()
          const canvas =
              document.querySelector<HTMLCanvasElement>('#viewport canvas'),
            gl = canvas?.getContext('webgl2')

          if (!canvas || !gl) {
            reject(new Error('Missing raster'))

            return
          }

          const pixels = new Uint8Array(canvas.width * canvas.height * 4)

          gl.readPixels(
            0,
            0,
            canvas.width,
            canvas.height,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            pixels
          )
          const debug = gl.getExtension('WEBGL_debug_renderer_info')

          backend = {
            samples: gl.getParameter(gl.SAMPLES),
            renderer: debug
              ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
              : gl.getParameter(gl.RENDERER),
            buffer: [canvas.width, canvas.height]
          }
          const points = []

          for (let i = 0; i < source.length; i += 3) {
            const projected = r.core.projectSpatialPoint([
              source[i] * Math.cos(angle) - source[i + 1] * Math.sin(angle),
              source[i] * Math.sin(angle) + source[i + 1] * Math.cos(angle),
              source[i + 2]
            ]).point

            if (!projected) {
              throw new Error('Source projection missing')
            }

            points.push([
              (projected.x * canvas.width) / canvas.clientWidth,
              (projected.y * canvas.height) / canvas.clientHeight
            ])
          }

          const hull = convexHull(points)
          let twiceArea = 0

          for (let i = 0; i < hull.length; i++) {
            const a = hull[i],
              b = hull[(i + 1) % hull.length]

            twiceArea += a[0] * b[1] - a[1] * b[0]
          }

          areas.push(Math.abs(twiceArea) / 2)
          const background = pixels[0]
          let ink = 0

          for (let i = 0; i < pixels.length; i += 4) {
            ink += Math.max(0, 1 - pixels[i] / background)
          }

          frames.push(ink)
          resolve()
        })

        r.actions.pan(1 / 32, 0)
      })
    }

    return {
      frames,
      areas,
      backend,
      unchangedBytes: descriptor.shape.positions.every(
        (value, i) => value === source[i]
      ),
      unchangedShape: r.model.rows.get(id)?.shape === shape,
      unchangedRevision: r.getRevision() === revision,
      camera: r.getCamera(),
      url: location.origin
    }
  }, path)

  await writeFile(
    info.outputPath('phase.json'),
    JSON.stringify(evidence, null, 2)
  )
  await page.screenshot({ path: info.outputPath('phase.png') })
  expect(evidence.unchangedShape).toBe(true)
  expect(evidence.unchangedRevision).toBe(true)
  expect(evidence.unchangedBytes).toBe(true)
  expect(Math.min(...evidence.areas)).toBeGreaterThan(0)
  expect(
    (Math.max(...evidence.areas) - Math.min(...evidence.areas)) /
      evidence.areas[0]
  ).toBeLessThan(0.01)
  const min = Math.min(...evidence.frames),
    max = Math.max(...evidence.frames)

  expect(min, JSON.stringify(evidence.frames)).toBeGreaterThan(0)
  expect(
    (max - min) /
      (evidence.frames.reduce((a, b) => a + b) / evidence.frames.length),
    JSON.stringify(evidence.frames)
  ).toBeLessThan(0.2)
})
