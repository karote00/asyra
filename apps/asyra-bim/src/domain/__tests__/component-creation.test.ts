import { describe, it, expect } from 'vitest'
import {
  ComponentTools,
  componentMember,
  componentDefaults
} from '../components.js'
import { CreationTools } from '../tools.js'
import { GeometryPreparation } from '../../geometry/prepare.js'
import { rotatePoint } from '../resize.js'

const meshVolume = (
  shape: ReturnType<GeometryPreparation['prepare']>['shape']
) => {
  let volume = 0

  for (let i = 0; i < shape.indices.length; i += 3) {
    const [a, b, c] = shape.indices
      .slice(i, i + 3)
      .map((j) => shape.positions.slice(j * 3, j * 3 + 3))

    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
  }

  return Math.abs(volume)
}

describe('geometry and component construction', () => {
  it('keeps only generic box and cylinder tools in the drag catalog', () => {
    expect(CreationTools.map((t) => t.id)).toEqual([
      'create-box',
      'create-cylinder'
    ])
    expect(CreationTools.map((t) => t.member.role)).toEqual([
      'geometry',
      'geometry'
    ])
  })
  it.each(['column', 'beam', 'slab', 'wall', 'pier'])(
    'admits a default %s without a camera or document',
    (kind) => {
      const member = componentMember({ kind, values: componentDefaults(kind) })

      expect(member.role).toBe(kind)
      const preparation = new GeometryPreparation()

      expect(meshVolume(preparation.prepare(member).shape)).toBeGreaterThan(0)
      preparation.dispose()
      expect(ComponentTools.find((t) => t.kind === kind)).toBeDefined()
    }
  )
  it.each([
    [4, 5, 6],
    [0, -6, 0],
    [0, 6, 0]
  ])('places the beam endpoint exactly at [%s, %s, %s]', (x, y, z) => {
    const member = componentMember({
      kind: 'beam',
      values: {
        ...componentDefaults('beam'),
        startX: 0,
        startY: 0,
        startZ: 0,
        endX: x,
        endY: y,
        endZ: z
      }
    })
    const direction = rotatePoint(
      [0, member.geometry.height, 0],
      member.rotation
    )

    direction.forEach((v, i) => expect(v).toBeCloseTo([x, y, z][i], 10))
  })
  it('builds a closed I-section with exact material volume and no internal faces', () => {
    const member = componentMember({
      kind: 'beam',
      values: {
        ...componentDefaults('beam'),
        section: 'i',
        width: 0.4,
        depth: 0.6,
        web: 0.02,
        flange: 0.03
      }
    })

    expect(member.geometry.kind).toBe('i-section')
    const p = new GeometryPreparation()
    const shape = p.prepare(member).shape

    expect(meshVolume(shape)).toBeCloseTo(
      (2 * 0.4 * 0.03 + (0.6 - 2 * 0.03) * 0.02) * 6,
      10
    )
    const edges = new Map<string, number>()

    for (let i = 0; i < shape.indices.length; i += 3) {
      const points = shape.indices
        .slice(i, i + 3)
        .map((j) => JSON.stringify(shape.positions.slice(j * 3, j * 3 + 3)))

      for (let j = 0; j < 3; j++) {
        const key = [points[j], points[(j + 1) % 3]].sort().join(':')

        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }

    expect([...edges.values()].every((n) => n === 2)).toBe(true)
    expect(p.prepare({ ...member, position: [10, 0, 0] }).shape).toBe(shape)
    expect(p.builds).toBe(1)
    p.dispose()
  })
  it.each([
    ['beam', { endX: 0, endY: 0, endZ: 0 }],
    ['beam', { section: 'i', web: 2 }],
    ['beam', { section: 'tube', radius: 0.1, thickness: 0.2 }],
    ['column', { top: 0 }],
    ['slab', { thickness: 0 }],
    ['wall', { endX: 0, endZ: 0 }],
    ['pier', { topRadius: NaN }]
  ])('rejects invalid %s parameters %j', (kind, patch) => {
    expect(() =>
      componentMember({
        kind,
        values: { ...componentDefaults(kind), ...patch }
      })
    ).toThrow()
  })
})

it('keeps the beam section depth vertical for every horizontal direction', () => {
  for (const end of [
    [6, 0, 0],
    [-6, 0, 0],
    [0, 0, 6],
    [0, 0, -6],
    [4, 0, 3]
  ]) {
    const member = componentMember({
      kind: 'beam',
      values: {
        ...componentDefaults('beam'),
        endX: end[0],
        endY: end[1],
        endZ: end[2]
      }
    })
    const depthAxis = rotatePoint([0, 0, 1], member.rotation)

    expect(depthAxis[0]).toBeCloseTo(0, 10)
    expect(depthAxis[1]).toBeCloseTo(1, 10)
    expect(depthAxis[2]).toBeCloseTo(0, 10)
  }
})
