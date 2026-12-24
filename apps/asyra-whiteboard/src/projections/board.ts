import {
  SELECTED_GROUP_LAYOUTS,
  type GroupLayouts
} from '../init/inspector-properties'
import { boardReaders, type BoardReaders } from './board-fields'
import { ConnectionIndex } from './board-translation'
import {
  observeBoard,
  type AppliedFields,
  type RootSelection
} from './board-events'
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
import {
  arrowEndpoints,
  resolveAnchor,
  inversePoint,
  transformPoint
} from '../domain/geometry'
import type { Bounds } from '@asyra/utils'
import type { Core } from '@asyra/core'
import {
  DEFAULT_VALUES,
  type Point,
  type Anchor,
  type BoardNode
} from '../domain/model'

export class BoardGeometry {
  rootSelection?: RootSelection

  readonly frameIds = new Set<string>()

  // A group or frame is the only source of a non-workspace basis.
  private readonly groups = new Set<string>()

  get hasContainers() {
    return this.frameIds.size > 0 || this.groups.size > 0
  }

  readonly nodes: BoardReaders['nodes']

  readonly worldNodes: BoardReaders['worldNodes']

  readonly paths = new Map<string, ShapePath>()

  get worldBuilds() {
    return this.worldNodes.compositions
  }

  outline(id: string, node?: BoardNode) {
    return this.paths.has(id)
      ? this.nodes.derived<readonly Point[]>(id, 'shapeOutline', node)
      : undefined
  }

  outlineBuilds = 0

  labelBuilds = 0

  arrowPresentationBuilds = 0

  readonly arrowPresentations = new Map<string, ArrowPresentation>()

  private textDrafts = new Map<string, string>()

  private subscription?: ReturnType<typeof observeBoard>

  private listeners = new Map<string, Set<() => void>>()

  private readonly connections: ConnectionIndex

  private translationReaders?: {
    moved: ReadonlySet<string>
    workspace: string
    live: Map<string, BoardNode>
  }

  get geometry() {
    return this.connections.geometry
  }

  get routes() {
    return this.connections.routes
  }

  readonly routingWork = createRoutingWork()

  get routingChecks() {
    return this.connections.checks
  }

  geometryBuilds = 0

  reads = 0

  revision = 0

  selectionShift?: {
    revision: number
    dx: number
    dy: number
    selection: ReadonlySet<string>
  }

  readonly labelViewport: LabelViewport

  constructor(
    private core: Core,
    readonly definition: (
      type: string
    ) => import('../domain/extensions').NodeDefinition | undefined = () =>
      undefined
  ) {
    const readers = boardReaders(core)

    this.nodes = readers.nodes
    this.worldNodes = readers.worldNodes
    this.connections = new ConnectionIndex(this.worldNodes)
    this.labelViewport = new LabelViewport(core)
  }

  getTextLayout(id: string, node = this.nodes.read(id)) {
    return node?.kind === 'arrow'
      ? this.arrowPresentations.get(id)?.label
      : this.nodes.derived<LabelLayout>(id, 'labelLayout', node)
  }

  private fitted?: { revision: number; bounds?: Bounds }

  fitBounds(measure: () => Bounds | undefined) {
    if (this.fitted?.revision !== this.revision) {
      this.fitted = { revision: this.revision, bounds: measure() }
    }

    return this.fitted.bounds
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

    this.rootSelection = undefined
    this.revision++
    this.selectionShift = undefined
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

    this.labelBuilds++

    return layout
  }

  private prepareArrowText(
    id: string,
    points?: Point[],
    node = this.worldNodes.read(id)
  ) {
    const route = this.routes.get(id)

    if (!node || node.kind !== 'arrow' || !route) {
      return
    }

    const presentation = prepareArrowPresentation(
      points ?? route.points.map((p) => inversePoint(node, p)),
      this.nodes.derived<LabelLayout>(id, 'labelLayout', node),
      node.labelPosition,
      node.borderWidth,
      this.textDrafts.has(id)
    )

    this.arrowPresentations.set(id, presentation)
    this.arrowPresentationBuilds++

    return presentation
  }

  getIds = () => Array.from(this.nodes.keys())

  get = (id: string) => this.nodes.get(id)

  groupLayout(id: string) {
    return this.core.getUIProperty<GroupLayouts>(SELECTED_GROUP_LAYOUTS)?.[id]
  }

  selectionNode(id: string, node = this.worldNodes.read(id)) {
    if (node?.kind !== 'group') {
      return node
    }

    const bounds = this.groupLayout(id)

    if (!bounds) {
      return node
    }

    const parent = this.worldNodes.read(node.parentId)
    const point = parent ? transformPoint(parent, bounds) : bounds

    return {
      ...node,
      x: point.x,
      y: point.y,
      width: bounds.width,
      height: bounds.height
    }
  }

  subscribeIds = (fn: () => void) => {
    const key = 'flattenedElementIds'
    let previous = this.core.getUIProperty<string[]>(key)

    return this.core.onUIPropertyChange<string[]>(key, (next) => {
      if (previous !== next) {
        previous = next
        fn()
      }
    })
  }

  // These callbacks cover derived changes, including a stationary arrow
  // rerouted by an obstacle or a child moved by its parent.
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
      this.worldNodes.lookup,
      [
        resolveAnchor(
          source,
          start,
          this.worldNodes.lookup,
          end,
          this.definition
        ),
        resolveAnchor(
          target,
          end,
          this.worldNodes.lookup,
          start,
          this.definition
        )
      ],
      (bounds) => this.connections.query(bounds),
      [],
      this.routingWork
    )
  }

  arrowsForTargets(ids: ReadonlySet<string>) {
    const result = new Set<string>()

    for (const id of ids) {
      this.connections.collect(id, result)
    }

    return [...result]
  }

  // A live complement is exact only when disjoint and of the expected size.
  private stationary?: Set<string>

  translate(moved: ReadonlySet<string>, dx: number, dy: number) {
    this.rootSelection = undefined
    this.revision++
    this.selectionShift = undefined
    let arrows = new Set<string>()

    if (this.connections.hasSpatialWork || this.labelViewport.hasLabels) {
      const count = this.core.getCanonicalElementCount()
      let stationary: Set<string> | undefined

      if (moved.size > count - moved.size) {
        const previous = this.stationary

        if (
          previous &&
          previous.size === count - moved.size &&
          [...previous].every((id) => this.nodes.has(id) && !moved.has(id))
        ) {
          stationary = previous
        } else {
          stationary = new Set()
          if (moved.size !== count) {
            for (const id of this.nodes.keys()) {
              if (!moved.has(id)) {
                stationary.add(id)
              }
            }
          }

          this.stationary = stationary
        }

        this.labelViewport.translate(dx, dy)
      }

      // Share a reader for the uninterrupted movement. The component
      // supplies current values on every access. A composed world pose
      // belongs to this dispatch only.
      const workspace = this.core.getCurrentWorkspaceId()
      const previous = this.translationReaders
      const live =
        previous?.moved === moved && previous.workspace === workspace
          ? previous.live
          : new Map<string, BoardNode>()

      this.translationReaders = { moved, workspace, live }
      let poses: Map<string, BoardNode | undefined> | undefined

      const read = (id: string) => {
        const root = live.get(id)

        if (root) {
          return root
        }

        if (poses?.has(id)) {
          return poses.get(id)
        }

        const node = this.worldNodes.read(id)

        if (node && this.worldNodes.isLive(node)) {
          live.set(id, node)
        } else {
          poses ??= new Map()
          poses.set(id, node)
        }

        return node
      }

      arrows = this.connections.translate(moved, stationary, dx, dy, read)
      this.refreshArrows(arrows, new Set(), read)
      if (this.labelViewport.hasLabels) {
        for (const id of stationary ?? moved) {
          if (!arrows.has(id) && this.labelViewport.isTracked(id)) {
            this.trackLabel(id)
          }
        }

        for (const id of arrows) {
          this.trackLabel(id)
        }
      }
    }

    // Only an uninterrupted rigid translation of every selected shape can
    // reuse the previous aggregate. Only selected routes contribute to it.
    const selection = this.core
      .getUIPropertySubject<Set<string>>('elementSelection')
      ?.getValue()

    if (
      selection === moved &&
      selection.size > 1 &&
      ![...arrows].some((id) => selection.has(id))
    ) {
      this.selectionShift = { revision: this.revision, dx, dy, selection }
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

  private trackLabel(id: string) {
    const layout = this.getTextLayout(id)

    if (layout?.text || this.labelViewport.isTracked(id)) {
      this.labelViewport.track(id, this.worldNodes.read(id), layout)
    }
  }

  refresh(ids: readonly string[], fields = new Map<string, AppliedFields>()) {
    const preparedRows: {
      elementId: string
      values: { shapeOutline?: Point[]; labelLayout?: LabelLayout }
    }[] = []
    const poses = new Set<string>()
    const arrows = new Set<string>()
    const labels = new Set<string>()
    const obstacles = new Set<string>()

    if (ids.length) {
      this.translationReaders = undefined
      this.stationary = undefined
      this.rootSelection = undefined
      this.revision++
      this.selectionShift = undefined
    }

    for (const id of ids) {
      this.reads++
      const keys = fields.get(id)
      const node = this.nodes.read(id)

      if (!node) {
        this.frameIds.delete(id)
        this.groups.delete(id)
        this.connections.remove(id)
        this.arrowPresentations.delete(id)
        this.textDrafts.delete(id)
        this.paths.delete(id)
        this.connections.bind(id)
        obstacles.add(id)
        this.connections.collect(id, arrows)
        continue
      }

      // SceneTree has already applied each field. Only the keys determine
      // which Whiteboard artifacts require new work.
      const changed = (...names: string[]) =>
        !keys || names.some((key) => keys.has(key))

      if (changed('kind')) {
        if (node.kind === 'group') {
          this.groups.add(id)
        } else {
          this.groups.delete(id)
        }

        if (node.kind === 'frame') {
          this.frameIds.add(id)
        } else {
          this.frameIds.delete(id)
        }

        if (node.kind !== 'arrow' && this.routes.has(id)) {
          this.connections.bind(id)
          this.connections.remove(id)
          this.arrowPresentations.delete(id)
        }
      }

      const prepared: { shapeOutline?: Point[]; labelLayout?: LabelLayout } = {}

      if (changed('kind', 'nodeType', 'width', 'height', 'radius')) {
        if (!['arrow', 'draw', 'group', 'text'].includes(node.kind)) {
          const shape = prepareShape(
            node,
            this.definition(node.nodeType)?.polygon
          )

          prepared.shapeOutline = shape.shapeOutline
          this.paths.set(id, shape.shapePath)
          this.outlineBuilds++
        } else {
          this.paths.delete(id)
        }
      }

      if (
        changed('kind', 'text', 'fontSize', 'width', 'height', 'verticalAlign')
      ) {
        prepared.labelLayout = this.prepareText(
          this.textDrafts.has(id) ? (this.get(id) ?? node) : node
        )
        labels.add(id)
      }

      if (node.kind === 'arrow' && changed('labelPosition', 'borderWidth')) {
        labels.add(id)
      }

      if (Object.keys(prepared).length) {
        preparedRows.push({ elementId: id, values: prepared })
      }

      if (changed('x', 'y', 'width', 'height', 'rotation')) {
        poses.add(id)
      }

      if (changed('kind', 'borderWidth')) {
        obstacles.add(id)
      }

      if (changed('kind', 'radius', 'nodeType')) {
        this.connections.collect(id, arrows)
      }

      if (node.kind === 'arrow') {
        if (changed('kind', 'start', 'end')) {
          this.connections.bind(id, node)
        }

        if (
          changed('kind', 'start', 'end', 'points', 'waypoints', 'borderWidth')
        ) {
          arrows.add(id)
        }
      }
    }

    if (preparedRows.length) {
      this.core.updateLocalComputedData(preparedRows)
    }

    // Descendants can move without local changes. Only invalidate their
    // dependent geometry. Their positions remain owned by Computed.
    for (const id of poses) {
      const node = this.nodes.read(id)

      this.connections.collect(id, arrows)
      if (node?.kind === 'arrow') {
        arrows.add(id)
      }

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

    for (const id of obstacles) {
      poses.add(id)
    }

    if (poses.size) {
      this.connections.update(poses, arrows)
    }

    this.refreshArrows(arrows, labels)
    for (const id of new Set([...ids, ...poses, ...arrows])) {
      if (poses.has(id) || labels.has(id) || arrows.has(id)) {
        this.trackLabel(id)
      }

      this.listeners.get(id)?.forEach((fn) => fn())
    }
  }

  private refreshArrows(
    arrows: Set<string>,
    labels: Set<string>,
    read = this.worldNodes.read
  ) {
    const arrowUpdates: {
      elementId: string
      values: { resolvedPoints: Point[] }
    }[] = []

    for (const id of arrows) {
      const node = read(id)

      if (!node || node.kind !== 'arrow') {
        continue
      }

      // Anchor placement and terminal clearance share the same two
      // world poses. A later route must read the then-current parents.
      const { start, end, borderWidth, x, y, rotation } = node
      const source = start ? read(start.targetId) : undefined
      const target =
        end && end.targetId !== start?.targetId ? read(end.targetId) : source
      const anchors = {
        get(key: string) {
          if (key === start?.targetId) {
            return source
          }

          return key === end?.targetId ? target : undefined
        }
      }
      const pose = { x, y, rotation }
      const resolved = arrowEndpoints(node, anchors, this.definition)

      const route = routeConnection(
        { start, end, borderWidth },
        anchors,
        resolved,
        (bounds) => this.connections.query(bounds),
        node.waypoints.map((point) => transformRouteWaypoint(node, point)),
        this.routingWork
      )

      this.connections.record(node, resolved, route)

      const points = route.points.map((point) => inversePoint(pose, point))

      this.geometryBuilds++
      this.prepareArrowText(id, points, node)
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
    this.refresh(this.getIds())
    this.subscription = observeBoard(this.core, this)
  }

  dispose() {
    this.translationReaders = undefined
    this.selectionShift = undefined
    this.fitted = undefined
    this.subscription?.()
    this.labelViewport.dispose()
    this.listeners.clear()

    this.connections.clear()
    this.frameIds.clear()
    this.groups.clear()

    this.arrowPresentations.clear()

    this.textDrafts.clear()
    this.paths.clear()
  }
}
