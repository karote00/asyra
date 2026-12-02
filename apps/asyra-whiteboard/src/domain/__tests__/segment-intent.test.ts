import { expect, it } from 'vitest'
import { MAX_ROUTE_WAYPOINTS } from '../model'
import { moveSegmentIntent, prepareSegmentIntent } from '../route-waypoints'

const points = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 200, y: 100 },
  { x: 200, y: 200 },
  { x: 300, y: 200 }
]

it('replaces only represented preferences and retains other authored intent in order', () => {
  const authored = [
    { x: 50, y: 0, tangent: 0 },
    { x: 100, y: 50, tangent: Math.PI / 2 },
    { x: 200, y: 150, tangent: Math.PI / 2 }
  ]
  const original = structuredClone(authored)
  const intent = prepareSegmentIntent(points, 1, authored, authored)

  if (!intent) {
    throw new Error('Missing admitted intent')
  }

  expect(moveSegmentIntent(intent, { x: 30, y: 0 })).toEqual([
    authored[0],
    { x: 130, y: 50, tangent: Math.PI / 2 },
    authored[2]
  ])
  expect(authored).toEqual(original)
})

it('retains an independently edited perpendicular segment at a shared corner', () => {
  const authored = [{ x: 100, y: 100, tangent: 0 }]
  const intent = prepareSegmentIntent(points, 1, authored, authored)

  expect(intent?.retained).toEqual(authored)
  expect(intent?.insertAt).toBe(0)
})

it('matches a covered preference by its projected position without preserving the covered value', () => {
  const authored = [{ x: 80, y: 50, tangent: Math.PI / 2 }]
  const effective = [{ x: 100, y: 50, tangent: Math.PI / 2 }]
  const intent = prepareSegmentIntent(points, 1, authored, effective)

  if (!intent) {
    throw new Error('Missing admitted intent')
  }

  expect(moveSegmentIntent(intent, { x: 50, y: 0 })).toEqual([
    { x: 150, y: 50, tangent: Math.PI / 2 }
  ])
})

it('rejects an additional preference at capacity but permits replacing an existing segment', () => {
  const full = Array.from({ length: MAX_ROUTE_WAYPOINTS }, () => ({
    x: 250,
    y: 200,
    tangent: 0
  }))

  expect(prepareSegmentIntent(points, 1, full, full)).toBeNull()
  const replacing = [...full.slice(1), { x: 100, y: 50, tangent: Math.PI / 2 }]
  const intent = prepareSegmentIntent(points, 1, replacing, replacing)

  expect(intent?.retained).toHaveLength(MAX_ROUTE_WAYPOINTS - 1)
})
