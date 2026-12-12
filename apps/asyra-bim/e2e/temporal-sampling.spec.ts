import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

test('admits temporal reprojection only when motion preserves coverage without blur or stale history', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve('../../packages/preset/src/__tests__/fixtures/temporal-probe.ts')
  const result = await page.evaluate(async (path) => {
    const { probeTemporalSampling } = await import(/* @vite-ignore */ path)

    return probeTemporalSampling()
  }, path)

  for (const image of result.images) {
    await writeFile(
      info.outputPath(`${image.scenario}-${image.mode}.png`),
      Buffer.from(image.png.split(',')[1], 'base64')
    )
  }

  await writeFile(
    info.outputPath('temporal-sampling.json'),
    JSON.stringify(
      {
        ...result,
        images: result.images.map(
          ({ png: _png, ...image }: { png: string }) => image
        )
      },
      null,
      2
    )
  )
  expect(result.device).toBeTruthy()
  expect(result.disposed).toBe(true)
  expect(result.geometryUnchanged).toBe(true)
  expect(result.canonicalCameraUnchanged).toBe(true)
  expect(result.maximumScenePasses).toBe(1)
  expect(result.maximumResolvePasses).toBe(1)
  // Calibration catches wrong output color space, source projection and broken readback.
  const calibration = result.records.filter(
    (r: { mode: string; scenario: string }) =>
      r.mode === 'msaa' && r.scenario === 'sharp-pan'
  )

  expect(calibration.length).toBeGreaterThan(0)
  expect(
    calibration.every(
      (r: {
        absoluteError: number
        referenceInk: number
        interiorError: number
      }) => r.absoluteError / r.referenceInk < 0.01 && r.interiorError < 0.001
    )
  ).toBe(true)
  expect(
    result.records
      .filter(
        (r: { scenario: string; frame: number }) =>
          r.scenario === 'remove' && r.frame >= 24
      )
      .every((r: { actualInk: number }) => r.actualInk === 0)
  ).toBe(true)
  const candidates: { mode: string; failures: string[] }[] = []

  for (const mode of ['validated', 'validated-cubic']) {
    const failures: string[] = []

    for (const record of result.records.filter(
      (r: { mode: string; frame: number }) => r.mode === mode && r.frame >= 16
    )) {
      const label = `${record.scenario} frame ${record.frame}`
      const ref = record.referenceInk

      if (
        ref > 0.05 &&
        (record.actualInk <= 0 || Math.abs(record.actualInk - ref) / ref > 0.2)
      ) {
        failures.push(label + ' coverage')
      }

      if (record.absoluteError > ref * 0.25 + 0.05) {
        failures.push(label + ' image error')
      }

      if (record.outsideInk > ref * 0.02 + 0.05) {
        failures.push(label + ' ghost/blur contrast')
      }

      if (record.interiorError > 0.02) {
        failures.push(label + ' sharp interior')
      }
    }

    candidates.push({ mode, failures })
  }

  await writeFile(
    info.outputPath('admission.json'),
    JSON.stringify(candidates, null, 2)
  )
  expect(
    candidates.filter((candidate) => candidate.failures.length === 0),
    'No candidate passed; see admission.json and temporal-sampling.json'
  ).not.toHaveLength(0)
})
