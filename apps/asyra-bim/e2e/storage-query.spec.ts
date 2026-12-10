import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

test('native prefix reports workspace overflow before unsigned wraparound', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/storage-prefix-probe.ts'
    )
  const records = await page.evaluate(async (path) => {
    const { probeStoragePrefix } = await import(/* @vite-ignore */ path)

    return probeStoragePrefix()
  }, path)

  expect(records).toHaveLength(5)
  for (const record of records) {
    expect
      .soft(record.allocated)
      .toBe(Math.min(record.total, record.capacity + 1))
    expect.soft(record.overflow > 0).toBe(record.total > record.capacity)
  }
})

test('native projection carries retained source boundaries through winding and near clipping', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/storage-query-probe.ts'
    )
  const records = await page.evaluate(async (path) => {
    const { probeStorageQuery } = await import(/* @vite-ignore */ path)
    const results = []

    for (const mode of ['front', 'back', 'cut']) {
      const cut = mode === 'cut'
      const query = {
        sources: [
          {
            kind: 'mesh',
            shape: {
              kind: 'triangles',
              positions: cut
                ? [-1, -1, -0.5, 1, -1, -2, 1, 1, -2, -1, 1, -0.5]
                : [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
              indices: [0, 1, 2, 0, 2, 3]
            },
            position: [0, 0, 0],
            rotation: [0, 0, 0, 1],
            color: 0,
            opacity: 1,
            wireframe: false,
            selectable: true
          }
        ],
        views: [
          {
            kind: 'camera',
            position: cut ? [0, 0, 0] : [0, 0, mode === 'front' ? 3 : -3],
            target: cut ? [0, 0, -1] : [0, 0, 0],
            up: [0, 1, 0],
            fov: 60,
            near: cut ? 1 : 0.1,
            far: 10
          }
        ],
        width: 32,
        height: 32,
        measureAdmission: true,
        inspectComplexity: true,
        reference: true
      }
      const result = await probeStorageQuery(query)
      const bounded =
        mode === 'front'
          ? await probeStorageQuery({ ...query, admissionBytes: 4 })
          : null

      results.push({ mode, ...result, bounded })
    }

    return results
  }, path)

  await writeFile(
    info.outputPath('source-boundaries.json'),
    JSON.stringify(records, null, 2)
  )
  for (const record of records) {
    expect(record.failure).toBeNull()
    expect(record.frames[0].completeness.missing).toBe(0)
    expect(record.frames[0].admissionCalls[0]).toBeGreaterThan(0)
    expect(record.frames[0].admissionCalls[1]).toBe(0)
    expect(record.frames[0].rasterDraws).toBe(2)
    if (record.bounded) {
      expect(record.bounded.failure).toContain('Admission workspace overflow')
      expect(record.bounded.frames).toHaveLength(0)
      expect(record.bounded.remainingResources).toEqual({
        buffers: 0,
        textures: 0,
        devices: 0
      })
    }

    const faces = record.frames[0].complexity.flatMap(
      (sample: { faces: { id: number; boundaryMask: number }[] }) =>
        sample.faces
    )

    expect(faces.length).toBeGreaterThan(0)
    for (const face of faces) {
      const expected =
        record.mode === 'cut'
          ? 7
          : (record.mode === 'front' ? [6, 3] : [3, 6])[Math.floor(face.id / 3)]

      expect(face.boundaryMask, `${record.mode} face ${face.id}`).toBe(expected)
    }
  }
})

for (const mode of ['closed', 'open', 'reversed', 'concave'] as const) {
  test(`native convex visibility certificate preserves ${mode} source and cut views`, async ({
    page
  }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const root =
      '/@fs/' + resolve('../../packages/preset/src/__tests__/fixtures')
    const result = await page.evaluate(
      async ({ root, mode }) => {
        const { probeStorageQuery } = await import(
          /* @vite-ignore */ `${root}/storage-query-probe.ts`
        )
        const { convexSourceCase, convexSourceViews } = await import(
          /* @vite-ignore */ `${root}/convex-source-cases.ts`
        )

        return probeStorageQuery({
          sources: [convexSourceCase(mode)],
          views: convexSourceViews(),
          width: 32,
          height: 32,
          reference: true
        })
      },
      { root, mode }
    )

    await writeFile(
      info.outputPath('convex-query.json'),
      JSON.stringify(result, null, 2)
    )
    expect(result.failure).toBeNull()
    expect(result.frames[0].drawInstances).toBe(
      { open: 11, concave: 12, closed: 6, reversed: 6 }[mode]
    )
    for (const frame of result.frames) {
      expect(frame.completeness?.missing).toBe(0)
      expect(frame.completeness?.duplicates).toBe(0)
      expect(frame.completeness?.inspected).toBe(1024)
      expect(frame.overflow).toBe(0)
    }
  })
}

for (const mode of [
  'closed',
  'open',
  'reversed',
  'concave',
  'overlap',
  'uniform'
] as const) {
  test(`native simple coverage preserves ${mode} source visibility and reports unresolved pixels`, async ({
    page
  }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const root =
      '/@fs/' + resolve('../../packages/preset/src/__tests__/fixtures')
    const result = await page.evaluate(
      async ({ root, mode }) => {
        const { probeStorageQuery } = await import(
          /* @vite-ignore */ `${root}/storage-query-probe.ts`
        )
        const { convexSourceCase, convexSourceViews } = await import(
          /* @vite-ignore */ `${root}/convex-source-cases.ts`
        )
        const sources = [
          convexSourceCase(
            mode === 'overlap' || mode === 'uniform' ? 'closed' : mode
          )
        ]

        if (mode === 'overlap' || mode === 'uniform') {
          sources.push({
            ...convexSourceCase(),
            position: [0.5, 0.5, 0.5],
            color: mode === 'uniform' ? 0 : 0xff0000
          })
        }

        return probeStorageQuery({
          sources,
          views: convexSourceViews(),
          width: 32,
          height: 32,
          reference: true,
          resolveSimple: true
        })
      },
      { root, mode }
    )

    await writeFile(
      info.outputPath('simple-coverage.json'),
      JSON.stringify(result, null, 2)
    )
    expect(result.failure).toBeNull()
    for (const frame of result.frames) {
      expect(frame.simple).toBeDefined()
      expect(frame.simple.resolved + frame.simple.unresolved).toBe(1024)
      expect(frame.completeness?.coverageChecked).toBe(frame.simple.resolved)
      expect(frame.completeness?.coverageError).toBeLessThan(0.001)
      expect(frame.simple.invalid).toBe(0)
    }

    if (mode === 'closed' || mode === 'reversed') {
      expect(result.frames[0].simple.convex).toBeGreaterThan(0)
      expect(result.frames[0].simple.unresolved).toBe(0)
    } else if (mode === 'uniform') {
      expect(result.frames[0].simple.uniform).toBeGreaterThan(0)
    } else {
      expect(result.frames[0].simple.unresolved).toBeGreaterThan(0)
    }

    expect(result.frames[1].simple.convex).toBe(0)
    expect(result.frames[2].simple.convex).toBe(0)
  })
}

for (const mode of ['precision', 'grazing']) {
  test(`native storage query preserves ${mode} depth without hidden candidates`, async ({
    page
  }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const path =
      '/@fs/' +
      resolve(
        '../../packages/preset/src/__tests__/fixtures/storage-query-probe.ts'
      )
    const result = await page.evaluate(
      async ({ path, mode }) => {
        const { probeStorageQuery } = await import(/* @vite-ignore */ path)
        const positions =
          mode === 'grazing'
            ? [-90, -90, -101, 90, 90, -102, 90, 90.001, -103]
            : [-1000, -1000, -101, 3000, -1000, -101, -1000, 3000, -101]

        return probeStorageQuery({
          sources: [
            [-1000, -1000, -100, 3000, -1000, -100, -1000, 3000, -100],
            positions
          ].map((positions, i) => ({
            kind: 'mesh',
            shape: { kind: 'triangles', positions, indices: [0, 1, 2] },
            position: [0, 0, 0],
            rotation: [0, 0, 0, 1],
            color: i ? 0xff0000 : 0,
            opacity: 1,
            wireframe: false,
            selectable: true
          })),
          views: [
            {
              kind: 'camera',
              position: [0, 0, 0],
              target: [0, 0, -1],
              up: [0, 1, 0],
              fov: 45,
              near: 0.0001,
              far: 10000
            }
          ],
          width: 16,
          height: 16,
          inspectComplexity: true,
          reference: true
        })
      },
      { path, mode }
    )

    await writeFile(
      info.outputPath('depth.json'),
      JSON.stringify(result, null, 2)
    )
    expect(result.failure).toBeNull()
    expect(result.frames[0].histogram).toEqual({ '1': 256 })
    expect(result.frames[0].completeness.missing).toBe(0)
    expect(result.frames[0].overflow).toBe(0)
    for (const sample of result.frames[0].complexity ?? []) {
      for (const face of sample.faces) {
        expect(face).toHaveProperty('vertexDepth')
        const depths = (face as typeof face & { vertexDepth: number[] })
          .vertexDepth

        expect(depths).toHaveLength(3)
        for (const depth of depths) {
          expect(depth).toBeCloseTo(-1 / 100, 7)
        }
      }
    }
  })
}

for (const demo of ['taipei', 'bridge']) {
  test(`${demo} complete source measures native storage discovery before color resolution`, async ({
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
        '../../packages/preset/src/__tests__/fixtures/storage-query-probe.ts'
      )
    const result = await page.evaluate(async (path) => {
      const runtime = window.modelStudio
      const canvas =
        document.querySelector<HTMLCanvasElement>('#viewport canvas')

      if (!canvas) {
        throw new Error('Missing full-resolution canvas')
      }

      const sources = [...runtime.model.rows.values()].map(
        (row) => row.descriptor
      )
      const before = JSON.stringify(sources)
      const { probeStorageQuery } = await import(/* @vite-ignore */ path)
      const camera = runtime.getCamera()
      const result = await probeStorageQuery({
        sources,
        views: [{ ...camera }, { ...camera }],
        sampleFrames: 16,
        resolveSimple: true,
        inspectComplexity: true,
        width: canvas.width,
        height: canvas.height
      })

      const rows = [...runtime.model.rows.values()]
      const ownerDetails = result.frames[0]?.complexity?.map(
        (sample: { ownerCounts: { source: number; count: number }[] }) =>
          sample.ownerCounts.map((owner) => {
            const shape = rows[owner.source].descriptor.shape

            return {
              ...owner,
              id: rows[owner.source].id,
              name: rows[owner.source].member.name,
              geometry: rows[owner.source].member.geometry.kind,
              triangles:
                shape.kind === 'triangles' ? shape.indices.length / 3 : null
            }
          })
      )

      return {
        ...result,
        ownerDetails,
        sourceUnchanged: before === JSON.stringify(sources)
      }
    }, path)

    await writeFile(
      info.outputPath('complete-query.json'),
      JSON.stringify(result, null, 2)
    )
    expect(result.failure).toBeNull()
    expect(result.sourceUnchanged).toBe(true)
    expect(result.frames).toHaveLength(2)
    for (const frame of result.frames) {
      expect.soft(frame.overflow).toBe(0)
      expect(frame.rasterDraws).toBe(2)
      expect(frame.gpuSamples).toHaveLength(16)
      expect(
        frame.gpuSamples.every(
          (value: number) => Number.isFinite(value) && value > 0
        )
      ).toBe(true)
      expect.soft(frame.gpuP95Ms).toBeLessThanOrEqual(1000 / 60)
      expect.soft(frame.gpuMs).toBeLessThanOrEqual(1000 / 60)
      expect.soft(frame.references).toBe(frame.allocated)
      expect(frame.simple.invalid).toBe(0)
      expect(frame.simple.resolved + frame.simple.unresolved).toBe(
        result.width * result.height
      )
      expect(
        frame.simple.resolvedReferences + frame.simple.unresolvedReferences
      ).toBe(frame.references)
      expect(frame.simple.single + frame.simple.convex).toBeGreaterThan(0)
      if (frame.frame > 0) {
        expect.soft(frame.sourceUploadBytes).toBe(0)
      }
    }

    expect(result.remainingResources).toEqual({
      buffers: 0,
      textures: 0,
      devices: 0
    })
  })
}

test('native storage query retains every visible source face across motion and clipping', async ({
  page
}, info) => {
  test.setTimeout(120000)
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const root = '/@fs/' + resolve('../../packages/preset/src/__tests__/fixtures')
  const result = await page.evaluate(async (root) => {
    const { createGeneralCaseInput } = await import(
      /* @vite-ignore */ `${root}/general-coverage-probe.ts`
    )
    const { probeStorageQuery } = await import(
      /* @vite-ignore */ `${root}/storage-query-probe.ts`
    )

    return probeStorageQuery({ ...createGeneralCaseInput(), reference: true })
  }, root)

  await writeFile(
    info.outputPath('query.json'),
    JSON.stringify(result, null, 2)
  )
  expect(result.failure).toBeNull()
  expect(result.frames).toHaveLength(8)
  for (const frame of result.frames) {
    expect.soft(frame.overflow).toBe(0)
    expect.soft(frame.references).toBe(frame.allocated)
    expect.soft(frame.completeness?.duplicates).toBe(0)
    expect.soft(frame.completeness?.missing).toBe(0)
    expect.soft(frame.completeness?.inspected).toBe(96 * 96)
    if (frame.frame > 0) {
      expect.soft(frame.sourceUploadBytes).toBe(0)
    }
  }

  expect(result.remainingResources).toEqual({
    buffers: 0,
    textures: 0,
    devices: 0
  })
})

test('native storage query rejects hidden parallel tilted surfaces using the covering source', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/storage-query-probe.ts'
    )
  const result = await page.evaluate(async (path) => {
    const { probeStorageQuery } = await import(/* @vite-ignore */ path)

    return probeStorageQuery({
      sources: Array.from({ length: 8 }, (_, id) => ({
        kind: 'mesh',
        shape: {
          kind: 'triangles',
          positions: [
            -3000,
            -3000,
            -250 - id,
            9000,
            -3000,
            -3250 - id,
            -3000,
            9000,
            -250 - id
          ],
          indices: [0, 1, 2]
        },
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        color: id ? 0xff0000 : 0,
        opacity: 1,
        wireframe: false,
        selectable: true
      })),
      views: [
        {
          kind: 'camera',
          position: [0, 0, 0],
          target: [0, 0, -1],
          up: [0, 1, 0],
          fov: 45,
          near: 0.1,
          far: 10000
        }
      ],
      width: 96,
      height: 96,
      reference: true
    })
  }, path)

  await writeFile(
    info.outputPath('tilted-query.json'),
    JSON.stringify(result, null, 2)
  )
  expect(result.failure).toBeNull()
  expect(result.frames[0].histogram).toEqual({ '1': 96 * 96 })
  expect(result.frames[0].completeness.missing).toBe(0)
  expect(result.frames[0].overflow).toBe(0)
})
