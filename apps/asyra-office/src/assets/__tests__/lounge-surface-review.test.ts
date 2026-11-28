import { expect, it } from 'vitest'
import { blenderUpholstery } from '../blender-upholstery'
import { loungeRug } from '../lounge-accessories'
import type { Mesh } from '../geometry'
import { requiredSpecValue } from '../specification'

function frontSample(mesh: Mesh, x: number, z: number) {
  let result: { y: number; normal: number[] } | undefined

  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ids = mesh.indices.slice(i, i + 3)
    const [a, b, c] = ids.map((id) => mesh.positions.slice(id * 3, id * 3 + 3))
    const determinant =
      (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])

    if (Math.abs(determinant) < 1e-12) {
      continue
    }

    const u =
      ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / determinant
    const v =
      ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / determinant
    const weights = [u, v, 1 - u - v]

    if (Math.min(...weights) < -1e-7) {
      continue
    }

    const y = a[1] * u + b[1] * v + c[1] * weights[2]

    if (!result || y < result.y) {
      result = {
        y,
        normal: [0, 1, 2].map((axis) =>
          ids.reduce(
            (sum, id, k) =>
              sum + (mesh.normals?.[id * 3 + axis] ?? 0) * weights[k],
            0
          )
        )
      }
    }
  }

  if (!result) {
    throw new Error('Missing sampled front surface')
  }

  return result
}

it('inflates the pillow smoothly across its diagonals without four triangular ridges', () => {
  const mesh = blenderUpholstery('throw-pillow')[0].mesh

  for (const sign of [-1, 1]) {
    const a = frontSample(mesh, sign * 0.066, 0.234)
    const b = frontSample(mesh, sign * 0.074, 0.226)

    expect(Math.hypot(...a.normal.map((v, i) => v - b.normal[i]))).toBeLessThan(
      0.08
    )
    expect(sign * a.normal[0]).toBeGreaterThan(0.035)
    expect(b.normal[2]).toBeGreaterThan(0.035)
  }
})

it('wraps the armchair back towards the occupant at both sides instead of using a flat slab', () => {
  const mesh = requiredSpecValue(
    blenderUpholstery('lounge-armchair').find((p) => p.id === 'backrest'),
    'chair back'
  ).mesh

  for (const z of [0.48, 0.56]) {
    const centre = frontSample(mesh, 0, z).y

    for (const x of [-0.22, 0.22]) {
      expect(centre - frontSample(mesh, x, z).y).toBeGreaterThan(0.008)
    }
  }
})

it('maps the rug pile continuously across the centre with isotropic planar coordinates', () => {
  const mesh = requiredSpecValue(
    loungeRug().find((p) => p.id === 'pile'),
    'rug pile'
  ).mesh
  const values = []

  for (let i = 0; i < mesh.positions.length; i += 3) {
    if (mesh.positions[i + 2] < 0.0119) {
      continue
    }

    values.push([
      mesh.positions[i],
      mesh.positions[i + 1],
      ...mesh.uvs.slice((i / 3) * 2, (i / 3) * 2 + 2)
    ])
  }

  expect(values.length).toBeGreaterThan(100)
  for (const [x, y, u, v] of values) {
    expect(u).toBeCloseTo(0.5 + x / 2.024, 6)
    expect(v).toBeCloseTo(0.5 + y / 2.024, 6)
  }
})

it('retains the approved armchair height after curving the backrest', () => {
  const points = blenderUpholstery('lounge-armchair').flatMap((p) =>
    p.mesh.positions.filter((_, i) => i % 3 === 2)
  )

  expect(Math.max(...points)).toBeCloseTo(0.69, 6)
})
it('keeps distant pillow fullness close to the master across the interior', () => {
  const part = blenderUpholstery('throw-pillow')[0]
  const distant = requiredSpecValue(part.distant, 'pillow distant mesh')

  for (let i = -6; i <= 6; i++) {
    for (let j = -6; j <= 6; j++) {
      const x = i * 0.022,
        z = 0.16 + j * 0.022

      expect(
        Math.abs(
          frontSample(part.mesh, x, z).y - frontSample(distant.mesh, x, z).y
        )
      ).toBeLessThan(distant.maxError)
    }
  }
})

it('keeps coffee-table top grain parallel across the centre rather than fanning around the axis', async () => {
  const { catalogAsset } = await import('../catalog')
  const mesh = requiredSpecValue(
    catalogAsset('round-coffee-table').find((p) => p.id === 'top'),
    'tabletop'
  ).mesh
  let topTriangles = 0

  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ids = mesh.indices.slice(i, i + 3)

    if (
      !ids.every((id) => Math.abs(mesh.positions[id * 3 + 2] - 0.32) < 1e-7)
    ) {
      continue
    }

    topTriangles++
    for (const id of ids) {
      // The existing wood surface varies across U; swap axes so grain runs along local X.
      expect(mesh.uvs[id * 2]).toBeCloseTo(
        0.5 + mesh.positions[id * 3 + 1] / 0.62,
        6
      )
      expect(mesh.uvs[id * 2 + 1]).toBeCloseTo(
        0.5 + mesh.positions[id * 3] / 0.62,
        6
      )
    }
  }

  expect(topTriangles).toBeGreaterThan(40)
})

it('changes only the coffee-table cap chart while preserving every source triangle and normal', async () => {
  const { catalogAsset } = await import('../catalog')
  const { roundedTaper } = await import('../rounded-turning')
  const { append, emptyMesh } = await import('../geometry')
  const source = emptyMesh()

  append(
    source,
    roundedTaper([0, 0, -0.0175], [0, 0, 0.0175], 0.31, 0.31, 0.006),
    [0, 0, 0.3025]
  )
  const actual = requiredSpecValue(
    catalogAsset('round-coffee-table').find((p) => p.id === 'top'),
    'tabletop'
  ).mesh

  expect(actual.indices.length).toBe(source.indices.length)
  for (let i = 0; i < actual.indices.length; i++) {
    const a = actual.indices[i],
      b = source.indices[i]

    expect(actual.positions.slice(a * 3, a * 3 + 3)).toEqual(
      source.positions.slice(b * 3, b * 3 + 3)
    )
    expect(actual.normals?.slice(a * 3, a * 3 + 3)).toEqual(
      source.normals?.slice(b * 3, b * 3 + 3)
    )
    if (source.positions[b * 3 + 2] < 0.319999) {
      expect(actual.uvs.slice(a * 2, a * 2 + 2)).toEqual(
        source.uvs.slice(b * 2, b * 2 + 2)
      )
    }
  }
})
