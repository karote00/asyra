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
  private entries = new Map<string, { bounds: Rect; cells: string[] | null }>()

  private buckets = new Map<string, Set<string>>()

  private large = new Set<string>()

  checks = 0

  clear() {
    this.entries.clear()
    this.buckets.clear()
    this.large.clear()
  }

  get(id: string) {
    return this.entries.get(id)?.bounds
  }

  set(id: string, bounds: Rect) {
    this.delete(id)
    const keys = cells(bounds)

    this.entries.set(id, { bounds, cells: keys })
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

  query(bounds: Rect): string[] {
    const keys = cells(bounds)
    const candidates = keys ? new Set(this.large) : new Set(this.entries.keys())

    for (const key of keys ?? []) {
      this.buckets.get(key)?.forEach((id) => candidates.add(id))
    }

    return [...candidates].filter((id) => {
      const entry = this.entries.get(id)

      this.checks++

      return entry && intersects(bounds, entry.bounds)
    })
  }
}
