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
