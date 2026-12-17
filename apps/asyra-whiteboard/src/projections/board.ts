import { BoardTranslation, translateRoutes } from './board-translation'
import { LabelViewport } from './label-viewport'
import {
  prepareArrowPresentation,
  type ArrowPresentation
} from '../domain/arrow-label'
import { BoundsIndex, expandBounds } from '../domain/bounds-index'
import { blocksConnection } from '../domain/connections'
import { worldBounds } from '../domain/bounds'
import { routeConnection, type ConnectionRoute } from '../domain/routing'
import { createRoutingWork } from '../domain/routing-graph'
import { transformRouteWaypoint } from '../domain/route-waypoints'
import { prepareShape, type ShapePath } from '../domain/shape-path'
import { prepareLabel, type LabelLayout } from '../domain/text-layout'
import { EntityTypes } from '@asyra/utils'
import {
  arrowEndpoints,
  resolveAnchor,
  inversePoint,
  transformPoint
} from '../domain/geometry'
import type { Core, SharedPublication } from '@asyra/core'
import {
  BOARD_COMPONENT,
  BOARD_FRAME,
  DEFAULT_VALUES,
  type Point,
  type Anchor,
  type BoardNode
} from '../domain/model'

export class BoardProjection {
  readonly frameIds = new Set<string>()

  readonly nodes = new Map<string, BoardNode>()

  readonly paths = new Map<string, ShapePath>()

  readonly outlines = new Map<string, readonly Point[]>()

  readonly worldNodes = new Map<string, BoardNode>()

  private orderByParent = new Map<string, Map<string, number>>()

  orderBuilds = 0

  private children = new Map<string, Set<string>>()

  worldBuilds = 0

  outlineBuilds = 0

  labelBuilds = 0

  arrowPresentationBuilds = 0

  readonly arrowPresentations = new Map<string, ArrowPresentation>()

  private textLayouts = new Map<string, LabelLayout>()

  private textDrafts = new Map<string, string>()

  private ids: readonly string[] = []

  private ownerProperties = new Map<string, string[]>()

  private propertyOwners = new Map<string, string>()

  private listeners = new Map<string, Set<() => void>>()

  private members = new Set<() => void>()

  private dependents = new Map<string, Set<string>>()

  readonly geometry = new Map<string, readonly [Point, Point]>()

  readonly routes = new Map<string, ConnectionRoute>()

  readonly routingWork = createRoutingWork()

  private obstacles = new BoundsIndex()

  private routeBounds = new BoundsIndex()

  get routingChecks() {
    return this.obstacles.checks + this.routeBounds.checks
  }

  geometryBuilds = 0

  reads = 0

  readonly translation: BoardTranslation

  revision = 0

  readonly labelViewport: LabelViewport

  constructor(
    private core: Core,
    readonly definition: (
      type: string
    ) => import('../domain/extensions').NodeDefinition | undefined = () =>
      undefined
  ) {
    this.translation = new BoardTranslation(core)
    this.labelViewport = new LabelViewport(core, () => this.translation.offset)
  }

  getTextLayout(id: string) {
    return this.nodes.get(id)?.kind === 'arrow'
      ? this.arrowPresentations.get(id)?.label
      : this.textLayouts.get(id)
  }

  setTextDraft(id: string, text: string | undefined) {
    if (this.textDrafts.get(id) === text) {
      return
    }

    if (text === undefined) {
      this.textDrafts.delete(id)
    } else {
      this.textDrafts.set(id, text)
    }

    const node = this.nodes.get(id)

    if (!node) {
      return
    }

    const layout = this.prepareText(node)

    this.core.updateLocalComputedData([
      {
        elementId: id,
        values: {
          labelLayout: layout,
          editingText: text !== undefined
        }
      }
    ])
    this.prepareArrowText(id)

    this.labelViewport.track(
      id,
      this.worldNodes.get(id),
      this.getTextLayout(id)
    )
  }

  private prepareText(node: BoardNode) {
    const editing = this.textDrafts.has(node.id)
    const layout = prepareLabel(
      editing
        ? { ...node, text: this.textDrafts.get(node.id) as string }
        : node,
      this.core.measureText.bind(this.core),
      editing
    )

    this.textLayouts.set(node.id, layout)
    this.labelBuilds++

    return layout
  }

  private prepareArrowText(id: string, points?: Point[]) {
    const node = this.worldNodes.get(id),
      route = this.routes.get(id)

    if (!node || node.kind !== 'arrow' || !route) {
      return
    }

    const presentation = prepareArrowPresentation(
      points ?? route.points.map((p) => inversePoint(node, p)),
      this.textLayouts.get(id),
      node.labelPosition,
      node.borderWidth,
      this.textDrafts.has(id)
    )

    this.arrowPresentations.set(id, presentation)
    this.arrowPresentationBuilds++

    return presentation
  }

  getIds = () => this.ids

  get = (id: string) => this.nodes.get(id)

  subscribeIds = (fn: () => void) => {
    this.members.add(fn)

    return () => {
      this.members.delete(fn)
    }
  }

  subscribe = (id: string, fn: () => void) => {
    const set = this.listeners.get(id) ?? new Set()

    set.add(fn)
    this.listeners.set(id, set)

    return () => {
      set.delete(fn)
      if (!set.size) {
        this.listeners.delete(id)
      }
    }
  }

  previewConnection(
    start: Point,
    end: Point,
    source: Anchor | null,
    target: Anchor | null
  ) {
    return routeConnection(
      { start: source, end: target, borderWidth: DEFAULT_VALUES.borderWidth },
      this.worldNodes,
      [
        resolveAnchor(source, start, this.worldNodes, end, this.definition),
        resolveAnchor(target, end, this.worldNodes, start, this.definition)
      ],
      (bounds) => this.obstacles.queryEntries(bounds),
      [],
      this.routingWork
    )
  }

  arrowsForTargets(ids: ReadonlySet<string>) {
    const result = new Set<string>()

    for (const id of ids) {
      this.dependents.get(id)?.forEach((arrow) => result.add(arrow))
    }

    return [...result]
  }

  sortForPicking(ids: readonly string[]) {
    const paths = new Map<string, number[]>()

    const path = (id: string): number[] => {
      const cached = paths.get(id)

      if (cached) {
        return cached
      }

      const node = this.nodes.get(id)

      if (!node) {
        return []
      }

      const parentPath = this.nodes.has(node.parentId)
        ? path(node.parentId)
        : []
      const result = [
        ...parentPath,
        this.orderByParent.get(node.parentId)?.get(id) ?? 0
      ]

      paths.set(id, result)

      return result
    }

    return [...ids].sort((a, b) => {
      const pa = path(a),
        pb = path(b)

      for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
        const delta = pb[i] - pa[i]

        if (delta) {
          return delta
        }
      }

      return pb.length - pa.length
    })
  }

  private translateWorkspace(dx: number, dy: number) {
    for (const [id, node] of this.nodes) {
      this.worldNodes.set(id, node)
    }

    this.worldBuilds += this.nodes.size
    this.obstacles.translate(dx, dy)
    this.routeBounds.translate(dx, dy)
    this.labelViewport.translate(dx, dy)
    translateRoutes(this.routes, this.geometry, dx, dy)
    this.listeners.forEach((subscribers, id) => {
      if (this.nodes.has(id)) {
        subscribers.forEach((fn) => fn())
      }
    })
  }

  refresh(
    ids: readonly string[],
    fields = new Map<string, Set<string>>(),
    preview?: ReadonlyMap<string, Partial<BoardNode>>
  ) {
    let membership = false
    const arrows = new Set<string>()
    const labels = new Set<string>()

    if (ids.length) {
      this.translation.invalidate()
      this.revision++
    }

    const poses = new Set<string>()
    const obstacleChanges = new Set<string>()
    const orderedParents = new Set<string>()

    // Only a complete, flat, position-only publication can prove that
    // the relative geometry of every obstacle and endpoint is unchanged.
    let rigid = !preview && ids.length === this.nodes.size && ids.length > 0
    let dx = 0,
      dy = 0
    const workspaceId = rigid ? this.core.getCurrentWorkspaceId() : undefined

    for (const id of new Set(ids)) {
      const previous = this.nodes.get(id)
      const keys = fields.get(id)
      // Topology edits omit field keys. A pure translation can use the
      // preview rows or read only the two effective scalars on publication.
      let position = preview?.get(id)

      if (
        !preview &&
        previous &&
        keys?.size &&
        keys.size <= 2 &&
        Number(keys.has('x')) + Number(keys.has('y')) === keys.size
      ) {
        position = this.core.getElementComputedData(id, [
          'x',
          'y'
        ]) as Partial<BoardNode>
      }

      if (
        previous &&
        position?.x !== undefined &&
        position.y !== undefined &&
        (!preview || keys?.size === 2)
      ) {
        if (previous.x !== position.x || previous.y !== position.y) {
          if (rigid) {
            if (!poses.size) {
              dx = position.x - previous.x
              dy = position.y - previous.y
            }

            rigid =
              previous.parentId === workspaceId &&
              position.x - previous.x === dx &&
              position.y - previous.y === dy
          }

          this.nodes.set(id, { ...previous, x: position.x, y: position.y })
          poses.add(id)
        }

        continue
      }

      rigid = false
      this.reads++
      const data = this.core.getElementData(id)
      const before = Boolean(previous)

      if (!fields.has(id) || previous?.parentId !== data?.parentId) {
        if (previous) {
          orderedParents.add(previous.parentId)
        }

        if (data?.parentId) {
          orderedParents.add(data.parentId)
        }
      }

      if (
        data &&
        [BOARD_COMPONENT, BOARD_FRAME, EntityTypes.GROUP].includes(data.type)
      ) {
        const changedFields = fields.get(id)
        const selectedFields =
          previous && changedFields ? [...changedFields] : undefined
        const values = this.core.getElementComputedData(id, selectedFields)
        const node = {
          id,
          ...DEFAULT_VALUES,
          ...previous,
          ...values,
          parentId: data.parentId,
          ...(data.type === EntityTypes.GROUP ? { kind: 'group' } : {})
        } as BoardNode

        if (previous?.parentId !== node.parentId) {
          if (previous) {
            this.children.get(previous.parentId)?.delete(id)
          }

          const children = this.children.get(node.parentId) ?? new Set<string>()

          children.add(id)
          this.children.set(node.parentId, children)
        }

        this.nodes.set(id, node)
        if (node.kind === 'frame') {
          this.frameIds.add(id)
        } else {
          this.frameIds.delete(id)
        }

        const prepared: {
          shapeOutline?: Point[]
          labelLayout?: LabelLayout
        } = {}

        if (
          !previous ||
          ['kind', 'nodeType', 'width', 'height', 'radius'].some(
            (key) =>
              previous[key as keyof BoardNode] !== node[key as keyof BoardNode]
          )
        ) {
          if (!['arrow', 'draw', 'group', 'text'].includes(node.kind)) {
            const shape = prepareShape(
              node,
              this.definition(node.nodeType)?.polygon
            )

            prepared.shapeOutline = shape.shapeOutline
            this.paths.set(id, shape.shapePath)
            this.outlines.set(id, shape.shapeOutline)
            this.outlineBuilds++
          }
        }

        if (
          !previous ||
          ['kind', 'text', 'fontSize', 'width', 'height', 'verticalAlign'].some(
            (key) =>
              previous[key as keyof BoardNode] !== node[key as keyof BoardNode]
          )
        ) {
          prepared.labelLayout = this.prepareText(node)
        }

        if (
          node.kind === 'arrow' &&
          (!previous ||
            prepared.labelLayout ||
            previous.labelPosition !== node.labelPosition ||
            previous.borderWidth !== node.borderWidth)
        ) {
          labels.add(id)
        }

        if (Object.keys(prepared).length) {
          this.core.updateLocalComputedData([
            { elementId: id, values: prepared }
          ])
        }

        const geometryChanged =
          !previous ||
          previous.parentId !== node.parentId ||
          ['x', 'y', 'width', 'height', 'rotation'].some(
            (key) =>
              previous[key as keyof BoardNode] !== node[key as keyof BoardNode]
          )
        const bindingChanged =
          !previous ||
          !changedFields ||
          ['start', 'end', 'points', 'waypoints'].some((key) =>
            changedFields.has(key)
          )

        if (
          !previous ||
          geometryChanged ||
          previous.kind !== node.kind ||
          previous.borderWidth !== node.borderWidth
        ) {
          obstacleChanges.add(id)
        }

        if (geometryChanged) {
          poses.add(id)
        }

        if (
          previous &&
          (previous.kind !== node.kind || previous.radius !== node.radius)
        ) {
          this.dependents.get(id)?.forEach((arrow) => arrows.add(arrow))
        }

        if (
          node.kind === 'arrow' &&
          (geometryChanged ||
            bindingChanged ||
            previous?.borderWidth !== node.borderWidth)
        ) {
          for (const endpoint of [previous?.start, previous?.end]) {
            if (endpoint) {
              this.dependents.get(endpoint.targetId)?.delete(id)
            }
          }

          for (const endpoint of [node.start, node.end]) {
            if (!endpoint) {
              continue
            }

            const set =
              this.dependents.get(endpoint.targetId) ?? new Set<string>()

            set.add(id)
            this.dependents.set(endpoint.targetId, set)
          }

          arrows.add(id)
        }

        const properties = Object.values(data.props ?? {}).filter(
          (value): value is string => typeof value === 'string'
        )

        this.ownerProperties.set(id, properties)
        for (const propertyId of properties) {
          if (typeof propertyId === 'string') {
            this.propertyOwners.set(propertyId, id)
          }
        }
      } else {
        this.nodes.delete(id)
        this.frameIds.delete(id)
        this.worldNodes.delete(id)
        this.geometry.delete(id)
        this.routes.delete(id)
        this.arrowPresentations.delete(id)
        this.textLayouts.delete(id)
        this.textDrafts.delete(id)
        this.routeBounds.delete(id)
        obstacleChanges.add(id)
        this.paths.delete(id)
        this.outlines.delete(id)
        if (previous) {
          this.children.get(previous.parentId)?.delete(id)
        }

        this.children.get(id)?.forEach((child) => poses.add(child))
        this.children.delete(id)
        for (const propertyId of this.ownerProperties.get(id) ?? []) {
          this.propertyOwners.delete(propertyId)
        }

        this.ownerProperties.delete(id)

        this.dependents.get(id)?.forEach((arrow) => arrows.add(arrow))
        for (const endpoint of [previous?.start, previous?.end]) {
          if (endpoint) {
            this.dependents.get(endpoint.targetId)?.delete(id)
          }
        }
      }

      membership ||= before !== this.nodes.has(id)
    }

    if (rigid && poses.size === this.nodes.size) {
      this.translateWorkspace(dx, dy)

      return
    }

    const addDescendants = (id: string) => {
      this.children.get(id)?.forEach((child) => {
        if (!poses.has(child)) {
          poses.add(child)
          addDescendants(child)
        }
      })
    }

    for (const id of poses) {
      addDescendants(id)
    }

    const pending = new Set(poses)

    const projectWorld = (id: string): BoardNode | undefined => {
      const node = this.nodes.get(id)

      if (!node) {
        return undefined
      }

      if (!pending.has(id)) {
        return this.worldNodes.get(id)
      }

      pending.delete(id)
      const parent = pending.has(node.parentId)
        ? projectWorld(node.parentId)
        : this.worldNodes.get(node.parentId)
      const world = parent
        ? {
            ...node,
            ...transformPoint(parent, node),
            rotation: parent.rotation + node.rotation
          }
        : node

      this.worldNodes.set(id, world)
      this.worldBuilds++
      this.dependents.get(id)?.forEach((arrow) => arrows.add(arrow))
      if (node.kind === 'arrow') {
        arrows.add(id)
      }

      return world
    }

    for (const id of poses) {
      projectWorld(id)
    }

    for (const id of ids) {
      const node = this.nodes.get(id),
        world = this.worldNodes.get(id)

      if (node && world && !poses.has(id)) {
        this.worldNodes.set(id, {
          ...node,
          x: world.x,
          y: world.y,
          rotation: world.rotation
        })
      }
    }

    for (const id of obstacleChanges.size
      ? new Set([...poses, ...obstacleChanges])
      : poses) {
      const before = this.obstacles.get(id)
      const node = this.worldNodes.get(id)
      const after =
        node && blocksConnection(node)
          ? expandBounds(worldBounds(node), node.borderWidth / 2)
          : undefined

      if (before) {
        this.routeBounds.collectIds(before, arrows)
      }

      if (after) {
        this.obstacles.set(id, after)
        this.routeBounds.collectIds(after, arrows)
      } else {
        this.obstacles.delete(id)
      }
    }

    this.refreshArrows(arrows, labels)

    for (const parent of orderedParents) {
      const data = this.core.getElementData(parent)

      if (data && 'children' in data && Array.isArray(data.children)) {
        this.orderByParent.set(
          parent,
          new Map(data.children.map((id, index) => [id, index]))
        )
        this.orderBuilds++
      } else {
        this.orderByParent.delete(parent)
      }
    }

    for (const id of new Set([...ids, ...poses, ...arrows])) {
      const world = this.worldNodes.get(id)

      this.labelViewport.track(id, world, this.getTextLayout(id))
      this.listeners.get(id)?.forEach((fn) => fn())
    }

    if (membership) {
      this.ids = [...this.nodes.keys()]
      this.members.forEach((fn) => fn())
    }
  }

  private refreshArrows(arrows: Set<string>, labels: Set<string>) {
    const arrowUpdates: {
      elementId: string
      values: { resolvedPoints: Point[] }
    }[] = []

    for (const id of arrows) {
      const node = this.worldNodes.get(id)

      if (!node || node.kind !== 'arrow') {
        continue
      }

      const resolved = arrowEndpoints(node, this.worldNodes, this.definition)

      this.geometry.set(id, resolved)
      const route = routeConnection(
        node,
        this.worldNodes,
        resolved,
        (bounds) => this.obstacles.queryEntries(bounds),
        node.waypoints.map((point) => transformRouteWaypoint(node, point)),
        this.routingWork
      )

      this.routes.set(id, route)
      if (node.start || node.end) {
        this.routeBounds.set(id, route.influence)
      } else {
        this.routeBounds.delete(id)
      }

      // Subscribers read routes alongside the node. Publish a new snapshot
      // only when there is an actual reader of this derived revision.
      if (this.listeners.has(id)) {
        const local = this.nodes.get(id)

        if (local) {
          this.nodes.set(id, { ...local })
        }
      }

      const points = route.points.map((point) => inversePoint(node, point))

      this.geometryBuilds++
      this.prepareArrowText(id, points)
      // Core owns the local geometry. The presentation is a derived view
      // shared by the strategy, selection overlay, fit and hit testing.
      arrowUpdates.push({ elementId: id, values: { resolvedPoints: points } })
    }

    for (const id of labels) {
      if (!arrows.has(id)) {
        this.prepareArrowText(id)
      }
    }

    if (arrowUpdates.length) {
      this.core.updateLocalComputedData(arrowUpdates)
    }
  }

  initialize() {
    this.refresh(this.core.getAllElementData().map((item) => item.elementId))
  }

  publication(publication: SharedPublication) {
    const ids = new Set<string>()
    const fields = new Map<string, Set<string>>()
    const sceneIds = new Set<string>()

    for (const slice of publication.slices) {
      for (const batch of slice.batches) {
        for (const delivery of batch.deliveries) {
          if (batch.channel === 'sceneTree') {
            const payload = delivery.payload as {
              moves?: { elementId: string }[]
              entries?: { data: { id: string } }[]
              removed?: { elementId: string }[]
              data?: { id?: string }
            }

            for (const move of payload.moves ?? []) {
              sceneIds.add(move.elementId)
            }

            for (const entry of payload.entries ?? []) {
              sceneIds.add(entry.data.id)
            }

            for (const entry of payload.removed ?? []) {
              sceneIds.add(entry.elementId)
            }

            if (payload.data?.id) {
              sceneIds.add(payload.data.id)
            }
          }

          for (const id of delivery.orderedIds) {
            if (batch.channel === 'sceneTree') {
              ids.add(id)
            }

            if (batch.channel === 'props') {
              const owner = this.propertyOwners.get(id)

              if (owner) {
                ids.add(owner)
                const payload = delivery.payload as { key?: string }

                if (typeof payload.key === 'string') {
                  const keys = fields.get(owner) ?? new Set<string>()

                  keys.add(payload.key)
                  fields.set(owner, keys)
                }
              }
            }
          }
        }
      }
    }

    for (const id of sceneIds) {
      ids.add(id)
      fields.delete(id)
    }

    this.refresh([...ids], fields)
  }

  dispose() {
    this.translation.dispose()
    this.labelViewport.dispose()
    this.listeners.clear()
    this.members.clear()
    this.nodes.clear()
    this.propertyOwners.clear()
    this.ownerProperties.clear()
    this.frameIds.clear()
    this.dependents.clear()
    this.geometry.clear()
    this.routes.clear()
    this.arrowPresentations.clear()
    this.textLayouts.clear()
    this.textDrafts.clear()
    this.obstacles.clear()
    this.routeBounds.clear()
    this.paths.clear()
    this.outlines.clear()
    this.worldNodes.clear()
    this.children.clear()
    this.orderByParent.clear()
  }
}
