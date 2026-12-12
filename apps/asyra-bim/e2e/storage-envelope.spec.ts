import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

for (const reverseInputs of [false, true]) {
  test(`native boundary envelopes include job construction and preserve dense intersecting visibility - reverse ${reverseInputs}`, async ({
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
    const result = await page.evaluate(
      async ({ path, reverseInputs }) => {
        const { probeStorageRegions } = await import(/* @vite-ignore */ path)

        return probeStorageRegions(64, 'envelopes', 1, reverseInputs)
      },
      { path, reverseInputs }
    )

    await writeFile(
      info.outputPath('envelopes.json'),
      JSON.stringify(result, null, 2)
    )
    expect(result.failure).toBeNull()
    expect(result.gpuSamples).toHaveLength(16)
    expect(
      result.gpuSamples.every(
        (value: number) => Number.isFinite(value) && value > 0
      )
    ).toBe(true)
    expect(result.gpuP95Ms).toBeLessThanOrEqual(1000 / 60)
    expect(result.cases).toHaveLength(47)
    expect(result.intersectionGroups).toBe(
      result.cases.reduce(
        (sum: number, sample: { expectedIntersectionPairs: number }) =>
          sum + Math.ceil(sample.expectedIntersectionPairs / 64),
        0
      )
    )
    expect(result.boundaryGroups).toBe(
      result.cases.reduce(
        (sum: number, sample: { area: number }) =>
          sum + Math.ceil(sample.area / 4),
        0
      )
    )
    expect.soft(result.gpuMs).toBeLessThanOrEqual(1000 / 60)
    for (const sample of result.cases) {
      expect
        .soft(sample.visitedIntersectionPairs, sample.name)
        .toBe(sample.expectedIntersectionPairs)
      expect
        .soft(sample.intersectionGroups, sample.name)
        .toBe(Math.ceil(sample.expectedIntersectionPairs / 64))
      expect.soft(sample.overflow, sample.name).toBe(0)
      expect
        .soft(sample.spanEvaluations, sample.name)
        .toBeLessThanOrEqual(sample.area * sample.retainedSources)
      expect.soft(sample.duplicateOriginalBoundaries, sample.name).toBe(0)
      expect
        .soft(sample.ownershipTests, sample.name)
        .toBeLessThanOrEqual((sample.area * (sample.area - 1)) / 2)
      if (sample.name === 'uniform output across changing nearest surfaces') {
        expect.soft(sample.maximumStack).toBeLessThanOrEqual(2)
      }

      if (sample.name === 'continuous tessellation') {
        expect.soft(sample.area).toBe(20)
      }

      if (sample.name === 'hidden intersecting surfaces') {
        expect.soft(sample.area).toBe(4)
        expect.soft(sample.retainedSources).toBe(1)
      }

      if (sample.name.startsWith('uncovered sliver')) {
        expect.soft(sample.retainedSources).toBe(2)
      }

      if (sample.name.includes('vertex pixel')) {
        const original = result.cases.find(
          (other: { name: string }) =>
            other.name === sample.name.replace('vertex pixel', 'dense pixel')
        )

        if (!original) {
          throw new Error('Missing original affine capture')
        }

        expect.soft(sample.area, sample.name).toBeLessThan(original.area * 0.8)
      }

      expect.soft(sample.maximumError, sample.name).toBeLessThan(0.03)
      expect.soft(sample.packedError, sample.name).toBeLessThan(0.03)
      expect.soft(sample.maximumStack, sample.name).toBeLessThanOrEqual(64)
    }

    const hidden = result.cases.filter((sample: { name: string }) =>
      sample.name.startsWith('hidden depth layers')
    )

    expect(hidden).toHaveLength(2)
    expect(hidden[1].intervalWrites).toBeLessThanOrEqual(
      hidden[0].intervalWrites
    )
    expect(result.remainingResources).toEqual({ buffers: 0, devices: 0 })
  })
}
