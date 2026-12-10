import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

test('spatial sampling must retain first-frame thin coverage without blur', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/spatial-sampling-probe.ts'
    )
  const gridOnly = Boolean(process.env.MODEL_GRID_SAMPLING)
  const rectangular = process.env.MODEL_GRID_SAMPLING === 'rectangular'
  const result = await page.evaluate(
    async ({ path, gridOnly, rectangular }) => {
      const { probeSpatialSampling } = await import(/* @vite-ignore */ path)

      return probeSpatialSampling(gridOnly, rectangular)
    },
    { path, gridOnly, rectangular }
  )

  await writeFile(
    info.outputPath('sampling.json'),
    JSON.stringify({ ...result, images: undefined }, null, 2)
  )
  for (const image of result.images) {
    await writeFile(
      info.outputPath(`${image.mode}.png`),
      Buffer.from(image.png.split(',')[1], 'base64')
    )
  }

  expect(result.sourceUnchanged).toBe(true)
  const admission = [
    ...new Set<string>(result.records.map((r: { mode: string }) => r.mode))
  ].map((mode) => {
    const rows = result.records.filter((r: { mode: string }) => r.mode === mode)
    const failures = rows.filter(
      (r: {
        actualInk: number
        referenceInk: number
        absoluteError: number
        outsideInk: number
        interiorError: number
      }) =>
        r.actualInk <= 0 ||
        Math.abs(r.actualInk - r.referenceInk) > r.referenceInk * 0.2 ||
        r.absoluteError > r.referenceInk * 0.25 + 0.05 ||
        r.outsideInk > r.referenceInk * 0.02 + 0.05 ||
        r.interiorError > 0.02
    )

    return {
      mode,
      failed: failures.length,
      cases: rows.length,
      minimumInk: Math.min(
        ...rows.map((r: { actualInk: number }) => r.actualInk)
      ),
      failures: failures.map(
        (r: { scenario: string; phase: number }) => `${r.scenario}/${r.phase}`
      )
    }
  })

  await writeFile(
    info.outputPath('admission.json'),
    JSON.stringify(admission, null, 2)
  )
  expect(
    admission.filter((a) => a.failed === 0 && a.mode !== 'msaa'),
    'No spatial candidate meets coverage, sharpness and outside-coverage limits'
  ).not.toHaveLength(0)
})
