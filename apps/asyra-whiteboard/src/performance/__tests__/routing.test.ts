import { expect, it, vi } from 'vitest'
import { createValues, type BoardNode } from '../../domain/model'
import { BoundsIndex, expandBounds } from '../../domain/bounds-index'
import { createRoutingWork } from '../../domain/routing-graph'
import { routeConnection } from '../../domain/routing'
import { independentRouteCost } from '../../test-support/route-oracle'

const node = (
  id: string,
  x: number,
  y: number,
  width = 100,
  height = 100
): BoardNode => ({
  id,
  parentId: '',
  ...createValues('rectangle', { x, y, width, height })
})

function report(
  name: string,
  samples: number[],
  work: ReturnType<typeof createRoutingWork>
) {
  const sorted = [...samples].sort((a, b) => a - b)
  const p95 = sorted[Math.floor((sorted.length - 1) * 0.95)] ?? 0

  process.stdout.write(
    JSON.stringify({
      case: name,
      environment: `${process.platform}-${process.arch}`,
      runtime: process.version,
      samples: sorted.length,
      medianMs: sorted[Math.floor(sorted.length / 2)],
      p95Ms: p95,
      maxMs: sorted.at(-1),
      work
    }) + '\n'
  )
  // This is a runaway guard across local/CI machines; deterministic work and
  // correctness assertions carry the performance contract, not a universal FPS.
  expect(Math.max(...samples)).toBeLessThan(1000)
}

it('routes local edits against 40000 indexed obstacles without scanning the scene', () => {
  const index = new BoundsIndex()

  for (let i = 0; i < 40000; i++) {
    index.set(String(i), {
      x: (i % 200) * 300 - 1,
      y: Math.floor(i / 200) * 300 - 1,
      width: 102,
      height: 102
    })
  }

  const nodes = new Map([
    ['0', node('0', 0, 0)],
    ['1', node('1', 300, 0)]
  ])
  const scan = vi.spyOn(nodes, 'values')
  const work = createRoutingWork(),
    samples: number[] = []
  const before = index.checks

  for (let frame = 0; frame < 40; frame++) {
    const start = performance.now()
    const route = routeConnection(
      {
        start: { targetId: '0', u: 1, v: 0.5 },
        end: { targetId: '1', u: 0, v: 0.5 },
        borderWidth: 2
      },
      nodes,
      [
        { x: 100, y: 50 },
        { x: 300, y: 50 }
      ],
      (bounds) =>
        index.query(bounds).flatMap((id) => {
          const value = index.get(id)

          return value ? [{ id, bounds: value }] : []
        }),
      [{ x: 200, y: 60 + frame * 2, tangent: 0 }],
      work
    )

    samples.push(performance.now() - start)
    expect(route.blocked).toBe(false)
    expect(route.points[0]).toEqual({ x: 100, y: 50 })
    expect(route.points.at(-1)).toEqual({ x: 300, y: 50 })
  }

  expect(scan).not.toHaveBeenCalled()
  expect(work.graphBuilds).toBe(40)
  expect(work.obstacleReads).toBe(80)
  expect(index.checks - before).toBeLessThan(400)
  expect(work.settledStates).toBeLessThan(40000)
  report('indexed-routing-40000', samples, work)
})

it('bounds dense obstacle and ordered-preference work while preserving hard clearance', () => {
  const source = node('source', -100, 200, 40, 60),
    target = node('target', 600, 200, 40, 60)
  const nodes = new Map([
    [source.id, source],
    [target.id, target]
  ])
  const bodies = Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    bounds: {
      x: (i % 10) * 50 - 1,
      y: Math.floor(i / 10) * 50 - 1,
      width: 32,
      height: 32
    }
  }))
  const obstacles = [
    { id: source.id, bounds: { x: -101, y: 199, width: 42, height: 62 } },
    { id: target.id, bounds: { x: 599, y: 199, width: 42, height: 62 } },
    ...bodies
  ]
  const work = createRoutingWork(),
    samples: number[] = []
  const oracle = bodies.map((body) => ({
    bounds: expandBounds(body.bounds, 1),
    margin: expandBounds(body.bounds, 17)
  }))

  for (let frame = 0; frame < 20; frame++) {
    const started = performance.now()
    const route = routeConnection(
      {
        start: { targetId: source.id, u: 1, v: 0.5 },
        end: { targetId: target.id, u: 0, v: 0.5 },
        borderWidth: 2
      },
      nodes,
      [
        { x: -60, y: 230 },
        { x: 600, y: 230 }
      ],
      () => obstacles,
      [
        { x: -30, y: -40 - frame, tangent: 0 },
        { x: 500, y: -40 - frame, tangent: 0 },
        { x: 550, y: 500, tangent: Math.PI / 2 },
        { x: 500, y: 550, tangent: 0 },
        { x: -30, y: 550, tangent: 0 }
      ],
      work
    )

    samples.push(performance.now() - started)
    expect(route.blocked).toBe(false)
    expect(() => independentRouteCost(route.points, oracle)).not.toThrow()
  }

  expect(work.graphBuilds).toBe(20)
  expect(work.obstacleReads).toBe(102 * 20)
  expect(work.intervalBuilds).toBeLessThan(200 * 20)
  expect(work.edgeBuilds).toBeLessThan(30000 * 20)
  expect(work.settledStates).toBeLessThan(150000 * 20)
  report('dense-routing-100-obstacles-5-preferences', samples, work)
}, 30000)
