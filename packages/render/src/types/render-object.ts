import { RenderMatrix, multiplyMatrices } from './render-matrix.js'
import {
  projectLinearBounds,
  placeBounds
} from '../queries/region-placement.js'
import type { FieldUpdateBatch } from './render-strategy.js'
import type { TrackedRegion } from '../queries/region-sequence.js'
import { SceneRegionQuery } from '../queries/scene-region-query.js'
import type { Rect } from '@asyra/utils'
import {
  RenderEngineCapabilities,
  assertRenderEngineCapabilities
} from '@asyra/render-engine'
import type {
  RenderEngine,
  MeshCoordinateRow,
  ObjectPositionRow,
  RenderEngineCommand,
  RenderEngineCommandResult,
  RenderEngineDrawOperation,
  RenderEngineObjectHandle,
  RenderEngineObjectProperties,
  RenderEngineObjectType,
  RenderEnginePaint,
  RenderEnginePoint,
  RenderEngineTextOperation,
  RenderEngineQueryResult,
  RenderEngineResourceDescriptor,
  RenderEngineResourceHandle
} from '@asyra/render-engine'

export { RenderMatrix } from './render-matrix.js'

export type RenderBounds = Rect
export type RenderRegion = Rect & {
  readonly purpose?: 'interaction'
  /**
   * Opt into immutable, identity-stable hits for successive regions.
   * Use a fresh token when external filter inputs change. The predicate must
   * be pure and stable for the lifetime of the token.
   */
  readonly sequence?: object
  /** Optional selection policy for elements that must be fully inside the area. */
  readonly enclose?: (id: string) => boolean
}

const LINEAR_TRANSFORM_KEYS = [
  'width',
  'height',
  'scaleX',
  'scaleY',
  'skewX',
  'skewY',
  'rotation',
  'angle'
] as const

const PRESENTATION_KEYS = ['visible', 'renderable', 'alpha'] as const

function regionChangeFor(properties: RenderEngineObjectProperties) {
  if ('geometry' in properties || 'transformGroup' in properties) {
    return 'geometry'
  }

  if (LINEAR_TRANSFORM_KEYS.some((key) => key in properties)) {
    return 'transform'
  }

  if ('x' in properties || 'y' in properties) {
    return 'position'
  }

  if (
    'label' in properties ||
    PRESENTATION_KEYS.some((key) => key in properties)
  ) {
    return 'presentation'
  }
}

export interface RenderResourceStyle {
  readonly __renderResourceDescriptor: RenderEngineResourceDescriptor
  readonly __subscribeRenderResourceRelease?: (
    listener: () => void
  ) => () => void
  readonly __isRenderResourceReleased?: () => boolean
}

export const createRenderResourceStyle = (
  descriptor: RenderEngineResourceDescriptor
): { style: RenderResourceStyle; dispose: () => void } => {
  const listeners = new Set<() => void>()
  let released = false
  const style = {
    __renderResourceDescriptor: descriptor
  } as RenderResourceStyle

  Object.defineProperties(style, {
    __subscribeRenderResourceRelease: {
      enumerable: false,

      value: (listener: () => void) => {
        if (released) {
          listener()

          return () => undefined
        }

        listeners.add(listener)

        return () => listeners.delete(listener)
      }
    },
    __isRenderResourceReleased: {
      enumerable: false,

      value: () => released
    }
  })

  return {
    style,

    dispose: () => {
      if (released) {
        return
      }

      released = true
      listeners.forEach((listener) => listener())
      listeners.clear()
    }
  }
}

export class RenderPoint {
  constructor(
    private readonly onChange: (x: number, y: number) => void,
    public x = 0,
    public y = 0
  ) {}

  set(x: number, y = x): void {
    this.x = x
    this.y = y
    this.onChange(x, y)
  }
}

const normalizePaint = (value: unknown): RenderEnginePaint => {
  if (typeof value === 'number' || typeof value === 'string') {
    return { color: value }
  }

  if (typeof value === 'object' && value !== null) {
    const style = value as { color?: unknown; alpha?: unknown; fill?: unknown }

    if (style.fill !== undefined) {
      return normalizePaint(style.fill)
    }

    return {
      color:
        typeof style.color === 'number' || typeof style.color === 'string'
          ? style.color
          : undefined,
      alpha: typeof style.alpha === 'number' ? style.alpha : undefined
    }
  }

  return {}
}

interface RenderRuntimeResourceRecord {
  handle: RenderEngineResourceHandle
  owners: Set<RenderGraphics>
  unsubscribe?: () => void
}

const includeAllRegionNodes = (_node: RenderNode): boolean => true

// Match Object.keys(...).length for mesh commands without allocating a
// second list of fields. Inherited and symbol-only properties do not count.
function hasMeshFields(fields: RenderEngineObjectProperties): boolean {
  for (const key in fields) {
    if (Object.prototype.hasOwnProperty.call(fields, key)) {
      return true
    }
  }

  return false
}

export class RenderObjectRuntime {
  private bindings = 0

  invalidateBindings() {
    this.evictedBatches = undefined
    this.bindings++
  }

  get bindingRevision() {
    return this.bindings
  }

  private readonly regionQueries = new Map<RenderNode, SceneRegionQuery>()

  private regionQuery(root: RenderNode, includes = includeAllRegionNodes) {
    assertRenderEngineCapabilities(this.engine, [
      RenderEngineCapabilities.LOCAL_CONTENT_BOUNDS
    ])
    let query = this.regionQueries.get(root)

    if (!query || query.includes !== includes) {
      this.regionQueries.set(
        root,
        (query = new SceneRegionQuery(root, includes))
      )
    }

    return query
  }

  queryRegionChanges(
    root: RenderNode,
    bounds: TrackedRegion,
    includes = includeAllRegionNodes
  ) {
    return this.regionQuery(root, includes).changes(bounds)
  }

  queryRegion(
    root: RenderNode,
    bounds: RenderRegion | null,
    includes = includeAllRegionNodes
  ): RenderNode[] {
    const query = this.regionQuery(root, includes)

    if (!bounds) {
      query.prepare('interaction')

      return []
    }

    return query.query(bounds)
  }

  releaseRegionQuery(root: RenderNode): void {
    this.regionQueries.delete(root)
  }

  // Bindings can outlive attachment to a visible root. Resolve membership at
  // query time so detaching or reparenting a subtree never requires reindexing.
  private readonly spatialById = new Map<string, RenderNode | Set<RenderNode>>()

  /** @internal */
  updateSpatialIdentity(node: RenderNode, before?: string, after?: string) {
    if (
      before === after ||
      !this.engine.capabilities.has(RenderEngineCapabilities.SPATIAL_QUERIES)
    ) {
      return
    }

    if (before) {
      const previous = this.spatialById.get(before)

      if (previous === node) {
        this.spatialById.delete(before)
      } else if (previous instanceof Set) {
        previous.delete(node)
        if (previous.size === 0) {
          this.spatialById.delete(before)
        }
      }
    }

    if (after) {
      const current = this.spatialById.get(after)

      if (current instanceof Set) {
        current.add(node)
      } else if (!current) {
        this.spatialById.set(after, node)
      } else if (current !== node) {
        this.spatialById.set(after, new Set([current, node]))
      }
    }
  }

  /** @internal */
  spatialCandidates(id: string): Iterable<RenderNode> {
    const current = this.spatialById.get(id)

    if (!current) {
      return []
    }

    return current instanceof Set ? current : [current]
  }

  private readonly objectByHandle = new Map<
    RenderEngineObjectHandle,
    RenderNode
  >()

  private readonly dirtyGraphics = new Set<RenderGraphics>()

  private readonly localContentBounds = new WeakMap<RenderNode, RenderBounds>()

  // Keys identify immutable memberships only. No nodes or rectangles are retained.
  private evictedBatches?: WeakSet<readonly RenderGraphics[]>

  private readonly resourceByStyle = new WeakMap<
    object,
    RenderRuntimeResourceRecord
  >()

  private readonly resourceStylesByGraphics = new Map<
    RenderGraphics,
    Set<object>
  >()

  private readonly resourceReleaseSubscriptions = new Set<() => void>()

  constructor(
    readonly engine: RenderEngine,
    private readonly root: RenderEngineObjectHandle,
    private readonly beforeExecute?: (
      command: RenderEngineCommand,
      node?: RenderNode,
      relatedNode?: RenderNode
    ) => void
  ) {}

  private execute(
    command: RenderEngineCommand,
    node?: RenderNode,
    relatedNode?: RenderNode
  ): RenderEngineCommandResult {
    this.beforeExecute?.(command, node, relatedNode)

    return this.engine.execute(command)
  }

  attachRoot(node: RenderNode): void {
    const handle = this.attachNode(node)

    this.execute(
      {
        type: 'append-child',
        parent: this.root,
        child: handle
      },
      node
    )
  }

  detachRoot(node: RenderNode): void {
    const handle = node.getEngineHandle()

    if (handle) {
      this.execute(
        {
          type: 'remove-child',
          parent: this.root,
          child: handle
        },
        node
      )
    }
  }

  attachNode(node: RenderNode): RenderEngineObjectHandle {
    const existingHandle = node.getEngineHandle()

    if (existingHandle) {
      return existingHandle
    }

    this.localContentBounds.delete(node)
    const result = this.execute(
      {
        type: 'create-object',
        requestId: node.label || node.objectType,
        objectType: node.objectType,
        properties: this.getSupportedProperties(node.getEngineProperties())
      },
      node
    )

    if (!result.object) {
      throw new Error('Render engine did not return an object handle')
    }

    node.bindRuntime(this, result.object)
    this.objectByHandle.set(result.object, node)
    node.children.forEach((child) => {
      const childHandle = this.attachNode(child)

      this.execute(
        {
          type: 'append-child',
          parent: result.object as RenderEngineObjectHandle,
          child: childHandle
        },
        child,
        node
      )
    })
    if (node instanceof RenderGraphics) {
      this.dirtyGraphics.add(node)
    }

    return result.object
  }

  appendChild(parent: RenderNode, child: RenderNode, index?: number): void {
    this.evictedBatches = undefined
    this.regionQueries.forEach((query) => query.membership(parent, child))
    this.invalidateContentBounds(parent)
    const parentHandle = parent.getEngineHandle()

    if (!parentHandle) {
      return
    }

    const childHandle = this.attachNode(child)

    this.execute(
      {
        type: 'append-child',
        parent: parentHandle,
        child: childHandle
      },
      child,
      parent
    )
    if (index !== undefined) {
      this.execute(
        {
          type: 'set-child-index',
          parent: parentHandle,
          child: childHandle,
          index
        },
        child,
        parent
      )
    }
  }

  removeChild(parent: RenderNode, child: RenderNode): void {
    this.evictedBatches = undefined
    this.regionQueries.forEach((query) => query.membership(parent, child))
    this.invalidateContentBounds(parent)
    const parentHandle = parent.getEngineHandle()
    const childHandle = child.getEngineHandle()

    if (parentHandle && childHandle) {
      this.execute(
        {
          type: 'remove-child',
          parent: parentHandle,
          child: childHandle
        },
        child,
        parent
      )
    }
  }

  setChildIndex(parent: RenderNode, child: RenderNode, index: number): void {
    this.regionQueries.forEach((query) => query.reorder(parent, child))
    const parentHandle = parent.getEngineHandle()
    const childHandle = child.getEngineHandle()

    if (parentHandle && childHandle) {
      this.execute(
        {
          type: 'set-child-index',
          parent: parentHandle,
          child: childHandle,
          index
        },
        child,
        parent
      )
    }
  }

  updateObject(
    node: RenderNode,
    properties: RenderEngineObjectProperties
  ): void {
    const change = regionChangeFor(properties)

    if (change) {
      this.regionQueries.forEach((query) => query.change(node, change))
      this.invalidateContentBounds(change === 'geometry' ? node : node.parent)
    }

    const handle = node.getEngineHandle()

    if (handle) {
      const supportedProperties = this.getSupportedProperties(properties)

      if (
        node instanceof RenderMesh
          ? hasMeshFields(supportedProperties)
          : Object.keys(supportedProperties).length > 0
      ) {
        this.execute(
          {
            type: 'update-object',
            object: handle,
            properties: supportedProperties
          },
          node
        )
      }
    }
  }

  private getSupportedProperties(
    properties: RenderEngineObjectProperties
  ): RenderEngineObjectProperties {
    if (properties.material) {
      assertRenderEngineCapabilities(this.engine, [
        RenderEngineCapabilities.MESH_MATERIALS
      ])
    }

    const omitGroup =
      'transformGroup' in properties &&
      !this.engine.capabilities.has(RenderEngineCapabilities.TRANSFORM_GROUPS)
    const omitMember =
      'regionMember' in properties && !this.engine.indexedPicking

    if (!omitGroup && !omitMember) {
      return properties
    }

    const supportedProperties = { ...properties }

    if (omitGroup) {
      delete supportedProperties.transformGroup
    }

    if (omitMember) {
      delete supportedProperties.regionMember
    }

    return supportedProperties
  }

  destroyObject(node: RenderNode): void {
    this.invalidateContentBounds(node)
    this.regionQueries.delete(node)
    this.regionQueries.forEach((query) => {
      query.change(node, 'content')
      query.forget(node)
    })
    const handle = node.getEngineHandle()

    if (!handle) {
      return
    }

    this.execute({ type: 'destroy-object', object: handle }, node)
    this.objectByHandle.delete(handle)
    node.unbindRuntime()
  }

  markDrawDirty(graphics: RenderGraphics): void {
    this.regionQueries.forEach((query) => query.change(graphics, 'geometry'))
    this.invalidateContentBounds(graphics)
    if (graphics.getEngineHandle()) {
      this.dirtyGraphics.add(graphics)
    }
  }

  flushDraws(): boolean {
    if (this.dirtyGraphics.size === 0) {
      return false
    }

    for (const graphics of this.dirtyGraphics) {
      const handle = graphics.getEngineHandle()

      if (handle) {
        this.execute(
          {
            type: 'draw',
            object: handle,
            operations: graphics.getDrawOperations()
          },
          graphics
        )
        graphics.markDrawClean()
      }
    }

    this.dirtyGraphics.clear()

    return true
  }

  createPaint(style: unknown, owner?: RenderGraphics): RenderEnginePaint {
    const resourceCandidate =
      typeof style === 'object' && style !== null && 'fill' in style
        ? (style as { fill: unknown }).fill
        : style

    if (
      typeof resourceCandidate === 'object' &&
      resourceCandidate !== null &&
      '__renderResourceDescriptor' in resourceCandidate
    ) {
      const resourceStyle = resourceCandidate as RenderResourceStyle

      if (resourceStyle.__isRenderResourceReleased?.()) {
        throw new Error('Cannot use a disposed render resource style')
      }

      let record = this.resourceByStyle.get(resourceCandidate)

      if (!record) {
        const result = this.execute(
          {
            type: 'create-resource',
            requestId: resourceStyle.__renderResourceDescriptor.kind,
            descriptor: resourceStyle.__renderResourceDescriptor
          },
          owner
        )

        if (!result.resource) {
          throw new Error('Render engine did not return a resource handle')
        }

        const createdRecord: RenderRuntimeResourceRecord = {
          handle: result.resource,
          owners: new Set()
        }

        record = createdRecord
        this.resourceByStyle.set(resourceCandidate, createdRecord)
        const unsubscribe = resourceStyle.__subscribeRenderResourceRelease?.(
          () => {
            this.destroyResourceRecord(resourceCandidate, createdRecord)
          }
        )

        if (unsubscribe) {
          createdRecord.unsubscribe = unsubscribe
          this.resourceReleaseSubscriptions.add(unsubscribe)
        }
      }

      if (owner) {
        record.owners.add(owner)
        const styles = this.resourceStylesByGraphics.get(owner) ?? new Set()

        styles.add(resourceCandidate)
        this.resourceStylesByGraphics.set(owner, styles)
      }

      return { resource: record.handle }
    }

    return normalizePaint(style)
  }

  releaseGraphicResources(graphics: RenderGraphics): void {
    const styles = this.resourceStylesByGraphics.get(graphics)

    if (!styles) {
      return
    }

    styles.forEach((style) => {
      const record = this.resourceByStyle.get(style)

      if (!record) {
        return
      }

      record.owners.delete(graphics)
      if (record.owners.size === 0) {
        this.destroyResourceRecord(style, record)
      }
    })
    this.resourceStylesByGraphics.delete(graphics)
  }

  getObject(handle: RenderEngineObjectHandle | null): RenderNode | null {
    return handle ? (this.objectByHandle.get(handle) ?? null) : null
  }

  detachResourceLifecycles(): void {
    this.evictedBatches = undefined
    this.regionQueries.clear()
    this.resourceReleaseSubscriptions.forEach((unsubscribe) => unsubscribe())
    this.resourceReleaseSubscriptions.clear()
  }

  resetResourceLifecycles(): void {
    const subscriptions = [...this.resourceReleaseSubscriptions]

    this.resourceReleaseSubscriptions.clear()
    const failures: unknown[] = []

    subscriptions.forEach((unsubscribe) => {
      try {
        unsubscribe()
      } catch (error) {
        failures.push(error)
      }
    })
    if (failures.length > 0) {
      throw failures[0]
    }
  }

  private destroyResourceRecord(
    style: object,
    record: RenderRuntimeResourceRecord
  ): void {
    if (this.resourceByStyle.get(style) !== record) {
      return
    }

    this.execute({
      type: 'destroy-resource',
      resource: record.handle
    })
    this.resourceByStyle.delete(style)
    record.owners.forEach((owner) => {
      const styles = this.resourceStylesByGraphics.get(owner)

      styles?.delete(style)
      if (styles?.size === 0) {
        this.resourceStylesByGraphics.delete(owner)
      }
    })
    record.owners.clear()
    if (record.unsubscribe) {
      record.unsubscribe()
      this.resourceReleaseSubscriptions.delete(record.unsubscribe)
    }
  }

  invalidatePositions(nodes: readonly RenderGraphics[]): void {
    // Every moved subtree needs fresh spatial extents. Its own local bounds
    // stay valid. Each query consumes its pending geometry independently.
    this.regionQueries.forEach((query) => query.changeSubtrees(nodes))
    if (this.evictedBatches?.has(nodes)) {
      return
    }

    const cleared = new Set<RenderNode>()

    for (const { parent } of nodes) {
      this.invalidateContentBounds(parent, cleared)
    }

    if (Object.isFrozen(nodes)) {
      this.evictedBatches ??= new WeakSet()
      this.evictedBatches.add(nodes)
    }
  }

  // A local measurement can be consumed between two writes without a
  // region query. Evict it independently of the pending region traversal.
  private invalidateContentBounds(
    node: RenderNode | null,
    cleared?: Set<RenderNode>
  ): void {
    while (node && !cleared?.has(node)) {
      cleared?.add(node)
      this.localContentBounds.delete(node)
      node = node.parent
    }
  }

  queryBounds(
    node: RenderNode,
    type: 'get-bounds' | 'get-local-content-bounds'
  ): RenderBounds | null {
    const handle = node.getEngineHandle()

    if (!handle) {
      return null
    }

    const local = type === 'get-local-content-bounds'

    if (
      local &&
      !this.engine.capabilities.has(
        RenderEngineCapabilities.LOCAL_CONTENT_BOUNDS
      )
    ) {
      return null
    }

    const cached = local ? this.localContentBounds.get(node) : undefined

    if (cached) {
      return { ...cached }
    }

    this.flushDraws()
    const result = this.engine.query({ type, object: handle })

    if (
      result.type !== 'bounds' ||
      ![
        result.bounds.x,
        result.bounds.y,
        result.bounds.width,
        result.bounds.height
      ].every(Number.isFinite) ||
      result.bounds.width < 0 ||
      result.bounds.height < 0
    ) {
      throw new Error('Invalid render content bounds')
    }

    if (local) {
      this.evictedBatches = undefined
      this.localContentBounds.set(node, { ...result.bounds })
    }

    return { ...result.bounds }
  }

  queryPoint(
    type: 'to-local' | 'to-global',
    node: RenderNode,
    point: RenderEnginePoint
  ): RenderEnginePoint | null {
    const handle = node.getEngineHandle()

    if (!handle) {
      return null
    }

    const result: RenderEngineQueryResult = this.engine.query({
      type,
      object: handle,
      point
    })

    return result.type === 'point' ? result.point : null
  }
}

export class RenderNode {
  /** A document member can own private paint children outside the scene hierarchy. */
  regionMember = false

  readonly children: RenderNode[] = []

  parent: RenderContainer | null = null

  hitArea: unknown = null

  readonly context = { batchMode: 'auto' }

  readonly geometry = { clear: () => undefined }

  readonly _transform = { updateLocalTransform: () => undefined }

  private readonly listeners = new Map<string, Set<(event: unknown) => void>>()

  private _x = 0

  private _y = 0

  private _width = 0

  private _height = 0

  private _visible = true

  private _renderable = true

  private presentationSuspensions = 0

  private _label = ''

  private _projectionIdentity: Readonly<{
    visualId: string
    elementId?: string
  }> | null = null

  private _eventMode = 'auto'

  private _cursor = 'default'

  private _alpha = 1

  private _angle = 0

  private _rotation = 0

  private _zIndex = 0

  private _batched = false

  private _transformGroup = false

  private sourceSpaceOrigin: RenderEnginePoint = { x: 0, y: 0 }

  private handle: RenderEngineObjectHandle | null = null

  protected runtime: RenderObjectRuntime | null = null

  declare private readonly positionPoint?: RenderPoint

  declare readonly position: RenderPoint

  protected retainPosition(x: number, y: number): void {
    this._x = x
    this._y = y
    if (this.positionPoint) {
      this.positionPoint.x = x
      this.positionPoint.y = y
    }
  }

  // Keep position on the enumerable public surface without allocating
  // a point or capturing a callback on nodes that only use scalar writes.
  private static readonly positionDescriptor = {
    enumerable: true,
    configurable: true,

    get(this: RenderNode): RenderPoint {
      if (this.positionPoint) {
        return this.positionPoint
      }

      const point = new RenderPoint(
        (x, y) => {
          this._x = x
          this._y = y
          this.updateEngineProperties({ x, y })
        },
        this._x,
        this._y
      )

      Object.defineProperty(this, 'positionPoint', { value: point })

      return point
    }
  }

  readonly scale = new RenderPoint(
    (scaleX, scaleY) => {
      this.updateEngineProperties({
        scaleX: scaleX * this.getDimensionScaleX(),
        scaleY: scaleY * this.getDimensionScaleY()
      })
    },
    1,
    1
  )

  readonly skew = new RenderPoint((skewX, skewY) => {
    this.updateEngineProperties({ skewX, skewY })
  })

  constructor(readonly objectType: RenderEngineObjectType) {
    Object.defineProperty(this, 'position', RenderNode.positionDescriptor)
  }

  setSourceSpaceOrigin(origin: RenderEnginePoint): void {
    if (!Number.isFinite(origin.x) || !Number.isFinite(origin.y)) {
      throw new Error('Render source-space origin must be finite')
    }

    this.sourceSpaceOrigin = { x: origin.x, y: origin.y }
  }

  sourceToLocal(point: RenderEnginePoint): RenderEnginePoint {
    return {
      x: point.x - this.sourceSpaceOrigin.x,
      y: point.y - this.sourceSpaceOrigin.y
    }
  }

  localToSource(point: RenderEnginePoint): RenderEnginePoint {
    return {
      x: point.x + this.sourceSpaceOrigin.x,
      y: point.y + this.sourceSpaceOrigin.y
    }
  }

  get x(): number {
    return this._x
  }

  set x(value: number) {
    this._x = value
    if (this.positionPoint) {
      this.positionPoint.x = value
    }

    this.updateEngineProperties({ x: value })
  }

  get y(): number {
    return this._y
  }

  set y(value: number) {
    this._y = value
    if (this.positionPoint) {
      this.positionPoint.y = value
    }

    this.updateEngineProperties({ y: value })
  }

  get width(): number {
    return this._width || this.getLocalBounds().width
  }

  set width(value: number) {
    this._width = value
    this.updateEngineProperties({
      width: value,
      scaleX: this.scale.x * this.getDimensionScaleX()
    })
  }

  get height(): number {
    return this._height || this.getLocalBounds().height
  }

  set height(value: number) {
    this._height = value
    this.updateEngineProperties({
      height: value,
      scaleY: this.scale.y * this.getDimensionScaleY()
    })
  }

  get visible(): boolean {
    return this._visible && !this.presentationSuppressed
  }

  set visible(value: boolean) {
    this._visible = value
    this.updateEngineProperties({ visible: this.visible })
  }

  get presentationSuppressed(): boolean {
    return this.presentationSuspensions > 0
  }

  suspendPresentation(): () => void {
    this.presentationSuspensions++
    this.updateEngineProperties({
      renderable: this.renderable,
      visible: this.visible
    })
    let resumed = false

    return () => {
      if (resumed) {
        return
      }

      resumed = true
      this.presentationSuspensions--
      this.updateEngineProperties({
        renderable: this.renderable,
        visible: this.visible
      })
    }
  }

  get renderable(): boolean {
    return this._renderable && !this.presentationSuppressed
  }

  set renderable(value: boolean) {
    this._renderable = value
    this.updateEngineProperties({
      renderable: this.renderable,
      visible: this.visible
    })
  }

  /** Explicit derived-output identity; labels remain presentation metadata. */
  get projectionIdentity(): Readonly<{
    visualId: string
    elementId?: string
  }> | null {
    return this._projectionIdentity
  }

  set projectionIdentity(
    value: Readonly<{ visualId: string; elementId?: string }> | null
  ) {
    if (value === null) {
      this.runtime?.updateSpatialIdentity(
        this,
        this._projectionIdentity?.visualId
      )
      this._projectionIdentity = null

      return
    }

    const { visualId, elementId } = value

    if (
      typeof visualId !== 'string' ||
      !visualId ||
      (elementId !== undefined && (typeof elementId !== 'string' || !elementId))
    ) {
      throw new Error('Invalid projection identity')
    }

    this.runtime?.updateSpatialIdentity(
      this,
      this._projectionIdentity?.visualId,
      visualId
    )
    this._projectionIdentity = Object.freeze({ visualId, elementId })
  }

  get interactionIdentity(): string | null {
    return this._projectionIdentity
      ? (this._projectionIdentity.elementId ??
          this._projectionIdentity.visualId)
      : this.label || null
  }

  get label(): string {
    return this._label
  }

  set label(value: string) {
    this._label = value
    this.updateEngineProperties({ label: value })
  }

  get eventMode(): string {
    return this._eventMode
  }

  set eventMode(value: string) {
    this._eventMode = value
    this.updateEngineProperties({ eventMode: value })
  }

  get cursor(): string {
    return this._cursor
  }

  set cursor(value: string) {
    this._cursor = value
    this.updateEngineProperties({ cursor: value })
  }

  get alpha(): number {
    return this._alpha
  }

  set alpha(value: number) {
    this._alpha = value
    this.updateEngineProperties({ alpha: value })
  }

  get angle(): number {
    return this._angle
  }

  set angle(value: number) {
    this._angle = value
    this.updateEngineProperties({ angle: value })
  }

  get rotation(): number {
    return this._rotation
  }

  set rotation(value: number) {
    this._rotation = value
    this.updateEngineProperties({ rotation: value })
  }

  get zIndex(): number {
    return this._zIndex
  }

  set zIndex(value: number) {
    this._zIndex = value
    this.updateEngineProperties({ zIndex: value })
  }

  get batched(): boolean {
    return this._batched
  }

  set batched(value: boolean) {
    this._batched = value
    this.updateEngineProperties({ batched: value })
  }

  /** Independent transform domain; does not alter document Group semantics. */
  get transformGroup(): boolean {
    return this._transformGroup
  }

  set transformGroup(value: boolean) {
    this._transformGroup = value
    this.updateEngineProperties({ transformGroup: value })
  }

  get localTransform(): RenderMatrix {
    const rotationPlusSkewY = this.rotation + this.skew.y
    const rotationMinusSkewX = this.rotation - this.skew.x
    const scaleX = this.scale.x * this.getDimensionScaleX()
    const scaleY = this.scale.y * this.getDimensionScaleY()

    if (rotationPlusSkewY === 0 && rotationMinusSkewX === 0) {
      return new RenderMatrix(
        scaleX,
        rotationPlusSkewY * scaleX,
        -rotationMinusSkewX * scaleY,
        scaleY,
        this.x,
        this.y
      )
    }

    return new RenderMatrix(
      Math.cos(rotationPlusSkewY) * scaleX,
      Math.sin(rotationPlusSkewY) * scaleX,
      -Math.sin(rotationMinusSkewX) * scaleY,
      Math.cos(rotationMinusSkewX) * scaleY,
      this.x,
      this.y
    )
  }

  get worldTransform(): RenderMatrix {
    return this.parent
      ? multiplyMatrices(this.parent.worldTransform, this.localTransform)
      : this.localTransform
  }

  getEngineProperties(): RenderEngineObjectProperties {
    return {
      x: this.x,
      y: this.y,
      width: this._width,
      height: this._height,
      scaleX: this.scale.x * this.getDimensionScaleX(),
      scaleY: this.scale.y * this.getDimensionScaleY(),
      skewX: this.skew.x,
      skewY: this.skew.y,
      visible: this.visible,
      renderable: this.renderable,
      label: this.label,
      alpha: this.alpha,
      angle: this.angle,
      rotation: this.rotation,
      zIndex: this.zIndex,
      eventMode: this.eventMode,
      cursor: this.cursor,
      batched: this.batched,
      ...(this.regionMember && { regionMember: true }),
      transformGroup: this.transformGroup
    }
  }

  private getDimensionScaleX(): number {
    const geometryBounds = this.__geometryLocalBounds

    return geometryBounds &&
      geometryBounds.width > 0 &&
      Number.isFinite(geometryBounds.width) &&
      this._width > 0
      ? this._width / geometryBounds.width
      : 1
  }

  private getDimensionScaleY(): number {
    const geometryBounds = this.__geometryLocalBounds

    return geometryBounds &&
      geometryBounds.height > 0 &&
      Number.isFinite(geometryBounds.height) &&
      this._height > 0
      ? this._height / geometryBounds.height
      : 1
  }

  bindRuntime(
    runtime: RenderObjectRuntime,
    handle: RenderEngineObjectHandle
  ): void {
    const visualId = this._projectionIdentity?.visualId

    this.runtime?.updateSpatialIdentity(this, visualId)
    this.runtime?.invalidateBindings()
    runtime.invalidateBindings()
    runtime.updateSpatialIdentity(this, undefined, visualId)
    this.runtime = runtime
    this.handle = handle
  }

  unbindRuntime(): void {
    this.runtime?.updateSpatialIdentity(
      this,
      this._projectionIdentity?.visualId
    )
    this.runtime?.invalidateBindings()
    this.runtime = null
    this.handle = null
  }

  releaseRuntime(): void {
    this.children.forEach((child) => child.releaseRuntime())
    this.unbindRuntime()
  }

  getEngineHandle(): RenderEngineObjectHandle | null {
    return this.handle
  }

  addChild<T extends RenderNode>(child: T): T {
    return this.addChildAt(child, this.children.length)
  }

  addChildAt<T extends RenderNode>(child: T, index: number): T {
    if (child.parent === this) {
      this.setChildIndex(child, index)

      return child
    }

    const previousParent = child.parent
    const previousIndex = previousParent?.children.indexOf(child) ?? -1
    const boundedIndex = Math.max(0, Math.min(index, this.children.length))

    if (previousParent && previousIndex >= 0) {
      previousParent.runtime?.removeChild(previousParent, child)
    }

    try {
      this.runtime?.appendChild(this, child, boundedIndex)
    } catch (error) {
      if (previousParent && previousIndex >= 0) {
        try {
          this.runtime?.removeChild(this, child)
        } catch {
          // The target append may have failed before attaching the child.
        }

        try {
          previousParent.runtime?.appendChild(
            previousParent,
            child,
            previousIndex
          )
        } catch {
          // Preserve the target handoff failure after rollback effort.
        }
      }

      throw error
    }

    if (previousParent && previousIndex >= 0) {
      previousParent.children.splice(previousIndex, 1)
    }

    this.children.splice(boundedIndex, 0, child)
    child.parent = this as unknown as RenderContainer

    return child
  }

  removeChild<T extends RenderNode>(child: T): T {
    const index = this.children.indexOf(child)

    if (index >= 0) {
      this.runtime?.removeChild(this, child)
      this.children.splice(index, 1)
      child.parent = null
    }

    return child
  }

  removeChildren(): RenderNode[] {
    const removed = [...this.children]

    removed.forEach((child) => this.removeChild(child))

    return removed
  }

  setChildIndex(child: RenderNode, index: number): void {
    const currentIndex = this.children.indexOf(child)

    if (currentIndex < 0) {
      return
    }

    const boundedIndex = Math.max(0, Math.min(index, this.children.length - 1))

    this.runtime?.setChildIndex(this, child, boundedIndex)
    this.children.splice(currentIndex, 1)
    this.children.splice(boundedIndex, 0, child)
  }

  toGlobal(point: RenderEnginePoint): RenderEnginePoint {
    return this.worldTransform.apply(point)
  }

  toLocal(point: RenderEnginePoint): RenderEnginePoint {
    return this.worldTransform.applyInverse(point)
  }

  getLocalBounds(): RenderBounds {
    if (this.children.length === 0) {
      return { x: 0, y: 0, width: this._width, height: this._height }
    }

    const childBounds = this.children.map((child) =>
      child.projectLocalBounds(child.getLocalBounds())
    )
    const minX = Math.min(...childBounds.map((bounds) => bounds.x))
    const minY = Math.min(...childBounds.map((bounds) => bounds.y))
    const maxX = Math.max(
      ...childBounds.map((bounds) => bounds.x + bounds.width)
    )
    const maxY = Math.max(
      ...childBounds.map((bounds) => bounds.y + bounds.height)
    )

    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
  }

  getPresentationLocalBounds(): RenderBounds {
    return (
      this.runtime?.queryBounds(this, 'get-local-content-bounds') ??
      this.getLocalBounds()
    )
  }

  queryRegionChanges(bounds: TrackedRegion, includes = includeAllRegionNodes) {
    if (!this.runtime || !this.handle) {
      throw new Error('Workspace projection is unavailable')
    }

    return this.runtime.queryRegionChanges(this, bounds, includes)
  }

  queryRegion(
    bounds: RenderRegion,
    includes = includeAllRegionNodes
  ): RenderNode[] {
    if (!this.runtime || !this.handle) {
      throw new Error('Workspace projection is unavailable')
    }

    return this.runtime.queryRegion(this, bounds, includes)
  }

  prepareInteractionQuery(includes: (node: RenderNode) => boolean): void {
    this.runtime?.queryRegion(this, null, includes)
  }

  releaseRegionQuery(): void {
    this.runtime?.releaseRegionQuery(this)
  }

  getTransformRelativeTo(
    ancestor: RenderNode,
    parentTransform?: RenderMatrix
  ): RenderMatrix {
    if (parentTransform && this !== ancestor) {
      return multiplyMatrices(parentTransform, this.localTransform)
    }

    let transform = this === ancestor ? new RenderMatrix() : this.localTransform
    let parent = this === ancestor ? ancestor : this.parent

    while (parent && parent !== ancestor) {
      transform = multiplyMatrices(parent.localTransform, transform)
      parent = parent.parent
    }

    if (!parent) {
      throw new Error('Region target is outside the workspace')
    }

    return transform
  }

  get hasOwnInteractionGeometry(): boolean {
    return this.transformGroup || !!this.__geometryLocalBounds
  }

  declare __geometryLocalBounds?: RenderBounds | null

  /** Geometry in local coordinates, independent of content from descendants. */
  getInteractionBounds(): RenderBounds | null {
    const local = this.__geometryLocalBounds

    return (
      local ?? (this.transformGroup ? null : this.getPresentationLocalBounds())
    )
  }

  getBoundsRelativeTo(
    ancestor: RenderNode,
    transform = this.getTransformRelativeTo(ancestor),
    local = this.getPresentationLocalBounds()
  ): RenderBounds {
    return placeBounds(projectLinearBounds(transform, local), transform)
  }

  getBounds(): RenderBounds {
    if (
      this.runtime &&
      !this.runtime.engine.capabilities.has(
        RenderEngineCapabilities.LOCAL_CONTENT_BOUNDS
      )
    ) {
      const measured = this.runtime.queryBounds(this, 'get-bounds')

      if (measured) {
        return measured
      }
    }

    return this.projectLocalBounds(this.getPresentationLocalBounds())
  }

  private projectLocalBounds(local: RenderBounds): RenderBounds {
    const corners = [
      this.toGlobal({ x: local.x, y: local.y }),
      this.toGlobal({ x: local.x + local.width, y: local.y }),
      this.toGlobal({ x: local.x + local.width, y: local.y + local.height }),
      this.toGlobal({ x: local.x, y: local.y + local.height })
    ]
    const minX = Math.min(...corners.map((point) => point.x))
    const minY = Math.min(...corners.map((point) => point.y))
    const maxX = Math.max(...corners.map((point) => point.x))
    const maxY = Math.max(...corners.map((point) => point.y))

    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
  }

  setTransform(matrix: RenderMatrix): void {
    this.x = matrix.tx
    this.y = matrix.ty
    this.rotation = Math.atan2(matrix.b, matrix.a)
    this.scale.set(
      Math.hypot(matrix.a, matrix.b),
      Math.hypot(matrix.c, matrix.d)
    )
    this.updateEngineProperties({
      x: this.x,
      y: this.y,
      rotation: this.rotation,
      scaleX: this.scale.x * this.getDimensionScaleX(),
      scaleY: this.scale.y * this.getDimensionScaleY(),
      skewX: this.skew.x,
      skewY: this.skew.y
    })
  }

  on(type: string, listener: (event: unknown) => void): this {
    const listeners = this.listeners.get(type) ?? new Set()

    listeners.add(listener)
    this.listeners.set(type, listeners)

    return this
  }

  off(type: string, listener: (event: unknown) => void): this {
    this.listeners.get(type)?.delete(listener)

    return this
  }

  removeAllListeners(): void {
    this.listeners.clear()
  }

  emit(type: string, event: unknown): void {
    this.listeners.get(type)?.forEach((listener) => listener(event))
  }

  destroy(options?: { children?: boolean }): void {
    if (options?.children !== false) {
      ;[...this.children].reverse().forEach((child) => child.destroy(options))
    }

    this.parent?.removeChild(this)
    this.runtime?.destroyObject(this)
    this.removeAllListeners()
  }

  protected updateEngineProperties(
    properties: RenderEngineObjectProperties
  ): void {
    this.runtime?.updateObject(this, properties)
  }
}

export class RenderContainer extends RenderNode {
  constructor(
    properties: RenderEngineObjectProperties = {},
    objectType: RenderEngineObjectType = 'container'
  ) {
    super(objectType)
    if (typeof properties.label === 'string') {
      this.label = properties.label
    }

    if (typeof properties.x === 'number') {
      this.x = properties.x
    }

    if (typeof properties.y === 'number') {
      this.y = properties.y
    }

    if (typeof properties.transformGroup === 'boolean') {
      this.transformGroup = properties.transformGroup
    }
  }
}

export class RenderGraphics extends RenderContainer {
  private static readonly positionBindings = new WeakMap<
    readonly RenderGraphics[],
    {
      runtime: RenderObjectRuntime
      revision: number
      handles: readonly RenderEngineObjectHandle[]
      order: readonly RenderGraphics[]
    }
  >()

  static updatePositions(
    graphics: readonly RenderGraphics[],
    rows: readonly ObjectPositionRow[],
    batch?: FieldUpdateBatch
  ): boolean {
    const runtime = graphics[0]?.runtime

    if (
      !runtime?.engine.updateObjectPositions ||
      graphics.length !== rows.length
    ) {
      return false
    }

    const cached = batch && this.positionBindings.get(graphics)
    const reused =
      cached &&
      cached.runtime === runtime &&
      cached.revision === runtime.bindingRevision &&
      cached.order.length === graphics.length &&
      (cached.order === graphics ||
        cached.order.every((graphic, index) => graphic === graphics[index]))
    const resolved: RenderEngineObjectHandle[] = []
    const handles = reused ? cached.handles : resolved

    if (!reused) {
      for (const graphic of graphics) {
        const handle = graphic.getEngineHandle()

        if (!handle || graphic.runtime !== runtime) {
          return false
        }

        resolved.push(handle)
      }
    }

    if (batch && !reused) {
      this.positionBindings.set(graphics, {
        runtime,
        revision: runtime.bindingRevision,
        handles: Object.freeze(handles),
        order: Object.isFrozen(graphics) ? graphics : graphics.slice()
      })
    }

    // The engine consumes complete poses. Missing axes belong to the retained
    // graphic, never to the change list or the document.
    const keys = batch?.keys ?? rows[0]?.changes.map((field) => field.key)

    if (
      !keys?.length ||
      keys.some((key) => key !== 'x' && key !== 'y') ||
      new Set(keys).size !== keys.length
    ) {
      return false
    }

    const xi = keys.indexOf('x'),
      yi = keys.indexOf('y')
    const positions =
      batch || keys.length === 1
        ? {
            x: batch?.after[xi] ?? new Float64Array(rows.length),
            y: batch?.after[yi] ?? new Float64Array(rows.length)
          }
        : undefined

    if (positions && keys.length === 1) {
      for (let i = 0; i < graphics.length; i++) {
        if (xi < 0) {
          positions.x[i] = graphics[i].x
        }

        if (yi < 0) {
          positions.y[i] = graphics[i].y
        }

        if (!batch) {
          const changes = rows[i].changes

          if (
            changes.length !== 1 ||
            changes[0].key !== keys[0] ||
            typeof changes[0].after !== 'number'
          ) {
            return false
          }

          positions[keys[0] as 'x' | 'y'][i] = changes[0].after
        }
      }
    }

    const accepted = positions
      ? runtime.engine.updateObjectPositions(handles, rows, positions)
      : runtime.engine.updateObjectPositions(handles, rows)

    if (!accepted) {
      return false
    }

    // The engine accepted every pair. Keep queries and future reattachment
    // in sync without sending a second set of individual commands.
    if (positions) {
      for (let i = 0; i < rows.length; i++) {
        graphics[i].retainPosition(positions.x[i], positions.y[i])
      }
    } else {
      for (let i = 0; i < rows.length; i++) {
        const fields = rows[i].changes
        const x = fields[0].key === 'x' ? 0 : 1

        graphics[i].retainPosition(
          fields[x].after as number,
          fields[1 - x].after as number
        )
      }
    }

    runtime.invalidatePositions(graphics)

    return true
  }

  private get hasStroke(): boolean {
    return this.drawOperations.some((operation) => operation.type === 'stroke')
  }

  override getInteractionBounds(): RenderBounds | null {
    // The path alone can exclude painted pixels. Only leaf paint can use
    // aggregate native bounds without including other document elements.
    if (
      this.__geometryLocalBounds &&
      !this.transformGroup &&
      !this.children.some((child) => child.regionMember) &&
      (this.hasStroke ||
        this.children.some(
          (child) =>
            child.visible &&
            child.renderable &&
            child instanceof RenderGraphics &&
            child.hasStroke
        ))
    ) {
      return this.getPresentationLocalBounds()
    }

    return super.getInteractionBounds()
  }

  private drawOperations: RenderEngineDrawOperation[] = []

  private paintStyles = new Map<number, unknown>()

  private drawDirty = false

  private bounds: RenderBounds = { x: 0, y: 0, width: 0, height: 0 }

  private lineStyleValue: {
    width: number
    color: number | string
    alpha: number
  } | null = null

  constructor() {
    super({}, 'graphics')
  }

  clear(): this {
    this.runtime?.releaseGraphicResources(this)
    this.drawOperations = [{ type: 'clear' }]
    this.paintStyles.clear()
    this.bounds = { x: 0, y: 0, width: 0, height: 0 }

    return this.markDrawDirty()
  }

  rect(x: number, y: number, width: number, height: number): this {
    this.drawOperations.push({ type: 'rect', x, y, width, height })
    this.includeBounds(x, y, width, height)

    return this.markDrawDirty()
  }

  text(
    value: Omit<RenderEngineTextOperation, 'type' | 'paint'>,
    fill: unknown
  ): this {
    const operationIndex = this.drawOperations.length

    this.drawOperations.push({
      ...value,
      type: 'text',
      paint: normalizePaint(fill)
    })
    this.paintStyles.set(operationIndex, fill)
    this.includeBounds(value.x, value.y, value.width, value.height)

    return this.markDrawDirty()
  }

  drawRect(x: number, y: number, width: number, height: number): this {
    this.rect(x, y, width, height)
    if (this.lineStyleValue) {
      this.stroke(this.lineStyleValue)
    }

    return this
  }

  ellipse(x: number, y: number, radiusX: number, radiusY: number): this {
    this.drawOperations.push({ type: 'ellipse', x, y, radiusX, radiusY })
    this.includeBounds(x - radiusX, y - radiusY, radiusX * 2, radiusY * 2)

    return this.markDrawDirty()
  }

  circle(x: number, y: number, radius: number): this {
    this.drawOperations.push({ type: 'circle', x, y, radius })
    this.includeBounds(x - radius, y - radius, radius * 2, radius * 2)

    return this.markDrawDirty()
  }

  poly(points: readonly RenderEnginePoint[], close = false): this {
    const ownedPoints = points.map(({ x, y }) => ({ x, y }))

    this.drawOperations.push({ type: 'poly', points: ownedPoints, close })
    ownedPoints.forEach(({ x, y }) => this.includePoint(x, y))

    return this.markDrawDirty()
  }

  moveTo(x: number, y: number): this {
    this.drawOperations.push({ type: 'move-to', x, y })
    this.includePoint(x, y)

    return this.markDrawDirty()
  }

  lineTo(x: number, y: number): this {
    this.drawOperations.push({ type: 'line-to', x, y })
    this.includePoint(x, y)

    return this.markDrawDirty()
  }

  bezierCurveTo(
    controlPoint1X: number,
    controlPoint1Y: number,
    controlPoint2X: number,
    controlPoint2Y: number,
    destinationX: number,
    destinationY: number
  ): this {
    this.drawOperations.push({
      type: 'bezier-curve-to',
      controlPoint1: { x: controlPoint1X, y: controlPoint1Y },
      controlPoint2: { x: controlPoint2X, y: controlPoint2Y },
      destination: { x: destinationX, y: destinationY }
    })
    this.includePoint(controlPoint1X, controlPoint1Y)
    this.includePoint(controlPoint2X, controlPoint2Y)
    this.includePoint(destinationX, destinationY)

    return this.markDrawDirty()
  }

  closePath(): this {
    this.drawOperations.push({ type: 'close-path' })

    return this.markDrawDirty()
  }

  fill(style: unknown): this {
    const operationIndex = this.drawOperations.length

    this.drawOperations.push({
      type: 'fill',
      paint: normalizePaint(style)
    })
    this.paintStyles.set(operationIndex, style)

    return this.markDrawDirty()
  }

  stroke(style: unknown): this {
    const value =
      typeof style === 'object' && style !== null
        ? (style as {
            width?: unknown
            color?: unknown
            alpha?: unknown
            join?: unknown
          })
        : {}
    const width = typeof value.width === 'number' ? value.width : 1
    const join = value.join

    if (
      join !== undefined &&
      join !== 'miter' &&
      join !== 'round' &&
      join !== 'bevel'
    ) {
      throw new Error('Unsupported stroke join')
    }

    const operationIndex = this.drawOperations.length

    this.drawOperations.push({
      type: 'stroke',
      paint: normalizePaint(value),
      width,
      ...(join === undefined ? {} : { join })
    })
    this.paintStyles.set(operationIndex, value)

    return this.markDrawDirty()
  }

  lineStyle(width: number, color: number | string, alpha = 1): this {
    this.lineStyleValue = { width, color, alpha }

    return this
  }

  override getLocalBounds(): RenderBounds {
    return { ...this.bounds }
  }

  getDrawOperations(): readonly RenderEngineDrawOperation[] {
    return this.drawOperations.map((operation, index) => {
      if (!this.paintStyles.has(index)) {
        return operation
      }

      const style = this.paintStyles.get(index)
      const paint =
        this.runtime?.createPaint(style, this) ?? normalizePaint(style)

      if (
        operation.type === 'fill' ||
        operation.type === 'stroke' ||
        operation.type === 'text'
      ) {
        return { ...operation, paint }
      }

      return operation
    })
  }

  isDrawDirty(): boolean {
    return this.drawDirty
  }

  markDrawClean(): void {
    this.drawDirty = false
  }

  override destroy(options?: { children?: boolean }): void {
    this.runtime?.releaseGraphicResources(this)
    super.destroy(options)
  }

  private markDrawDirty(): this {
    this.drawDirty = true
    this.runtime?.markDrawDirty(this)

    return this
  }

  private includePoint(x: number, y: number): void {
    this.includeBounds(x, y, 0, 0)
  }

  private includeBounds(
    x: number,
    y: number,
    width: number,
    height: number
  ): void {
    if (this.bounds.width === 0 && this.bounds.height === 0) {
      this.bounds = { x, y, width, height }

      return
    }

    const minX = Math.min(this.bounds.x, x)
    const minY = Math.min(this.bounds.y, y)
    const maxX = Math.max(this.bounds.x + this.bounds.width, x + width)
    const maxY = Math.max(this.bounds.y + this.bounds.height, y + height)

    this.bounds = { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
  }
}

interface RetainedMeshCoordinates {
  bound: boolean
  keys: string[]
  values: Float64Array[]
}

export class RenderMesh extends RenderContainer {
  private coordinateSlot?: { index: number; data: RetainedMeshCoordinates }

  private detachCoordinates(replacement?: RetainedMeshCoordinates) {
    const slot = this.coordinateSlot

    if (!slot) {
      return
    }

    const { index, data } = slot
    const properties = this.meshProperties as Record<string, unknown>

    // Keep only axes that the accepted replacement will not supply.
    for (let i = 0; i < data.keys.length; i++) {
      const key = data.keys[i]

      if (!replacement?.keys.includes(key)) {
        properties[key] = data.values[i][index]
      }
    }

    data.bound = false
    this.coordinateSlot = undefined
  }

  private meshProperties: RenderEngineObjectProperties

  private static readonly coordinateBindings = new WeakMap<
    object,
    {
      runtime: RenderObjectRuntime
      revision: number
      handles: readonly RenderEngineObjectHandle[]
      order: readonly RenderMesh[]
      reversed: boolean
      storage: { retained?: RetainedMeshCoordinates }
    }
  >()

  static updateCoordinates(
    meshes: readonly RenderMesh[],
    rows: readonly MeshCoordinateRow[],
    keys: Readonly<Record<string, string>>,
    batch?: FieldUpdateBatch
  ): boolean {
    const runtime = meshes[0]?.runtime

    if (
      !runtime?.engine.updateMeshCoordinates ||
      meshes.length !== rows.length
    ) {
      return false
    }

    let binding = batch && this.coordinateBindings.get(batch.order)

    if (binding && binding.order !== meshes) {
      const order = binding.order

      if (order.length !== meshes.length) {
        binding = undefined
      } else {
        for (let i = 0; i < order.length; i++) {
          if (order[i] !== meshes[i]) {
            binding = undefined
            break
          }
        }
      }
    }

    if (!binding && batch?.inverseOrder) {
      const inverse = this.coordinateBindings.get(batch.inverseOrder)
      const n = meshes.length

      // An order token is a hint. Validate every identity against the
      // current attachment before sharing the retained slots.
      if (
        inverse &&
        inverse.runtime === runtime &&
        inverse.revision === runtime.bindingRevision &&
        inverse.order.length === n &&
        inverse.order.every((mesh, i) => meshes[n - 1 - i] === mesh)
      ) {
        binding = {
          ...inverse,
          order: Object.isFrozen(meshes) ? meshes : meshes.slice(),
          handles: Object.freeze(inverse.handles.slice().reverse()),
          reversed: !inverse.reversed
        }
        this.coordinateBindings.set(batch.order, binding)
      }
    }

    if (
      !binding ||
      binding.runtime !== runtime ||
      binding.revision !== runtime.bindingRevision
    ) {
      const handles: RenderEngineObjectHandle[] = []

      for (const mesh of meshes) {
        const handle = mesh.getEngineHandle()

        if (!handle || mesh.runtime !== runtime) {
          return false
        }

        handles.push(handle)
      }

      binding = {
        runtime,
        revision: runtime.bindingRevision,
        handles: Object.freeze(handles),
        order: Object.isFrozen(meshes) ? meshes : meshes.slice(),
        storage: {},
        reversed: false
      }
      if (batch) {
        this.coordinateBindings.set(batch.order, binding)
      }
    }

    if (
      !runtime.engine.updateMeshCoordinates(binding.handles, rows, batch?.after)
    ) {
      return false
    }

    if (batch) {
      const names = batch.keys.map((key) => keys[key])
      const { storage, reversed } = binding
      let data = storage.retained

      if (!data?.bound) {
        data = {
          bound: true,
          keys: names.slice(),
          values: names.map(() => new Float64Array(meshes.length))
        }
        for (let i = 0; i < meshes.length; i++) {
          const mesh = meshes[i]

          mesh.detachCoordinates(data)
          mesh.coordinateSlot = {
            index: reversed ? meshes.length - 1 - i : i,
            data
          }
        }

        storage.retained = data
      }

      // Keep the original storage order even when the caller changes the
      // field list or traversal. Never retain caller-owned numeric buffers.
      for (let j = 0; j < names.length; j++) {
        const index = data.keys.indexOf(names[j])
        let field = data.values[index]

        if (index === -1) {
          field = new Float64Array(meshes.length)
          data.keys.push(names[j])
          data.values.push(field)
        }

        field.set(batch.after[j])
        if (reversed) {
          field.reverse()
        }
      }

      return true
    }

    // The retained object must also reattach at the latest position.
    for (let i = 0; i < meshes.length; i++) {
      meshes[i].detachCoordinates()
      const retained = meshes[i].meshProperties as Record<string, unknown>

      for (const field of rows[i].changes) {
        retained[keys[field.key]] = field.after
      }
    }

    return true
  }

  constructor(properties: RenderEngineObjectProperties = {}) {
    super(properties, 'mesh')
    this.meshProperties = Object.assign(Object.create(null), properties)
  }

  override getEngineProperties(): RenderEngineObjectProperties {
    const slot = this.coordinateSlot
    const result = { ...super.getEngineProperties(), ...this.meshProperties }

    if (!slot) {
      return result
    }

    const { index, data } = slot

    for (let i = 0; i < data.keys.length; i++) {
      ;(result as Record<string, unknown>)[data.keys[i]] = data.values[i][index]
    }

    return result
  }

  update(properties: RenderEngineObjectProperties): void {
    this.detachCoordinates()
    Object.assign(this.meshProperties, properties)
    this.updateEngineProperties(properties)
  }
}
