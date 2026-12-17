import { afterEach, expect, it, vi } from 'vitest'
import type { MeshGeometry } from '../../../domain/part-geometry'
import { MeshWorkLimit, OriginalMeshQuery } from '../original-mesh-query'
import { seededDistance, type SourceWitness } from './witness-transport-control'
import { shape, ordered } from './witness-seed-profile-support'

function boxes(centres: readonly number[]): MeshGeometry {
  const positions: number[] = [],
    indices: number[] = []
  const vertices = [
    -1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1,
    -1, 1, 1
  ]
  const faces = [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0,
    4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5
  ]

  centres.forEach((centre, component) => {
    positions.push(
      ...vertices.map((value, i) => value / 8 + (i % 3 === 0 ? centre : 0))
    )
    indices.push(...faces.map((index) => index + component * 8))
  })

  return Object.freeze({
    kind: 'mesh',
    version: 1,
    source: { assetId: 'a'.repeat(64), scale: [1, 1, 1] as const },
    positions: Object.freeze(positions),
    indices: Object.freeze(indices)
  })
}

// Exact binary64 comparison of a squared bound with the dyadic source gap².
function squaredGapCompare(value: number) {
  const view = new DataView(new ArrayBuffer(8))

  view.setFloat64(0, value)
  const bits = view.getBigUint64(0),
    exponent = Number((bits >> 52n) & 2047n)
  let n = bits & ((1n << 52n) - 1n)

  if (exponent) {
    n += 1n << 52n
  }

  const shift = exponent ? exponent - 1075 : -1074
  const d = shift < 0 ? 1n << BigInt(-shift) : 1n

  if (shift >= 0) {
    n <<= BigInt(shift)
  }

  return n * n * 1024n - d * d
}

afterEach(() => vi.restoreAllMocks())

it.each([true, false])(
  'preserves the exact closed-box source gap under an injected legal seed, hierarchy=%s',
  (hierarchy) => {
    const geometry = boxes([0]),
      node = [0, 1] as const
    const a = shape(geometry),
      oldB = shape(geometry, [3 / 8, 0, 0]),
      nextB = shape(geometry, [9 / 32, 0, 0])
    const context = new OriginalMeshQuery(() => undefined, undefined, hierarchy)
    const evidence = context.distance(a, oldB, 1 / 4, 1e-6, 64)

    expect(evidence.penetration).toBe(false)
    const source: SourceWitness = { node, time: 0, shapes: [a, oldB], evidence }
    const candidate = seededDistance(
      context,
      source,
      { node, time: 1, shapes: [a, nextB] },
      1 / 4,
      1e-6,
      64
    )

    expect(candidate.addedWork).toBe(6)
    ordered(candidate.evidence)
    expect(candidate.evidence.penetration).toBe(false)
    expect(squaredGapCompare(candidate.evidence.lower)).toBeLessThanOrEqual(0n)
    expect(squaredGapCompare(candidate.evidence.upper)).toBeGreaterThanOrEqual(
      0n
    )
    expect(Object.hasOwn(context, 'witness')).toBe(false)
  }
)

it('continues complete membership and finds penetration in the later closed component despite a valid warning seed', () => {
  const a = shape(boxes([0, 2])),
    geometry = boxes([9 / 32, 33 / 16])
  const oldB = shape(geometry, [0, 1 / 2, 0]),
    nextB = shape(geometry, [0, 1 / 32, 1 / 32])
  const node = [0, 1] as const,
    context = new OriginalMeshQuery()
  const evidence = context.distance(a, oldB, 3 / 4, 1e-6, 64)

  expect(evidence.penetration).toBe(false)
  const candidate = seededDistance(
    context,
    { node, time: 0, shapes: [a, oldB], evidence },
    { node, time: 1, shapes: [a, nextB] },
    3 / 4,
    1e-6,
    64
  )

  expect(candidate.seed.upper).toBeLessThan(3 / 4)
  expect(candidate.evidence).toMatchObject({
    penetration: true,
    lower: 0,
    upper: 0
  })
  expect(Object.hasOwn(context, 'witness')).toBe(false)
})

it('restores interception when the target exhausts after all seed operations were charged', () => {
  const geometry = boxes([0]),
    node = [0, 1] as const
  const a = shape(geometry),
    oldB = shape(geometry, [3 / 8, 0, 0]),
    nextB = shape(geometry, [9 / 32, 0, 0])
  const probe = new OriginalMeshQuery()

  probe.distance(a, oldB, 1 / 4, 1e-6, 64)
  const context = new OriginalMeshQuery(() => undefined, probe.work + 6)
  const evidence = context.distance(a, oldB, 1 / 4, 1e-6, 64)

  expect(() =>
    seededDistance(
      context,
      { node, time: 0, shapes: [a, oldB], evidence },
      { node, time: 1, shapes: [a, nextB] },
      1 / 4,
      1e-6,
      64
    )
  ).toThrow(MeshWorkLimit)
  expect(context.work).toBe(probe.work + 7)
  expect(Object.hasOwn(context, 'witness')).toBe(false)
})
