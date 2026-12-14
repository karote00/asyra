import { Box3, type Ray } from 'three'

/** Retained leaf bounds; each affected ancestor is reduced once before observation. */
export class SlotBounds {
  private capacity = 1

  private nodes = [new Box3(), new Box3()]

  private dirty = new Uint8Array(1)

  private depth = 0

  private readonly levels: number[][] = []

  grow(capacity: number) {
    if (capacity <= this.capacity) {
      return
    }

    const nodes = Array.from({ length: capacity * 2 }, () => new Box3())

    for (let i = 0; i < this.capacity; i++) {
      nodes[capacity + i].copy(this.nodes[this.capacity + i])
    }

    for (let i = capacity - 1; i > 0; i--) {
      nodes[i].copy(nodes[i * 2]).union(nodes[i * 2 + 1])
    }

    this.capacity = capacity
    this.nodes = nodes
    this.dirty = new Uint8Array(capacity)
    this.depth = Math.log2(capacity)
    this.levels.forEach((level) => {
      level.length = 0
    })
  }

  set(index: number, bounds: Box3) {
    let i = this.capacity + index
    let depth = this.depth - 1

    this.nodes[i].copy(bounds)
    while (i > 1) {
      i = Math.floor(i / 2)
      if (this.dirty[i]) {
        break
      }

      this.dirty[i] = 1
      ;(this.levels[depth] ??= []).push(i)
      depth--
    }
  }

  private flush() {
    for (let depth = this.levels.length - 1; depth >= 0; depth--) {
      const level = this.levels[depth]

      if (!level) {
        continue
      }

      for (const index of level) {
        this.dirty[index] = 0
        this.nodes[index]
          .copy(this.nodes[index * 2])
          .union(this.nodes[index * 2 + 1])
      }

      level.length = 0
    }
  }

  query(ray: Ray, visit: (slot: number) => void) {
    this.flush()

    const walk = (index: number) => {
      if (!ray.intersectsBox(this.nodes[index])) {
        return
      }

      if (index >= this.capacity) {
        visit(index - this.capacity)
      } else {
        walk(index * 2)
        walk(index * 2 + 1)
      }
    }

    walk(1)
  }

  get value() {
    this.flush()

    return this.nodes[1]
  }
}
