import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

for (const reverse of [false, true]) {
  test(`native source boundaries avoid repeated interior matching without changing visibility - reverse ${reverse}`, async ({
    page
  }, info) => {
    test.setTimeout(120000)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const root =
      '/@fs/' + resolve('../../packages/preset/src/__tests__/fixtures')
    const result = await page.evaluate(
      async ({ root, reverse }) => {
        const { probeStorageRegions } = await import(
          /* @vite-ignore */ `${root}/storage-region-probe.ts`
        )
        const { default: sources } = await import(
          /* @vite-ignore */ `${root}/landmark-boundary-cases.json`
        )
        const { preparedBoundaryCases } = await import(
          /* @vite-ignore */ `${root}/footprint-cases.ts`
        )
        const cases = [...sources, ...preparedBoundaryCases()]
        const baseline = await probeStorageRegions(
          64,
          'envelopes',
          1,
          reverse,
          cases,
          false
        )
        const candidate = await probeStorageRegions(
          64,
          'envelopes',
          1,
          reverse,
          cases,
          true
        )

        return { baseline, candidate }
      },
      { root, reverse }
    )

    await writeFile(
      info.outputPath('source-boundaries.json'),
      JSON.stringify(result, null, 2)
    )
    for (const output of [result.baseline, result.candidate]) {
      expect(output.failure).toBeNull()
      expect(output.gpuSamples).toHaveLength(16)
      expect(
        output.gpuSamples.every(
          (value: number) => Number.isFinite(value) && value > 0
        )
      ).toBe(true)
      expect(output.gpuP95Ms).toBeLessThanOrEqual(1000 / 60)
      expect(output.cases).toHaveLength(13)
      expect(output.remainingResources).toEqual({ buffers: 0, devices: 0 })
      expect
        .soft(output.intersectionGroups)
        .toBe(
          output.cases.reduce(
            (sum: number, sample: { expectedIntersectionPairs: number }) =>
              sum + Math.ceil(sample.expectedIntersectionPairs / 64),
            0
          )
        )
      for (const sample of output.cases) {
        expect
          .soft(sample.intersectionPairs, sample.name)
          .toBe(sample.expectedIntersectionPairs)
        expect
          .soft(sample.visitedIntersectionPairs, sample.name)
          .toBe(sample.expectedIntersectionPairs)
        expect
          .soft(sample.intersectionGroups, sample.name)
          .toBe(Math.ceil(sample.expectedIntersectionPairs / 64))
        expect.soft(sample.maximumError, sample.name).toBeLessThan(0.03)
        expect.soft(sample.packedError, sample.name).toBeLessThan(0.03)
        expect.soft(sample.overflow, sample.name).toBe(0)
      }
    }

    const comparisons = (output: typeof result.candidate) =>
      output.cases.reduce(
        (sum: number, sample: { boundaryComparisons: number }) =>
          sum + sample.boundaryComparisons,
        0
      )

    expect(comparisons(result.candidate)).toBeLessThan(
      comparisons(result.baseline)
    )
    expect(result.candidate.gpuMs).toBeLessThanOrEqual(1000 / 60)
    for (const sample of result.candidate.cases) {
      expect.soft(sample.interiorComparisons, sample.name).toBe(0)
    }

    for (const name of [
      'separated foreground',
      'crossing foreground',
      'prepared annular hole'
    ]) {
      const sample = result.candidate.cases.find(
        (row: { name: string }) => row.name === name
      )

      expect(sample?.preparedInteriorEdges, name).toBeGreaterThan(0)
      expect(sample?.interiorComparisons, name).toBe(0)
    }

    expect(
      result.candidate.cases.some(
        (sample: {
          preparedInteriorEdges: number
          interiorComparisons: number
        }) =>
          sample.preparedInteriorEdges > 0 && sample.interiorComparisons === 0
      )
    ).toBe(true)
  })
}
