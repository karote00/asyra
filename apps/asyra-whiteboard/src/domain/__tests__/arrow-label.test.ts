import { expect, it } from 'vitest'
import { prepareArrowPresentation, routePosition } from '../arrow-label'
import { crossesObstacle } from '../routing'
import { createValues, validatePatch } from '../model'

const layout = {
  text: 'Label',
  x: 0,
  y: 0,
  width: 40,
  height: 20,
  lineHeight: 20
}

it('cuts a genuine transparent gap and retains dash phase through a label', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 300, y: 0 }
  ]
  const result = prepareArrowPresentation(points, layout, 0.5, 2)

  expect(result.label).toMatchObject({ x: 130, y: -10 })
  expect(result.paths).toEqual([
    {
      points: [
        { x: 0, y: 0 },
        { x: 125, y: 0 }
      ],
      offset: 0
    },
    {
      points: [
        { x: 175, y: 0 },
        { x: 300, y: 0 }
      ],
      offset: 175
    }
  ])
})
it('clips every segment at an elbow and projects dragging to normalized arc length', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 200 }
  ]
  const result = prepareArrowPresentation(points, layout, 1 / 3, 2)

  for (const path of result.paths) {
    for (let i = 1; i < path.points.length; i++) {
      const a = path.points[i - 1],
        b = path.points[i]

      if (a && b) {
        expect(
          crossesObstacle(a, b, { x: 75, y: -13, width: 50, height: 26 })
        ).toBe(false)
      }
    }
  }

  expect(routePosition(points, { x: 140, y: 140 })).toBeCloseTo(0.8)
  expect(routePosition(points, { x: -50, y: 0 })).toBe(0)
  expect(routePosition(points, { x: 100, y: 500 })).toBe(1)
})
it('validates the persisted normalized label position and defaults it to the middle', () => {
  expect(createValues('arrow').labelPosition).toBe(0.5)
  for (const labelPosition of [-1, 2, Infinity, NaN, '0.5']) {
    expect(() => validatePatch({ labelPosition })).toThrow()
  }

  expect(validatePatch({ labelPosition: 0.75 })).toEqual({
    labelPosition: 0.75
  })
})

it('orients the head along the last visible leg while a terminal leg collapses', () => {
  const tip = { x: 100, y: 100 }
  const path = [{ x: 200, y: 100 }, tip]

  const head = (points: typeof path) =>
    prepareArrowPresentation(points, undefined, 0.5, 2).head

  expect(head([...path, tip])).toEqual(head(path))
  expect(head([tip, tip])).toEqual([])
})
