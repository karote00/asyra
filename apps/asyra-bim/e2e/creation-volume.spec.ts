import { test, expect } from '@playwright/test'

// Geometry and screenshot checks must run without the optional video encoder.
if (process.env.MODEL_RECORD_CREATION === '1') {
  test.use({ video: { mode: 'on', size: { width: 1440, height: 960 } } })
}

for (const tool of ['box', 'cylinder']) {
  test(`${tool} drag creates a volumetric primitive rather than a camera-facing sheet`, async ({
    page
  }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click(`#create-${tool}`)
    const box = await page.locator('#viewport').boundingBox()

    if (!box) {
      throw new Error('Missing viewport')
    }

    await page.mouse.move(box.x + 250, box.y + 250)
    await page.mouse.down()
    await page.waitForTimeout(150)
    await page.mouse.move(box.x + 390, box.y + 325, { steps: 10 })
    const result = await page.evaluate(() => {
      const row = [...window.modelStudio.model.rows.values()][0]
      const m = row.member.scale,
        g = row.member.geometry
      const columns = [
        [m[0], 0, 0],
        [0, m[1], 0],
        [0, 0, m[2]]
      ]
      const lengths = columns.map((v) => Math.hypot(...v))
      const cosines = [
        [0, 1],
        [0, 2],
        [1, 2]
      ].map(
        ([a, b]) =>
          columns[a].reduce((sum, v, i) => sum + v * columns[b][i], 0) /
          lengths[a] /
          lengths[b]
      )
      let dimensions: number[] = []

      if (g.kind === 'round') {
        dimensions = [g.radius * 2, g.height, g.radius * 2]
      }

      if (g.kind === 'wall') {
        dimensions = [g.width, g.height, g.thickness]
      }

      if (g.kind === 'prism') {
        dimensions = [g.width, g.height, g.depth]
      }

      let volume = 0
      const { positions, indices } = row.shape

      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = indices
          .slice(i, i + 3)
          .map((index) => positions.slice(index * 3, index * 3 + 3))

        volume +=
          (a[0] * (b[1] * c[2] - b[2] * c[1]) +
            a[1] * (b[2] * c[0] - b[0] * c[2]) +
            a[2] * (b[0] * c[1] - b[1] * c[0])) /
          6
      }

      const edges = dimensions.map((v, i) => v * lengths[i])

      return {
        cosines,
        edges,
        volume: Math.abs(volume) * Math.abs(m[0] * m[1] * m[2]),
        expectedVolume:
          edges.reduce((a, b) => a * b, 1) *
          (g.kind === 'round' ? Math.PI / 4 : 1)
      }
    })

    for (const cosine of result.cosines) {
      expect(Math.abs(cosine)).toBeLessThan(1e-8)
    }

    expect(Math.min(...result.edges)).toBeGreaterThan(0.2)
    expect(result.volume / result.expectedVolume).toBeCloseTo(1, 2)
    await page.mouse.up()
    await page.click('#focus')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.keyboard.down('Control')
    for (let step = 0; step < 7; step++) {
      await page.mouse.wheel(0, 200)
      await page.waitForTimeout(50)
    }

    await page.keyboard.up('Control')
    await page.waitForTimeout(150)
    await page.screenshot({ path: info.outputPath('solid-perspective.png') })
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.keyboard.down('Alt')
    await page.mouse.down()
    await page.mouse.move(
      box.x + box.width / 2 + 160,
      box.y + box.height / 2 + 90,
      { steps: 20 }
    )
    await page.mouse.up()
    await page.keyboard.up('Alt')
    await page.screenshot({ path: info.outputPath('solid-rotated.png') })
    await page.waitForTimeout(700)
  })
}
