import { expect, it } from 'vitest'
import { admitDocument, serializeDocument } from '../document.js'
import { GeometryPreparation } from '../../geometry/prepare.js'
import { deformSolid } from '../../geometry/affine.js'
import { rotatePoint } from '../../domain/resize.js'
import { taperedPrism } from '../../geometry/solids.js'
import type { MemberGeometry } from '../../render-layers/member-geometry.js'
import {
  legacyTransformDocument,
  legacyRotation,
  legacyPosition
} from './fixtures/legacy-transform.js'

const cases = [
  ['offset-near-origin-limit', [1, 0, 0, 0, 0, 1, 0, 9996, 0, 0, 1, 0]],
  ['half-turn-x', [2, 0, 0, 4, 0, -3, 0, 5, 0, 0, -0.5, 6]],
  ['half-turn-y', [-2, 0, 0, 4, 0, 3, 0, 5, 0, 0, -0.5, 6]],
  ['half-turn-z', [-2, 0, 0, 4, 0, -3, 0, 5, 0, 0, 0.5, 6]],
  ['small-shear', [2, 0.0000001, 0, 4, 0, 3, 0, 5, 0, 0, 0.5, 6]],
  ['translation-scale', [2, 0, 0, 4, 0, 3, 0, 5, 0, 0, 0.5, 6]],
  ['rotation-scale', [0, -3, 0, 4, 2, 0, 0, 5, 0, 0, 0.5, 6]],
  ['reflection', [-2, 0, 0, 4, 0, 3, 0, 5, 0, 0, 0.5, 6]],
  ['shear', [2, 0.5, 0, 4, 0, 3, 0.25, 5, 0, 0, 0.5, 6]],
  ['reflected-shear', [-2, 0.5, 0, 4, 0, 3, 0.25, 5, 0, 0, 0.5, 6]]
] as const

it.each(cases)(
  'preserves legacy %s world vertices and normals through version-eight reopening',
  (_name, matrix) => {
    const preparation = new GeometryPreparation()
    const encoded = legacyTransformDocument(matrix)
    const admitted = admitDocument(encoded, { preparation } as MemberGeometry)
    const actual = admitted.prepared.get('a')

    if (!actual) {
      throw new Error('Missing migrated member')
    }

    expect(actual.member).not.toHaveProperty('deformation')
    expect(actual.member.scale).toHaveLength(3)
    const reference = deformSolid(taperedPrism(2, 4, 3, 1, 2), matrix)

    const world = (p: readonly [number, number, number]) =>
      rotatePoint(p, legacyRotation).map((v, i) => v + legacyPosition[i])

    for (let i = 0; i < reference.positions.length; i += 3) {
      const expected = world(
        reference.positions.slice(i, i + 3) as [number, number, number]
      )
      const local = actual.shape.positions
        .slice(i, i + 3)
        .map((v, j) => v * Math.abs(actual.member.scale[j])) as [
        number,
        number,
        number
      ]
      const value = rotatePoint(local, actual.member.rotation).map(
        (v, j) => v + actual.member.position[j]
      )

      value.forEach((v, j) => expect(v).toBeCloseTo(expected[j], 9))
      const n = rotatePoint(
        reference.normals.slice(i, i + 3) as [number, number, number],
        legacyRotation
      )
      const localNormal = actual.shape.normals
        .slice(i, i + 3)
        .map((v, j) => v / Math.abs(actual.member.scale[j]))
      const length = Math.hypot(...localNormal)
      const normal = rotatePoint(
        localNormal.map((v) => v / length) as [number, number, number],
        actual.member.rotation
      )

      normal.forEach((v, j) => expect(v).toBeCloseTo(n[j], 9))
    }

    expect(actual.shape.indices).toEqual(reference.indices)
    const saved = serializeDocument(admitted.core)

    expect(JSON.parse(saved).version).toBe('8.0.0')
    expect(
      admitDocument(saved, { preparation } as MemberGeometry).prepared.get('a')
        ?.member
    ).toEqual(actual.member)
    expect(JSON.parse(encoded).core.props.pa.deformation).toEqual(matrix)
  }
)

it('rejects singular legacy matrices before replacing a document', () => {
  expect(() =>
    admitDocument(
      legacyTransformDocument([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]),
      { preparation: new GeometryPreparation() } as MemberGeometry
    )
  ).toThrow()
})
