import { expect, it } from 'vitest'
import { createValues, type BoardNode } from '../model'
import { arrowEndpoints, inversePoint, transformPoint } from '../geometry'

it.each(['rectangle', 'ellipse'] as const)(
  'projects interior %s bindings to the perimeter under rotation',
  (kind) => {
    const target: BoardNode = {
      id: 'target',
      parentId: '',
      ...createValues(kind, {
        x: 300,
        y: 200,
        width: 200,
        height: 100,
        radius: 0,
        rotation: 0.7
      })
    }
    const arrow: BoardNode = {
      id: 'arrow',
      parentId: '',
      ...createValues('arrow', {
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 10 }
        ],
        end: { targetId: target.id, u: 0.7, v: 0.3 }
      })
    }
    const end = inversePoint(
      target,
      arrowEndpoints(arrow, new Map([[target.id, target]]))[1]
    )
    const x = (end.x - 100) / 100,
      y = (end.y - 50) / 50

    expect(
      kind === 'ellipse' ? x * x + y * y : Math.max(Math.abs(x), Math.abs(y))
    ).toBeCloseTo(1, 8)
  }
)

it('projects a corner binding onto the rounded perimeter instead of its bounds corner', () => {
  const target: BoardNode = {
    id: 'target',
    parentId: '',
    ...createValues('rectangle', { width: 100, height: 100, radius: 20 })
  }
  const arrow: BoardNode = {
    id: 'arrow',
    parentId: '',
    ...createValues('arrow', { end: { targetId: target.id, u: 1, v: 0 } })
  }
  const p = arrowEndpoints(arrow, new Map([[target.id, target]]))[1]

  expect(Math.hypot(p.x - 80, p.y - 20)).toBeCloseTo(20, 8)
})

it('resolves a center binding toward the opposite endpoint', () => {
  const target: BoardNode = {
    id: 'target',
    parentId: '',
    ...createValues('ellipse', { x: 200, y: 100, width: 200, height: 100 })
  }
  const source = transformPoint(target, { x: -100, y: 50 })
  const arrow: BoardNode = {
    id: 'arrow',
    parentId: '',
    ...createValues('arrow', {
      points: [source, { x: 300, y: 150 }],
      end: { targetId: target.id, u: 0.5, v: 0.5 }
    })
  }

  expect(arrowEndpoints(arrow, new Map([[target.id, target]]))[1]).toEqual({
    x: 200,
    y: 150
  })
})
