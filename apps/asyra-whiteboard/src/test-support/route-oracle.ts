import type { Rect } from '@asyra/utils'
import type { Point, RouteWaypoint } from '../domain/model'

export interface OracleObstacle {
  bounds: Rect
  margin: Rect
}
const directions = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1]
] as const

const contains = (point: Point, box: Rect) =>
  point.x > box.x &&
  point.x < box.x + box.width &&
  point.y > box.y &&
  point.y < box.y + box.height

/** Unit-lattice Dijkstra: independent vertices, collision oracle and queue. */
export function latticeRouteCost(
  start: Point,
  end: Point,
  guides: readonly RouteWaypoint[],
  obstacles: readonly OracleObstacle[],
  terminals: { start?: number; end?: number } = {}
): number {
  interface State {
    x: number
    y: number
    direction: number
    checkpoint: number
    cost: number
  }
  const pending: State[] = [
    { ...start, direction: terminals.start ?? 4, checkpoint: 0, cost: 0 }
  ]
  const costs = new Map<string, number>()
  let goal = Infinity

  const key = (s: State) => `${s.x},${s.y},${s.direction},${s.checkpoint}`

  costs.set(key(pending[0] as State), 0)

  while (pending.length) {
    pending.sort((a, b) => b.cost - a.cost)
    const state = pending.pop() as State

    if (costs.get(key(state)) !== state.cost) {
      continue
    }

    if (state.cost >= goal) {
      continue
    }

    const guide = guides[state.checkpoint]
    const atGuide = guide && state.x === guide.x && state.y === guide.y
    const nextCheckpoint = state.checkpoint + (atGuide ? 1 : 0)
    let axis: number | undefined

    if (atGuide && guide.tangent !== undefined) {
      axis =
        Math.abs(Math.cos(guide.tangent)) >= Math.abs(Math.sin(guide.tangent))
          ? 0
          : 1
    }

    if (
      state.x === end.x &&
      state.y === end.y &&
      nextCheckpoint === guides.length &&
      (axis === undefined ||
        state.direction % 2 === axis ||
        (terminals.end !== undefined && terminals.end % 2 === axis))
    ) {
      const delta =
        terminals.end === undefined || state.direction === 4
          ? 0
          : Math.abs(terminals.end - state.direction)
      const turns = Math.min(delta, 4 - delta)

      if (turns !== 2) {
        goal = Math.min(goal, state.cost + turns * 16)
      }
    }

    for (let direction = 0; direction < directions.length; direction++) {
      const delta = directions[direction] as readonly [number, number]
      const x = state.x + delta[0],
        y = state.y + delta[1]

      if (x < -2 || x > 14 || y < -2 || y > 14) {
        continue
      }

      if (
        axis !== undefined &&
        state.direction % 2 !== axis &&
        direction % 2 !== axis
      ) {
        continue
      }

      const turns =
        state.direction === 4
          ? 0
          : Math.min(
              Math.abs(direction - state.direction),
              4 - Math.abs(direction - state.direction)
            )

      if (turns === 2 && !(atGuide && guide.tangent === undefined)) {
        continue
      }

      const middle = { x: (x + state.x) / 2, y: (y + state.y) / 2 }

      if (
        obstacles.some(
          (o) => contains(middle, o.bounds) || contains({ x, y }, o.bounds)
        )
      ) {
        continue
      }

      const cost =
        state.cost +
        1 +
        turns * 16 +
        (obstacles.some((o) => contains(middle, o.margin)) ? 4 : 0)
      const candidate = { x, y, direction, checkpoint: nextCheckpoint, cost }

      if (cost >= (costs.get(key(candidate)) ?? Infinity)) {
        continue
      }

      costs.set(key(candidate), cost)
      pending.push(candidate)
    }
  }

  return goal
}

/** Integrate segment exposure by subdividing at every independent margin edge. */
export function independentRouteCost(
  points: readonly Point[],
  obstacles: readonly OracleObstacle[]
): number {
  let result = 0,
    previousDirection: number | undefined

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point,
      b = points[i] as Point

    if (a.x === b.x && a.y === b.y) {
      continue
    }

    const vertical = a.x === b.x

    if (!vertical && a.y !== b.y) {
      throw new Error('Non-cardinal oracle segment')
    }

    const horizontalDirection = b.x > a.x ? 0 : 2
    const verticalDirection = b.y > a.y ? 1 : 3
    const direction = vertical ? verticalDirection : horizontalDirection
    const lo = Math.min(vertical ? a.y : a.x, vertical ? b.y : b.x)
    const hi = Math.max(vertical ? a.y : a.x, vertical ? b.y : b.x)
    const cuts = [
      lo,
      hi,
      ...obstacles.flatMap((o) =>
        [o.bounds, o.margin].flatMap((box) =>
          vertical ? [box.y, box.y + box.height] : [box.x, box.x + box.width]
        )
      )
    ]
      .filter((x) => x >= lo && x <= hi)
      .sort((x, y) => x - y)

    for (let j = 1; j < cuts.length; j++) {
      const left = cuts[j - 1] as number,
        right = cuts[j] as number

      if (left === right) {
        continue
      }

      const point = vertical
        ? { x: a.x, y: (left + right) / 2 }
        : { x: (left + right) / 2, y: a.y }

      if (obstacles.some((o) => contains(point, o.bounds))) {
        throw new Error('Route crosses a hard obstacle')
      }

      result +=
        (right - left) *
        (obstacles.some((o) => contains(point, o.margin)) ? 5 : 1)
    }

    if (previousDirection !== undefined) {
      const turns = Math.abs(previousDirection - direction)

      result += Math.min(turns, 4 - turns) * 16
    }

    previousDirection = direction
  }

  return result
}
