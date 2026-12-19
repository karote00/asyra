import type { BoardReaders } from './board-fields'
import type { Rect } from '@asyra/utils'
import { BoundsIndex, expandBounds } from '../domain/bounds-index'
import { worldBounds } from '../domain/bounds'
import { blocksConnection } from '../domain/connections'
import type { ConnectionRoute } from '../domain/routing'
import type { BoardNode, Point } from '../domain/model'

// Obstacle bounds include the authored stroke and must be current before a
// render frame. The render picking index cannot provide that guarantee.
export class ConnectionIndex {
  private readonly targets = new Map<string, Set<string>>()

  private readonly dependents = new Map<string, Set<string>>()

  collect(id: string, arrows: Set<string>) {
    this.dependents.get(id)?.forEach((arrow) => arrows.add(arrow))
  }

  bind(id: string, node?: BoardNode) {
    for (const target of this.targets.get(id) ?? []) {
      const arrows = this.dependents.get(target)

      arrows?.delete(id)
      if (!arrows?.size) {
        this.dependents.delete(target)
      }
    }

    this.targets.delete(id)
    if (!node) {
      return
    }

    for (const anchor of [node.start, node.end]) {
      if (!anchor) {
        continue
      }

      const arrows = this.dependents.get(anchor.targetId) ?? new Set<string>()

      arrows.add(id)
      this.dependents.set(anchor.targetId, arrows)
      const targets = this.targets.get(id) ?? new Set<string>()

      targets.add(anchor.targetId)
      this.targets.set(id, targets)
    }
  }

  private obstacles?: BoundsIndex

  private readonly influences = new BoundsIndex()

  readonly geometry = new Map<string, readonly [Point, Point]>()

  readonly routes = new Map<string, ConnectionRoute>()

  constructor(private world: BoardReaders['worldNodes']) {}

  get hasSpatialWork() {
    return this.routes.size > 0 || this.obstacles !== undefined
  }

  get checks() {
    return (this.obstacles?.checks ?? 0) + this.influences.checks
  }

  query(bounds: Rect) {
    if (!this.obstacles) {
      this.obstacles = new BoundsIndex()
      for (const id of this.world.keys()) {
        const node = this.world.read(id)

        if (node && blocksConnection(node)) {
          this.obstacles.set(
            id,
            expandBounds(worldBounds(node), node.borderWidth / 2)
          )
        }
      }
    }

    return this.obstacles.queryEntries(bounds)
  }

  record(node: BoardNode, route: ConnectionRoute) {
    this.routes.set(node.id, route)
    if (node.start || node.end) {
      this.influences.set(node.id, route.influence)
    } else {
      this.influences.delete(node.id)
    }
  }

  remove(id: string) {
    this.geometry.delete(id)
    this.routes.delete(id)
    this.influences.delete(id)
  }

  // Invalidate both the space vacated by a body and the space it enters.
  // An index built for a first preview can be retired on the next movement
  // if no bound connector needs incremental updates.
  update(ids: Iterable<string>, dirty: Set<string>) {
    if (!this.influences.size) {
      this.obstacles = undefined

      return
    }

    const index = this.obstacles

    if (!index) {
      return
    }

    for (const id of ids) {
      const before = index.get(id)

      if (before) {
        this.influences.collectIds(before, dirty)
      }

      const node = this.world.read(id)

      if (node && blocksConnection(node)) {
        const after = expandBounds(worldBounds(node), node.borderWidth / 2)

        index.set(id, after)
        this.influences.collectIds(after, dirty)
      } else if (before) {
        index.delete(id)
      }
    }
  }

  // Choose the smaller set of spatial updates. This only changes index
  // coordinates. Core has already applied every individual element change.
  translate(
    moved: ReadonlySet<string>,
    exceptions: ReadonlySet<string> | undefined,
    dx: number,
    dy: number
  ) {
    const dirty = new Set<string>()

    if (exceptions) {
      this.obstacles?.translate(dx, dy)
      this.influences.translate(dx, dy)
      this.update(exceptions, dirty)
      for (const id of exceptions) {
        this.collect(id, dirty)
        if (this.routes.has(id)) {
          dirty.add(id)
        }
      }

      for (const [id, route] of this.routes) {
        if (!dirty.has(id)) {
          this.shift(id, route, dx, dy)
        }
      }
    } else {
      this.update(moved.keys(), dirty)
      for (const id of moved.keys()) {
        this.collect(id, dirty)
      }

      for (const id of moved.keys()) {
        const route = this.routes.get(id)

        if (!route) {
          continue
        }

        const node = this.world.read(id)

        if (!node) {
          throw new Error('Missing route owner')
        }

        const bound = node.start || node.end
        const next = {
          ...route.influence,
          x: route.influence.x + dx,
          y: route.influence.y + dy
        }

        // In a sparse move, stationary bodies have no change event. Inspect
        // both influence regions before reusing any obstacle-dependent path.
        if (
          (node.start && !moved.has(node.start.targetId)) ||
          (node.end && !moved.has(node.end.targetId)) ||
          (bound &&
            !node.waypoints[0]?.manual &&
            [route.influence, next].some((area) =>
              this.query(area).some((body) => !moved.has(body.id))
            ))
        ) {
          dirty.add(id)
          continue
        }

        dirty.delete(id)
        this.shift(id, route, dx, dy)
        if (bound) {
          this.influences.set(id, next)
        }
      }
    }

    return dirty
  }

  private shift(id: string, route: ConnectionRoute, dx: number, dy: number) {
    const move = <T extends { x: number; y: number }>(p: T): T => ({
      ...p,
      x: p.x + dx,
      y: p.y + dy
    })

    const endpoints = this.geometry.get(id)

    if (endpoints) {
      this.geometry.set(id, [move(endpoints[0]), move(endpoints[1])])
    }

    this.routes.set(id, {
      ...route,
      points: route.points.map(move),
      midpoint: move(route.midpoint),
      preferences: route.preferences.map(move),
      influence: move(route.influence)
    })
  }

  clear() {
    this.targets.clear()
    this.dependents.clear()
    this.obstacles = undefined
    this.influences.clear()
    this.routes.clear()
    this.geometry.clear()
  }
}
