import type { BoardNode } from '../domain/model'

// One retained presentation per element. A snapshot handed to a subscriber
// must never change under it. Unobserved frames need only two scalar writes.
export class ProjectedNode {
  world?: BoardNode

  private exposed = false

  constructor(public local: BoardNode) {}

  replace(node: BoardNode) {
    this.local = node
    this.exposed = false
  }

  snapshot(world: boolean) {
    if (world && this.world) {
      return this.world
    }

    this.exposed = true

    return this.local
  }

  translate(dx: number, dy: number) {
    if (this.exposed) {
      this.replace({ ...this.local })
    }

    this.local.x += dx
    this.local.y += dy
  }

  refreshContent() {
    const pose = this.world

    if (pose) {
      this.world = {
        ...this.local,
        x: pose.x,
        y: pose.y,
        rotation: pose.rotation
      }
    }
  }
}

// Both views share membership, order and root identity. Only descendants
// have a distinct world pose.
export class ProjectedNodes implements ReadonlyMap<string, BoardNode> {
  constructor(
    private readonly rows: ReadonlyMap<string, ProjectedNode>,
    private readonly world: boolean
  ) {}

  // For a synchronous calculation only. Use get() when retaining a snapshot.
  read(id: string): Readonly<BoardNode> | undefined {
    const row = this.rows.get(id)

    return this.world && row?.world ? row.world : row?.local
  }

  get size() {
    return this.rows.size
  }

  get(id: string) {
    return this.rows.get(id)?.snapshot(this.world)
  }

  has(id: string) {
    return this.rows.has(id)
  }

  keys() {
    return this.rows.keys()
  }

  *values(): MapIterator<BoardNode> {
    for (const row of this.rows.values()) {
      yield row.snapshot(this.world)
    }
  }

  *entries(): MapIterator<[string, BoardNode]> {
    for (const node of this.values()) {
      yield [node.id, node]
    }
  }

  [Symbol.iterator]() {
    return this.entries()
  }

  forEach(
    callback: (
      value: BoardNode,
      key: string,
      map: ReadonlyMap<string, BoardNode>
    ) => void,
    thisArg?: unknown
  ) {
    for (const node of this.values()) {
      callback.call(thisArg, node, node.id, this)
    }
  }
}
