// @vitest-environment node
import core from '@asyra/core'
import { afterEach } from 'vitest'
import { expect, it, vi } from 'vitest'
import { createAssetReviewController } from '../vegetation-controller'
import { planter } from '../../assets/plants'

it('retains the actual asset and bounds through all inspection views and appearance changes', () => {
  const build = vi.fn(planter),
    submit = vi.fn(),
    submitCamera = vi.fn()
  const control = createAssetReviewController(
    { submit, submitCamera },
    'plant',
    { width: 1000, height: 700 },
    build
  )
  const source = submit.mock.calls[0][0].meshes
  const original = control.getSnapshot()
  const changed = vi.fn()
  const release = control.subscribe(changed)

  control.setView('Three-quarter')
  control.setNeutral(false)
  control.resize(700, 2, 1000)
  expect(submitCamera).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()
  expect(control.getSnapshot()).toBe(original)
  release()

  for (const view of [
    'Front',
    'Right',
    'Back',
    'Top',
    'Three-quarter',
    'Cap detail'
  ] as const) {
    control.setView(view)
  }

  control.resize(600, 2, 800)
  expect(build).toHaveBeenCalledOnce()
  expect(submit).toHaveBeenCalledOnce()
  expect(submitCamera).toHaveBeenCalledTimes(7)
  control.setNeutral(true)
  const grey = submit.mock.calls[1][0].meshes

  control.setNeutral(false)
  control.setNeutral(true)
  expect(submit.mock.calls[2][0].meshes).toBe(source)
  expect(submit.mock.calls[3][0].meshes).toBe(grey)
  expect(submitCamera).toHaveBeenCalledTimes(7)

  expect(
    grey.map((m: { descriptor: { shape: unknown } }) => m.descriptor.shape)
  ).toEqual(
    source.map((m: { descriptor: { shape: unknown } }) => m.descriptor.shape)
  )
  expect(build).toHaveBeenCalledOnce()
  control.dispose()
  expect(() => control.setView('Front')).toThrow('disposed')
})

it('fits depth planes to the asset so submillimetre shells do not z-fight at the narrow review lens', () => {
  const submit = vi.fn(),
    submitCamera = vi.fn()
  const control = createAssetReviewController(
    { submit, submitCamera },
    'leaf',
    {
      width: 1000,
      height: 700
    }
  )

  for (const view of [
    'Front',
    'Right',
    'Back',
    'Top',
    'Three-quarter'
  ] as const) {
    control.setView(view)
  }

  for (const [camera] of submitCamera.mock.calls) {
    const distance = Math.hypot(
      ...camera.position.map((n: number, i: number) => n - camera.target[i])
    )
    const depthResolution =
      (distance * distance * (camera.far - camera.near)) /
      (camera.far * camera.near * 2 ** 24)

    expect(depthResolution).toBeLessThan(0.00001)
  }

  control.dispose()
})

it('reviews the actual catalog door rather than silently constructing a different asset', async () => {
  const { catalogAsset } = await import('../../assets/catalog')
  const controller = createAssetReviewController(
    { submit: vi.fn(), submitCamera: vi.fn() },
    'entry-door-set',
    { width: 1000, height: 700 }
  )

  expect(controller.getSnapshot().triangles).toBe(
    catalogAsset('entry-door-set').reduce(
      (sum, p) => sum + p.mesh.indices.length / 3,
      0
    )
  )
  controller.dispose()
})

it('uses the production porcelain surface in asset review and retains it across camera changes', () => {
  const submit = vi.fn(),
    submitCamera = vi.fn()
  const control = createAssetReviewController(
    { submit, submitCamera },
    'porcelain-floor-jar',
    { width: 1200, height: 1000 }
  )
  const meshes = submit.mock.calls[0][0].meshes

  expect(
    meshes.some(
      (m: { descriptor: { surface?: unknown } }) => m.descriptor.surface
    )
  ).toBe(true)
  control.setView('Top')
  expect(submit).toHaveBeenCalledOnce()
  control.dispose()
})

it('keeps production iced Americano geometry and optical materials across microscope cameras', () => {
  const submit = vi.fn(),
    submitCamera = vi.fn()
  const control = createAssetReviewController(
    { submit, submitCamera },
    'iced-americano',
    { width: 1000, height: 900 }
  )
  const source = submit.mock.calls[0][0].meshes

  expect(
    source.filter(
      (m: { descriptor: { optics?: { captureLayer?: number } } }) =>
        m.descriptor.optics?.captureLayer === 0
    ).length
  ).toBe(7)
  expect(
    source.some(
      (m: { descriptor: { optics?: { ior: number } } }) =>
        m.descriptor.optics?.ior === 1.33
    )
  ).toBe(true)
  for (const view of ['Front', 'Right', 'Top', 'Cap detail'] as const) {
    control.setView(view)
  }

  expect(submit).toHaveBeenCalledOnce()
  expect(submitCamera).toHaveBeenCalledTimes(4)
  control.dispose()
})

it('reviews the table underside without rebuilding completed materials', async () => {
  const { createAssetReviewController } =
    await import('../vegetation-controller')
  const layer = { submit: vi.fn(), submitCamera: vi.fn() }
  const controller = createAssetReviewController(layer, 'round-coffee-table', {
    width: 1200,
    height: 1000
  })
  const initial = layer.submit.mock.calls.length

  controller.setView('Bottom')
  expect(controller.getSnapshot().view).toBe('Bottom')
  expect(layer.submit.mock.calls.length).toBe(initial)
  controller.dispose()
})

it('frames the armchair oblique view from its photographed foot directions on entry and reselection', () => {
  const submit = vi.fn(),
    submitCamera = vi.fn()
  const control = createAssetReviewController(
    { submit, submitCamera },
    'lounge-armchair',
    { width: 1000, height: 700 }
  )

  control.setView('Front')
  control.setView('Three-quarter')
  for (const camera of [
    submit.mock.calls[0][0].camera,
    submitCamera.mock.calls[1][0]
  ]) {
    const [x, y, z] = camera.position.map(
      (n: number, i: number) => n - camera.target[i]
    )
    const yaw = Math.atan2(x, z)
    const pitch = Math.atan2(y, Math.hypot(x, z))
    // Three ground contacts in the source crop: (101,442), (313,508), (602,457).
    // Compare projected front-edge/side-edge spans, allowing for image perspective.
    const front = 0.6 * Math.cos(yaw)
    const side = 0.468 * Math.sin(yaw) - 0.038 * Math.cos(yaw)

    expect(Math.abs(front / side - 212 / 289)).toBeLessThan(0.06)
    expect(Math.abs(Math.tan(yaw) * Math.sin(pitch) - 66 / 212)).toBeLessThan(
      0.07
    )
  }

  control.dispose()
})

it('shows the far feet and the far arm above the near ones in the photographed front and side views', () => {
  const submitCamera = vi.fn()
  const control = createAssetReviewController(
    { submit: vi.fn(), submitCamera },
    'lounge-armchair',
    { width: 1000, height: 700 }
  )

  for (const view of ['Front', 'Right'] as const) {
    control.setView(view)
    const camera = submitCamera.mock.calls.at(-1)?.[0]

    expect(camera).toBeDefined()
    const [x, y, z] = camera.position.map(
      (n: number, i: number) => n - camera.target[i]
    )

    // Ground contacts split by 58/432 of the front photo height. The two
    // leading arm crests split by 28/426 in the side photo.
    expect((Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI).toBeGreaterThan(3)
    expect((Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI).toBeLessThan(10)
    expect(camera.fov).toBeGreaterThan(2)
  }

  control.dispose()
})

afterEach(async () => {
  await core.resetRuntime()
})
