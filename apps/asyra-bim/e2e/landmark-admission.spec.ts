import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test, expect } from '@playwright/test'

for (const demo of ['taipei', 'bridge']) {
  test(`${demo} complete source passes full-resolution analytic quality and frame-cost admission`, async ({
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
    const result = await page.evaluate(async (path) => {
      const r = window.modelStudio
      const canvas =
        document.querySelector<HTMLCanvasElement>('#viewport canvas')

      if (!canvas) {
        throw new Error('Missing full-resolution viewport')
      }

      const sources = [...r.model.rows.values()].map((row) => row.descriptor)
      const shapes = [...r.model.rows.values()].map((row) => row.shape)
      const revision = r.getRevision()
      const views = [{ ...r.getCamera() }]

      r.actions.orbit(0.16, 0.08)
      views.push({ ...r.getCamera() })
      const { probeGeneralCoverage } = await import(/* @vite-ignore */ path)
      const evidence = await probeGeneralCoverage({
        sources,
        views,
        width: canvas.width,
        height: canvas.height,
        hierarchy: true,
        boundary: true,
        masked: true
      })

      return {
        ...evidence,
        sourceUnchanged:
          r.getRevision() === revision &&
          [...r.model.rows.values()].every((row, i) => row.shape === shapes[i]),
        fullMemberCount: r.model.rows.size
      }
    }, path)

    for (const image of result.images) {
      await writeFile(
        info.outputPath(`${demo}-${image.frame}-${image.kind}.png`),
        Buffer.from(image.png.split(',')[1], 'base64')
      )
    }

    await writeFile(
      info.outputPath('landmark.json'),
      JSON.stringify({ demo, ...result, images: undefined }, null, 2)
    )
    await page.screenshot({ path: info.outputPath('full-ui.png') })
    expect.soft(result.failure).toBeNull()
    expect.soft(result.sourceUnchanged).toBe(true)
    expect.soft(result.members).toBe(result.fullMemberCount)
    expect.soft(result.frames).toHaveLength(2)
    expect
      .soft(result.remainingResources)
      .toEqual({ geometries: 0, textures: 0 })
    for (const frame of result.frames) {
      expect.soft(frame.sourceTriangles).toBe(result.triangles)
      expect
        .soft(
          frame.overflowPixels,
          'Overflow is missing visible-region work, not an admissible fallback'
        )
        .toBe(0)
      expect
        .soft(
          frame.referenceComplete,
          'Full image reference required; partial checks cannot pass'
        )
        .toBe(true)
      expect.soft(frame.inspectedPixels).toBe(result.width * result.height)
      expect
        .soft(frame.absoluteError / frame.referenceContrast)
        .toBeLessThanOrEqual(0.02)
      expect.soft(frame.maximumError).toBeLessThanOrEqual(0.02)
      expect
        .soft(
          frame.projectionMs,
          'Camera-dependent preparation alone must fit the frame budget'
        )
        .toBeLessThanOrEqual(1000 / 60)
      expect
        .soft(
          frame.gpuMs,
          'Full-resolution GPU work alone must fit the frame budget'
        )
        .not.toBeNull()
      expect.soft(frame.gpuMs).toBeLessThanOrEqual(1000 / 60)
    }
  })
}

for (const demo of ['taipei', 'bridge']) {
  test(`${demo} existing instance contract preserves the full scene and reduces provider work`, async ({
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
        '../../packages/preset/src/__tests__/fixtures/landmark-instance-probe.ts'
      )
    const result = await page.evaluate(async (path) => {
      const r = window.modelStudio
      const sources = [...r.model.rows.values()].map((row) => row.descriptor)
      const canvas =
        document.querySelector<HTMLCanvasElement>('#viewport canvas')

      if (!canvas) {
        throw new Error('Missing viewport')
      }

      const views = []

      for (let i = 0; i < 120; i++) {
        r.actions.orbit(0.004, 0.001)
        views.push({ ...r.getCamera() })
      }

      const { probeInstances } = await import(/* @vite-ignore */ path)

      return probeInstances({
        sources,
        views,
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
      info.outputPath('instances.json'),
      JSON.stringify({ demo, ...result, captures: undefined }, null, 2)
    )
    expect(result.instanceCount).toBe(result.members)
    expect(
      result.foregroundPixels.every((count: number) => count > 1000),
      'Both comparison images must contain the actual scene'
    ).toBe(true)
    expect(result.records[1].drawsPerFrame).toBeLessThan(
      result.records[0].drawsPerFrame
    )
    expect(result.records[1].uploads).toBe(0)
    expect
      .soft(result.meanDifference, 'Batching must preserve visible output')
      .toBeLessThanOrEqual(0.1)
    // Timestamp precision allows at most 0.2 ms across the entire run,
    // not one missed 16.67-ms frame slot.
    expect
      .soft(result.records[1].frameSlotSpan)
      .toBeLessThanOrEqual(result.records[1].frameSlotBudget + 0.2)
    expect.soft(result.records[1].cpuP95).toBeLessThanOrEqual(1000 / 60)
    expect.soft(result.records[1].gpuP95).not.toBeNull()
    expect.soft(result.records[1].gpuP95).toBeLessThanOrEqual(1000 / 60)
  })
}
