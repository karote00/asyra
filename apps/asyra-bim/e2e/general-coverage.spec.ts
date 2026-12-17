import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test, expect } from '@playwright/test'

test('general triangle coverage preserves nonconvex holes, curved meshes and multiple occluders', async ({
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
    const { probeGeneralCases } = await import(/* @vite-ignore */ path)

    return probeGeneralCases()
  }, path)

  for (const image of result.images) {
    await writeFile(
      info.outputPath(`${image.frame}-${image.kind}.png`),
      Buffer.from(image.png.split(',')[1], 'base64')
    )
  }

  await writeFile(
    info.outputPath('general.json'),
    JSON.stringify({ ...result, images: undefined }, null, 2)
  )
  expect.soft(result.failure).toBeNull()
  expect.soft(result.frames).toHaveLength(8)
  expect(result.remainingResources).toEqual({ geometries: 0, textures: 0 })
  for (const frame of result.frames) {
    expect.soft(frame.referenceComplete).toBe(true)
    expect.soft(frame.inspectedPixels).toBe(result.width * result.height)
    expect.soft(frame.ownershipFailures).toBe(0)
    expect.soft(frame.failureReasons).toEqual({})
    expect.soft(frame.overflowPixels).toBe(0)
    expect
      .soft(frame.absoluteError / frame.referenceContrast)
      .toBeLessThanOrEqual(0.02)
    expect.soft(frame.maximumError).toBeLessThanOrEqual(0.02)
  }
})
