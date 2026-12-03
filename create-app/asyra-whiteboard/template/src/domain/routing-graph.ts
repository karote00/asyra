import type { Rect } from '@asyra/utils'
import type { Point } from './model'
import { DIRECTIONS, EPSILON, MARGIN_COST } from './route-geometry'

export interface RouteObstacle {
  id: string
  body: Rect
  bounds: Rect
  margin: Rect
}

export interface RoutingWork {
  graphBuilds: number
  intervalBuilds: number
  obstacleReads: number
  edgeBuilds: number
  settledStates: number
}

export function createRoutingWork(): RoutingWork {
  return {
    graphBuilds: 0,
    intervalBuilds: 0,
    obstacleReads: 0,
    edgeBuilds: 0,
    settledStates: 0
  }
}

type Interval = readonly [number, number]

function merge(intervals: Interval[]): Interval[] {
  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const result: [number, number][] = []

  for (const [lo, hi] of intervals) {
    const previous = result.at(-1)

    if (previous && lo <= previous[1]) {
      previous[1] = Math.max(previous[1], hi)
    } else {
      result.push([lo, hi])
    }
  }

  return result
}

/** One immutable obstacle admission; rows, columns and edges prepare on demand. */
export class RoutingGraph {
  readonly xs: number[]

  readonly ys: number[]

  readonly size: number

  private xIndex: Map<number, number>

  private yIndex: Map<number, number>

  private lines = new Map<number, { hard: Interval[]; margin: Interval[] }>()

  private edges = new Map<number, number>()

  constructor(
    points: readonly Point[],
    centers: readonly Point[],
    private obstacles: readonly RouteObstacle[],
    readonly work: RoutingWork
  ) {
    work.graphBuilds++
    const rectangles = obstacles.flatMap((o) => [o.bounds, o.margin])

    this.xs = [
      ...new Set(
        [...points, ...centers]
          .map((p) => p.x)
          .concat(rectangles.flatMap((r) => [r.x, r.x + r.width]))
      )
    ].sort((a, b) => a - b)
    this.ys = [
      ...new Set(
        [...points, ...centers]
          .map((p) => p.y)
          .concat(rectangles.flatMap((r) => [r.y, r.y + r.height]))
      )
    ].sort((a, b) => a - b)
    this.size = this.xs.length * this.ys.length
    this.xIndex = new Map(this.xs.map((x, i) => [x, i]))
    this.yIndex = new Map(this.ys.map((y, i) => [y, i]))
  }

  vertex(point: Point): number {
    const x = this.xIndex.get(point.x),
      y = this.yIndex.get(point.y)

    if (x === undefined || y === undefined) {
      throw new Error('Missing route vertex')
    }

    return y * this.xs.length + x
  }

  point(vertex: number): Point {
    const x = this.xs[vertex % this.xs.length]
    const y = this.ys[Math.floor(vertex / this.xs.length)]

    if (x === undefined || y === undefined) {
      throw new Error('Invalid route vertex')
    }

    return { x, y }
  }

  private line(vertical: boolean, index: number) {
    const key = index * 2 + Number(vertical)
    const existing = this.lines.get(key)

    if (existing) {
      return existing
    }

    this.work.intervalBuilds++
    const fixed = vertical ? this.xs[index] : this.ys[index]

    if (fixed === undefined) {
      throw new Error('Missing route line')
    }

    const intervals = (field: 'bounds' | 'margin') =>
      merge(
        this.obstacles.flatMap((o) => {
          const box = o[field]
          const start = vertical ? box.x : box.y
          const extent = vertical ? box.width : box.height

          if (fixed <= start + EPSILON || fixed >= start + extent - EPSILON) {
            return []
          }

          const lo = vertical ? box.y : box.x

          return [[lo, lo + (vertical ? box.height : box.width)] as const]
        })
      )

    const value = { hard: intervals('bounds'), margin: intervals('margin') }

    this.lines.set(key, value)

    return value
  }

  neighbor(
    vertex: number,
    direction: number
  ): { vertex: number; cost: number } | null {
    const delta = DIRECTIONS[direction]

    if (!delta) {
      return null
    }

    const x = vertex % this.xs.length,
      y = Math.floor(vertex / this.xs.length)
    const ix = x + delta.x,
      iy = y + delta.y

    if (ix < 0 || iy < 0 || ix >= this.xs.length || iy >= this.ys.length) {
      return null
    }

    const next = iy * this.xs.length + ix
    const vertical = delta.y !== 0
    const key = Math.min(vertex, next) * 2 + Number(vertical)
    let cost = this.edges.get(key)

    if (cost === undefined) {
      this.work.edgeBuilds++
      const a = this.point(vertex),
        b = this.point(next)
      const lo = vertical ? Math.min(a.y, b.y) : Math.min(a.x, b.x)
      const hi = vertical ? Math.max(a.y, b.y) : Math.max(a.x, b.x)
      const line = this.line(vertical, vertical ? x : y)

      if (
        line.hard.some(
          ([start, end]) => lo < end - EPSILON && hi > start + EPSILON
        )
      ) {
        cost = Infinity
      } else {
        const exposure = line.margin.reduce(
          (sum, [start, end]) =>
            sum + Math.max(0, Math.min(hi, end) - Math.max(lo, start)),
          0
        )

        cost = hi - lo + MARGIN_COST * exposure
      }

      this.edges.set(key, cost)
    }

    return Number.isFinite(cost) ? { vertex: next, cost } : null
  }
}
