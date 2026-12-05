import { describe, it, expect } from 'vitest'
import { taipei101, danjiangBridge, between } from '../landmarks.js'
import {
  GeometryPreparation,
  assertModelBudget
} from '../../geometry/prepare.js'
import { admitMember } from '../../domain/member.js'

describe('attributed editable landmark reconstruction', () => {
  it('reaches the 508 m Taipei summit with eight stepped modules', () => {
    const members = taipei101()

    expect(members.filter((m) => /^Tier [1-8] -/.test(m.name))).toHaveLength(8)
    const spire = members.find((m) => m.role === 'spire')

    if (!spire) {
      throw new Error('Missing spire')
    }

    expect(spire.position[1] + spire.geometry.height).toBe(508)
    expect(members.every((m) => admitMember(m))).toBe(true)
  })
  it('retains the 920 m bridge, 450 m main span and separately declared 200 m mast datum', () => {
    const members = danjiangBridge(),
      deck = members.find((m) => m.role === 'deck'),
      tower = members.find((m) => m.role === 'tower')

    if (!deck || !tower) {
      throw new Error('Missing bridge members')
    }

    expect(deck.geometry.kind === 'prism' && deck.geometry.width).toBe(920)
    expect(tower.geometry.height).toBe(200)
    expect(
      members.some(
        (m) => m.role === 'pier' && m.position[0] === tower.position[0] + 450
      )
    ).toBe(true)
    expect(members.filter((m) => m.role === 'stay')).toHaveLength(94)
  })
  it.each([
    ['taipei', taipei101],
    ['bridge', danjiangBridge]
  ] as const)(
    'prepares %s inside bounded time and triangle budgets',
    (_, generate) => {
      const started = performance.now(),
        owner = new GeometryPreparation()
      const members = generate()
      const prepared = members.map((m) => owner.prepare(m))

      assertModelBudget(prepared)
      expect(performance.now() - started).toBeLessThan(10000)
      for (const p of prepared) {
        expect(p.shape.positions.every(Number.isFinite)).toBe(true)
      }

      const uniqueGeometry = new Set(
        members.map((member) => JSON.stringify(member.geometry))
      )

      expect(owner.builds).toBe(uniqueGeometry.size)
      expect(new Set(prepared.map((receipt) => receipt.shape)).size).toBe(
        uniqueGeometry.size
      )
      expect(owner.retainedBytes).toBeLessThanOrEqual(32 * 1024 * 1024)
    }
  )
  it('aligns a round member to either direction without an invalid quaternion', () => {
    for (const end of [
      [0, -5, 0],
      [2, 3, 4],
      [0, 5, 0]
    ] as const) {
      const m = between('Test', [0, 0, 0], end, 0.1, 0xffffff)
      const [x, y, z, w] = m.rotation,
        height = m.geometry.height
      const transformed = [
        2 * (x * y - w * z) * height,
        (1 - 2 * (x * x + z * z)) * height,
        2 * (y * z + w * x) * height
      ]

      transformed.forEach((value, i) => expect(value).toBeCloseTo(end[i], 10))
    }
  })
})

// Check each distinct demo geometry, not just a bounding-box snapshot.
it.each([
  ['taipei', taipei101],
  ['bridge', danjiangBridge]
] as const)(
  'keeps every distinct %s solid closed and consistently oriented',
  async (_, generate) => {
    const { assertSolid, volume } =
      await import('../../geometry/__tests__/solid-oracle.js')
    const unique = new Map(
      generate().map((member) => [JSON.stringify(member.geometry), member])
    )
    const owner = new GeometryPreparation()

    for (const member of unique.values()) {
      const shape = owner.prepare(member).shape

      assertSolid(shape)
      const g = member.geometry

      if (g.kind === 'round') {
        const analytic =
          (Math.PI *
            g.height *
            (g.radius * g.radius +
              g.radius * g.topRadius +
              g.topRadius * g.topRadius)) /
          3

        expect(Math.abs(volume(shape) - analytic) / analytic).toBeLessThan(0.02)
      }
    }
  },
  20000
)
