import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

test('native source footprint union preserves all captured curved and annular coverage within replay budget', async ({
  page
}, info) => {
  test.setTimeout(120000)
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/storage-region-probe.ts'
    )
  const result = await page.evaluate(async (path) => {
    const { probeStorageRegions } = await import(/* @vite-ignore */ path)

    return probeStorageRegions(64, 'footprints')
  }, path)

  await writeFile(
    info.outputPath('footprints.json'),
    JSON.stringify(result, null, 2)
  )
  expect(result.failure).toBeNull()
  expect(result.cases).toHaveLength(81)
  expect.soft(result.gpuMs).toBeLessThanOrEqual(1000 / 60)
  for (const sample of result.cases) {
    expect.soft(sample.overflow, sample.name).toBe(0)
    expect.soft(sample.maximumError, sample.name).toBeLessThan(0.03)
    expect.soft(sample.packedError, sample.name).toBeLessThan(0.03)
    expect
      .soft(Math.abs(sample.area - sample.expectedArea), sample.name)
      .toBeLessThan(0.0001)
    if (sample.expectedArea > 0) {
      expect
        .soft(
          Math.abs(sample.area - sample.expectedArea) / sample.expectedArea,
          sample.name
        )
        .toBeLessThan(0.2)
    }

    expect.soft(sample.maximumStack, sample.name).toBeLessThanOrEqual(64)
  }

  expect(result.remainingResources).toEqual({ buffers: 0, devices: 0 })
})
