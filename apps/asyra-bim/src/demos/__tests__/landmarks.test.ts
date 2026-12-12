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

    expect(
      members.filter((m) => /^Tier [1-8] - estimated$/.test(m.name))
    ).toHaveLength(8)
    const spire = members.find((m) => m.role === 'spire')

    if (!spire) {
      throw new Error('Missing spire')
    }

    expect(spire.position[1] + spire.geometry.height).toBe(508)
    expect(members.every((m) => admitMember(m))).toBe(true)
  })
  it('uses the engineering elevation stations and asymmetric bridge support layout', () => {
    const building = taipei101()
    const tiers = building
      .filter((m) => /^Tier [1-8] - estimated$/.test(m.name))
      .sort((a, b) => a.position[1] - b.position[1])

    tiers.forEach((tier, i) => {
      expect(tier.position[1]).toBeCloseTo(117.6 + i * 33.6, 8)
      expect(tier.geometry.height).toBeCloseTo(33.6, 8)
    })
    const bridge = danjiangBridge()

    expect(bridge.filter((m) => m.role === 'stay')).toHaveLength(94)
    expect(
      bridge.filter((m) => m.role === 'stay' && m.name.startsWith('Bali'))
    ).toHaveLength(54)
    expect(
      bridge.filter((m) => m.role === 'stay' && m.name.startsWith('Tamsui'))
    ).toHaveLength(40)
    const supports = bridge
      .filter((m) => m.role === 'pier-stem')
      .map((m) => m.position[0])

    expect([...new Set(supports)].sort((a, b) => a - b)).toEqual([
      -600, -525, -450, 175, 250, 320
    ])
    const legs = bridge.filter((m) => m.role === 'tower-leg')

    expect(legs).toHaveLength(2)
    for (const leg of legs) {
      expect(leg.position[1]).toBe(-11.4)
      expect(leg.geometry.height).toBe(83.4)
    }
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

// Keep every distinct geometry assertion, with independent kind-level CI deadlines.
for (const [demo, generate] of [
  ['taipei', taipei101],
  ['bridge', danjiangBridge]
] as const) {
  const unique = new Map(
    generate().map((member) => [JSON.stringify(member.geometry), member])
  )
  const kinds = new Set(
    [...unique.values()].map((member) => member.geometry.kind)
  )

  for (const kind of kinds) {
    it(`keeps every distinct ${demo} ${kind} solid closed and consistently oriented`, async () => {
      const { assertSolid, volume } =
        await import('../../geometry/__tests__/solid-oracle.js')
      const owner = new GeometryPreparation()

      for (const member of unique.values()) {
        if (member.geometry.kind !== kind) {
          continue
        }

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

          expect(Math.abs(volume(shape) - analytic) / analytic).toBeLessThan(
            0.02
          )
        }
      }
    }, 20000)
  }
}

it('retains all published Taipei elevation intervals and the bridge split-plan error bound', async () => {
  const { floorElevation } = await import('../taipei.js')
  const { bridgeSection } = await import('../danjiang.js')
  const { cubicValue } = await import('../../geometry/loft.js')

  for (const [floor, elevation] of [
    [1, 0],
    [3, 12.6],
    [7, 37.8],
    [26, 117.6],
    [90, 386.4],
    [91, 390.6],
    [96, 407.85],
    [100, 430.85],
    [101, 438]
  ]) {
    expect(floorElevation(floor)).toBeCloseTo(elevation, 8)
  }

  expect(() => floorElevation(0)).toThrow()
  expect(bridgeSection(0).width * 2 + bridgeSection(0).gap).toBe(71)
  expect(bridgeSection(-331).gap).toBe(0)
  expect(bridgeSection(170).gap).toBe(0)
  // Independent second-derivative bound for the outer edge's cosine interpolation.
  expect((((13.15 * Math.PI ** 2) / (2 * 170 ** 2)) * 4 ** 2) / 8).toBeLessThan(
    0.005
  )
  for (let x = -600; x < 320; x += 4) {
    const edge = (x: number) =>
      bridgeSection(x).gap / 2 + bridgeSection(x).width

    expect(Math.abs(edge(x + 2) - (edge(x) + edge(x + 4)) / 2)).toBeLessThan(
      0.005
    )
  }

  for (const leg of danjiangBridge().filter((m) => m.role === 'tower-leg')) {
    if (leg.geometry.kind !== 'profile-loft') {
      throw new Error('Expected authored tower section')
    }

    expect(
      Math.abs(cubicValue(leg.geometry.centerX, 1)) -
        cubicValue(leg.geometry.radiusX, 1)
    ).toBeCloseTo(0, 8)
    expect(leg.position[1] + leg.geometry.height).toBeCloseTo(72, 8)
  }

  const building = taipei101()

  for (const role of [
    'mullion',
    'transom',
    'floor-band',
    'corner-pier',
    'ornament',
    'podium-window',
    'entrance-step',
    'roof-lantern'
  ]) {
    expect(building.some((m) => m.role === role)).toBe(true)
  }
})

it('joins neighbouring deck sections on the same world-space station polygon', () => {
  const members = danjiangBridge()
  const owner = new GeometryPreparation()

  const endVertices = (station: number) => {
    const member = members.find((m) => m.name === `Deck 1 - station ${station}`)

    if (!member) {
      throw new Error('Missing section')
    }

    const mesh = owner.prepare(member).shape
    const [qx, qy, qz, qw] = member.rotation
    const vertices = new Set<string>()

    for (let i = 0; i < mesh.positions.length; i += 3) {
      const [x, y, z] = mesh.positions.slice(i, i + 3)
      const tx = 2 * (qy * z - qz * y),
        ty = 2 * (qz * x - qx * z),
        tz = 2 * (qx * y - qy * x)
      const world = [
        x + qw * tx + qy * tz - qz * ty + member.position[0],
        y + qw * ty + qz * tx - qx * tz + member.position[1],
        z + qw * tz + qx * ty - qy * tx + member.position[2]
      ]

      if (Math.abs(world[0] - 4) < 1e-8) {
        vertices.add(world.map((v) => v.toFixed(8)).join(','))
      }
    }

    return [...vertices].sort()
  }

  expect(endVertices(0)).toHaveLength(4)
  expect(endVertices(0)).toEqual(endVertices(4))
})

it('authors recessed double-step facades, mast galleries and six podium levels', () => {
  const model = taipei101()
  const tiers = model.filter((m) => /^Tier [1-8] - estimated$/.test(m.name))

  expect(tiers.every((m) => m.geometry.kind === 'notched-prism')).toBe(true)
  expect(model.some((m) => m.role === 'spire-gallery')).toBe(true)
  expect(model.some((m) => m.role === 'spire-fin')).toBe(true)
  expect(model.some((m) => m.role === 'crown-brace')).toBe(true)
  expect(
    model
      .filter((m) => m.role === 'podium-window')
      .some((m) => m.name.includes('floor 6'))
  ).toBe(true)
})

it('uses the bridge drawing nonelliptical sections with a joined upper mast', () => {
  const members = danjiangBridge()
  const upper = members.filter((m) => m.role === 'tower-shaft')

  expect(upper).toHaveLength(2)
  for (const part of upper) {
    expect(part.geometry.kind).toBe('profile-loft')
    expect(part.position[1]).toBe(72)
    expect(part.position[1] + part.geometry.height).toBe(200)
  }

  expect(members.some((m) => m.role === 'anchor-bolt')).toBe(true)
  expect(members.some((m) => m.role === 'railing-baluster')).toBe(true)
})

it('schedules identical render families together across semantic roles without changing members', async () => {
  const { assembleMembers, block } = await import('../members.js')
  const a = block('One', 1, 1, 1, [0, 0, 0], 0xffffff, 'a')
  const b = block('Two', 2, 1, 1, [0, 0, 0], 0xffffff, 'b')
  const c = block('Three', 1, 1, 1, [0, 0, 0], 0xffffff, 'c')
  const scheduled = assembleMembers([a, b, c])

  expect(Math.abs(scheduled.indexOf(a) - scheduled.indexOf(c))).toBe(1)
  expect(new Set(scheduled)).toEqual(new Set([a, b, c]))
})

it('bounds close-up scrollwork chord error to a quarter millimetre', () => {
  const rings = taipei101().filter(
    (m) => m.name.includes('cloud medallion') && m.geometry.kind === 'ring'
  )

  expect(rings.length).toBeGreaterThan(0)
  for (const ring of rings) {
    if (ring.geometry.kind !== 'ring') {
      throw new Error('Missing ring geometry')
    }

    expect(ring.geometry.tolerance).toBeLessThanOrEqual(0.00025)
  }
})
