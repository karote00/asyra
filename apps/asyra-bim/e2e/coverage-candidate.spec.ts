import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

test('admits analytic coverage only with exact visibility, sharpness and unchanged source', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve('../../packages/preset/src/__tests__/fixtures/coverage-probe.ts')
  const result = await page.evaluate(async (path) => {
    const { probeCoverage } = await import(/* @vite-ignore */ path)

    return probeCoverage()
  }, path)

  for (const image of result.images) {
    await writeFile(
      info.outputPath(`${image.scenario}-${image.kind}.png`),
      Buffer.from(image.png.split(',')[1], 'base64')
    )
  }

  await writeFile(
    info.outputPath('coverage.json'),
    JSON.stringify({ ...result, images: undefined }, null, 2)
  )
  expect(result.geometryUnchanged).toBe(true)
  expect(result.disposed).toBe(true)
  expect(result.eyePlaneRejected).toBe(true)
  expect(result.remainingResources).toEqual({ geometries: 0, textures: 0 })
  expect(result.maximumDraws).toBe(1)
  expect(result.records).toHaveLength(208)
  const failures: string[] = []

  for (const record of result.records) {
    const label = `${record.scenario} frame ${record.frame}`
    const allowance = Math.max(0.001, record.referenceInk * 0.02)

    if (
      ![
        record.actualInk,
        record.referenceInk,
        record.absoluteError,
        record.outsideInk,
        record.interiorError
      ].every(Number.isFinite)
    ) {
      failures.push(label + ' invalid readback')
    }

    if (Math.abs(record.actualInk - record.referenceInk) > allowance) {
      failures.push(label + ' area')
    }

    if (record.absoluteError > allowance) {
      failures.push(label + ' image')
    }

    if (record.outsideInk > 0.01) {
      failures.push(label + ' outside')
    }

    if (record.interiorError > 0.001) {
      failures.push(label + ' interior')
    }
  }

  await writeFile(
    info.outputPath('admission.json'),
    JSON.stringify(failures, null, 2)
  )
  await writeFile(
    info.outputPath('cost-admission.json'),
    JSON.stringify(
      {
        gpuTimerSupported: result.gpuTimerSupported,
        measuredSizes: [
          ...new Set(
            result.costs.map(
              (record: { width: number; height: number }) =>
                `${record.width}x${record.height}`
            )
          )
        ],
        exceededFrameBudget: result.costs.some(
          (record: { gpuMilliseconds: number | null }) =>
            record.gpuMilliseconds === null ||
            record.gpuMilliseconds > 1000 / 60
        ),
        fullAppPerformanceVerified: false,
        productionIntegrationAdmitted: false
      },
      null,
      2
    )
  )
  expect(
    failures,
    'Candidate remains isolated until all named contracts pass'
  ).toEqual([])
})
