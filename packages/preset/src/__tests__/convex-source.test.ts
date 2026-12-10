import { expect, it } from 'vitest'
import { certifyConvexSource } from './fixtures/convex-source.js'
import { convexSourceCase } from './fixtures/convex-source-cases.js'

it.each(['closed', 'open', 'reversed', 'concave'] as const)(
  'certifies only the supporting closed surface - %s',
  (mode) => {
    const source = convexSourceCase(mode)

    if (source.shape.kind !== 'triangles') {
      throw new Error('Missing triangles')
    }

    const before = JSON.stringify(source)
    const result = certifyConvexSource(
      source.shape.positions,
      source.shape.indices
    )

    expect(result.direction).toBe(
      { closed: 1, reversed: -1, open: 0, concave: 0 }[mode]
    )
    expect(JSON.stringify(source)).toBe(before)
  }
)

it('retains a representable thin volume and rejects a collapsed or inconsistently wound surface', () => {
  const source = convexSourceCase()

  if (source.shape.kind !== 'triangles') {
    throw new Error('Missing triangles')
  }

  const { positions, indices } = source.shape
  const thin = positions.map((v, i) => (i % 3 === 0 ? v * 2 ** -30 : v))

  expect(certifyConvexSource(thin, indices).direction).toBe(1)
  expect(
    certifyConvexSource(
      thin.map((v, i) => (i % 3 === 0 ? 0 : v)),
      indices
    ).direction
  ).toBe(0)
  const reversedFace = [...indices]

  ;[reversedFace[0], reversedFace[1]] = [reversedFace[1], reversedFace[0]]
  expect(certifyConvexSource(positions, reversedFace).direction).toBe(0)
})

it('uses exact signs for uncertain projected supporting planes without a geometric epsilon', () => {
  const source = convexSourceCase()

  if (source.shape.kind !== 'triangles') {
    throw new Error('Missing triangles')
  }

  const positions = source.shape.positions.map((v, i, all) => {
    const base = i - (i % 3)

    if (i % 3 === 0) {
      return v + all[base + 1] / 8 + all[base + 2] / 16
    }

    return i % 3 === 1 ? v + all[base + 2] / 4 : v
  })
  const result = certifyConvexSource(positions, source.shape.indices)

  expect(result.direction).toBe(1)
  expect(result.exactPredicates).toBeGreaterThan(0)
})
