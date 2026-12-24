import type { Rect } from '@asyra/utils'

const CELL_SIZE = 256
const MAX_CELLS = 4096

export function intersects(a: Rect, b: Rect) {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  )
}

export function expandBounds(box: Rect, amount: number): Rect {
  return {
    x: box.x - amount,
    y: box.y - amount,
    width: box.width + amount * 2,
    height: box.height + amount * 2
  }
}

type CellKey = number | string

// Two signed 26-bit cell coordinates fit exactly in an integer Number.
// The string representation remains disjoint for coordinates beyond this range.
function cellKey(x: number, y: number): CellKey {
  const half = 2 ** 25

  return x >= -half && x < half && y >= -half && y < half
    ? x * (half * 2) + y
    : `${x}:${y}`
}

function cellRange(box: Rect) {
  const left = Math.floor(box.x / CELL_SIZE),
    right = Math.floor((box.x + box.width) / CELL_SIZE)
  const top = Math.floor(box.y / CELL_SIZE),
    bottom = Math.floor((box.y + box.height) / CELL_SIZE)

  if ((right - left + 1) * (bottom - top + 1) > MAX_CELLS) {
    return null
  }

  return { left, right, top, bottom }
}

function cells(box: Rect): CellKey[] | null {
  const range = cellRange(box)

  if (!range) {
    return null
  }

  const { left, right, top, bottom } = range
  const result: CellKey[] = []

  for (let x = left; x <= right; x++) {
    for (let y = top; y <= bottom; y++) {
      result.push(cellKey(x, y))
    }
  }

  return result
}

interface Entry {
  id: string
  bounds: Rect
  cells: CellKey[] | null
  visited: number
}

/** Projection-owned spatial membership, updated from admitted world-pose deltas. */
export class BoundsIndex {
  private entries = new Map<string, Entry>()

  private buckets = new Map<CellKey, Set<Entry>>()

  private large = new Set<Entry>()

  private queryId = 0

  private offsetX = 0

  private offsetY = 0

  // Buckets stay in index space when the entire workspace moves.
  translate(dx: number, dy: number) {
    this.offsetX += dx
    this.offsetY += dy
  }

  private shifted(bounds: Rect, sign: number) {
    return this.offsetX || this.offsetY
      ? {
          ...bounds,
          x: bounds.x + sign * this.offsetX,
          y: bounds.y + sign * this.offsetY
        }
      : bounds
  }

  get size() {
    return this.entries.size
  }

  checks = 0

  clear() {
    this.offsetX = this.offsetY = 0
    this.entries.clear()
    this.buckets.clear()
    this.large.clear()
  }

  get(id: string) {
    const box = this.entries.get(id)?.bounds

    return box && this.shifted(box, 1)
  }

  set(id: string, bounds: Rect) {
    bounds = this.shifted(bounds, -1)
    const existing = this.entries.get(id)
    const keys = cells(bounds)

    if (
      existing &&
      keys &&
      existing.cells?.length === keys.length &&
      keys.every((key, index) => existing.cells?.[index] === key)
    ) {
      existing.bounds = bounds

      return
    }

    if (existing) {
      this.delete(id)
    }

    const entry = { id, bounds, cells: keys, visited: 0 }

    this.entries.set(id, entry)
    if (!keys) {
      this.large.add(entry)
    } else {
      for (const key of keys) {
        let bucket = this.buckets.get(key)

        if (!bucket) {
          bucket = new Set<Entry>()
          this.buckets.set(key, bucket)
        }

        bucket.add(entry)
      }
    }
  }

  delete(id: string) {
    const entry = this.entries.get(id)

    if (!entry) {
      return
    }

    this.large.delete(entry)
    for (const key of entry.cells ?? []) {
      const bucket = this.buckets.get(key)

      bucket?.delete(entry)
      if (!bucket?.size) {
        this.buckets.delete(key)
      }
    }

    this.entries.delete(id)
  }

  // The same entry belongs to every occupied cell. Visit a candidate once
  // across both regions without invalidating the gap between them.
  private visit(
    bounds: Rect,
    collect: (id: string, box: Rect) => void,
    other?: Rect
  ) {
    if (!this.entries.size) {
      return
    }

    bounds = this.shifted(bounds, -1)
    const next = other && this.shifted(other, -1)
    const stamp = ++this.queryId

    const check = (entry: Entry) => {
      if (entry.visited === stamp) {
        return
      }

      entry.visited = stamp
      this.checks++
      if (
        intersects(bounds, entry.bounds) ||
        (next && intersects(next, entry.bounds))
      ) {
        collect(entry.id, entry.bounds)
      }
    }

    const first = cellRange(bounds)
    const second = next && cellRange(next)

    if (!first || second === null) {
      this.entries.forEach(check)

      return
    }

    const scan = ({
      left,
      right,
      top,
      bottom
    }: NonNullable<ReturnType<typeof cellRange>>) => {
      for (let x = left; x <= right; x++) {
        for (let y = top; y <= bottom; y++) {
          this.buckets.get(cellKey(x, y))?.forEach(check)
        }
      }
    }

    this.large.forEach(check)
    scan(first)
    if (
      second &&
      (first.left !== second.left ||
        first.right !== second.right ||
        first.top !== second.top ||
        first.bottom !== second.bottom)
    ) {
      scan(second)
    }
  }

  collectIds(bounds: Rect, ids: Set<string>, other?: Rect) {
    this.visit(bounds, (id) => ids.add(id), other)
  }

  queryEntries(bounds: Rect) {
    const rows: { id: string; bounds: Rect }[] = []

    this.visit(bounds, (id, box) =>
      rows.push({ id, bounds: this.shifted(box, 1) })
    )

    return rows
  }

  query(bounds: Rect) {
    const ids: string[] = []

    this.visit(bounds, (id) => ids.push(id))

    return ids
  }
}
