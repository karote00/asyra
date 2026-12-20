// @vitest-environment node
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { catalogAsset } from '../catalog'
import { americanoGlass } from '../discussion-tableware'
import { throwPillow } from '../pillow'

// Preserve all three cut regions including the ice interface and UV splits.
// Quantize to the solid builder's coordinate precision before comparison.
it('keeps the furnished scene liquid topology and cut positions', () => {
  const digest = createHash('sha256')

  for (const { mesh } of americanoGlass().slice(3, 6)) {
    digest.update(
      JSON.stringify([
        mesh.indices,
        mesh.positions.map((v) => Math.round(v * 1e9)),
        mesh.uvs.map((v) => Math.round(v * 1e9))
      ])
    )
  }

  expect(digest.digest('hex')).toBe(
    '458d7e7b959bab18f18a636a137845f2026fa42e6e8b49e7fb7bec55981070b4'
  )
})

it('preserves the full filtered weave and wood pixels including chart padding', () => {
  const pillow = throwPillow()[0]
  const table = catalogAsset('round-coffee-table').find((p) => p.id === 'top')
  const digests = [pillow, table].map((part) => {
    const surface = part?.surface

    if (!surface) {
      throw new Error('Missing baked surface')
    }

    return createHash('sha256')
      .update(Uint8Array.from(surface.albedo))
      .update(Uint8Array.from(surface.normals))
      .digest('hex')
  })

  expect(digests).toEqual([
    '1278524fc728f791d05030dd55beafbf33992021feca81a46cb5506aac486af0',
    'b6547ee2d93e18ab7cbeeaad10f8a7db0c9a7ac9ec5583f39c2794944ef781f2'
  ])
})

it('queries only local cut points and isolates each solid', async () => {
  const { indexCutPoints } = await import('../solid-edge-index')
  let reads = 0
  const points = Array.from(
    { length: 1024 },
    (_, i) =>
      new Proxy<[number, number, number]>([i, 0, 0], {
        get(target, key) {
          reads++

          return Reflect.get(target, key)
        }
      })
  )
  const cuts = indexCutPoints(points)

  reads = 0
  const middle = cuts([501, 0, 0], [499, 0, 0])

  expect(reads).toBeLessThan(100)
  expect(middle).toEqual([[0.5, [500, 0, 0]]])
  expect(indexCutPoints([[500, 0.0001, 0]])([501, 0, 0], [499, 0, 0])).toEqual(
    []
  )
  expect(cuts([499, 0, 0], [501, 0, 0])).toEqual(middle)
})

it('prepares one rotation per append for positions and inverse-scaled normals', async () => {
  const { append, emptyMesh } = await import('../geometry')
  const { vi } = await import('vitest')
  const source = {
    positions: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    indices: [0, 1, 2],
    uvs: [0, 0, 1, 0, 0, 1],
    normals: [1, 1, 0, 1, 1, 0, 1, 1, 0]
  }
  const target = emptyMesh()
  const cosine = vi.spyOn(Math, 'cos')
  const sine = vi.spyOn(Math, 'sin')

  try {
    append(target, source, [1, 2, 3], [0, 0, 90], [2, 1, 1])
    expect(cosine).toHaveBeenCalledTimes(3)
    expect(sine).toHaveBeenCalledTimes(3)
    append(target, source)
    expect(target.positions.map((v) => Math.round(v * 100))).toEqual([
      100, 400, 300, 0, 200, 300, 100, 200, 400, 100, 0, 0, 0, 100, 0, 0, 0, 100
    ])
    expect(target.normals?.[0]).toBeCloseTo(-2 / Math.sqrt(5), 12)
    expect(target.normals?.[1]).toBeCloseTo(1 / Math.sqrt(5), 12)
    expect(target.normals?.[9]).toBeCloseTo(1 / Math.sqrt(2), 12)
  } finally {
    cosine.mockRestore()
    sine.mockRestore()
  }
})

it('reuses both thread colors within one fabric recipe and invalidates them on color change', async () => {
  const { createWeaveSampler } = await import('../material-atlas')
  const sample = createWeaveSampler()
  const plain = sample([0.001, 0.001, 0], [0, 0, 1])
  const thread = sample([0, 0, 0], [0, 0, 1])

  expect(sample([0.003, 0.003, 0], [0, 0, 1])).toBe(plain)
  expect(sample([0.002, 0, 0], [0, 0, 1])).toBe(thread)
  expect(createWeaveSampler(0x113355)([0, 0, 0], [0, 0, 1])).not.toEqual(thread)
})
