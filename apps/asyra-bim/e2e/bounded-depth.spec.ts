import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

/** Independent separated surfaces: the depth guard must preserve real occlusion. */
test('bounded depth preserves separated surfaces from millimetres to kilometres', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve('../../packages/preset/src/__tests__/fixtures/raster-probe.ts')
  const records = await page.evaluate(async (path) => {
    const { probeRaster } = await import(/* @vite-ignore */ path)
    const records = []

    for (const scale of [0.001, 1, 1000]) {
      const positions = [
        -scale,
        -scale,
        0,
        scale,
        -scale,
        0,
        scale,
        scale,
        0,
        -scale,
        scale,
        0
      ]
      const front = {
        kind: 'mesh',
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        opacity: 1,
        color: '#0000ff',
        shape: { kind: 'triangles', positions, indices: [0, 1, 2, 0, 2, 3] }
      }

      for (const offset of [0, 0.3]) {
        for (const instanced of [false, true]) {
          const sourceMesh = instanced
            ? {
                ...front,
                instances: [
                  {
                    id: 'reference',
                    position: [0, 0, 0],
                    rotation: [0, 0, Math.sin(0.15), Math.cos(0.15)],
                    scale: [1.1, 1.1, 1]
                  }
                ]
              }
            : front
          const source = JSON.stringify(sourceMesh)
          const result = probeRaster({
            meshes: [
              sourceMesh,
              { ...sourceMesh, position: [0, 0, -scale * 0.001] }
            ],
            camera: {
              kind: 'camera',
              position: [offset * scale, 0, scale],
              target: [0, 0, 0],
              up: [0, 1, 0],
              fov: 40,
              near: scale * 0.01,
              far: scale * 10000
            },
            width: 256,
            height: 256,
            pixel: [128, 128],
            mode: 'bounded',
            exposedFace: [
              [-scale, -scale, 0],
              [scale, -scale, 0],
              [scale, scale, 0],
              [-scale, scale, 0]
            ]
          })

          records.push({
            scale,
            offset,
            instanced,
            sourceUnchanged: JSON.stringify(sourceMesh) === source,
            ...result
          })
        }
      }
    }

    return records
  }, path)

  await writeFile(
    info.outputPath('scale-occlusion.json'),
    JSON.stringify(records, null, 2)
  )
  for (const record of records) {
    expect(record.sourceUnchanged).toBe(true)
    expect(record.instanceCount).toBe(record.instanced ? 2 : 0)
    expect(record.inspected).toBeGreaterThan(60000)
    expect(record.leaked).toBe(0)
    expect(record.frontPixels).toBe(record.inspected)
    expect(record.pixel).toEqual([0, 0, 255, 255])
  }
})
