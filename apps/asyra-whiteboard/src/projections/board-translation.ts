import type { BoardReaders } from './board-fields'
import type { Rect } from '@asyra/utils'
import { BoundsIndex, expandBounds } from '../domain/bounds-index'
import { worldBounds } from '../domain/bounds'
import { blocksConnection } from '../domain/connections'
import type { ConnectionRoute } from '../domain/routing'
import type { BoardNode, Point } from '../domain/model'

type Endpoints = readonly [Point, Point]

interface Placement {
  route: ConnectionRoute
  endpoints: Endpoints
  x: number
  y: number
}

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

  private readonly placements = new Map<string, Placement>()

  private offsetX = 0

  private offsetY = 0

  readonly geometry = { get: (id: string) => this.worldRoute(id)?.endpoints }

  readonly routes = this.routeView()

  private routeView() {
    const entries = this.placements

    return {
      get: (id: string) => this.worldRoute(id)?.route,

      has: (id: string) => entries.has(id),

      get size() {
        return entries.size
      },

      [Symbol.iterator]: () => this.routeEntries()
    }
  }

  private *routeEntries() {
    for (const [id, item] of this.placements) {
      yield [id, this.materialize(item).route] as const
    }
  }

  // Positions in Core and the rendered local path are already current.
  // A reader of world geometry shares the same immutable result with hit
  // testing and handles until the next actual change of coordinates.
  private worldRoute(id: string) {
    const item = this.placements.get(id)

    return item && this.materialize(item)
  }

  private materialize(item: Placement) {
    if (item.x === this.offsetX && item.y === this.offsetY) {
      return item
    }

    const dx = this.offsetX - item.x,
      dy = this.offsetY - item.y

    const move = <T extends { x: number; y: number }>(p: T): T => ({
      ...p,
      x: p.x + dx,
      y: p.y + dy
    })

    const { endpoints, route } = item

    item.endpoints = [move(endpoints[0]), move(endpoints[1])]
    item.route = {
      blocked: route.blocked,
      points: route.points.map(move),
      midpoint: move(route.midpoint),
      preferences: route.preferences.map(move),
      influence: move(route.influence)
    }
    item.x = this.offsetX
    item.y = this.offsetY

    return item
  }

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
      for (const node of this.world.sceneValues()) {
        if (blocksConnection(node)) {
          this.obstacles.set(
            node.id,
            expandBounds(worldBounds(node), node.borderWidth / 2)
          )
        }
      }
    }

    return this.obstacles.queryEntries(bounds)
  }

  record(node: BoardNode, endpoints: Endpoints, route: ConnectionRoute) {
    this.placements.set(node.id, {
      route,
      endpoints,
      x: this.offsetX,
      y: this.offsetY
    })
    if (node.start || node.end) {
      this.influences.set(node.id, route.influence)
    } else {
      this.influences.delete(node.id)
    }
  }

  remove(id: string) {
    this.placements.delete(id)
    this.influences.delete(id)
  }

  // Invalidate both the space vacated by a body and the space it enters.
  // An index built for a first preview can be retired on the next movement
  // if no bound connector needs incremental updates.
  update(ids: Iterable<string>, dirty: Set<string>, read = this.world.read) {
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

      const node = read(id)

      if (node && blocksConnection(node)) {
        const after = expandBounds(worldBounds(node), node.borderWidth / 2)

        index.set(id, after)
        if (before) {
          this.influences.collectIds(before, dirty, after)
        } else {
          this.influences.collectIds(after, dirty)
        }
      } else if (before) {
        this.influences.collectIds(before, dirty)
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
    dy: number,
    read = this.world.read
  ) {
    const dirty = new Set<string>()

    if (exceptions) {
      this.obstacles?.translate(dx, dy)
      this.influences.translate(dx, dy)
      this.update(exceptions, dirty, read)
      for (const id of exceptions) {
        this.collect(id, dirty)
        if (this.routes.has(id)) {
          dirty.add(id)
        }
      }

      // All stationary or obstructed routes are already dirty. Their
      // fresh solves are recorded at the new origin in this same dispatch.
      this.offsetX += dx
      this.offsetY += dy
    } else {
      this.update(moved.keys(), dirty, read)
      for (const id of moved.keys()) {
        this.collect(id, dirty)
      }

      for (const id of moved.keys()) {
        const item = this.placements.get(id)

        if (!item) {
          continue
        }

        const node = read(id)

        if (!node) {
          throw new Error('Missing route owner')
        }

        const bound = node.start || node.end
        const area = item.route.influence
        const before = {
          ...area,
          x: area.x + (this.offsetX - item.x),
          y: area.y + (this.offsetY - item.y)
        }
        const next = { ...before, x: before.x + dx, y: before.y + dy }

        // In a sparse move, stationary bodies have no change event. Inspect
        // both influence regions before reusing any obstacle-dependent path.
        if (
          (node.start && !moved.has(node.start.targetId)) ||
          (node.end && !moved.has(node.end.targetId)) ||
          (bound &&
            !node.waypoints[0]?.manual &&
            [before, next].some((area) =>
              this.query(area).some((body) => !moved.has(body.id))
            ))
        ) {
          dirty.add(id)
          continue
        }

        dirty.delete(id)
        item.x -= dx
        item.y -= dy
        if (bound) {
          this.influences.set(id, next)
        }
      }
    }

    return dirty
  }

  clear() {
    this.targets.clear()
    this.dependents.clear()
    this.obstacles = undefined
    this.influences.clear()
    this.placements.clear()
    this.offsetX = this.offsetY = 0
  }
}
