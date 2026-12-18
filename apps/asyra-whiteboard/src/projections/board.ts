import { ProjectedNodes, ProjectedNode } from './projected-nodes'
import { ConnectionIndex } from './board-translation'
import { observeBoard, type AppliedFields } from './board-events'
import { LabelViewport } from './label-viewport'
import {
  prepareArrowPresentation,
  type ArrowPresentation
} from '../domain/arrow-label'
import { routeConnection } from '../domain/routing'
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
import type { Core } from '@asyra/core'
import {
  BOARD_COMPONENT,
  BOARD_FRAME,
  DEFAULT_VALUES,
  type Point,
  type Anchor,
  type BoardNode
} from '../domain/model'

const boardFields = Object.keys(DEFAULT_VALUES)

export class BoardProjection {
  readonly frameIds = new Set<string>()

  private readonly rows = new Map<string, ProjectedNode>()

  readonly nodes = new ProjectedNodes(this.rows, false)

  readonly paths = new Map<string, ShapePath>()

  readonly outlines = new Map<string, readonly Point[]>()

  readonly worldNodes = new ProjectedNodes(this.rows, true)

  private orderByParent = new Map<string, Map<string, number>>()

  orderBuilds = 0

  worldBuilds = 0

  outlineBuilds = 0

  labelBuilds = 0

  arrowPresentationBuilds = 0

  readonly arrowPresentations = new Map<string, ArrowPresentation>()

  private textLayouts = new Map<string, LabelLayout>()

  private textDrafts = new Map<string, string>()

  private ids: readonly string[] = []

  private subscription?: ReturnType<typeof observeBoard>

  private listeners = new Map<string, Set<() => void>>()

  private members = new Set<() => void>()

  private dependents = new Map<string, Set<string>>()

  private readonly connections = new ConnectionIndex(this.worldNodes)

  readonly geometry = this.connections.geometry

  readonly routes = this.connections.routes

  readonly routingWork = createRoutingWork()

  get routingChecks() {
    return this.connections.checks
  }

  geometryBuilds = 0

  reads = 0

  revision = 0

  readonly labelViewport: LabelViewport

  constructor(
    private core: Core,
    readonly definition: (
      type: string
    ) => import('../domain/extensions').NodeDefinition | undefined = () =>
      undefined
  ) {
    this.labelViewport = new LabelViewport(core)
  }

  getTextLayout(id: string) {
    return this.nodes.read(id)?.kind === 'arrow'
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

    const node = this.nodes.read(id)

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
      (bounds) => this.connections.query(bounds),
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

  private siblingIndex(parent: string, id: string) {
    let order = this.orderByParent.get(parent)

    if (!order) {
      const count = this.core.getElementMetadata(parent)?.childCount

      if (!count) {
        return 0
      }

      const { elementIds } = this.core.getElementChildren(parent, 0, count)

      order = new Map(elementIds.map((child, index) => [child, index]))
      this.orderByParent.set(parent, order)
      this.orderBuilds++
    }

    return order.get(id) ?? 0
  }

  sortForPicking(ids: readonly string[]) {
    const paths = new Map<string, number[]>()

    const path = (id: string): number[] => {
      const cached = paths.get(id)

      if (cached) {
        return cached
      }

      const node = this.nodes.read(id)

      if (!node) {
        return []
      }

      const parentPath = this.nodes.has(node.parentId)
        ? path(node.parentId)
        : []
      const result = [...parentPath, this.siblingIndex(node.parentId, id)]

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

  translate(moved: ReadonlyMap<string, ProjectedNode>, dx: number, dy: number) {
    this.revision++
    for (const row of moved.values()) {
      row.translate(dx, dy)
    }

    this.worldBuilds += moved.size
    let stationary: Set<string> | undefined

    if (moved.size > this.nodes.size - moved.size) {
      stationary = new Set()
      if (moved.size !== this.nodes.size) {
        for (const id of this.nodes.keys()) {
          if (!moved.has(id)) {
            stationary.add(id)
          }
        }
      }

      this.labelViewport.translate(dx, dy)
    }

    const arrows = this.connections.translate(
      moved,
      stationary,
      dx,
      dy,
      this.dependents
    )

    this.refreshArrows(arrows, new Set())
    for (const id of stationary ?? moved.keys()) {
      if (!arrows.has(id)) {
        this.labelViewport.track(
          id,
          this.worldNodes.read(id),
          this.getTextLayout(id)
        )
      }
    }

    for (const id of arrows) {
      this.labelViewport.track(
        id,
        this.worldNodes.get(id),
        this.getTextLayout(id)
      )
    }

    if (this.listeners.size < moved.size) {
      for (const [id, callbacks] of this.listeners) {
        if (moved.has(id) || arrows.has(id)) {
          callbacks.forEach((fn) => fn())
        }
      }
    } else {
      for (const id of moved.keys()) {
        this.listeners.get(id)?.forEach((fn) => fn())
      }

      for (const id of arrows) {
        if (!moved.has(id)) {
          this.listeners.get(id)?.forEach((fn) => fn())
        }
      }
    }
  }

  refresh(ids: readonly string[], fields = new Map<string, AppliedFields>()) {
    const preparedRows: {
      elementId: string
      values: { shapeOutline?: Point[]; labelLayout?: LabelLayout }
    }[] = []
    let membership = false
    const arrows = new Set<string>()
    const labels = new Set<string>()

    if (ids.length) {
      this.revision++
    }

    const poses = new Set<string>()
    const obstacleChanges = new Set<string>()
    const orderedParents = new Set<string>()

    for (const id of ids) {
      const row = this.rows.get(id)
      const previous = row?.local
      const before = Boolean(previous)
      const detail = previous && fields.get(id)
      const data = detail ? undefined : this.core.getElementMetadata(id)

      this.reads++
      if (!detail) {
        if (previous) {
          orderedParents.add(previous.parentId)
        }

        if (data?.parentId) {
          orderedParents.add(data.parentId)
        }
      }

      if (
        detail ||
        (data &&
          [BOARD_COMPONENT, BOARD_FRAME, EntityTypes.GROUP].includes(data.type))
      ) {
        const values = detail
          ? detail.values
          : this.core.getElementComputedData(id, boardFields)
        const records = detail?.records
        const node = {
          id,
          ...(detail ? previous : DEFAULT_VALUES),
          ...values,
          ...(records?.size
            ? this.core.getElementComputedData(id, [...records])
            : undefined),
          parentId: data ? data.parentId : previous?.parentId,
          ...(data?.type === EntityTypes.GROUP ? { kind: 'group' } : {})
        } as BoardNode

        if (row) {
          row.replace(node)
        } else {
          this.rows.set(id, new ProjectedNode(node))
        }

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
          labels.add(id)
        }

        if (
          node.kind === 'arrow' &&
          previous &&
          (previous.labelPosition !== node.labelPosition ||
            previous.borderWidth !== node.borderWidth)
        ) {
          labels.add(id)
        }

        if (Object.keys(prepared).length) {
          preparedRows.push({ elementId: id, values: prepared })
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
          !detail ||
          ['start', 'end', 'points', 'waypoints'].some(
            (key) =>
              Object.hasOwn(detail.values, key) || detail.records?.has(key)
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
      } else {
        this.rows.delete(id)
        this.orderByParent.delete(id)
        this.frameIds.delete(id)
        this.connections.remove(id)
        this.arrowPresentations.delete(id)
        this.textLayouts.delete(id)
        this.textDrafts.delete(id)
        obstacleChanges.add(id)
        this.paths.delete(id)
        this.outlines.delete(id)
        this.dependents.get(id)?.forEach((arrow) => arrows.add(arrow))
        for (const endpoint of [previous?.start, previous?.end]) {
          if (endpoint) {
            this.dependents.get(endpoint.targetId)?.delete(id)
          }
        }
      }

      membership ||= before !== this.nodes.has(id)
    }

    for (const parent of orderedParents) {
      this.orderByParent.delete(parent)
    }

    if (preparedRows.length) {
      this.core.updateLocalComputedData(preparedRows)
    }

    // Read children from the accepted hierarchy, including reparenting and
    // restored subtrees. Leaf moves do not need hierarchy reads.
    for (const id of poses) {
      const node = this.nodes.read(id)

      if (node?.kind !== 'group' && node?.kind !== 'frame') {
        continue
      }

      const count = this.core.getElementMetadata(id)?.childCount

      if (count) {
        for (const child of this.core.getElementChildren(id, 0, count)
          .elementIds) {
          poses.add(child)
        }
      }
    }

    const pending = new Set(poses)

    const projectWorld = (id: string): BoardNode | undefined => {
      const row = this.rows.get(id)

      if (!row) {
        return undefined
      }

      const node = row.local

      if (!pending.has(id)) {
        return this.worldNodes.get(id)
      }

      pending.delete(id)
      const parent = pending.has(node.parentId)
        ? projectWorld(node.parentId)
        : this.worldNodes.read(node.parentId)
      const world = parent
        ? {
            ...node,
            ...transformPoint(parent, node),
            rotation: parent.rotation + node.rotation
          }
        : node

      row.world = parent ? world : undefined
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
      if (!poses.has(id)) {
        this.rows.get(id)?.refreshContent()
      }
    }

    for (const id of obstacleChanges) {
      poses.add(id)
    }

    if (poses.size) {
      this.connections.update(poses, arrows)
    }

    this.refreshArrows(arrows, labels)

    for (const id of new Set([...ids, ...poses, ...arrows])) {
      const world = this.worldNodes.read(id)

      if (!world || poses.has(id) || labels.has(id) || arrows.has(id)) {
        this.labelViewport.track(id, world, this.getTextLayout(id))
      }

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
        (bounds) => this.connections.query(bounds),
        node.waypoints.map((point) => transformRouteWaypoint(node, point)),
        this.routingWork
      )

      this.connections.record(node, route)

      // Subscribers read routes alongside the node. Publish a new snapshot
      // only when there is an actual reader of this derived revision.
      if (this.listeners.has(id)) {
        const row = this.rows.get(id)

        if (row) {
          row.replace({ ...row.local })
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
      if (!arrows.has(id) && this.nodes.read(id)?.kind === 'arrow') {
        this.prepareArrowText(id)
      }
    }

    if (arrowUpdates.length) {
      this.core.updateLocalComputedData(arrowUpdates)
    }
  }

  initialize() {
    // Preserve SceneTree insertion order across journal replay. Child pages
    // describe stacking order, which can change without changing membership.
    const { sceneTree } = this.core.getPresetDependencies()
    const workspace = this.core.getCurrentWorkspaceId()
    const ids: string[] = []

    for (const id of sceneTree.getAllElements().keys()) {
      if (id !== workspace) {
        ids.push(id)
      }
    }

    this.refresh(ids)
    this.subscription = observeBoard(this.core, this, this.rows)
  }

  dispose() {
    this.subscription?.unsubscribe()
    this.labelViewport.dispose()
    this.listeners.clear()
    this.members.clear()
    this.rows.clear()
    this.connections.clear()
    this.frameIds.clear()
    this.dependents.clear()
    this.arrowPresentations.clear()
    this.textLayouts.clear()
    this.textDrafts.clear()
    this.paths.clear()
    this.outlines.clear()
    this.orderByParent.clear()
  }
}
