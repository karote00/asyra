import { ScenePicking } from './scene-picking.js'
import { createEngineGraphics } from './retained-graphics.js'
import { StrokeContexts } from './stroke-context.js'
import { TextChildren } from './text-children.js'
import { measureTextLayout } from './text-layout.js'
import { MaterialMesh } from './mesh-material-batch.js'
import { MeshMaterialResources } from './mesh-material-resources.js'
import { PixiBatchPartitions } from './pixi-batch-partitions.js'
import {
  RenderEngineCapabilities,
  isSpatialQuery,
  UnsupportedRenderEngineCapabilityError,
  type PositionBatch,
  type ObjectPositionRow,
  type RenderEngine,
  type RenderEngineCapability,
  type RenderEngineCommand,
  type RenderEngineCommandResult,
  type RenderEngineDestroyResult,
  type RenderEngineDrawOperation,
  type RenderEngineFrameCallback,
  type RenderEngineInitializeOptions,
  type RenderEngineInitializeResult,
  type RenderEngineInteractionEvent,
  type RenderEngineInteractionListener,
  type RenderEngineInteractionType,
  type RenderEngineObjectHandle,
  type RenderEngineObjectProperties,
  type RenderEnginePaint,
  type RenderEngineMeshMaterial,
  type RenderEngineQuery,
  type RenderEngineQueryResult,
  type RenderEngineResourceDescriptor,
  type RenderEngineResourceHandle
} from '@asyra/render-engine'
import {
  Application,
  Container,
  Graphics,
  Mesh,
  MeshGeometry,
  Rectangle,
  Texture,
  type FederatedPointerEvent
} from 'pixi.js'
import {
  createPixiOwnedResource,
  getPixiGradientResourceKey,
  type PixiOwnedResource
} from './pixi-resources.js'

type PixiObject = Container | Graphics | Mesh

type StoredObjectHandle = RenderEngineObjectHandle &
  Readonly<{ kind: 'pixi-object'; id: string }>

type StoredResourceHandle = RenderEngineResourceHandle &
  Readonly<{ kind: 'pixi-resource'; id: string }>

type AppendHost = Readonly<{
  appendChild: (surface: unknown) => unknown
}>

type MeshProperties = Readonly<{
  positions?: ArrayLike<number>
  indices?: ArrayLike<number>
  uvs?: ArrayLike<number>
}>

const interactionTypes: readonly RenderEngineInteractionType[] = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'pointerover',
  'pointerout'
]

const isAppendHost = (value: unknown): value is AppendHost =>
  typeof value === 'object' &&
  value !== null &&
  'appendChild' in value &&
  typeof value.appendChild === 'function'

const isTranslation = (
  fields: RenderEngineObjectProperties
): fields is RenderEngineObjectProperties & { x: number; y: number } => {
  if (!Number.isFinite(fields.x) || !Number.isFinite(fields.y)) {
    return false
  }

  // Only plain position records can skip the general property handler.
  // Preserve inherited or non-enumerable styles on other input shapes.
  const prototype = Object.getPrototypeOf(fields)

  if (prototype !== Object.prototype && prototype !== null) {
    return false
  }

  const keys = Object.getOwnPropertyNames(fields)

  return keys.length === 2 && keys.includes('x') && keys.includes('y')
}

const toFiniteNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const toFloat32Array = (value: ArrayLike<number> | undefined) =>
  value ? Float32Array.from(value) : new Float32Array(0)

const toUint32Array = (value: ArrayLike<number> | undefined) =>
  value ? Uint32Array.from(value) : new Uint32Array(0)

export class PixiRenderEngine implements RenderEngine {
  private readonly strokes = new StrokeContexts()

  private readonly meshMaterials = new MeshMaterialResources()

  private readonly meshMaterialKeys = new WeakMap<Mesh, string>()

  private readonly textChildren = new TextChildren()

  readonly name = 'pixi'

  readonly capabilities: ReadonlySet<RenderEngineCapability> = new Set(
    Object.values(RenderEngineCapabilities)
  )

  private readonly batchPartitions = new PixiBatchPartitions()

  // Handles are immutable identities within one engine. Never retain the
  // caller's mutable array, row values, or resolutions across object retirement.
  private positionTargets?: {
    handles: readonly RenderEngineObjectHandle[]
    objects: readonly PixiObject[]
  }

  private app: Application | null = null

  private borrowedCanvas = false

  private picking?: ScenePicking

  get indexedPicking() {
    return this.enginePointerEvents === 'none'
  }

  private rootHandle: StoredObjectHandle | null = null

  private readonly objects = new Map<RenderEngineObjectHandle, PixiObject>()

  private objectHandles = new WeakMap<PixiObject, RenderEngineObjectHandle>()

  private readonly resources = new Map<
    RenderEngineResourceHandle,
    PixiOwnedResource
  >()

  private readonly gradientResources = new Map<
    string,
    { resource: PixiOwnedResource; users: number }
  >()

  private readonly interactionListeners =
    new Set<RenderEngineInteractionListener>()

  private frameRequest: number | null = null

  private frameHandler: FrameRequestCallback | null = null

  private destroyed = false

  private nextHandleId = 1

  private releasePointerMove?: () => void

  constructor(
    private readonly bindPointerMove?: (
      enable: (value: boolean) => void
    ) => () => void,
    private readonly enginePointerEvents: 'all' | 'move' | 'none' = 'all'
  ) {}

  async initialize(
    options: RenderEngineInitializeOptions
  ): Promise<RenderEngineInitializeResult> {
    this.assertActive()
    if (this.app) {
      throw new Error('Pixi render engine is already initialized')
    }

    const app = new Application()
    const runtimeWindow = typeof window === 'undefined' ? null : window

    const target =
      typeof HTMLCanvasElement !== 'undefined' &&
      options.host instanceof HTMLCanvasElement
        ? options.host
        : null

    this.borrowedCanvas = target !== null
    try {
      await app.init({
        width: options.width,
        height: options.height,
        antialias: options.antialias ?? true,
        resolution: target
          ? 1
          : (options.resolution ??
            Math.min(runtimeWindow?.devicePixelRatio ?? 1, 2)),
        autoDensity: target ? false : (options.autoDensity ?? true),
        autoStart: false,
        // Only targeted pointer events have engine consumers. InputSystem owns the wheel.
        eventFeatures: {
          wheel: false,
          globalMove: false,
          ...(this.enginePointerEvents !== 'all' && { click: false }),
          ...(this.enginePointerEvents === 'none' && { move: false })
        },
        ...(options.backgroundColor !== undefined
          ? { backgroundColor: options.backgroundColor }
          : {}),
        ...(options.backgroundAlpha !== undefined
          ? { backgroundAlpha: options.backgroundAlpha }
          : {}),
        ...(target ? { canvas: target } : {}),
        ...(!target && runtimeWindow ? { resizeTo: runtimeWindow } : {})
      })

      app.stage.eventMode = 'static'
      this.app = app
      this.rootHandle = this.createObjectHandle('root')
      this.objectHandles.set(app.stage, this.rootHandle)
      if (this.enginePointerEvents !== 'none') {
        this.attachInteractionEvents(app.stage)
        this.releasePointerMove = this.bindPointerMove?.((enabled) => {
          const features = app.renderer.events.features

          if (features.move !== enabled) {
            features.move = enabled
          }
        })
      }

      if (!target && isAppendHost(options.host)) {
        options.host.appendChild(app.canvas)
      }

      return {
        surface: app.canvas,
        inputTarget: app.canvas,
        runtime: app,
        root: this.rootHandle
      }
    } catch (error) {
      this.releasePointerMove?.()
      this.releasePointerMove = undefined
      this.detachInteractionEvents(app.stage)
      try {
        app.destroy(!this.borrowedCanvas)
      } catch {
        // Pixi plugins may not have completed initialization; preserve the
        // owner failure instead of replacing it with a partial-cleanup error.
      }

      this.app = null
      this.rootHandle = null
      this.objectHandles = new WeakMap()
      throw error
    }
  }

  updateObjectPositions(
    handles: readonly RenderEngineObjectHandle[],
    rows: readonly ObjectPositionRow[],
    positions?: PositionBatch
  ): boolean {
    return (
      handles.length === rows.length &&
      this.applyPositions(handles, positions ?? rows)
    )
  }

  private applyPositions(
    handles: readonly RenderEngineObjectHandle[],
    rows: readonly ObjectPositionRow[] | PositionBatch
  ) {
    this.assertReady()
    const length = 'x' in rows ? rows.x.length : rows.length

    if (
      !length ||
      handles.length !== length ||
      ('x' in rows && rows.y.length !== length)
    ) {
      return false
    }

    // Validate every pair, including repeated submissions of the same handles.
    const previous = this.positionTargets
    const sameOrder = previous?.handles === handles
    let resolved:
      { handles: RenderEngineObjectHandle[]; objects: PixiObject[] } | undefined

    for (let i = 0; i < length; i++) {
      if ('x' in rows) {
        if (!Number.isFinite(rows.x[i]) || !Number.isFinite(rows.y[i])) {
          return false
        }
      } else {
        const fields = rows[i].changes

        if (
          fields.length !== 2 ||
          !(
            (fields[0].key === 'x' && fields[1].key === 'y') ||
            (fields[0].key === 'y' && fields[1].key === 'x')
          ) ||
          !Number.isFinite(fields[0].after) ||
          !Number.isFinite(fields[1].after)
        ) {
          return false
        }
      }

      if (sameOrder) {
        continue
      }

      const handle = handles[i]

      if (
        !resolved &&
        previous &&
        previous.handles.length === handles.length &&
        previous.handles[i] === handle
      ) {
        continue
      }

      resolved ??= {
        handles: previous?.handles.slice(0, i) ?? [],
        objects: previous?.objects.slice(0, i) ?? []
      }
      resolved.handles.push(handle)
      resolved.objects.push(this.getOwnedObject(handle))
    }

    if (resolved) {
      this.positionTargets = {
        handles: Object.isFrozen(handles) ? handles : resolved.handles,
        objects: Object.freeze(resolved.objects)
      }
    }

    if (!this.positionTargets) {
      return false
    }

    this.batchPartitions.setPositions(this.positionTargets.objects, rows)
    this.textChildren.resolution.placement()

    return true
  }

  execute(command: RenderEngineCommand): RenderEngineCommandResult {
    const app = this.assertReady()

    switch (command.type) {
      case 'create-object': {
        const object = this.createPixiObject(
          command.objectType,
          command.properties
        )
        const handle = this.createObjectHandle(command.requestId)

        this.objects.set(handle, object)
        this.objectHandles.set(object, handle)
        if (this.indexedPicking && command.properties?.regionMember) {
          this.picking ??= new ScenePicking()
          this.picking.members.set(object, handle)
        }

        return {
          commandType: command.type,
          status: 'applied',
          object: handle
        }
      }

      case 'update-object': {
        const object = this.getOwnedObject(command.object)
        const fields = command.properties

        if (fields.x !== undefined || fields.y !== undefined) {
          this.textChildren.resolution.placement()
        }

        // A translation changes neither text density nor geometry. Apply both
        // axes with one native notification, keeping mixed commands intact.
        if (isTranslation(fields)) {
          this.batchPartitions.restorePosition(object)
          object.position.set(fields.x, fields.y)
        } else {
          this.applyObjectProperties(object, fields)
        }

        return { commandType: command.type, status: 'applied' }
      }

      case 'destroy-object': {
        const object = this.getOwnedObject(command.object)

        this.destroyPixiObject(object)
        this.objects.delete(command.object)

        return { commandType: command.type, status: 'applied' }
      }

      case 'append-child':
        this.textChildren.resolution.invalidate()
        this.batchPartitions.append(
          this.getOwnedObject(command.parent),
          this.getOwnedObject(command.child)
        )

        return { commandType: command.type, status: 'applied' }
      case 'remove-child':
        this.textChildren.resolution.invalidate()
        this.batchPartitions.remove(
          this.getOwnedObject(command.parent),
          this.getOwnedObject(command.child)
        )

        return { commandType: command.type, status: 'applied' }
      case 'set-child-index':
        this.batchPartitions.setIndex(
          this.getOwnedObject(command.parent),
          this.getOwnedObject(command.child),
          command.index
        )

        return { commandType: command.type, status: 'applied' }
      case 'draw': {
        const object = this.getOwnedObject(command.object)

        if (!(object instanceof Graphics)) {
          throw new Error('Pixi draw commands require a graphics object')
        }

        if (this.strokes.reuse(object, command.operations)) {
          this.textChildren.trim(object)
        } else {
          this.strokes.writable(object)
          let next = this.textChildren.count(object)
          let replaced = false

          try {
            for (const operation of command.operations) {
              if (operation.type === 'clear') {
                next = 0
                replaced = true
                object.clear()
              } else if (operation.type === 'text') {
                this.textChildren.draw(
                  object,
                  next,
                  operation,
                  this.resolvePaint(operation.paint)
                )
                next++
              } else {
                this.applyDrawOperation(object, operation)
              }
            }
          } finally {
            this.textChildren.trim(object, next, replaced)
          }

          this.strokes.remember(object, command.operations)
        }

        return { commandType: command.type, status: 'applied' }
      }

      case 'create-resource': {
        const handle = this.createResourceHandle(command.requestId)

        this.resources.set(handle, this.createOwnedResource(command.descriptor))

        return {
          commandType: command.type,
          status: 'applied',
          resource: handle
        }
      }

      case 'destroy-resource':
        this.destroyOwnedResource(command.resource)

        return { commandType: command.type, status: 'applied' }
      case 'resize':
        app.renderer.resize(command.width, command.height)
        this.textChildren.resolution.placement()

        return { commandType: command.type, status: 'applied' }
      case 'set-viewport':
        if (
          app.stage.scale.x !== command.scale.x ||
          app.stage.scale.y !== command.scale.y
        ) {
          const { x, y } = app.stage.scale

          app.stage.scale.set(command.scale.x, command.scale.y)
          this.textChildren.resolution.transform(app.stage, x, y)
        }

        app.stage.position.set(command.position.x, command.position.y)
        this.textChildren.resolution.placement()

        return { commandType: command.type, status: 'applied' }
      case 'flush':
        this.strokes.reset()
        this.textChildren.resolution.flush(
          app.renderer.resolution,
          app.renderer.screen
        )
        app.render()

        return { commandType: command.type, status: 'applied' }
    }
  }

  query(query: RenderEngineQuery): RenderEngineQueryResult {
    const app = this.assertReady()

    if (isSpatialQuery(query)) {
      throw new UnsupportedRenderEngineCapabilityError(this.name, [
        RenderEngineCapabilities.SPATIAL_QUERIES
      ])
    }

    switch (query.type) {
      case 'measure-text':
        return measureTextLayout(query.layout)
      case 'snapshot': {
        if (
          !Number.isInteger(query.maxDimension) ||
          query.maxDimension < 1 ||
          query.maxDimension > 1024
        ) {
          throw new RangeError('Snapshot dimension must be between 1 and 1024')
        }

        const target = this.getOwnedObject(query.object)
        const local = target.getLocalBounds()
        const bounds = {
          x: local.x,
          y: local.y,
          width: local.width,
          height: local.height
        }

        if (
          !Object.values(bounds).every(Number.isFinite) ||
          bounds.width <= 0 ||
          bounds.height <= 0
        ) {
          throw new Error('Snapshot target has no finite visible bounds')
        }

        if (query.region) {
          const region = query.region

          if (
            ![region.x, region.y, region.width, region.height].every(
              Number.isFinite
            ) ||
            region.width <= 0 ||
            region.height <= 0 ||
            region.x < local.x ||
            region.y < local.y ||
            region.x + region.width > local.x + local.width ||
            region.y + region.height > local.y + local.height
          ) {
            throw new RangeError('Snapshot region must be inside target bounds')
          }

          Object.assign(bounds, region)
        }

        // Pixi truncates extraction frames to whole local units before applying
        // resolution. Enclose fractional content explicitly and report the same
        // frame so image pixels and review coordinates describe one region.
        const enclosingSize = (size: number) =>
          Math.max(1, Math.ceil(size - Number.EPSILON * Math.max(1, size) * 4))

        bounds.width = enclosingSize(bounds.width)
        bounds.height = enclosingSize(bounds.height)
        if (
          query.nativeResolution &&
          Math.max(bounds.width, bounds.height) > query.maxDimension
        ) {
          throw new RangeError(
            'Native-resolution snapshot exceeds the capture limit; request a region within the limit. No downsampling was performed.'
          )
        }

        const resolution = query.nativeResolution
          ? 1
          : Math.min(
              4,
              query.maxDimension / Math.max(bounds.width, bounds.height)
            )
        const canvas = this.textChildren.resolution.capture(
          target,
          resolution,
          () =>
            app.renderer.extract.canvas({
              target,
              frame: new Rectangle(
                bounds.x,
                bounds.y,
                bounds.width,
                bounds.height
              ),
              resolution,
              clearColor: '#ffffff',
              antialias: true
            })
        )
        const dataUrl = canvas.toDataURL?.('image/png')

        if (
          !Number.isInteger(canvas.width) ||
          !Number.isInteger(canvas.height) ||
          canvas.width < 1 ||
          canvas.height < 1 ||
          canvas.width > query.maxDimension ||
          canvas.height > query.maxDimension ||
          (query.nativeResolution &&
            (canvas.width !== bounds.width ||
              canvas.height !== bounds.height)) ||
          !dataUrl?.startsWith('data:image/png;base64,') ||
          dataUrl.length > 8 * 1024 * 1024
        ) {
          throw new Error('Snapshot image unavailable')
        }

        return {
          type: 'snapshot',
          dataUrl,
          width: canvas.width,
          height: canvas.height,
          bounds
        }
      }

      case 'get-local-content-bounds':
      case 'get-bounds': {
        const object = this.getOwnedObject(query.object)
        const bounds =
          query.type === 'get-local-content-bounds'
            ? object.getLocalBounds()
            : object.getBounds()

        return {
          type: 'bounds',
          bounds: {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height
          }
        }
      }

      case 'to-local': {
        const point = this.getOwnedObject(query.object).toLocal(query.point)

        return { type: 'point', point: { x: point.x, y: point.y } }
      }

      case 'to-global': {
        const point = this.getOwnedObject(query.object).toGlobal(query.point)

        return { type: 'point', point: { x: point.x, y: point.y } }
      }

      case 'hit-test': {
        if (query.candidates) {
          this.picking ??= new ScenePicking()
          const hit = this.picking.pick(
            app.stage,
            query.point.x,
            query.point.y,
            query.candidates
          )

          return {
            type: 'hit',
            target: this.findObjectHandle(hit),
            point: query.point
          }
        }

        const boundary = app.renderer.events.rootBoundary

        // Pointer events normally set this root. Core queries may precede them,
        // and must always search this engine's stage, not the last rendered object.
        boundary.rootTarget = app.stage
        const target = boundary.hitTest(
          query.point.x,
          query.point.y
        ) as Container | null

        return {
          type: 'hit',
          target: this.findObjectHandle(target),
          point: query.point
        }
      }
    }
  }

  subscribeToInteraction(
    listener: RenderEngineInteractionListener
  ): () => void {
    this.assertActive()
    this.interactionListeners.add(listener)

    return () => {
      this.interactionListeners.delete(listener)
    }
  }

  requestFrame(callback: RenderEngineFrameCallback): void {
    this.assertReady()
    this.cancelFrame()

    const frameHandler: FrameRequestCallback = (timestamp) => {
      if (this.frameHandler !== frameHandler) {
        return
      }

      this.frameHandler = null
      this.frameRequest = null
      callback(timestamp)
    }

    this.frameHandler = frameHandler
    this.frameRequest = requestAnimationFrame(frameHandler)
  }

  cancelFrame(): void {
    this.frameHandler = null
    if (this.frameRequest === null) {
      return
    }

    cancelAnimationFrame(this.frameRequest)
    this.frameRequest = null
  }

  destroy(): RenderEngineDestroyResult {
    if (this.destroyed) {
      return {
        destroyedObjects: 0,
        destroyedResources: 0,
        alreadyDestroyed: true
      }
    }

    const result: RenderEngineDestroyResult = {
      destroyedObjects: this.objects.size,
      destroyedResources: this.resources.size,
      alreadyDestroyed: false
    }

    this.positionTargets = undefined
    this.cancelFrame()
    this.releasePointerMove?.()
    this.releasePointerMove = undefined
    if (this.app) {
      this.detachInteractionEvents(this.app.stage)
    }

    for (const handle of [...this.resources.keys()]) {
      this.destroyOwnedResource(handle)
    }

    for (const object of [...this.objects.values()].reverse()) {
      this.destroyPixiObject(object)
    }

    this.objects.clear()
    this.interactionListeners.clear()
    if (this.app) {
      this.batchPartitions.dispose(this.app.stage)
    }

    this.app?.destroy(!this.borrowedCanvas)
    this.app = null
    this.rootHandle = null
    this.objectHandles = new WeakMap()
    this.picking = undefined
    this.destroyed = true

    return result
  }

  private readonly handlePixiInteraction = (
    event: FederatedPointerEvent
  ): void => {
    const normalizedEvent: RenderEngineInteractionEvent = {
      type: event.type as RenderEngineInteractionType,
      pointerId: event.pointerId,
      button: event.button,
      buttons: event.buttons,
      position: { x: event.global.x, y: event.global.y },
      modifiers: {
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey
      },
      target: this.findObjectHandle(event.target as Container | null),
      timestamp: event.timeStamp
    }

    for (const listener of this.interactionListeners) {
      listener(normalizedEvent)
    }
  }

  private attachInteractionEvents(stage: Container): void {
    interactionTypes.forEach((type) => {
      stage.on(type, this.handlePixiInteraction)
    })
  }

  private detachInteractionEvents(stage: Container): void {
    interactionTypes.forEach((type) => {
      stage.off(type, this.handlePixiInteraction)
    })
  }

  private createPixiObject(
    objectType: 'container' | 'graphics' | 'mesh',
    properties: RenderEngineObjectProperties = {}
  ): PixiObject {
    let object: PixiObject

    switch (objectType) {
      case 'container':
        object = new Container()
        break
      case 'graphics':
        object = createEngineGraphics(this.app?.renderer)
        break
      case 'mesh': {
        const mesh = properties.geometry as MeshProperties | undefined
        const geometry = new MeshGeometry({
          positions: toFloat32Array(mesh?.positions),
          indices: toUint32Array(mesh?.indices),
          uvs: toFloat32Array(mesh?.uvs)
        })

        object = new MaterialMesh({ geometry, texture: Texture.WHITE })
        break
      }
    }

    this.applyObjectProperties(object, properties, false)

    return object
  }

  private applyObjectProperties(
    object: PixiObject,
    properties: RenderEngineObjectProperties,
    updateGeometry = true
  ): void {
    const previousScaleX = object.scale.x,
      previousScaleY = object.scale.y
    const previousSkewX = object.skew.x,
      previousSkewY = object.skew.y
    const previousRotation = object.rotation
    const numericProperties = [
      'x',
      'y',
      'alpha',
      'angle',
      'rotation',
      'zIndex'
    ] as const

    if (
      updateGeometry &&
      (properties.x !== undefined || properties.y !== undefined)
    ) {
      this.batchPartitions.restorePosition(object)
    }

    numericProperties.forEach((property) => {
      const value = toFiniteNumber(properties[property])

      if (value !== undefined) {
        object[property] = value
      }
    })

    if (typeof properties.label === 'string') {
      object.label = properties.label
    }

    if (typeof properties.transformGroup === 'boolean') {
      object.isRenderGroup = properties.transformGroup
    }

    if (typeof properties.visible === 'boolean') {
      object.visible = properties.visible
    }

    if (typeof properties.renderable === 'boolean') {
      object.renderable = properties.renderable
    }

    if (typeof properties.eventMode === 'string') {
      object.eventMode = properties.eventMode as typeof object.eventMode
    }

    if (typeof properties.cursor === 'string') {
      object.cursor = properties.cursor as typeof object.cursor
    }

    if (typeof properties.batched === 'boolean') {
      if (object instanceof Graphics) {
        const batchMode = properties.batched ? 'auto' : 'no-batch'

        if (object.context.batchMode !== batchMode) {
          this.strokes.writable(object)
          object.context.batchMode = batchMode
          object.context.dirty = true
        }
      } else if (object instanceof MaterialMesh) {
        object.setBatching(properties.batched)
      } else {
        ;(object as PixiObject & { batched?: boolean }).batched =
          properties.batched
      }
    }

    const width = toFiniteNumber(properties.width)
    const height = toFiniteNumber(properties.height)

    if (width !== undefined && width > 0) {
      object.width = width
    }

    if (height !== undefined && height > 0) {
      object.height = height
    }

    const scaleX = toFiniteNumber(properties.scaleX)
    const scaleY = toFiniteNumber(properties.scaleY)

    if (scaleX !== undefined || scaleY !== undefined) {
      object.scale.set(scaleX ?? object.scale.x, scaleY ?? object.scale.y)
    }

    const skewX = toFiniteNumber(properties.skewX)
    const skewY = toFiniteNumber(properties.skewY)

    if (skewX !== undefined || skewY !== undefined) {
      object.skew.set(skewX ?? object.skew.x, skewY ?? object.skew.y)
    }

    if (
      previousScaleX !== object.scale.x ||
      previousScaleY !== object.scale.y ||
      previousSkewX !== object.skew.x ||
      previousSkewY !== object.skew.y ||
      previousRotation !== object.rotation
    ) {
      this.textChildren.resolution.transform(
        object,
        previousScaleX,
        previousScaleY,
        previousSkewX !== object.skew.x ||
          previousSkewY !== object.skew.y ||
          previousRotation !== object.rotation
      )
    }

    if (object instanceof Mesh) {
      if ('material' in properties) {
        const material = properties.material as RenderEngineMeshMaterial | null
        const previousKey = this.meshMaterialKeys.get(object)

        if (material) {
          const next = this.meshMaterials.acquire(material)

          object.texture = next.texture
          this.meshMaterialKeys.set(object, next.key)
        } else {
          object.texture = Texture.WHITE
          this.meshMaterialKeys.delete(object)
        }

        if (previousKey) {
          this.meshMaterials.release(previousKey)
        }
      }

      const geometry = properties.geometry as MeshProperties | undefined

      if (geometry && updateGeometry) {
        object.geometry.positions = toFloat32Array(geometry.positions)
        object.geometry.uvs = toFloat32Array(geometry.uvs)
        object.geometry.indices = toUint32Array(geometry.indices)
        object.geometry.getBuffer('aPosition').update()
        object.geometry.getBuffer('aUV').update()
        object.geometry.getIndex().update()
      }

      const tint = toFiniteNumber(properties.tint)

      if (tint !== undefined) {
        object.tint = tint
      }
    }
  }

  private applyDrawOperation(
    graphics: Graphics,
    operation: Exclude<RenderEngineDrawOperation, { type: 'text' | 'clear' }>
  ): void {
    switch (operation.type) {
      case 'rect':
        graphics.rect(
          operation.x,
          operation.y,
          operation.width,
          operation.height
        )
        break
      case 'ellipse':
        graphics.ellipse(
          operation.x,
          operation.y,
          operation.radiusX,
          operation.radiusY
        )
        break
      case 'circle':
        graphics.circle(operation.x, operation.y, operation.radius)
        break
      case 'poly':
        graphics.poly(
          operation.points as { x: number; y: number }[],
          operation.close
        )
        break
      case 'move-to':
        graphics.moveTo(operation.x, operation.y)
        break
      case 'line-to':
        graphics.lineTo(operation.x, operation.y)
        break
      case 'bezier-curve-to':
        graphics.bezierCurveTo(
          operation.controlPoint1.x,
          operation.controlPoint1.y,
          operation.controlPoint2.x,
          operation.controlPoint2.y,
          operation.destination.x,
          operation.destination.y
        )
        break
      case 'close-path':
        graphics.closePath()
        break
      case 'fill':
        graphics.fill(this.resolvePaint(operation.paint) as never)
        break
      case 'stroke':
        graphics.stroke({
          ...(this.resolvePaint(operation.paint) as object),
          width: operation.width,
          ...(operation.join === undefined ? {} : { join: operation.join })
        } as never)
        break
    }
  }

  private resolvePaint(paint: RenderEnginePaint): unknown {
    if (paint.resource) {
      const resource = this.resources.get(paint.resource)

      if (!resource) {
        throw new Error('Pixi render engine does not own resource handle')
      }

      return resource.value
    }

    return {
      ...(paint.color !== undefined ? { color: paint.color } : {}),
      ...(paint.alpha !== undefined ? { alpha: paint.alpha } : {})
    }
  }

  private createOwnedResource(
    descriptor: RenderEngineResourceDescriptor
  ): PixiOwnedResource {
    const key = getPixiGradientResourceKey(descriptor)

    if (key === undefined) {
      return createPixiOwnedResource(descriptor)
    }

    let entry = this.gradientResources.get(key)

    if (!entry) {
      entry = { resource: createPixiOwnedResource(descriptor), users: 0 }
      this.gradientResources.set(key, entry)
    }

    entry.users += 1
    const leased = entry

    return {
      value: leased.resource.value,

      destroy: () => {
        leased.users -= 1
        if (leased.users === 0) {
          this.gradientResources.delete(key)
          leased.resource.destroy?.()
        }
      }
    }
  }

  private destroyOwnedResource(handle: RenderEngineResourceHandle): void {
    const resource = this.resources.get(handle)

    if (!resource) {
      throw new Error('Pixi render engine does not own resource handle')
    }

    resource.destroy?.()
    this.resources.delete(handle)
  }

  private destroyPixiObject(object: PixiObject): void {
    this.positionTargets = undefined
    if (object instanceof Graphics) {
      this.strokes.dispose(object)
      this.textChildren.trim(object)
    }

    const parent = this.batchPartitions.parentOf(object)

    if (parent) {
      this.batchPartitions.remove(parent, object)
    }

    this.batchPartitions.dispose(object)
    if (object instanceof Mesh) {
      const key = this.meshMaterialKeys.get(object)

      if (key) {
        this.meshMaterials.release(key)
      }

      this.meshMaterialKeys.delete(object)
    }

    const ownedGeometry = object instanceof Mesh ? object.geometry : null

    try {
      object.destroy({
        children: false,
        texture: false,
        textureSource: false
      })
    } finally {
      ownedGeometry?.destroy()
    }
  }

  private getOwnedObject(handle: RenderEngineObjectHandle): PixiObject {
    if (handle === this.rootHandle) {
      return this.assertReady().stage
    }

    const object = this.objects.get(handle)

    if (!object) {
      throw new Error('Pixi render engine does not own object handle')
    }

    return object
  }

  private findObjectHandle(
    target: Container | null
  ): RenderEngineObjectHandle | null {
    let current = target

    while (current) {
      const handle = this.objectHandles.get(current)

      if (handle) {
        return handle
      }

      current = current.parent
    }

    return null
  }

  private createObjectHandle(requestId: string): StoredObjectHandle {
    return Object.freeze({
      kind: 'pixi-object',
      id: `${requestId}:${this.nextHandleId++}`
    }) as StoredObjectHandle
  }

  private createResourceHandle(requestId: string): StoredResourceHandle {
    return Object.freeze({
      kind: 'pixi-resource',
      id: `${requestId}:${this.nextHandleId++}`
    }) as StoredResourceHandle
  }

  private assertReady(): Application {
    this.assertActive()
    if (!this.app) {
      throw new Error('Pixi render engine is not initialized')
    }

    return this.app
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('Pixi render engine is destroyed')
    }
  }
}

export const createPixiRenderEngine = (): RenderEngine => new PixiRenderEngine()
