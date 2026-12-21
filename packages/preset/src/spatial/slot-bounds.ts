import { Box3, type Ray } from 'three'

/** Exact per-instance bounds. Reduce each affected ancestor once per observation.
 * A flat array keeps both dense coordinate updates and sparse edits local. */
export class SlotBounds {
  private capacity = 1

  private nodes = this.empty(2)

  private readonly root = new Box3()

  private dirty = new Uint8Array(1)

  private depth = 0

  private readonly levels: number[][] = []

  private empty(length: number) {
    const nodes = new Float64Array(6 * length)

    for (let i = 0; i < nodes.length; i += 6) {
      nodes[i] = nodes[i + 1] = nodes[i + 2] = Infinity
      nodes[i + 3] = nodes[i + 4] = nodes[i + 5] = -Infinity
    }

    return nodes
  }

  private reduce(index: number) {
    const n = this.nodes,
      k = index * 6,
      i = k * 2

    n[k] = Math.min(n[i], n[i + 6])
    n[k + 1] = Math.min(n[i + 1], n[i + 7])
    n[k + 2] = Math.min(n[i + 2], n[i + 8])
    n[k + 3] = Math.max(n[i + 3], n[i + 9])
    n[k + 4] = Math.max(n[i + 4], n[i + 10])
    n[k + 5] = Math.max(n[i + 5], n[i + 11])
  }

  grow(capacity: number) {
    if (capacity <= this.capacity) {
      return
    }

    const nodes = this.empty(capacity * 2)

    nodes.set(this.nodes.subarray(this.capacity * 6), capacity * 6)
    this.capacity = capacity
    this.nodes = nodes
    for (let i = capacity - 1; i > 0; i--) {
      this.reduce(i)
    }

    this.dirty = new Uint8Array(capacity)
    this.depth = Math.log2(capacity)
    this.levels.length = 0
  }

  private mark(index: number) {
    let depth = this.depth - 1

    for (let i = (this.capacity + index) >> 1; i > 0; i >>= 1) {
      if (this.dirty[i]) {
        break
      }

      this.dirty[i] = 1
      ;(this.levels[depth] ??= []).push(i)
      depth--
    }
  }

  set(index: number, bounds: Box3) {
    const offset = (this.capacity + index) * 6

    bounds.min.toArray(this.nodes, offset)
    bounds.max.toArray(this.nodes, offset + 3)
    this.mark(index)
  }

  setAxes(
    index: number,
    linear: Float64Array,
    axes: readonly number[],
    positions: Float64Array
  ) {
    const n = this.nodes,
      k = index * 6,
      i = this.capacity * 6 + k

    for (const axis of axes) {
      const value = positions[3 * index + axis]

      n[i + axis] = linear[k + axis] + value
      n[i + axis + 3] = linear[k + axis + 3] + value
    }

    this.mark(index)
  }

  private flush() {
    for (let d = this.levels.length - 1; d >= 0; d--) {
      const level = this.levels[d]

      if (!level) {
        continue
      }

      for (const i of level) {
        this.dirty[i] = 0
        this.reduce(i)
      }

      level.length = 0
    }
  }

  private read(index: number, box: Box3) {
    box.min.fromArray(this.nodes, index * 6)
    box.max.fromArray(this.nodes, index * 6 + 3)

    return box
  }

  query(ray: Ray, visit: (slot: number) => void) {
    this.flush()
    const box = new Box3()

    const walk = (i: number) => {
      if (!ray.intersectsBox(this.read(i, box))) {
        return
      }

      if (i >= this.capacity) {
        visit(i - this.capacity)
      } else {
        walk(i * 2)
        walk(i * 2 + 1)
      }
    }

    walk(1)
  }

  get value() {
    this.flush()

    return this.read(1, this.root)
  }
}
