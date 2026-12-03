import { expect, it } from 'vitest'
import { createValues, type BoardNode, type Point } from '../model'
import { arrowEndpoints, inversePoint } from '../geometry'
import { worldBounds } from '../bounds'
import { routeConnection, crossesObstacle } from '../routing'
import { BoundsIndex, expandBounds } from '../bounds-index'

const node = (
  id: string,
  kind: BoardNode['kind'],
  values: Partial<BoardNode> = {}
): BoardNode => ({ id, parentId: '', ...createValues(kind, values) })

function resolve(nodes: BoardNode[], arrow: BoardNode) {
  const map = new Map(nodes.map((n) => [n.id, n]))
  const index = new BoundsIndex()

  nodes.forEach((n) =>
    index.set(n.id, expandBounds(worldBounds(n), n.borderWidth / 2))
  )

  return routeConnection(arrow, map, arrowEndpoints(arrow, map), (bounds) =>
    index.query(bounds).flatMap((id) => {
      const bounds = index.get(id)

      return bounds ? [{ id, bounds }] : []
    })
  )
}

function assertAvoids(points: readonly Point[], obstacle: BoardNode) {
  const local = points.map((p) => inversePoint(obstacle, p))

  for (let i = 1; i < local.length; i++) {
    const a = local[i - 1],
      b = local[i]

    if (!a || !b) {
      throw new Error('Missing route segment')
    }

    expect(
      crossesObstacle(a, b, {
        x: 0,
        y: 0,
        width: obstacle.width,
        height: obstacle.height
      })
    ).toBe(false)
  }
}

it.each([0, Math.PI / 4, Math.PI / 2])(
  'avoids the source image and rotated target at %s radians',
  (rotation) => {
    const source = node('source', 'image', {
      x: 80,
      y: 150,
      width: 740,
      height: 1000,
      rotation
    })
    const target = node('target', 'rectangle', {
      x: 1600,
      y: 500,
      width: 400,
      height: 300,
      rotation
    })
    const arrow = node('arrow', 'arrow', {
      start: { targetId: source.id, u: 0.5, v: 0 },
      end: { targetId: target.id, u: 0, v: 0.5 }
    })
    const route = resolve([source, target], arrow)

    expect(route.blocked).toBe(false)
    expect(route.points.length).toBeGreaterThan(2)
    assertAvoids(route.points, source)
    assertAvoids(route.points, target)
  }
)

it('routes around multiple intervening bodies and places its label on a segment', () => {
  const source = node('source', 'rectangle', {
    x: 0,
    y: 0,
    width: 100,
    height: 100
  })
  const target = node('target', 'rectangle', {
    x: 900,
    y: 0,
    width: 100,
    height: 100
  })
  const obstacles = [
    node('a', 'note', { x: 250, y: -100, width: 100, height: 400 }),
    node('b', 'image', { x: 500, y: -300, width: 150, height: 400 })
  ]
  const arrow = node('arrow', 'arrow', {
    start: { targetId: source.id, u: 1, v: 0.5 },
    end: { targetId: target.id, u: 0, v: 0.5 }
  })
  const route = resolve([source, target, ...obstacles], arrow)

  expect(route.blocked).toBe(false)
  for (const obstacle of [source, target, ...obstacles]) {
    assertAvoids(route.points, obstacle)
  }

  expect(
    route.points.slice(1).some((b, i) => {
      const a = route.points[i]

      return (
        a &&
        ((a.x === b.x &&
          route.midpoint.x === a.x &&
          route.midpoint.y >= Math.min(a.y, b.y) &&
          route.midpoint.y <= Math.max(a.y, b.y)) ||
          (a.y === b.y &&
            route.midpoint.y === a.y &&
            route.midpoint.x >= Math.min(a.x, b.x) &&
            route.midpoint.x <= Math.max(a.x, b.x)))
      )
    })
  ).toBe(true)
})

it('reports an enclosed bound port and preserves deliberately free lines', () => {
  const source = node('source', 'rectangle', {
    x: 0,
    y: 0,
    width: 100,
    height: 100
  })
  const cover = node('cover', 'image', {
    x: 50,
    y: -50,
    width: 300,
    height: 300
  })
  const arrow = node('arrow', 'arrow', {
    points: [
      { x: 100, y: 50 },
      { x: 700, y: 50 }
    ],
    start: { targetId: source.id, u: 1, v: 0.5 }
  })

  expect(resolve([source, cover], arrow)).toMatchObject({
    blocked: true,
    points: []
  })
  expect(resolve([source, cover], { ...arrow, start: null }).points).toEqual(
    arrow.points
  )
})

it('queries local membership without inspecting a large unrelated scene and clears retired data', () => {
  const index = new BoundsIndex()

  for (let i = 0; i < 40000; i++) {
    index.set(String(i), {
      x: (i % 200) * 300,
      y: Math.floor(i / 200) * 300,
      width: 100,
      height: 100
    })
  }

  expect(index.query({ x: 0, y: 0, width: 120, height: 120 })).toEqual(['0'])
  expect(index.checks).toBeLessThan(5)
  index.set('0', { x: -1000, y: -1000, width: 100, height: 100 })
  expect(index.query({ x: 0, y: 0, width: 120, height: 120 })).toEqual([])
  index.delete('0')
  expect(index.query({ x: -1000, y: -1000, width: 120, height: 120 })).toEqual(
    []
  )
  index.clear()
  expect(index.query({ x: 0, y: 0, width: 1000000, height: 1000000 })).toEqual(
    []
  )
})
