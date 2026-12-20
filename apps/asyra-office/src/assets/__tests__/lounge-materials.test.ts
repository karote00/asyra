// @vitest-environment node
import { srgb, type LinearSampler } from '../material-atlas'
import { expect, it } from 'vitest'
import { requiredSpecValue } from '../specification'
import { throwPillow } from '../pillow'
import { catalogAsset, placeParts } from '../catalog'

function inSrgb(sample: LinearSampler) {
  return (...args: Parameters<LinearSampler>) => sample(...args).map(srgb)
}

it('exposes independently replaceable pillow body and seam materials', () => {
  const parts = throwPillow()

  expect(Array.isArray(parts)).toBe(true)
  expect(parts.map((p) => p.id)).toEqual(['body', 'seam'])
  expect(parts[0].surface).toBeDefined()
  expect(parts[1].color).toBe(0xc49d4e)
  expect(parts[1].surface).toBeUndefined()
  const changed = throwPillow({
    regions: { seam: { material: { color: 0xff0000, roughness: 0.2 } } }
  })

  expect(changed[1].color).toBe(0xff0000)
  expect(changed[1].roughness).toBe(0.2)
  expect(changed[0].surface?.albedo).toEqual(parts[0].surface?.albedo)
  expect(throwPillow()[1].color).toBe(0xc49d4e)
})

it('prepares a dedicated coffee-table albedo and preserves it through world placement', () => {
  const top = requiredSpecValue(
    catalogAsset('round-coffee-table').find((p) => p.id === 'top'),
    'tabletop'
  )

  expect(top.surface).toBeDefined()
  expect(top.color).toBe(0xffffff)
  const placed = placeParts([top], [20, 3, 2], 41)

  expect(placed[0].surface).toBe(top.surface)
  expect(placed[0].mesh.uvs).toEqual(top.mesh.uvs)
})

it('keeps every seam sample within its narrow default-space strip and closes the material boundary', async () => {
  const { blenderUpholstery } = await import('../blender-upholstery')

  for (const tier of ['mesh', 'distant'] as const) {
    const parts = blenderUpholstery('throw-pillow')
    const boundary = new Map<string, number[]>()

    for (const part of parts) {
      const mesh =
        tier === 'mesh'
          ? part.mesh
          : requiredSpecValue(part.distant, 'distant').mesh

      for (let i = 0; i < mesh.positions.length; i += 3) {
        const y = Math.abs(mesh.positions[i + 1])

        if (part.id === 'seam') {
          expect(y).toBeLessThanOrEqual(0.000750001)
        } else {
          expect(y).toBeGreaterThanOrEqual(0.000749999)
        }

        if (Math.abs(y - 0.00075) < 1e-9) {
          const key = mesh.positions.slice(i, i + 3).join(',')
          const normal = requiredSpecValue(mesh.normals, 'normals').slice(
            i,
            i + 3
          )

          if (boundary.has(key)) {
            expect(normal).toEqual(boundary.get(key))
          } else {
            boundary.set(key, normal)
          }
        }
      }
    }

    expect(boundary.size).toBeGreaterThan(100)
  }
})

it('uses the specified physical wood spacing and a continuous top-to-side normal blend', async () => {
  const { createWoodSampler, woodGrain, rgb } =
    await import('../material-atlas')
  const woodAlbedo = inSrgb(createWoodSampler())
  const p: [number, number, number] = [0, 0.0055, 0.32]

  expect(woodGrain(0, 0.0055)).toBeCloseTo(1, 12)
  expect(woodGrain(0, 0.0275)).toBeCloseTo(1, 12)
  expect(woodGrain(0, 0.0165)).toBeCloseTo(0, 12)
  const top = woodAlbedo(p, [0, 0, 1]),
    side = woodAlbedo(p, [1, 0, 0])

  woodAlbedo(p, [Math.SQRT1_2, 0, Math.SQRT1_2]).forEach((v, i) =>
    expect(v).toBeCloseTo((top[i] + side[i]) / 2, 14)
  )
  expect(woodAlbedo(p, [0, 0, -1])).toEqual(rgb(0xd5b587))
  for (const end of [0, Math.PI / 2]) {
    const a = woodAlbedo(p, [Math.sin(end), 0, Math.cos(end)])
    const b = woodAlbedo(p, [Math.sin(end + 1e-7), 0, Math.cos(end + 1e-7)])

    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThan(1e-7)
  }
})

it('resolves region materials and colours before unit defaults without leaking to another instance', () => {
  const whole = { color: 0x335577, roughness: 0.4, metalness: 0.3 }
  const parts = throwPillow({
    material: whole,
    color: 0x112233,
    regions: {
      seam: { material: { color: 0xaa4455, roughness: 0.2 }, color: 0xabcdef }
    }
  })

  expect(parts[0].color).toBe(0x112233)
  expect(parts[0].roughness).toBe(0.4)
  expect(parts[0].surface).toBeUndefined()
  expect(parts[1].color).toBe(0xabcdef)
  expect(parts[1].roughness).toBe(0.2)
  const table = catalogAsset('round-coffee-table', { material: whole })

  expect(
    table.every(
      (part) => part.color === whole.color && part.surface === undefined
    )
  ).toBe(true)
  expect(catalogAsset('round-coffee-table')[0].surface).toBeDefined()
  expect(throwPillow()[1].roughness).toBe(0.95)
})

it('reuses immutable pillow albedo for equal inputs and rebuilds it for a different physical size', async () => {
  const { vi } = await import('vitest')
  const atlas = await import('../material-atlas')
  const spy = vi.spyOn(atlas, 'materialAtlas')

  try {
    const opts = {
      color: 0xc5a851,
      scale: [1.1, 1.1, 1.1] as [number, number, number]
    }
    const first = throwPillow(opts)
    const second = throwPillow(opts)

    expect(first[0].surface).toBe(second[0].surface)
    expect(spy).toHaveBeenCalledTimes(1)
    const resized = throwPillow({ ...opts, scale: [1.2, 1.1, 1.1] })

    expect(spy).toHaveBeenCalledTimes(2)
    expect(resized[0].surface).not.toBe(first[0].surface)
    const original = requiredSpecValue(
      first[0].surface,
      'original pillow'
    ).albedo
    const changed = requiredSpecValue(
      resized[0].surface,
      'resized pillow'
    ).albedo

    expect(changed.length).toBe(original.length)
    expect(changed.some((value, i) => value !== original[i])).toBe(true)
    expect(first[0].mesh).not.toBe(second[0].mesh)
    expect(Object.isFrozen(first[0].surface)).toBe(true)
  } finally {
    spy.mockRestore()
  }
})

it('reuses the completed tabletop atlas for a nondefault grain palette', async () => {
  const { vi } = await import('vitest')
  const atlas = await import('../material-atlas')
  const spy = vi.spyOn(atlas, 'materialAtlas')

  try {
    const table = catalogAsset('round-coffee-table', { grainColor: 0x765432 })
    const same = catalogAsset('round-coffee-table', { grainColor: 0x765432 })

    expect(table[0].surface).toBe(same[0].surface)
    expect(spy).toHaveBeenCalledTimes(1)
  } finally {
    spy.mockRestore()
  }
})

it('keeps distinct prepared surfaces separate while batching instances that share one material', async () => {
  const { buildSpatialMeshes } = await import('../../scene/reference-scene')
  const first = throwPillow(),
    second = throwPillow({ material: { color: 0x555555 } })
  const parts = [
    ...placeParts(first, [0, 0, 0]),
    ...placeParts(first, [1, 0, 0]),
    ...placeParts(second, [2, 0, 0])
  ]
  const result = buildSpatialMeshes({ parts, assemblies: [], labels: [] }, {})
  const body = result.filter((m) => m.descriptor.surface === first[0].surface)

  expect(body).toHaveLength(1)
  expect(body[0].descriptor.distant).toBeDefined()
  expect(
    result.some((m) => m.descriptor.color === 0x555555 && !m.descriptor.surface)
  ).toBe(true)
})

it('bakes actual cap pixels from physical coordinates and keeps all albedo unlit and opaque', async () => {
  const { createWoodSampler } = await import('../material-atlas')
  const woodAlbedo = inSrgb(createWoodSampler())
  const top = catalogAsset('round-coffee-table')[0]
  const surface = requiredSpecValue(top.surface, 'wood surface')

  for (const [px, py] of [
    [190, 180],
    [220, 200],
    [140, 175],
    [160, 260]
  ]) {
    const x = (((px + 0.5) / 512 - 0.04) / 0.7) * 0.62 - 0.31
    const y = (((py + 0.5) / 512 - 0.04) / 0.7) * 0.62 - 0.31
    const expected = woodAlbedo([x, y, 0.32], [0, 0, 1])
    const offset = (py * 512 + px) * 4

    expected.forEach((value, i) =>
      expect(Math.abs(surface.albedo[offset + i] - value * 255)).toBeLessThan(
        1.8
      )
    )
    expect(surface.albedo[offset + 3]).toBe(255)
    expect(surface.normals.slice(offset, offset + 4)).toEqual([
      128, 128, 255, 255
    ])
  }
})

it('uses linear-space thread contrast, physical coordinates and the documented dominant-normal ties', async () => {
  const { createWeaveSampler, rgb } = await import('../material-atlas')
  const weaveAlbedo = inSrgb(createWeaveSampler())
  const plain = rgb(0xd4ac57)

  expect(weaveAlbedo([0.001, 0.001, 0.001], [0, 1, 0])).toEqual(plain)
  const thread = weaveAlbedo([0, 0.001, 0.001], [0, 1, 0])

  expect(thread.every((v, i) => v < plain[i])).toBe(true)
  expect(weaveAlbedo([0.002, 0.001, 0.001], [1, 1, 1])).toEqual(thread)
  expect(weaveAlbedo([0, 0.001, 0.001], [1, 0, 0])).toEqual(plain)
})

it('delivers an explicit prepared surface through the instanced descriptor path too', async () => {
  const { buildSpatialMeshes } = await import('../../scene/reference-scene')
  const top = catalogAsset('round-coffee-table')[0]

  top.instances = [
    {
      id: 'table',
      position: [0, 0, 0],
      basis: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1]
      ],
      scale: 1
    }
  ]
  const result = buildSpatialMeshes(
    { parts: [top], assemblies: [], labels: [] },
    {}
  )

  expect(result[0].descriptor.surface).toBe(top.surface)
})

it('bounds retained atlas entries and never bakes a plain replacement', async () => {
  const { vi } = await import('vitest')
  const { readSpatialSurface } = await import('@asyra/preset/spatial-contract')
  const atlas = await import('../material-atlas')
  const surface = readSpatialSurface({
    width: 2,
    height: 2,
    albedo: Array(16).fill(255),
    normals: Array(4).fill([128, 128, 255, 255]).flat()
  })
  const spy = vi.spyOn(atlas, 'materialAtlas').mockReturnValue(surface)

  try {
    for (let i = 0; i < 5; i++) {
      throwPillow({ color: 0x120001 + i })
    }

    expect(spy).toHaveBeenCalledTimes(5)
    throwPillow({ color: 0x120001 })
    expect(spy).toHaveBeenCalledTimes(6)
    throwPillow({ color: 0x120001 })
    expect(spy).toHaveBeenCalledTimes(6)
    throwPillow({ material: { color: 0x120002 } })
    expect(spy).toHaveBeenCalledTimes(6)
  } finally {
    spy.mockRestore()
  }
})

it('rejects invalid material and size inputs before publishing an asset', () => {
  expect(() => throwPillow({ scale: [0, 1, 1] })).toThrow('scale')
  expect(() => throwPillow({ material: { color: 0, roughness: NaN } })).toThrow(
    'roughness'
  )
  expect(() => catalogAsset('round-coffee-table', { grainColor: NaN })).toThrow(
    'grain'
  )
  expect(() => catalogAsset('round-coffee-table', { color: -1 })).toThrow(
    'colour'
  )
})
