import type { Rect } from '@asyra/utils'
import type { Point } from './model'
import type { ConnectionObstacle } from './routing'

export const CLEARANCE = 16
export const EPSILON = 1e-7

export function inside(p: Point, r: Rect) {
  return (
    p.x > r.x + EPSILON &&
    p.x < r.x + r.width - EPSILON &&
    p.y > r.y + EPSILON &&
    p.y < r.y + r.height - EPSILON
  )
}

export function crossesObstacle(a: Point, b: Point, r: Rect): boolean {
  let lo = 0,
    hi = 1

  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, r.x + EPSILON, r.x + r.width - EPSILON],
    [a.y, b.y - a.y, r.y + EPSILON, r.y + r.height - EPSILON]
  ] as const) {
    if (Math.abs(delta) < EPSILON) {
      if (start <= min || start >= max) {
        return false
      }
    } else {
      const t1 = (min - start) / delta,
        t2 = (max - start) / delta

      lo = Math.max(lo, Math.min(t1, t2))
      hi = Math.min(hi, Math.max(t1, t2))
      if (hi <= lo) {
        return false
      }
    }
  }

  return hi > lo && hi > EPSILON && lo < 1 - EPSILON
}

interface SearchEntry {
  key: number
  x: number
  y: number
  direction: number
  cost: number
  rank: number
}

export function orthogonalPath(
  start: Point,
  end: Point,
  obstacles: readonly ConnectionObstacle[]
): Point[] | null {
  if (obstacles.some((o) => inside(start, o.bounds) || inside(end, o.bounds))) {
    return null
  }

  const xs = [
    ...new Set([
      start.x,
      end.x,
      ...obstacles.flatMap((o) => [o.bounds.x, o.bounds.x + o.bounds.width])
    ])
  ].sort((a, b) => a - b)
  const ys = [
    ...new Set([
      start.y,
      end.y,
      ...obstacles.flatMap((o) => [o.bounds.y, o.bounds.y + o.bounds.height])
    ])
  ].sort((a, b) => a - b)
  const costs = new Map<number, number>(),
    previous = new Map<number, number>()
  const entries = new Map<number, SearchEntry>()
  const heap: SearchEntry[] = []

  const key = (x: number, y: number, direction: number) =>
    (y * xs.length + x) * 3 + direction

  const push = (entry: SearchEntry) => {
    heap.push(entry)
    let i = heap.length - 1

    while (i > 0) {
      const parent = Math.floor((i - 1) / 2),
        value = heap[parent]

      if (!value || value.rank <= entry.rank) {
        break
      }

      heap[i] = value
      i = parent
    }

    heap[i] = entry
  }

  const pop = () => {
    const first = heap[0],
      last = heap.pop()

    if (heap.length && last) {
      let i = 0

      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1
        const right = heap[child + 1],
          left = heap[child]

        if (right && left && right.rank < left.rank) {
          child++
        }

        const next = heap[child]

        if (!next || next.rank >= last.rank) {
          break
        }

        heap[i] = next
        i = child
      }

      heap[i] = last
    }

    return first
  }

  const vertex = (ix: number, iy: number): Point => {
    const x = xs[ix],
      y = ys[iy]

    if (x === undefined || y === undefined) {
      throw new Error('Missing connection vertex')
    }

    return { x, y }
  }

  const initial = {
    x: xs.indexOf(start.x),
    y: ys.indexOf(start.y),
    direction: 2,
    cost: 0,
    rank: 0,
    key: 0
  }

  initial.key = key(initial.x, initial.y, initial.direction)
  costs.set(initial.key, 0)
  entries.set(initial.key, initial)
  push(initial)
  while (heap.length) {
    const current = pop()

    if (!current || current.cost !== costs.get(current.key)) {
      continue
    }

    const a = vertex(current.x, current.y)

    if (a.x === end.x && a.y === end.y) {
      const result = [end]
      let cursor = current.key

      while (previous.has(cursor)) {
        const parent = previous.get(cursor)
        const entry = parent === undefined ? undefined : entries.get(parent)

        if (!entry) {
          throw new Error('Incomplete connection path')
        }

        result.push(vertex(entry.x, entry.y))
        cursor = entry.key
      }

      return result.reverse()
    }

    for (const [dx, dy, direction] of [
      [-1, 0, 0],
      [1, 0, 0],
      [0, -1, 1],
      [0, 1, 1]
    ] as const) {
      const ix = current.x + dx,
        iy = current.y + dy
      const x = xs[ix],
        y = ys[iy]

      if (x === undefined || y === undefined) {
        continue
      }

      const b = { x, y }

      if (obstacles.some((o) => crossesObstacle(a, b, o.bounds))) {
        continue
      }

      const cost =
        current.cost +
        Math.abs(x - a.x) +
        Math.abs(y - a.y) +
        (current.direction !== 2 && direction !== current.direction
          ? CLEARANCE
          : 0)
      const id = key(ix, iy, direction)

      if (cost >= (costs.get(id) ?? Infinity)) {
        continue
      }

      const entry = {
        key: id,
        x: ix,
        y: iy,
        direction,
        cost,
        rank: cost + Math.abs(x - end.x) + Math.abs(y - end.y)
      }

      costs.set(id, cost)
      entries.set(id, entry)
      previous.set(id, current.key)
      push(entry)
    }
  }

  return null
}
