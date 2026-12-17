import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'

/** Reduced source data from the full-scene bisection; no rendering workaround. */
test('compares depth sampling of an occluded thin solid at the native raster boundary', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve('../../packages/preset/src/__tests__/fixtures/raster-probe.ts')
  const result = await page.evaluate(async (path) => {
    const r = window.modelStudio
    const base = {
      name: 'Slab',
      role: 'slab',
      position: [0, 0, 0] as const,
      rotation: [0, 0, 0, 1] as const,
      scale: [1, 1, 1] as const,
      geometry: {
        kind: 'prism' as const,
        width: 117,
        depth: 95,
        height: 0.45,
        topWidth: 117,
        topDepth: 95
      },
      fill: { kind: 'solid' as const, color: '#93aaa7', opacity: 1 }
    }
    const hidden = {
      ...base,
      name: 'Occluded frame',
      position: [
        -24.095833333333335, 329.00000000000006, 19.676583333333333
      ] as const,
      rotation: [-0.7071067811865475, 0, 0, 0.7071067811865475] as const,
      geometry: {
        kind: 'prism' as const,
        width: 0.075,
        depth: 0.16,
        height: 39.353166666667,
        topWidth: 0.075,
        topDepth: 0.16
      }
    }
    const ids = r.actions.add([base, hidden])

    r.actions.view('bottom')
    r.actions.fit(ids[0])
    r.actions.zoom(0.5)
    for (let i = 0; i < 16; i++) {
      r.actions.orbit(0.03, 0.025)
    }

    const canvas = document.querySelector<HTMLCanvasElement>('#viewport canvas')

    if (!canvas) {
      throw new Error('Missing canvas')
    }

    const { probeRaster } = await import(/* @vite-ignore */ path)
    const data = {
      meshes: ids.map((id) => r.model.rows.get(id)?.descriptor),
      camera: {
        kind: 'camera',
        position: [
          -15.271738140698297, -78.22149494071577, -29.334268217985656
        ],
        target: [0, 0, 0],
        up: [0.4253267864340708, -0.3894183423086507, 0.8169764252505999],
        fov: 40,
        near: 0.8492542345189223,
        far: 10000
      },
      width: canvas.width,
      height: canvas.height,
      pixel: [781, 0],
      exposedFace: [
        [-58.5, 0, -47.5],
        [58.5, 0, -47.5],
        [58.5, 0, 47.5],
        [-58.5, 0, 47.5]
      ]
    }

    const controls = [
      'fragment-depth',
      'centroid-depth',
      'ordinary',
      'reverse',
      'logarithmic',
      'single',
      'target',
      'float-target',
      'single-target'
    ].map((mode) => probeRaster({ ...data, mode }))
    const corrected = [
      'bounded',
      'reverse-bounded',
      'bounded-single',
      'bounded-target',
      'bounded-float-target',
      'bounded-single-target'
    ].map((mode) => probeRaster({ ...data, mode }))

    return { controls, corrected }
  }, path)

  await writeFile(
    info.outputPath('raster.json'),
    JSON.stringify(result, null, 2)
  )
  expect(result.controls).toHaveLength(9)
  expect(result.corrected).toHaveLength(6)
  for (const sample of [...result.controls, ...result.corrected]) {
    expect(sample.inspected).toBeGreaterThan(1000)
    expect(sample.leakRays).toHaveLength(Math.min(sample.leaked, 8))
    expect(
      sample.leakRays.every(
        (ray: { hits: { source: number }[] }) => ray.hits[0]?.source === 0
      ),
      'Dense exposed-face oracle must agree with the actual source triangles'
    ).toBe(true)
  }

  // The raw provider controls reproduce independent driver defects. Require
  // the Preset to protect the same surface for every target and sample count.
  for (const sample of result.corrected) {
    expect(sample.reverse).toBe(sample.mode === 'reverse-bounded')
    expect(sample.samples, sample.mode).toBe(
      sample.mode.includes('single') ? 0 : 4
    )
    expect(sample.depthFormat === 'default').toBe(
      !sample.mode.endsWith('target')
    )
    expect(sample.pixel, sample.mode).toEqual([0, 0, 255, 255])
    expect(sample.leaked, sample.mode).toBe(0)
    expect(sample.frontPixels, sample.mode).toBe(sample.inspected)
  }
})

test('measures subpixel coverage and work of the existing supersampling reference', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve('../../packages/preset/src/__tests__/fixtures/raster-probe.ts')
  const result = await page.evaluate(async (path) => {
    const { compareThinSampling } = await import(/* @vite-ignore */ path)

    return compareThinSampling()
  }, path)

  await writeFile(
    info.outputPath('sampling-cost.json'),
    JSON.stringify(result, null, 2)
  )
  expect(result.modes).toHaveLength(2)
  expect(result.modes[0].draws.every((count: number) => count === 1)).toBe(true)
  expect(result.modes[1].draws.every((count: number) => count === 64)).toBe(
    true
  )
})

test(
  'compares complete-scene occlusion under depth modes without changing source geometry',
  { tag: '@full-model' },
  async ({ page }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click('#taipei')
    await page.waitForFunction(() =>
      [...window.modelStudio.model.rows.values()].some(
        (row) => row.member.name === 'Podium - horizontal course 0'
      )
    )
    const path =
      '/@fs/' +
      resolve('../../packages/preset/src/__tests__/fixtures/raster-probe.ts')
    const result = await page.evaluate(async (path) => {
      const r = window.modelStudio,
        base = [...r.model.rows.values()].find(
          (row) => row.member.name === 'Podium - horizontal course 0'
        )

      if (!base) {
        throw new Error('Missing slab')
      }

      r.actions.view('bottom')
      r.actions.fit(base.id)
      r.actions.zoom(0.5)
      const cameraStates = []

      for (let i = 0; i < 16; i++) {
        r.actions.orbit(0.03, 0.025)
        cameraStates.push(r.getCamera())
      }

      const canvas =
        document.querySelector<HTMLCanvasElement>('#viewport canvas')

      if (!canvas) {
        throw new Error('Missing canvas')
      }

      const { probeRaster } = await import(/* @vite-ignore */ path)
      const meshes = [
        base.descriptor,
        ...[...r.model.rows.values()]
          .filter((row) => row.id !== base.id)
          .map((row) => row.descriptor)
      ]
      const records: {
        view: number
        mode: string
        reverse: boolean
        inspected: number
        frontPixels: number
        leaked: number
        leakRays: { pixel: number[]; hits: { source: number }[] }[]
        inspectedPixels: { pixel: number[]; rgba: number[] }[]
      }[] = []

      for (const [view, camera] of cameraStates.entries()) {
        const modes = ['reverse-centroid', 'reverse-bounds-audit']

        if ([1, 14, 15].includes(view)) {
          modes.push(
            'log-centroid',
            'fragment-depth',
            'centroid-depth',
            'reverse',
            'logarithmic'
          )
        }

        // Execute both protected paths last so they can read back the
        // exact locations exposed by every preceding control in this view.
        modes.push('bounded', 'reverse-bounded')
        const failedPixels: number[][] = []

        for (const mode of modes) {
          const sample = probeRaster({
            meshes,
            camera,
            width: canvas.width,
            height: canvas.height,
            pixel: [0, 0],
            mode,
            // The audit follows its reverse-centroid control immediately.
            inspectPixels:
              mode === 'reverse-bounds-audit' || mode.endsWith('bounded')
                ? failedPixels
                : [],
            exposedFace: [
              [-58.5, 0, -47.5],
              [58.5, 0, -47.5],
              [58.5, 0, 47.5],
              [-58.5, 0, 47.5]
            ]
          })

          records.push({ view, ...sample })
          if (!mode.endsWith('bounded') && mode !== 'reverse-bounds-audit') {
            failedPixels.push(
              ...sample.leakRays.map((ray: { pixel: number[] }) => ray.pixel)
            )
          }
        }
      }

      return records
    }, path)

    await writeFile(
      info.outputPath('full-raster.json'),
      JSON.stringify(result, null, 2)
    )
    for (const sample of result) {
      if (sample.mode.startsWith('reverse')) {
        expect(sample.reverse).toBe(true)
      }

      expect(sample.inspected).toBeGreaterThan(1000)
      if (sample.mode !== 'reverse-bounds-audit') {
        expect(sample.frontPixels / sample.inspected).toBeGreaterThan(0.99)
      }
    }

    expect(result).toHaveLength(16 * 4 + 3 * 5)
    for (let index = 0; index < 16; index++) {
      const view = result.filter((sample) => sample.view === index)
      const raw = view.filter(
        (sample) =>
          !sample.mode.endsWith('bounded') &&
          sample.mode !== 'reverse-bounds-audit'
      )

      for (const sample of raw) {
        expect(sample.leakRays).toHaveLength(Math.min(sample.leaked, 8))
        for (const ray of sample.leakRays) {
          expect(ray.hits[0]?.source).toBe(0)
        }
      }

      const pixels = raw.flatMap((sample) =>
        sample.leakRays.map((ray) => ray.pixel)
      )
      const corrected = view.filter((sample) => sample.mode.endsWith('bounded'))

      expect(corrected.map((s) => s.mode)).toEqual([
        'bounded',
        'reverse-bounded'
      ])
      for (const sample of corrected) {
        expect(sample.leaked, sample.mode).toBe(0)
        expect(sample.frontPixels).toBe(sample.inspected)
        expect(sample.inspectedPixels.map((p) => p.pixel)).toEqual(pixels)
        for (const point of sample.inspectedPixels) {
          expect(point.rgba).toEqual([0, 0, 255, 255])
        }
      }
    }

    {
      const controls = result.filter(
        (sample) => sample.mode === 'reverse-centroid'
      )
      const audits = result.filter(
        (sample) => sample.mode === 'reverse-bounds-audit'
      )

      for (let view = 0; view < controls.length; view++) {
        for (const ray of controls[view].leakRays) {
          const audit = audits[view].inspectedPixels.find(
            (value) =>
              value.pixel[0] === ray.pixel[0] && value.pixel[1] === ray.pixel[1]
          )

          // MSAA resolves flagged yellow samples with the valid blue foreground.
          // Equal red/green proves every leaking red contribution was out of range.
          expect(
            audit,
            'The original failing pixel must be inspected'
          ).toBeDefined()
          if (!audit) {
            throw new Error('Missing original failing pixel')
          }

          expect(audit.rgba[0]).toBeGreaterThan(4)
          expect(audit.rgba[1]).toBe(audit.rgba[0])
          expect(
            Math.abs(audit.rgba[0] + audit.rgba[2] - 255)
          ).toBeLessThanOrEqual(1)
          expect(audit.rgba[3]).toBe(255)
        }
      }
    }
  }
)

test('records native storage and compute limits for the analytic visibility experiment', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const result = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter({
      powerPreference: 'high-performance'
    })

    if (!adapter) {
      return { available: false }
    }

    const timestamps = adapter.features.has('timestamp-query')
    const device = await adapter.requestDevice({
      requiredFeatures: timestamps ? ['timestamp-query'] : []
    })
    const result = {
      available: true,
      timestamps,
      adapter: {
        vendor: adapter.info.vendor,
        architecture: adapter.info.architecture,
        description: adapter.info.description
      },
      limits: {
        maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
        maxBufferSize: adapter.limits.maxBufferSize,
        maxStorageBuffersPerShaderStage:
          adapter.limits.maxStorageBuffersPerShaderStage,
        maxComputeWorkgroupStorageSize:
          adapter.limits.maxComputeWorkgroupStorageSize,
        maxComputeInvocationsPerWorkgroup:
          adapter.limits.maxComputeInvocationsPerWorkgroup
      }
    }

    device.destroy()

    return result
  })

  await writeFile(
    info.outputPath('compute-capability.json'),
    JSON.stringify(result, null, 2)
  )
  expect(result.available).toBe(true)
  expect('timestamps' in result && result.timestamps).toBe(true)
})
