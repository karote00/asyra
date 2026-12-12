import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

/** Keep the occluder fixed while locating the admitted hidden contributor. */
test('exposed slab occludes a hidden contributor with bisection evidence on failure', async ({
  page
}, info) => {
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

    for (let i = 0; i < 16; i++) {
      await frame(() => r.actions.orbit(0.03, 0.025))
    }

    const canvas =
        document.querySelector<HTMLCanvasElement>('#viewport canvas'),
      gl = canvas?.getContext('webgl2')

    if (!gl || !canvas) {
      throw new Error('Missing raster')
    }

    // Read inside the source-defined exposed face, where the previous dense oracle fails.
    const position = r.core.projectSpatialPoint([
      -16.9677342234524, 0, -23.939452662505893
    ]).point

    if (!position) {
      throw new Error('Missing projection')
    }

    const x = Math.floor((position.x * canvas.width) / canvas.clientWidth),
      y = Math.floor(
        canvas.height - (position.y * canvas.height) / canvas.clientHeight
      )

    const read = () => {
      const p = new Uint8Array(4)

      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p)

      return [...p]
    }

    const before = read(),
      steps: unknown[] = []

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

      await frame(() => r.actions.remove(half))
      const color = read()

      steps.push({ remaining: other.length, color })
      if (color[0] <= 19) {
        await frame(() => r.actions.undo())
        await frame(() => r.actions.remove(other))
        candidates = half
      } else {
        candidates = other
      }
    }

    const member = r.model.rows.get(candidates[0])?.member
    const withContributor = read()

    await frame(() => r.actions.remove(candidates))
    const withoutContributor = read()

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
  expect(result.before[0], JSON.stringify(result)).toBeLessThanOrEqual(19)
})
