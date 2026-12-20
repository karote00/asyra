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

function cells(box: Rect): string[] | null {
  const left = Math.floor(box.x / CELL_SIZE),
    right = Math.floor((box.x + box.width) / CELL_SIZE)
  const top = Math.floor(box.y / CELL_SIZE),
    bottom = Math.floor((box.y + box.height) / CELL_SIZE)

  if ((right - left + 1) * (bottom - top + 1) > MAX_CELLS) {
    return null
  }

  const result: string[] = []

  for (let x = left; x <= right; x++) {
    for (let y = top; y <= bottom; y++) {
      result.push(`${x}:${y}`)
    }
  }

  return result
}

/** Projection-owned spatial membership, updated from admitted world-pose deltas. */
export class BoundsIndex {
  private entries = new Map<
    string,
    { bounds: Rect; cells: string[] | null; visited: number }
  >()

  private buckets = new Map<string, Set<string>>()

  private large = new Set<string>()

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

    this.entries.set(id, { bounds, cells: keys, visited: 0 })
    if (!keys) {
      this.large.add(id)
    } else {
      for (const key of keys) {
        const bucket = this.buckets.get(key) ?? new Set<string>()

        bucket.add(id)
        this.buckets.set(key, bucket)
      }
    }
  }

  delete(id: string) {
    const entry = this.entries.get(id)

    if (!entry) {
      return
    }

    this.large.delete(id)
    for (const key of entry.cells ?? []) {
      const bucket = this.buckets.get(key)

      bucket?.delete(id)
      if (!bucket?.size) {
        this.buckets.delete(key)
      }
    }

    this.entries.delete(id)
  }

  // A query stamp de-duplicates candidates across cells without allocating
  // a Set per moving obstacle. Visitors only append to the caller's result.
  private visit(bounds: Rect, collect: (id: string, box: Rect) => void) {
    if (!this.entries.size) {
      return
    }

    bounds = this.shifted(bounds, -1)
    const keys = cells(bounds)
    const stamp = ++this.queryId

    const check = (id: string) => {
      const entry = this.entries.get(id)

      if (!entry || entry.visited === stamp) {
        return
      }

      entry.visited = stamp
      this.checks++
      if (intersects(bounds, entry.bounds)) {
        collect(id, entry.bounds)
      }
    }

    if (!keys) {
      this.entries.forEach((_, id) => check(id))

      return
    }

    this.large.forEach(check)
    for (const key of keys) {
      this.buckets.get(key)?.forEach(check)
    }
  }

  collectIds(bounds: Rect, ids: Set<string>) {
    this.visit(bounds, (id) => ids.add(id))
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
