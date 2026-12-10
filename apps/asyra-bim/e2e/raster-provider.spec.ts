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

    return [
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
  }, path)

  await writeFile(
    info.outputPath('raster.json'),
    JSON.stringify(result, null, 2)
  )
  for (const sample of result) {
    expect(
      sample.leakRays.every(
        (ray: { hits: { source: number }[] }) => ray.hits[0]?.source === 0
      ),
      'Dense exposed-face oracle must agree with the actual source triangles'
    ).toBe(true)
  }

  for (const sample of result.slice(1)) {
    expect(sample.pixel).toEqual([0, 0, 255, 255])
  }

  expect(
    result.every((sample: { leaked: number }) => sample.leaked === 0),
    'Changing target or depth format cannot hide interior leakage'
  ).toBe(true)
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

test('compares complete-scene occlusion under depth modes without changing source geometry', async ({
  page
}, info) => {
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
  const candidate = process.env.MODEL_DEPTH_CANDIDATE === '1'
  const result = await page.evaluate(
    async ({ path, candidate }) => {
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
        if (candidate || [1, 14, 15].includes(i)) {
          cameraStates.push(r.getCamera())
        }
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
        mode: string
        reverse: boolean
        inspected: number
        frontPixels: number
        leaked: number
        leakRays: { pixel: number[] }[]
        inspectedPixels: { pixel: number[]; rgba: number[] }[]
      }[] = []

      for (const camera of cameraStates) {
        for (const mode of candidate
          ? ['bounded', 'reverse-centroid', 'reverse-bounds-audit']
          : [
              'reverse-centroid',
              'log-centroid',
              'fragment-depth',
              'centroid-depth',
              'reverse',
              'logarithmic'
            ]) {
          records.push(
            probeRaster({
              meshes,
              camera,
              width: canvas.width,
              height: canvas.height,
              pixel: [0, 0],
              mode,
              inspectPixels:
                mode === 'reverse-bounds-audit'
                  ? records[records.length - 1].leakRays.map((ray) => ray.pixel)
                  : [],
              exposedFace: [
                [-58.5, 0, -47.5],
                [58.5, 0, -47.5],
                [58.5, 0, 47.5],
                [-58.5, 0, 47.5]
              ]
            })
          )
        }
      }

      return records
    },
    { path, candidate }
  )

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

  if (candidate) {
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

  const admitted = candidate
    ? result.filter((sample: { mode: string }) => sample.mode === 'bounded')
    : result

  expect(
    admitted.every((sample: { leaked: number }) => sample.leaked === 0),
    JSON.stringify(
      admitted.map((sample: { mode: string; leaked: number }) => ({
        mode: sample.mode,
        leaked: sample.leaked
      }))
    )
  ).toBe(true)
})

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
