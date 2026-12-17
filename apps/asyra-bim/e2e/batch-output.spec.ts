import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test, expect } from '@playwright/test'

for (const demo of ['taipei', 'bridge']) {
  test(
    `${demo} automatic backend batches preserve complete source raster output`,
    { tag: '@full-model' },
    async ({ page }, info) => {
      await page.goto('/')
      await expect(page.locator('#status')).toContainText('Ready')
      await page.click(`#${demo}`)
      await expect(page.locator('#status')).toContainText(
        'public-source reconstruction'
      )
      const path =
        '/@fs/' +
        resolve(
          '../../packages/preset/src/__tests__/fixtures/landmark-instance-probe.ts'
        )
      const result = await page.evaluate(async (path) => {
        const r = window.modelStudio
        const canvas =
          document.querySelector<HTMLCanvasElement>('#viewport canvas')

        if (!canvas) {
          throw new Error('Missing viewport')
        }

        // Use the same first orbit view as the performance probe.
        r.actions.orbit(0.004, 0.001)
        const { probeBatchOutput } = await import(/* @vite-ignore */ path)

        return probeBatchOutput({
          sources: [...r.model.rows.values()].map((row) => row.descriptor),
          view: { ...r.getCamera() },
          width: canvas.width,
          height: canvas.height
        })
      }, path)

      for (const capture of result.captures) {
        await writeFile(
          info.outputPath(`${capture.mode}.png`),
          Buffer.from(capture.png.split(',')[1], 'base64')
        )
      }

      await writeFile(
        info.outputPath('raster.json'),
        JSON.stringify({ ...result, captures: undefined }, null, 2)
      )
      // Raster equivalence has no dependency on hardware timer queries.
      expect(result.records).toHaveLength(2)
      for (const record of result.records) {
        expect(record.frames).toBe(1)
        expect(record.drawsPerFrame).toBeGreaterThan(0)
        expect(record).not.toHaveProperty('gpuP95')
      }

      expect(result.meanDifference).toBeLessThanOrEqual(0.1)
      expect(
        result.foregroundPixels.every((count: number) => count > 1000)
      ).toBe(true)
      expect(result.records[1].drawsPerFrame).toBeLessThan(
        result.records[0].drawsPerFrame
      )
      // Output equivalence here complements, and never replaces, the full App gates.
      expect(result.fullAppPerformanceVerified).toBe(false)
    }
  )
}
