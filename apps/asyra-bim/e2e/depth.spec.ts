import { test, expect } from '@playwright/test'

test('separated surfaces retain front occlusion during distant orbit', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  const samples = await page.evaluate(async () => {
    const r = window.modelStudio

    const panel = (name: string, z: number, color: string) => ({
      name,
      role: 'panel',
      deformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] as const,
      position: [0, 0, z] as [number, number, number],
      rotation: [0, 0, 0, 1] as [number, number, number, number],
      geometry: {
        kind: 'prism' as const,
        width: 100,
        depth: 0.01,
        height: 100,
        topWidth: 100,
        topDepth: 0.01
      },
      fill: { kind: 'solid' as const, color, opacity: 1 }
    })

    r.actions.add([
      panel('Front', 0.02, '#0000ff'),
      panel('Rear', 0, '#ff0000')
    ])
    r.actions.view('front')
    r.actions.fit()
    r.actions.zoom(4)
    const samples: number[][] = []

    for (let i = 0; i < 12; i++) {
      await new Promise<void>((resolve) => {
        const release = r.core.subscribeToFrameComplete(() => {
          release()
          const canvas =
            document.querySelector<HTMLCanvasElement>('#viewport canvas')

          if (!canvas) {
            throw new Error('Missing viewport canvas')
          }

          const gl = canvas.getContext('webgl2')
          const p = r.core.projectSpatialPoint([0, 50, 0.025]).point

          if (!gl || !p) {
            throw new Error('Missing projected surface')
          }

          const pixel = new Uint8Array(4)

          gl.readPixels(
            Math.round((p.x * canvas.width) / canvas.clientWidth),
            Math.round(
              canvas.height - (p.y * canvas.height) / canvas.clientHeight
            ),
            1,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            pixel
          )
          samples.push([...pixel])
          resolve()
        })

        r.actions.orbit(0.015, 0.007)
      })
    }

    return samples
  })

  for (const pixel of samples) {
    expect(pixel[2], JSON.stringify(samples)).toBeGreaterThan(pixel[0] + 100)
  }
})

test('millimetre members can be focused and approached without near-plane clipping', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  const view = await page.evaluate(async () => {
    const r = window.modelStudio

    r.actions.add([
      {
        name: 'Small fastener',
        role: 'fastener',
        deformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        geometry: {
          kind: 'round',
          radius: 0.001,
          topRadius: 0.001,
          height: 0.004,
          tolerance: 0.00001
        },
        fill: { kind: 'solid', color: '#0000ff', opacity: 1 }
      }
    ])
    r.actions.view('front')
    r.actions.fit()
    const before = r.getCamera()

    r.actions.zoom(0.8)
    const camera = r.getCamera()

    await new Promise<void>((resolve) => {
      const release = r.core.subscribeToFrameComplete(() => {
        release()
        resolve()
      })

      r.actions.orbit(0.01, 0.01)
    })

    return { before, camera, point: r.core.projectSpatialPoint([0, 0.002, 0]) }
  })

  const distance = (c: typeof view.camera) =>
    Math.hypot(...c.position.map((v, i) => v - c.target[i]))

  expect(distance(view.camera)).toBeLessThan(distance(view.before))
  expect(view.camera.near).toBeLessThan(0.0001)
  expect(view.point.point).not.toBeNull()
  const point = view.point.point
  const viewport = await page.locator('#viewport').boundingBox()

  if (!point || !viewport) {
    throw new Error('Missing close-up projection')
  }

  await page.mouse.click(viewport.x + point.x, viewport.y + point.y)
  await expect(page.locator('[name="role"]')).toHaveValue('fastener')
  await expect(page.locator('.member.selected')).toHaveCount(1)
})

test.describe('recorded underside inspection', () => {
  test.use({ deviceScaleFactor: 2 })
  test('landmark underside remains a single uniform exposed surface throughout orbit', async ({
    page
  }, testInfo) => {
    await page.goto('/')
    await expect(page.locator('#status')).toHaveText(
      'Ready - dimensions in metres'
    )
    await page.click('#taipei')
    const frames = await page.evaluate(async () => {
      const r = window.modelStudio

      r.actions.view('bottom')
      const base = [...r.model.rows.values()].find(
        (row) => row.member.name === 'Podium - horizontal course 0'
      )

      if (!base) {
        throw new Error('Missing podium base')
      }

      r.actions.fit(base.id)
      r.actions.zoom(0.5)
      const samples: number[][][] = []

      for (let frame = 0; frame < 16; frame++) {
        await new Promise<void>((resolve) => {
          const release = r.core.subscribeToFrameComplete(() => {
            release()
            const canvas =
              document.querySelector<HTMLCanvasElement>('#viewport canvas')
            const gl = canvas?.getContext('webgl2')

            if (!canvas || !gl) {
              throw new Error('Missing rendered model')
            }

            const colors: number[][] = []

            for (let x = -45; x <= 45; x += 5) {
              for (let z = -45; z <= 45; z += 5) {
                const p = r.core.projectSpatialPoint([
                  x + 0.3,
                  0,
                  z + 0.3
                ]).point

                if (!p) {
                  throw new Error('Missing underside projection')
                }

                if (
                  p.x < 1 ||
                  p.y < 1 ||
                  p.x >= canvas.clientWidth - 1 ||
                  p.y >= canvas.clientHeight - 1
                ) {
                  continue
                }

                const pixel = new Uint8Array(4)

                gl.readPixels(
                  Math.round((p.x * canvas.width) / canvas.clientWidth),
                  Math.round(
                    canvas.height - (p.y * canvas.height) / canvas.clientHeight
                  ),
                  1,
                  1,
                  gl.RGBA,
                  gl.UNSIGNED_BYTE,
                  pixel
                )
                colors.push([...pixel])
              }
            }

            samples.push(colors)
            resolve()
          })

          r.actions.orbit(0.03, 0.025)
        })
      }

      return samples
    })

    for (const colors of frames) {
      expect(colors.length).toBeGreaterThan(40)
      for (const color of colors) {
        for (let channel = 0; channel < 3; channel++) {
          expect(
            Math.abs(color[channel] - colors[0][channel])
          ).toBeLessThanOrEqual(2)
        }

        expect(color[3]).toBe(255)
        expect(color[0]).toBeLessThan(200)
      }
    }

    await page.screenshot({
      path: testInfo.outputPath('landmark-underside.png')
    })
  })
})

test('focusing a millimetre member discards the previous large-scene near distance', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const result = await page.evaluate(() => {
    const r = window.modelStudio
    const common = {
      role: 'fastener',
      deformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] as const,
      position: [0, 0, 0] as const,
      rotation: [0, 0, 0, 1] as const,
      fill: { kind: 'solid' as const, color: '#123456', opacity: 1 }
    }
    const ids = r.actions.add([
      {
        ...common,
        name: 'Large context',
        geometry: {
          kind: 'prism',
          width: 1000,
          depth: 1000,
          height: 500,
          topWidth: 1000,
          topDepth: 1000
        }
      },
      {
        ...common,
        name: 'Small fastener',
        position: [0, 600, 0],
        geometry: {
          kind: 'round',
          radius: 0.001,
          topRadius: 0.001,
          height: 0.004,
          tolerance: 0.00001
        }
      }
    ])

    r.actions.fit()
    const large = r.getCamera()

    r.actions.fit(ids[1])
    const focused = r.getCamera()

    r.actions.zoom(0.8)

    return { large, focused, close: r.getCamera() }
  })

  const distance = (camera: typeof result.large) =>
    Math.hypot(...camera.position.map((v, i) => v - camera.target[i]))

  expect(distance(result.large)).toBeGreaterThan(1000)
  expect(distance(result.focused)).toBeLessThan(0.05)
  expect(result.focused.near).toBeLessThan(0.0001)
  expect(distance(result.close)).toBeLessThan(distance(result.focused))
})

test('the initial camera preserves surface occlusion before any navigation action', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const pixels = await page.evaluate(async () => {
    const r = window.modelStudio

    const panel = (z: number, color: string) => ({
      name: 'Panel',
      role: 'panel',
      deformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] as const,
      position: [0, 0, z] as const,
      rotation: [0, 0, 0, 1] as const,
      geometry: {
        kind: 'prism' as const,
        width: 4,
        depth: 0.01,
        height: 4,
        topWidth: 4,
        topDepth: 0.01
      },
      fill: { kind: 'solid' as const, color, opacity: 1 }
    })

    r.actions.add([panel(0.02, '#0000ff'), panel(0, '#ff0000')])

    return new Promise<number[][]>((resolve, reject) => {
      const release = r.core.subscribeToFrameComplete(() => {
        release()
        const canvas =
          document.querySelector<HTMLCanvasElement>('#viewport canvas')
        const gl = canvas?.getContext('webgl2')

        if (!canvas || !gl) {
          reject(new Error('Missing surface projection'))

          return
        }

        const values: number[][] = []

        for (const x of [-1, 0, 1]) {
          for (const y of [1, 2, 3]) {
            const point = r.core.projectSpatialPoint([x, y, 0.025]).point

            if (!point) {
              throw new Error('Missing surface projection')
            }

            const value = new Uint8Array(4)

            gl.readPixels(
              Math.round((point.x * canvas.width) / canvas.clientWidth),
              Math.round(
                canvas.height - (point.y * canvas.height) / canvas.clientHeight
              ),
              1,
              1,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              value
            )
            values.push([...value])
          }
        }

        resolve(values)
      })

      r.core.getPresetDependencies().render.requestRender()
    })
  })

  for (const pixel of pixels) {
    expect(pixel[2], JSON.stringify(pixels)).toBeGreaterThan(pixel[0] + 100)
  }
})
