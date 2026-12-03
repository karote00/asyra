import { expect, it } from 'vitest'
import { createValues, validatePatch } from '../model'
import { transformRouteWaypoint } from '../route-waypoints'

it.each([NaN, Infinity, -Infinity, Math.PI + 0.01, -Math.PI - 0.01, null, '0'])(
  'rejects the invalid route tangent %s before creating values',
  (tangent) => {
    expect(() =>
      validatePatch({ waypoints: [{ x: 20, y: 30, tangent }] })
    ).toThrow('Invalid board field: waypoints')
  }
)

it('admits plain positions and finite local tangents without sharing defaults', () => {
  const waypoints = [
    { x: 20, y: 30 },
    { x: 40, y: 50, tangent: -Math.PI },
    { x: 60, y: 70, tangent: Math.PI / 2 },
    { x: 80, y: 90, tangent: Math.PI }
  ]

  expect(createValues('arrow', { waypoints }).waypoints).toEqual(waypoints)
  const first = createValues('arrow')

  first.waypoints.push({ x: 1, y: 2 })
  expect(createValues('arrow').waypoints).toEqual([])
})

it.each([0, Math.PI / 2, -Math.PI, 3.7])(
  'round trips route positions and local tangents at rotation %s',
  (rotation) => {
    const pose = { x: 17, y: -31, rotation }
    const point = { x: 50, y: -80, tangent: 0.4 }
    const world = transformRouteWaypoint(pose, point)
    const local = transformRouteWaypoint(pose, world, true)

    expect(local.x).toBeCloseTo(point.x, 8)
    expect(local.y).toBeCloseTo(point.y, 8)
    expect(local.tangent).toBeCloseTo(point.tangent, 8)
    expect(transformRouteWaypoint(pose, { x: 0, y: 0 })).toEqual({
      x: 17,
      y: -31
    })
  }
)

it('admits only complete alternating manual segment axes and preserves their mode through transforms', () => {
  const first = { x: 20, y: 10, tangent: 0, manual: true as const }
  const second = { x: 30, y: 15, tangent: Math.PI / 2, manual: true as const }

  for (const waypoints of [
    [{ x: 0, y: 0, manual: true }],
    [first, { x: 1, y: 1 }],
    [first, first],
    [{ ...first, manual: 'yes' }]
  ]) {
    expect(() => validatePatch({ waypoints })).toThrow(
      'Invalid board field: waypoints'
    )
  }

  const guides = [first, second].map((p) =>
    transformRouteWaypoint({ x: 10, y: 30, rotation: Math.PI / 4 }, p)
  )

  expect(guides.every((p) => p.manual)).toBe(true)
  expect(createValues('arrow', { waypoints: guides }).waypoints).toEqual(guides)
})
