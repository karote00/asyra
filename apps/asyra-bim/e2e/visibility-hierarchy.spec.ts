import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

for (const resolver of [
  'partition',
  'boundary',
  'masked',
  'regions',
  'raster'
]) {
  test(`${resolver} resident visibility preserves complete analytic coverage under camera motion and near clipping`, async ({
    page
  }, info) => {
    test.setTimeout(120000)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const path =
      '/@fs/' +
      resolve(
        '../../packages/preset/src/__tests__/fixtures/general-coverage-probe.ts'
      )
    const result = await page.evaluate(
      async ({ path, resolver }) => {
        const { probeGeneralCases } = await import(/* @vite-ignore */ path)

        return probeGeneralCases(
          true,
          resolver !== 'partition',
          false,
          resolver === 'masked',
          resolver === 'regions' || resolver === 'raster',
          resolver === 'raster'
        )
      },
      { path, resolver }
    )

    await writeFile(
      info.outputPath('hierarchy.json'),
      JSON.stringify({ ...result, images: undefined }, null, 2)
    )
    for (const image of result.images) {
      await writeFile(
        info.outputPath(`${image.frame}-${image.kind}.png`),
        Buffer.from(image.png.split(',')[1], 'base64')
      )
    }

    expect(result.failure).toBeNull()
    expect(result.frames).toHaveLength(8)
    for (const frame of result.frames) {
      expect.soft(frame.overflowPixels).toBe(0)
      expect.soft(frame.ownershipFailures).toBe(0)
      expect.soft(frame.referenceComplete).toBe(true)
      expect
        .soft(frame.absoluteError)
        .toBeLessThan(frame.referenceContrast * 0.02 + 0.05)
      expect.soft(frame.maximumError).toBeLessThan(0.03)
      if (frame.frame > 0) {
        expect.soft(frame.uploadBytes).toBe(0)
      }
    }

    expect(result.remainingResources).toEqual({ geometries: 0, textures: 0 })
  })
}

test('resident query stage measures conservative discovery independently of area resolution', async ({
  page
}, info) => {
  test.setTimeout(120000)
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/general-coverage-probe.ts'
    )
  const result = await page.evaluate(async (path) => {
    const { probeGeneralCases } = await import(/* @vite-ignore */ path)

    return probeGeneralCases(true, false, true)
  }, path)

  await writeFile(
    info.outputPath('query-cost.json'),
    JSON.stringify({ ...result, images: undefined }, null, 2)
  )
  expect(result.failure).toBeNull()
  for (const frame of result.frames) {
    expect(frame.overflowPixels).toBe(0)
    expect(frame.gpuMs).not.toBeNull()
  }

  expect(result.remainingResources).toEqual({ geometries: 0, textures: 0 })
})

for (const query of ['resident', 'raster']) {
  for (const demo of ['taipei', 'bridge']) {
    test(`${demo} complete source measures ${query} query cost before analytic resolution`, async ({
      page
    }, info) => {
      test.setTimeout(120000)
      await page.goto('/')
      await expect(page.locator('#status')).toContainText('Ready')
      await page.click(`#${demo}`)
      await expect(page.locator('#status')).toContainText(
        'public-source reconstruction'
      )
      const path =
        '/@fs/' +
        resolve(
          '../../packages/preset/src/__tests__/fixtures/general-coverage-probe.ts'
        )
      const result = await page.evaluate(
        async ({ path, query }) => {
          const r = window.modelStudio
          const canvas =
            document.querySelector<HTMLCanvasElement>('#viewport canvas')

          if (!canvas) {
            throw new Error('Missing full-resolution canvas')
          }

          const { probeGeneralCoverage } = await import(/* @vite-ignore */ path)

          return probeGeneralCoverage({
            sources: [...r.model.rows.values()].map((row) => row.descriptor),
            views: [{ ...r.getCamera() }],
            width: canvas.width,
            height: canvas.height,
            hierarchy: true,
            queryOnly: true,
            rasterQuery: query === 'raster',
            referenceBudgetMs: 0
          })
        },
        { path, query }
      )

      await writeFile(
        info.outputPath('full-query.json'),
        JSON.stringify({ ...result, images: undefined }, null, 2)
      )
      expect(result.failure).toBeNull()
      expect(result.frames).toHaveLength(1)
      expect(result.frames[0].gpuMs).not.toBeNull()
      expect.soft(result.frames[0].overflowPixels).toBe(0)
      expect.soft(result.frames[0].gpuMs).toBeLessThanOrEqual(1000 / 60)
      expect(result.remainingResources).toEqual({ geometries: 0, textures: 0 })
    })
  }
}

test('raster query retains precise occlusion across a large near-to-distance ratio', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/general-coverage-probe.ts'
    )
  const result = await page.evaluate(async (path) => {
    const { probeGeneralCoverage } = await import(/* @vite-ignore */ path)

    return probeGeneralCoverage({
      sources: [100, 101].map((distance, i) => ({
        kind: 'mesh',
        shape: {
          kind: 'triangles',
          positions: [-1000, -1000, 0, 3000, -1000, 0, -1000, 3000, 0],
          indices: [0, 1, 2]
        },
        position: [0, 0, -distance],
        rotation: [0, 0, 0, 1],
        color: i ? 0xff0000 : 0,
        opacity: 1,
        wireframe: false,
        selectable: true
      })),
      views: [
        {
          kind: 'camera',
          position: [0, 0, 0],
          target: [0, 0, -1],
          up: [0, 1, 0],
          fov: 45,
          near: 0.0001,
          far: 10000
        }
      ],
      width: 16,
      height: 16,
      hierarchy: true,
      rasterQuery: true,
      queryOnly: true
    })
  }, path)

  await writeFile(
    info.outputPath('precise-query.json'),
    JSON.stringify({ ...result, images: undefined }, null, 2)
  )
  expect(result.failure).toBeNull()
  expect(result.frames[0].overflowPixels).toBe(0)
  expect(result.frames[0].queryHistogram).toEqual({ '1': 256 })
  expect(result.frames[0].rasterPrimitiveInstances).toBe(result.triangles)
})

test('raster query bounds diagonal work by length without losing coverage', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/general-coverage-probe.ts'
    )
  const result = await page.evaluate(async (path) => {
    const { probeGeneralCoverage } = await import(/* @vite-ignore */ path)

    return probeGeneralCoverage({
      sources: [
        {
          kind: 'mesh',
          shape: {
            kind: 'triangles',
            positions: [-90, -90, 0, 90, 90, 0, 90, 90.01, 0],
            indices: [0, 1, 2]
          },
          position: [0, 0, -100],
          rotation: [0, 0, 0, 1],
          color: 0,
          opacity: 1,
          wireframe: false,
          selectable: true
        }
      ],
      views: [
        {
          kind: 'camera',
          position: [0, 0, 0],
          target: [0, 0, -1],
          up: [0, 1, 0],
          fov: 90,
          near: 0.1,
          far: 1000
        }
      ],
      width: 256,
      height: 256,
      hierarchy: true,
      rasterQuery: true,
      regions: true,
      measureRasterWork: true
    })
  }, path)

  await writeFile(
    info.outputPath('raster-work.json'),
    JSON.stringify({ ...result, images: undefined }, null, 2)
  )
  expect(result.failure).toBeNull()
  const frame = result.frames[0]

  expect(frame.referenceComplete).toBe(true)
  expect(frame.maximumError).toBeLessThan(0.03)
  expect(frame.absoluteError).toBeLessThan(
    frame.referenceContrast * 0.02 + 0.05
  )
  expect(frame.rasterFragmentWork).toBeLessThan(1200)
  expect(frame.overflowPixels).toBe(0)
})

test('raster query bounds grazing depth by the original source triangle', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/general-coverage-probe.ts'
    )
  const result = await page.evaluate(async (path) => {
    const { probeGeneralCoverage } = await import(/* @vite-ignore */ path)
    const shapes = [
      [-1000, -1000, -100, 3000, -1000, -100, -1000, 3000, -100],
      [-90, -90, -101, 90, 90, -102, 90, 90.001, -103]
    ]

    return probeGeneralCoverage({
      sources: shapes.map((positions, i) => ({
        kind: 'mesh',
        shape: { kind: 'triangles', positions, indices: [0, 1, 2] },
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        color: i ? 0xff0000 : 0,
        opacity: 1,
        wireframe: false,
        selectable: true
      })),
      views: [
        {
          kind: 'camera',
          position: [0, 0, 0],
          target: [0, 0, -1],
          up: [0, 1, 0],
          fov: 45,
          near: 0.1,
          far: 1000
        }
      ],
      width: 16,
      height: 16,
      hierarchy: true,
      rasterQuery: true,
      queryOnly: true
    })
  }, path)

  await writeFile(
    info.outputPath('grazing-query.json'),
    JSON.stringify({ ...result, images: undefined }, null, 2)
  )
  expect(result.failure).toBeNull()
  expect(result.frames[0].queryHistogram).toEqual({ '1': 256 })
})
