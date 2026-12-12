import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

test.describe.configure({ timeout: 0 })

test('native batch command lifetime follows mesh identity and instance count', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const result = await page.evaluate(
    async (path) => {
      const { probeBatchHostLifetime } = await import(/* @vite-ignore */ path)

      return probeBatchHostLifetime()
    },
    '/@fs/' +
      resolve(
        '../../packages/preset/src/__tests__/fixtures/renderer-handoff-probe.ts'
      )
  )

  expect(result.position).toBe(result.initial)
  expect(result.count).toBe(result.initial + 1)
  expect(result.replacement).toBe(result.count + 1)
  expect(result.static).toBe(false)
})

test('native batch uploads only the changed matrix and none during camera motion', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/renderer-handoff-probe.ts'
    )
  const result = await page.evaluate(async (path) => {
    const { probeCompleteHandoff } = await import(/* @vite-ignore */ path)

    return probeCompleteHandoff({
      sources: Array.from({ length: 128 }, (_, index) => ({
        kind: 'mesh',
        shape: { kind: 'box', size: [1, 1, 1] },
        position: [index * 2, 0, 0],
        rotation: [0, 0, 0, 1],
        color: 0x247686,
        opacity: 1,
        wireframe: false,
        selectable: true
      })),
      camera: {
        kind: 'camera',
        position: [128, 20, 300],
        target: [128, 0, 0],
        up: [0, 1, 0],
        fov: 60,
        near: 0.1,
        far: 1000
      },
      width: 256,
      height: 256
    })
  }, path)

  await writeFile(
    info.outputPath('matrix-transfer.json'),
    JSON.stringify({ ...result, image: undefined }, null, 2)
  )
  expect(result.members).toBe(128)
  expect(result.changedPixels).toBeGreaterThan(0)
  expect(result.editBundles).toBe(0)
  expect(result.replayBundles).toBe(0)
  expect(result.batches).toBe(1)
  expect(result.cameraMatrixUploadBytes).toBe(0)
  expect(result.editMatrixTransfers).toHaveLength(1)
  expect(result.editMatrixTransfers[0].bytes).toBe(64)
  expect(result.replayMatrixTransfers).toEqual(result.editMatrixTransfers)
  expect(result.pickedSource).toBe(true)
  expect(result.restored).toBe(true)
})

for (const backend of ['webgl', 'webgpu'] as const) {
  for (const batchMeshes of [false, true]) {
    test(`${backend} ${batchMeshes ? 'batched' : 'individual'} driver handoff preserves provider background, physical materials and reflection`, async ({
      page
    }, info) => {
      await page.goto('/')
      await expect(page.locator('#status')).toContainText('Ready')
      const path =
        '/@fs/' +
        resolve(
          '../../packages/preset/src/__tests__/fixtures/renderer-handoff-probe.ts'
        )
      const result = await page.evaluate(
        async ({ path, backend, batchMeshes }) => {
          const { probeRendererHandoff } = await import(/* @vite-ignore */ path)

          return probeRendererHandoff(backend, batchMeshes)
        },
        { path, backend, batchMeshes }
      )

      await writeFile(
        info.outputPath('handoff.json'),
        JSON.stringify(
          { ...result, image: undefined, reflectedImage: undefined },
          null,
          2
        )
      )
      await writeFile(
        info.outputPath('material.png'),
        Buffer.from(result.image.split(',')[1], 'base64')
      )
      if (result.reflectedImage) {
        await writeFile(
          info.outputPath('reflection.png'),
          Buffer.from(result.reflectedImage.split(',')[1], 'base64')
        )
      }

      for (const sample of result.backgrounds) {
        expect.soft(sample.actual).toEqual(sample.expected)
        expect.soft(sample.repeated).toEqual(sample.expected)
        expect.soft(sample.stable).toBe(true)
      }

      expect.soft(result.reflectedPixels).toBeGreaterThan(1000)
      expect.soft(result.restored).toBe(true)
      expect.soft(result.physicalMaterials).toBe(true)
      expect.soft(result.pickedSource).toBe(true)
      expect.soft(result.painted).toBeGreaterThan(1000)
      expect.soft(result.background).toEqual([255, 255, 255])
      expect.soft(result.reflectionFailure).toBeNull()
    })
  }
}

for (const view of ['taipei', 'bridge', 'underside'] as const) {
  test(`${view} complete source preserves provider depth, identity and changed-field replay`, async ({
    page
  }, info) => {
    test.setTimeout(0)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click(`#${view === 'bridge' ? 'bridge' : 'taipei'}`)
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
    const path =
      '/@fs/' +
      resolve(
        '../../packages/preset/src/__tests__/fixtures/renderer-handoff-probe.ts'
      )
    const result = await page.evaluate(
      async ({ path, view }) => {
        const runtime = window.modelStudio
        const canvas =
          document.querySelector<HTMLCanvasElement>('#viewport canvas')

        if (!canvas) {
          throw new Error('Missing complete App backing resolution')
        }

        if (view === 'underside') {
          const id = [...runtime.model.rows.values()].find(
            (row) => row.member.name === 'Podium - horizontal course 0'
          )?.id

          if (!id) {
            throw new Error('Missing exposed source slab')
          }

          runtime.actions.view('bottom')
          runtime.actions.fit(id)
          runtime.actions.zoom(0.5)
        }

        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve())
        )
        const sources = [...runtime.model.rows.values()].map(
          (row) => row.descriptor
        )
        const before = JSON.stringify(sources)
        const { probeCompleteHandoff } = await import(/* @vite-ignore */ path)
        const input = {
          sources,
          camera: runtime.getCamera(),
          width: canvas.width,
          height: canvas.height,
          exposedFace:
            view === 'underside'
              ? [
                  [-58.5, 0, -47.5],
                  [58.5, 0, -47.5],
                  [58.5, 0, 47.5],
                  [-58.5, 0, 47.5]
                ]
              : undefined
        }
        const baseline = await probeCompleteHandoff({
          ...input,
          retainDraws: false
        })
        const result = await probeCompleteHandoff({
          ...input,
          retainDraws: true
        })

        const decode = async (url: string) => {
          const image = new Image()

          image.src = url
          await image.decode()
          const capture = document.createElement('canvas')

          capture.width = image.width
          capture.height = image.height
          const context = capture.getContext('2d')

          if (!context) {
            throw new Error('Missing comparison context')
          }

          context.drawImage(image, 0, 0)

          return context.getImageData(0, 0, image.width, image.height).data
        }

        const a = await decode(baseline.image),
          b = await decode(result.image)
        let changed = 0,
          maximum = 0
        const examples: number[][] = []

        for (let i = 0; i < a.length; i += 4) {
          const error = Math.max(
            ...[0, 1, 2, 3].map((channel) =>
              Math.abs(a[i + channel] - b[i + channel])
            )
          )

          if (error) {
            changed++
            maximum = Math.max(maximum, error)
            if (examples.length < 20) {
              examples.push([
                (i / 4) % input.width,
                Math.floor(i / 4 / input.width),
                ...a.slice(i, i + 4),
                ...b.slice(i, i + 4)
              ])
            }
          }
        }

        return {
          ...result,
          referenceImage: baseline.image,
          difference: { changed, maximum, examples },
          sameImage: result.image === baseline.image,
          baseline: {
            gpuMs: baseline.gpuMs,
            gpuP95Ms: baseline.gpuP95Ms,
            cpuMs: baseline.cpuMs,
            frameWork: baseline.frameWork
          },
          sourceUnchanged: before === JSON.stringify(sources)
        }
      },
      { path, view }
    )

    await writeFile(
      info.outputPath('complete-handoff.json'),
      JSON.stringify(
        { ...result, image: undefined, referenceImage: undefined },
        null,
        2
      )
    )
    await writeFile(
      info.outputPath('reference.png'),
      Buffer.from(result.referenceImage.split(',')[1], 'base64')
    )
    await writeFile(
      info.outputPath('complete.png'),
      Buffer.from(result.image.split(',')[1], 'base64')
    )
    expect(result.members).toBe(view === 'bridge' ? 6921 : 9125)
    expect(result.markers).toBe(32)
    expect(result.sameImage).toBe(true)
    const baselineDraws = Math.max(
      ...result.baseline.frameWork.map((work: { draws: number }) => work.draws)
    )

    for (const work of result.frameWork) {
      expect(work.draws).toBeLessThan(baselineDraws / 2)
      expect(work.conversions).toBe(0)
      expect(work.pipelines).toBe(0)
    }

    expect(result.editBundles).toBeLessThan(baselineDraws / 2)
    expect(result.replayBundles).toBeLessThan(baselineDraws / 2)
    expect(result.sourceUnchanged).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.cameraUploadChanges).toBe(0)
    expect(result.cameraMatrixUploadBytes).toBe(0)
    expect(result.editWrites).toBe(1)
    expect(result.replayWrites).toBe(1)
    expect(result.editMatrixTransfers).toHaveLength(1)
    expect(result.editMatrixTransfers[0].bytes).toBe(64)
    expect(result.replayMatrixTransfers).toEqual(result.editMatrixTransfers)
    expect(result.pickedSource).toBe(true)
    expect(result.restored).toBe(true)
    expect(result.gpuSamples).toHaveLength(16)
    expect(
      result.gpuSamples.every(
        (sample: number) => Number.isFinite(sample) && sample > 0
      )
    ).toBe(true)
    expect.soft(result.gpuP95Ms).toBeLessThanOrEqual(1000 / 60)
    if (view === 'underside') {
      expect(result.surfaces).toHaveLength(16)
      for (const frame of result.surfaces) {
        expect.soft(frame.inspected).toBeGreaterThan(100000)
        expect.soft(frame.speckles).toBe(0)
        expect.soft(Math.abs(frame.mode - 0xe6)).toBeGreaterThan(4)
      }
    }
  })
}
