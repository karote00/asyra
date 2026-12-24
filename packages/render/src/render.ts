import type {
  FieldUpdateBatch,
  DirectFieldChange,
  DirectFieldRow,
  DirectFieldRowsUpdate
} from './types/render-strategy.js'
import { SpatialQueries } from './queries/spatial-query.js'
import type {
  SpatialVector,
  SpatialRay,
  RenderEnginePoint
} from '@asyra/render-engine'
import {
  RenderEngineCapabilities,
  assertRenderEngineCapabilities,
  type RenderEngine,
  type RenderEngineProvider,
  type RenderEngineSnapshotResult,
  type RenderEngineBounds,
  type RenderEngineObjectHandle
} from '@asyra/render-engine'
import {
  DataTypes,
  MouseData,
  emitDiagnosticCounter,
  measureBrowserDragPhase
} from '@asyra/utils'
import type { PositionData, RenderPointerPositions } from '@asyra/utils'
import { RenderElementData, RenderContainerData } from './types.js'
import { ViewportLayer } from './layers/viewport/index.js'
import { RenderLayerRegistry } from './registries/render-layer.js'
import type { RenderLayerRegistration } from './types/render-layer.js'
import renderStrategyRegistry, {
  RenderStrategyRegistry
} from './registries/render-strategy.js'
import RenderInteractionBridge from './interaction/interaction-bridge.js'
import RenderEngineInteractionBridge from './interaction/engine-interaction-bridge.js'
import interactionTargetRegistry, {
  InteractionTargetRegistry
} from './registries/interaction-target.js'
import renderInteractionHandlerRegistry, {
  RenderInteractionHandlerRegistry
} from './registries/render-interaction-handler.js'
import {
  CanvasPipelineEvidenceKinds,
  hasCanvasPipelineEvidenceSubscribers,
  isCanvasPipelineDebuggerOwned,
  publishCanvasPipelineEvidence,
  snapshotCanvasPipelineCommand,
  snapshotCanvasPipelineValue
} from './diagnostics/canvas-pipeline.js'
import type { RenderEngineCommand } from '@asyra/render-engine'
import {
  RenderContainer,
  RenderGraphics,
  type RenderNode,
  RenderObjectRuntime
} from './types/render-object.js'
import type {
  RenderInteractionTarget,
  RenderInteractionHandlerRegistration,
  RenderInteractionEventType
} from './types/render-interaction.js'
import {
  InvalidRenderEngineProviderResultError,
  MissingRenderEngineProviderError
} from './errors.js'

const isPointerSurface = (value: unknown): value is HTMLCanvasElement =>
  typeof value === 'object' &&
  value !== null &&
  'addEventListener' in value &&
  'removeEventListener' in value

export interface RenderEngineProviderOptions {
  engine?: RenderEngine
  engineProvider?: RenderEngineProvider
}

export type RenderEngineProviderCleanup = () => void

export interface RenderApplication {
  canvas: HTMLCanvasElement | null
  instance: unknown
  render: () => void
}

export interface RenderContentMeasurement {
  readonly elementId: string
  readonly bounds: RenderEngineBounds | null
}

class Render {
  app: RenderApplication | null = null

  private spatialSurfaceSize = { width: 0, height: 0 }

  viewport: ViewportLayer

  private customLayerContainers: RenderContainer[] = []

  private attachedCustomLayers = new Set<RenderContainer>()

  private started = false

  private frameScheduled = false

  private _animateHandler: () => void

  readonly interactionOwner: symbol | undefined

  private interactionBridge: RenderInteractionBridge

  private readonly engineInteractionBridge: RenderEngineInteractionBridge

  private unsubscribeEngineInteraction: (() => void) | null = null

  private engine: RenderEngine | null = null

  private providedEngine: RenderEngine | null = null

  private engineProvider: RenderEngineProvider | null = null

  private providerToken = Symbol('render-engine-provider')

  private runtime: RenderObjectRuntime | null = null

  private renderDirty = true

  private addedSceneMembers = false

  private nextFrameRenderDirty = false

  private flushingFrame = false

  private updatingLayers = false

  private renderFrameId = 0

  private currentFrameHandoffCount = 0

  private readonly renderLayerRegistry = new RenderLayerRegistry()

  private readonly teardownCleanups = new Set<() => void>()

  private readonly frameCompleteSubscribers = new Set<() => void>()

  private runtimeGeneration = 0

  private pendingInitializations = 0

  private resettingRuntime = false

  constructor(
    options: RenderEngineProviderOptions = {},
    private readonly interactionTargets = new InteractionTargetRegistry(),
    private readonly interactionHandlers = new RenderInteractionHandlerRegistry(),
    readonly strategies = new RenderStrategyRegistry()
  ) {
    if (options.engine && options.engineProvider) {
      throw new Error(
        'Configure either a render engine instance or provider, not both'
      )
    }

    this.providedEngine = options.engine ?? null
    this.engineProvider = options.engineProvider ?? null
    this.viewport = new ViewportLayer(this.strategies)
    this._animateHandler = this.createAnimateHandler()
    this.interactionOwner =
      this.interactionTargets === interactionTargetRegistry
        ? undefined
        : Symbol('render-interaction')
    this.interactionBridge = this.createInteractionBridge()
    this.engineInteractionBridge = new RenderEngineInteractionBridge(
      (handle) => this.resolveEngineInteractionTarget(handle),
      this.interactionOwner
    )
  }

  setEngine(engine: RenderEngine): RenderEngineProviderCleanup {
    return this.replaceEngineProvider(engine, null)
  }

  setEngineProvider(
    engineProvider: RenderEngineProvider
  ): RenderEngineProviderCleanup {
    return this.replaceEngineProvider(null, engineProvider)
  }

  getEngine(): RenderEngine | null {
    return this.engine ?? this.providedEngine
  }

  getElementChangesInBounds(
    bounds: import('./queries/region-sequence.js').TrackedRegion
  ) {
    this.requireEngine()
    if (bounds.purpose !== 'interaction') {
      this.flushFrame()
    }

    return this.viewport.getElementChangesInBounds(bounds)
  }

  getElementIdsInBounds(
    bounds: import('./types/render-object.js').RenderRegion
  ): string[] {
    this.requireEngine()
    // Region measurement settles its own draws. Present the changed overlay once, after selection.
    if (bounds.purpose !== 'interaction') {
      this.flushFrame()
    }

    return this.viewport.getElementIdsInBounds(bounds)
  }

  suspendElementPresentation(elementId: string): (() => void) | null {
    this.flushFrame()
    const element = this.viewport.getElementById(elementId)

    if (!element) {
      return null
    }

    const generation = this.runtimeGeneration
    const resume = element.suspendPresentation()

    this.requestRender()
    let released = false

    return () => {
      if (released) {
        return
      }

      released = true
      resume()
      if (generation === this.runtimeGeneration) {
        this.requestRender()
      }
    }
  }

  measureText(
    layout: import('@asyra/render-engine').RenderEngineTextLayout
  ): import('@asyra/render-engine').RenderEngineTextMeasurement {
    const engine = this.requireEngine()

    assertRenderEngineCapabilities(engine, [
      RenderEngineCapabilities.TEXT_MEASUREMENT
    ])
    if (
      typeof layout.text !== 'string' ||
      layout.text.length > 100_000 ||
      typeof layout.fontFamily !== 'string' ||
      !layout.fontFamily.trim() ||
      layout.fontFamily.length > 128 ||
      !Number.isFinite(layout.fontSize) ||
      layout.fontSize <= 0 ||
      layout.fontSize > 4096 ||
      !Number.isFinite(layout.lineHeight) ||
      layout.lineHeight <= 0 ||
      layout.lineHeight > 8192 ||
      !Number.isFinite(layout.letterSpacing) ||
      Math.abs(layout.letterSpacing) > 100 ||
      !['normal', 'bold'].includes(layout.fontWeight) ||
      !['normal', 'italic'].includes(layout.fontStyle) ||
      (layout.width !== undefined &&
        (!Number.isFinite(layout.width) || layout.width <= 0))
    ) {
      throw new Error('Invalid text measurement input')
    }

    const result = engine.query({ type: 'measure-text', layout: { ...layout } })

    if (result.type !== 'text-measurement') {
      throw new Error('Invalid text measurement result')
    }

    return result
  }

  measureElementContentBounds(
    elementIds: readonly string[]
  ): RenderContentMeasurement[] {
    if (
      !Array.isArray(elementIds) ||
      !elementIds.length ||
      elementIds.length > 200 ||
      new Set(elementIds).size !== elementIds.length ||
      elementIds.some(
        (id) => typeof id !== 'string' || !id.length || id.length > 256
      )
    ) {
      throw new Error('Content measurement requires 1..200 unique element IDs')
    }

    const engine = this.requireEngine()

    assertRenderEngineCapabilities(engine, [
      RenderEngineCapabilities.LOCAL_CONTENT_BOUNDS
    ])
    this.flushFrame()

    return elementIds.map((elementId) => {
      const node = this.viewport.getElementById(elementId)

      if (!node?.getEngineHandle()) {
        return { elementId, bounds: null }
      }

      return { elementId, bounds: node.getPresentationLocalBounds() }
    })
  }

  captureElementSnapshot(
    elementId: string,
    maxDimension = 1024,
    options?: Pick<
      import('@asyra/render-engine').RenderEngineSnapshotQuery,
      'nativeResolution' | 'region'
    >
  ): RenderEngineSnapshotResult {
    const engine = this.requireEngine()

    assertRenderEngineCapabilities(engine, [RenderEngineCapabilities.SNAPSHOT])
    this.flushFrame()
    const target = this.viewport.getSnapshotTarget(elementId)

    if (target?.workspace) {
      if (options?.nativeResolution || options?.region) {
        throw new Error('Workspace snapshot supports overview only')
      }

      if (!target.node.children.length) {
        throw new Error('Workspace snapshot is empty')
      }
    }

    const object = target?.node.getEngineHandle()

    if (!object) {
      throw new Error('Snapshot target is unavailable')
    }

    const result = engine.query({
      type: 'snapshot',
      object,
      maxDimension,
      ...options
    })

    if (result.type !== 'snapshot') {
      throw new Error('Invalid snapshot result')
    }

    return result
  }

  start(): void {
    if (this.started) {
      console.warn('Render ticker already started')

      return
    }

    this.requireEngine()
    this.started = true
    this.renderDirty = true
    this.flushFrame()
  }

  stop(): void {
    if (!this.started) {
      return
    }

    this.started = false
    this.cancelScheduledFrame()
  }

  updateLayers(): boolean {
    return measureBrowserDragPhase('render:update-layers', () => {
      let didChange = false

      this.updatingLayers = true
      try {
        this.renderLayerRegistry
          .getAll()
          .forEach(({ registration, zIndex }) => {
            if (registration.shouldUpdate && !registration.shouldUpdate()) {
              this.publishLayerEvidence(registration, zIndex, 'bypassed')

              return
            }

            const updateResult = measureBrowserDragPhase(
              `render:update-layer:${registration.name}`,
              () => registration.update?.()
            )

            didChange = didChange || updateResult === true
            this.publishLayerEvidence(
              registration,
              zIndex,
              updateResult === true ? 'changed' : 'unchanged'
            )
          })
      } finally {
        this.updatingLayers = false
      }

      return didChange
    })
  }

  requestRender(): void {
    if (this.flushingFrame) {
      if (this.updatingLayers) {
        this.renderDirty = true

        return
      }

      this.nextFrameRenderDirty = true

      return
    }

    this.renderDirty = true
    this.scheduleFrame()
  }

  subscribeToFrameComplete(subscriber: () => void): () => void {
    const generation = this.runtimeGeneration

    this.frameCompleteSubscribers.add(subscriber)

    return () => {
      if (generation !== this.runtimeGeneration) {
        return
      }

      this.frameCompleteSubscribers.delete(subscriber)
    }
  }

  flushFrame(): void {
    if (!this.app || !this.runtime || this.flushingFrame) {
      return
    }

    this.cancelScheduledFrame()
    this.flushingFrame = true
    this.renderFrameId += 1
    this.currentFrameHandoffCount = 0
    this.publishFrameEvidence('start')
    emitDiagnosticCounter('render-frame-count')
    emitDiagnosticCounter('render-frame-id', this.renderFrameId)
    let frameFailed = false
    let completedFrame = false

    try {
      measureBrowserDragPhase('render:flush-frame', () => {
        const layersChanged = this.updateLayers()
        const drawsChanged = this.runtime?.flushDraws() ?? false

        if (!this.renderDirty && !layersChanged && !drawsChanged) {
          this.publishFrameEvidence('complete', 'skipped')
          completedFrame = true

          return
        }

        if (this.addedSceneMembers && this.engine?.indexedPicking) {
          this.viewport.prepareInteractionQuery()
          this.addedSceneMembers = false
        }

        measureBrowserDragPhase('render:manual-app-render', () => {
          this.app?.render()
        })
        this.renderDirty = false
        this.publishFrameEvidence('complete', 'rendered')
        completedFrame = true
      })
    } catch (error) {
      frameFailed = true
      this.publishFrameEvidence('complete', 'failed')
      throw error
    } finally {
      this.flushingFrame = false
      if (this.nextFrameRenderDirty) {
        this.renderDirty = true
        this.nextFrameRenderDirty = false
      }

      if (this.renderDirty && !frameFailed) {
        this.scheduleFrame()
      }
    }

    if (completedFrame) {
      const generation = this.runtimeGeneration

      ;[...this.frameCompleteSubscribers].forEach((subscriber) => {
        if (generation !== this.runtimeGeneration) {
          return
        }

        try {
          subscriber()
        } catch {
          // Frame observers cannot alter an already completed Render frame.
        }
      })
    }
  }

  private scheduleFrame(): void {
    if (!this.started || !this.app || !this.runtime || this.frameScheduled) {
      return
    }

    const engine = this.requireEngine()

    this.frameScheduled = true
    try {
      engine.requestFrame(this._animateHandler)
    } catch (error) {
      this.frameScheduled = false
      throw error
    }
  }

  private cancelScheduledFrame(): void {
    if (!this.frameScheduled) {
      return
    }

    this.frameScheduled = false
    this.engine?.cancelFrame()
  }

  registerLayer(
    registration: RenderLayerRegistration,
    options?: { override?: boolean }
  ): void {
    this.renderLayerRegistry.register(registration, options)
    try {
      this.syncCustomLayers()
    } catch (error) {
      this.renderLayerRegistry.unregister(registration.name)
      try {
        this.syncCustomLayers()
      } catch {
        // Preserve the original engine-boundary failure after rollback effort.
      }

      throw error
    }
  }

  setLayerOrder(name: string, zIndex: number): void {
    const previous = this.renderLayerRegistry.setOrder(name, zIndex)

    if (previous === undefined) {
      return
    }

    try {
      this.syncCustomLayers()
    } catch (error) {
      this.renderLayerRegistry.setOrder(name, previous)
      this.syncCustomLayers(true)
      throw error
    }
  }

  unregisterLayer(name: string): boolean {
    const didUnregister = this.renderLayerRegistry.unregister(name)

    if (didUnregister) {
      this.syncCustomLayers()
    }

    return didUnregister
  }

  registerTeardownCleanup(cleanup: () => void): () => void {
    const generation = this.runtimeGeneration

    this.teardownCleanups.add(cleanup)

    return () => {
      if (generation !== this.runtimeGeneration) {
        return
      }

      this.teardownCleanups.delete(cleanup)
    }
  }

  async init(
    width: number,
    height: number,
    backgroundColor: number,
    host: unknown = {},
    resolution?: number
  ): Promise<RenderApplication> {
    if (
      resolution !== undefined &&
      (!Number.isFinite(resolution) || resolution <= 0)
    ) {
      throw new Error('Invalid rendering resolution')
    }

    this.pendingInitializations += 1
    try {
      return await this.initializeRuntime(
        width,
        height,
        backgroundColor,
        host,
        resolution
      )
    } finally {
      this.pendingInitializations -= 1
    }
  }

  private async initializeRuntime(
    width: number,
    height: number,
    backgroundColor: number,
    host: unknown,
    resolution?: number
  ): Promise<RenderApplication> {
    if (this.app) {
      throw new Error('Render adapter is already initialized')
    }

    const engine = this.resolveEngine()

    try {
      assertRenderEngineCapabilities(engine, [
        RenderEngineCapabilities.OBJECTS,
        RenderEngineCapabilities.GRAPHICS,
        RenderEngineCapabilities.INTERACTION,
        RenderEngineCapabilities.RESOURCES
      ])

      const initialized = await engine.initialize({
        host,
        width,
        height,
        backgroundColor,
        ...(resolution === undefined ? {} : { resolution })
      })

      this.engine = engine
      this.spatialSurfaceSize = { width, height }
      this.runtime = new RenderObjectRuntime(
        engine,
        initialized.root,
        (command, node, relatedNode) =>
          this.publishEngineHandoff(command, node, relatedNode)
      )
      this.runtime.attachRoot(this.viewport.view)
      this.app = {
        canvas: initialized.surface as HTMLCanvasElement,
        instance: initialized.runtime,

        render: () => {
          const command = { type: 'flush' } as const

          this.publishEngineHandoff(command)
          engine.execute(command)
        }
      }
      this.syncCustomLayers()
      const generation = this.runtimeGeneration

      this.unsubscribeEngineInteraction = engine.subscribeToInteraction(
        (event) => {
          if (generation === this.runtimeGeneration) {
            this.engineInteractionBridge.handle(event)
          }
        }
      )
      if (isPointerSurface(initialized.inputTarget)) {
        this.interactionBridge.attach(initialized.inputTarget)
      }

      return this.app
    } catch (error) {
      this.interactionBridge.detach()
      this.unsubscribeEngineInteraction?.()
      this.unsubscribeEngineInteraction = null
      this.runtime?.detachResourceLifecycles()
      engine.destroy()
      this.viewport.view.releaseRuntime()
      this.customLayerContainers.forEach((layer) => layer.releaseRuntime())
      this.attachedCustomLayers.clear()
      this.runtime = null
      this.engine = null
      this.app = null
      throw error
    }
  }

  private syncCustomLayers(restore = false): void {
    const registrations = this.renderLayerRegistry.getAll()
    const nextLayers = registrations
      .map(({ registration, zIndex }) => {
        const layer = registration.layer

        if (layer instanceof RenderContainer) {
          if (layer.zIndex !== zIndex) {
            layer.zIndex = zIndex
          }

          return layer
        }

        return null
      })
      .filter((layer): layer is RenderContainer => layer !== null)

    if (
      this.runtime &&
      (restore ||
        nextLayers.length !== this.attachedCustomLayers.size ||
        nextLayers.some(
          (layer, index) => layer !== this.customLayerContainers[index]
        ))
    ) {
      this.attachedCustomLayers.forEach((layer) => {
        this.runtime?.detachRoot(layer)
      })
      this.attachedCustomLayers.clear()
      nextLayers.forEach((layer) => {
        this.runtime?.attachRoot(layer)
        this.attachedCustomLayers.add(layer)
      })
    }

    this.customLayerContainers = nextLayers
    this.requestRender()
  }

  getAllElementsBounds() {
    return this.viewport.getAllElementsBounds()
  }

  switchWorkspace(workspaceData: RenderContainerData): void {
    this.viewport.switchWorkspace(workspaceData)
    this.requestRender()
  }

  clearElements(): void {
    this.viewport.clearElements()
    this.requestRender()
  }

  getProjectedElementCount(): number {
    return this.viewport.getProjectedElementCount()
  }

  addContainer(containerData: RenderContainerData) {
    this.publishElementEvidence('add', containerData.label, () => containerData)
    const container = this.viewport.addContainer(containerData)

    this.requestRender()

    return container
  }

  addElement(data: RenderElementData, siblingIndex?: number) {
    if (data && typeof data.id === 'string') {
      this.publishElementEvidence('add', data.id, () => data)
    }

    const element =
      siblingIndex === undefined
        ? this.viewport.addElement(data)
        : this.viewport.addElement(data, siblingIndex)

    this.addedSceneMembers = true
    this.requestRender()

    return element
  }

  removeElement(elementId: string, parentId?: string) {
    this.publishElementEvidence('remove', elementId, () => ({ parentId }))
    const didRemove = this.viewport.removeElement(elementId, parentId)

    this.requestRender()

    return didRemove
  }

  projectHierarchy(parentId: string, childIds: readonly string[]) {
    this.publishElementEvidence('update', parentId, () => ({
      children: [...childIds]
    }))
    this.viewport.projectHierarchy(parentId, childIds)
    this.requestRender()
  }

  private readonly fieldGraphics = new WeakMap<
    object,
    { revision: number; viewport: object; graphics: readonly RenderGraphics[] }
  >()

  updateElementFieldRows(
    rows: readonly DirectFieldRow[],
    update: DirectFieldRowsUpdate,
    batch?: FieldUpdateBatch
  ): boolean {
    // The ordinary dispatch records each element for the pipeline debugger.
    if (hasCanvasPipelineEvidenceSubscribers(this)) {
      return false
    }

    if (batch) {
      let previous = this.fieldGraphics.get(batch.order)

      if (!previous && batch.inverseOrder) {
        const inverse = this.fieldGraphics.get(batch.inverseOrder)

        if (
          inverse &&
          inverse.viewport === this.viewport &&
          inverse.revision === this.viewport.bindingRevision
        ) {
          previous = {
            ...inverse,
            graphics: Object.freeze(inverse.graphics.slice().reverse())
          }
          this.fieldGraphics.set(batch.order, previous)
        }
      }

      if (
        previous &&
        previous.viewport === this.viewport &&
        previous.revision === this.viewport.bindingRevision
      ) {
        return update(previous.graphics, rows, batch)
      }
    }

    const graphics: RenderGraphics[] = []

    for (const row of rows) {
      const graphic = this.viewport.getElementById(row.id)

      if (!(graphic instanceof RenderGraphics)) {
        return false
      }

      graphics.push(graphic)
    }

    if (batch) {
      this.fieldGraphics.set(batch.order, {
        viewport: this.viewport,
        revision: this.viewport.bindingRevision,
        graphics: Object.freeze(graphics)
      })
    }

    return batch ? update(graphics, rows, batch) : update(graphics, rows)
  }

  updateElementFields(
    elementId: string,
    changes: readonly DirectFieldChange[],
    update: (
      graphic: RenderGraphics,
      changes: readonly DirectFieldChange[]
    ) => void
  ): boolean {
    const graphic = this.viewport.getElementById(elementId)

    if (!(graphic instanceof RenderGraphics)) {
      return false
    }

    if (hasCanvasPipelineEvidenceSubscribers(this)) {
      for (const { key, before, after } of changes) {
        this.publishElementEvidence('update', elementId, () => ({
          key,
          before,
          after,
          data: undefined
        }))
      }
    }

    update(graphic, changes)
    // Every field is applied synchronously. Only the pending frame is shared.
    if (this.flushingFrame || !this.frameScheduled || !this.renderDirty) {
      this.requestRender()
    }

    return true
  }

  updateElement(
    elementId: string,
    key: string,
    before: DataTypes,
    after: DataTypes,
    data?: RenderElementData
  ): void {
    this.publishElementEvidence('update', elementId, () => ({
      key,
      before,
      after,
      data
    }))
    this.viewport.updateElement(elementId, key, before, after, data)
    this.requestRender()
  }

  updateElementProperties(
    element: RenderContainer | RenderGraphics,
    key: string,
    after: DataTypes
  ): void {
    this.publishElementEvidence('update', element.label, () => ({ key, after }))
    this.viewport.updateElementProperties(element, key, after)
    this.requestRender()
  }

  zoomFit(uiBounds: DOMRect): void {
    this.publishViewportEvidence('zoom-fit', () => ({
      x: uiBounds.x,
      y: uiBounds.y,
      width: uiBounds.width,
      height: uiBounds.height
    }))
    this.viewport.zoomFit(uiBounds)
    this.requestRender()
  }

  panTo(x: number, y: number): void {
    this.publishViewportEvidence('pan', () => ({ x, y }))
    this.viewport.panTo(x, y)
    this.requestRender()
  }

  zoomTo(scale: number): void {
    this.publishViewportEvidence('zoom', () => ({ scale }))
    this.viewport.zoomTo(scale)
    this.requestRender()
  }

  zoomToCenter(scale: number, centerX: number, centerY: number): void {
    this.publishViewportEvidence('zoom-center', () => ({
      scale,
      centerX,
      centerY
    }))
    this.viewport.zoomToCenter(scale, centerX, centerY)
    this.requestRender()
  }

  getViewportPosition() {
    return this.viewport.getPosition()
  }

  getViewportScale(): number {
    return this.viewport.getScale()
  }

  getMousePosInWorkspace(mousePos: MouseData) {
    return this.viewport.getMousePosInWorkspace(mousePos)
  }

  workspaceToCanvas(workspacePosition: PositionData): PositionData {
    const canvasPosition = this.viewport.view.toGlobal(workspacePosition)

    return {
      x: canvasPosition.x,
      y: canvasPosition.y
    }
  }

  private spatialQueries(): SpatialQueries {
    const engine = this.requireEngine()

    const lookup = (visualId: string) => {
      const matches: RenderNode[] = []

      for (const node of this.runtime?.spatialCandidates(visualId) ?? []) {
        let ancestor: RenderNode | null = node

        while (ancestor) {
          if (
            ancestor === this.viewport.view ||
            this.attachedCustomLayers.has(ancestor as RenderContainer)
          ) {
            matches.push(node)
            break
          }

          ancestor = ancestor.parent
        }
      }

      return matches
    }

    return new SpatialQueries(
      engine,
      lookup,
      (handle) => this.runtime?.getObject(handle) ?? null,
      (point) => {
        if (![point.x, point.y].every(Number.isFinite)) {
          throw new Error('Invalid client point')
        }

        const bounds = this.app?.canvas?.getBoundingClientRect()

        if (
          !bounds ||
          bounds.width <= 0 ||
          bounds.height <= 0 ||
          point.x < bounds.left ||
          point.y < bounds.top ||
          point.x >= bounds.left + bounds.width ||
          point.y >= bounds.top + bounds.height
        ) {
          return null
        }

        return {
          x:
            ((point.x - bounds.left) * this.spatialSurfaceSize.width) /
            bounds.width,
          y:
            ((point.y - bounds.top) * this.spatialSurfaceSize.height) /
            bounds.height
        }
      }
    )
  }

  projectSpatialPoint(point: SpatialVector) {
    return this.spatialQueries().project(point)
  }

  getSpatialRayAtClientPoint(point: RenderEnginePoint) {
    return this.spatialQueries().ray(point)
  }

  raycastSpatial(ray: SpatialRay) {
    return this.spatialQueries().raycast(ray)
  }

  convertSpatialPoint(
    visualId: string,
    point: SpatialVector,
    to: 'local' | 'world',
    instanceIndex?: number
  ) {
    return this.spatialQueries().convert(visualId, point, to, instanceIndex)
  }

  getSpatialBounds(
    visualId: string,
    space: 'local' | 'world',
    instanceIndex?: number
  ) {
    return this.spatialQueries().bounds(visualId, space, instanceIndex)
  }

  pickSpatialAtClientPoint(point: RenderEnginePoint) {
    return this.spatialQueries().pick(point)
  }

  getElementIdAtClientPos(
    clientPos: { x: number; y: number },
    includeIndexedBranch?: (id: string) => boolean
  ): string | null {
    if (!this.engine || !this.runtime) {
      return null
    }

    const candidates = this.engine.indexedPicking
      ? this.viewport.getPickCandidates(clientPos, includeIndexedBranch)
      : undefined
    const result = this.engine.query({
      type: 'hit-test',
      point: clientPos,
      ...(candidates && { candidates })
    })

    if (result.type !== 'hit') {
      return null
    }

    let target = this.runtime.getObject(result.target)

    while (target && !target.interactionIdentity && target.parent) {
      target = target.parent
    }

    return target?.interactionIdentity || null
  }

  getElementById(elementId: string) {
    return this.viewport.getElementById(elementId)
  }

  workspaceToElementLocal(
    elementId: string,
    workspacePosition: PositionData
  ): PositionData | null {
    const element = this.viewport.getElementById(elementId)

    if (!element) {
      return null
    }

    const canvasPosition = this.viewport.view.toGlobal(workspacePosition)
    const localPosition = element.toLocal(canvasPosition)

    return Number.isFinite(localPosition.x) && Number.isFinite(localPosition.y)
      ? localPosition
      : null
  }

  elementLocalToWorkspace(
    elementId: string,
    localPosition: PositionData
  ): PositionData | null {
    const element = this.viewport.getElementById(elementId)

    if (!element) {
      return null
    }

    const canvasPosition = element.toGlobal(localPosition)
    const workspacePosition = this.viewport.view.toLocal(canvasPosition)

    return Number.isFinite(workspacePosition.x) &&
      Number.isFinite(workspacePosition.y)
      ? workspacePosition
      : null
  }

  elementSourceToWorkspace(
    elementId: string,
    sourcePosition: PositionData
  ): PositionData | null {
    const element = this.viewport.getElementById(elementId)

    if (!element) {
      return null
    }

    const localPosition = element.sourceToLocal(sourcePosition)
    const canvasPosition = element.toGlobal(localPosition)
    const workspacePosition = this.viewport.view.toLocal(canvasPosition)

    return Number.isFinite(workspacePosition.x) &&
      Number.isFinite(workspacePosition.y)
      ? workspacePosition
      : null
  }

  workspaceToElementSource(
    elementId: string,
    workspacePosition: PositionData
  ): PositionData | null {
    const element = this.viewport.getElementById(elementId)

    if (!element) {
      return null
    }

    const canvasPosition = this.viewport.view.toGlobal(workspacePosition)
    const localPosition = element.toLocal(canvasPosition)
    const sourcePosition = element.localToSource(localPosition)

    return Number.isFinite(sourcePosition.x) &&
      Number.isFinite(sourcePosition.y)
      ? sourcePosition
      : null
  }

  resize(width: number, height: number): void {
    this.publishViewportEvidence('resize', () => ({ width, height }))
    const command = { type: 'resize', width, height } as const

    this.publishEngineHandoff(command)
    this.requireEngine().execute(command)
    this.spatialSurfaceSize = { width, height }
    this.requestRender()
  }

  private publishElementEvidence(
    operation: 'add' | 'update' | 'remove',
    elementId: string,
    createData: () => unknown
  ): void {
    if (!hasCanvasPipelineEvidenceSubscribers(this)) {
      return
    }

    publishCanvasPipelineEvidence(this, () => ({
      kind: CanvasPipelineEvidenceKinds.ELEMENT_INPUT,
      frameId: this.renderFrameId,
      operation,
      elementId,
      data: snapshotCanvasPipelineValue(createData())
    }))
  }

  private publishViewportEvidence(
    operation: 'pan' | 'zoom' | 'zoom-center' | 'zoom-fit' | 'resize',
    createData: () => unknown
  ): void {
    if (!hasCanvasPipelineEvidenceSubscribers(this)) {
      return
    }

    publishCanvasPipelineEvidence(this, () => ({
      kind: CanvasPipelineEvidenceKinds.VIEWPORT_INPUT,
      frameId: this.renderFrameId,
      operation,
      data: snapshotCanvasPipelineValue(createData())
    }))
  }

  private publishLayerEvidence(
    registration: RenderLayerRegistration,
    zIndex: number,
    outcome: 'bypassed' | 'unchanged' | 'changed'
  ): void {
    if (
      !hasCanvasPipelineEvidenceSubscribers(this) ||
      (registration.layer instanceof RenderContainer &&
        isCanvasPipelineDebuggerOwned(registration.layer))
    ) {
      return
    }

    publishCanvasPipelineEvidence(this, () => ({
      kind: CanvasPipelineEvidenceKinds.LAYER_EVALUATION,
      frameId: this.renderFrameId,
      layerName: registration.name,
      zIndex,
      outcome
    }))
  }

  private publishEngineHandoff(
    command: RenderEngineCommand,
    node?: RenderNode,
    relatedNode?: RenderNode
  ): void {
    if (
      !hasCanvasPipelineEvidenceSubscribers(this) ||
      isCanvasPipelineDebuggerOwned(node) ||
      isCanvasPipelineDebuggerOwned(relatedNode)
    ) {
      return
    }

    if (this.flushingFrame) {
      this.currentFrameHandoffCount += 1
    }

    publishCanvasPipelineEvidence(this, () => ({
      kind: CanvasPipelineEvidenceKinds.ENGINE_HANDOFF,
      frameId: this.renderFrameId,
      command: snapshotCanvasPipelineCommand(command, {
        elementId: node?.interactionIdentity || null,
        objectType: node?.objectType,
        renderRole: node === this.viewport.view ? 'viewport' : undefined,
        relatedElementId: relatedNode?.interactionIdentity || null,
        relatedObjectType: relatedNode?.objectType,
        projection: node
          ? {
              localBounds: node.getLocalBounds(),
              worldTransform: {
                a: node.worldTransform.a,
                b: node.worldTransform.b,
                c: node.worldTransform.c,
                d: node.worldTransform.d,
                tx: node.worldTransform.tx,
                ty: node.worldTransform.ty
              },
              viewportTransform: {
                a: this.viewport.view.worldTransform.a,
                b: this.viewport.view.worldTransform.b,
                c: this.viewport.view.worldTransform.c,
                d: this.viewport.view.worldTransform.d,
                tx: this.viewport.view.worldTransform.tx,
                ty: this.viewport.view.worldTransform.ty
              }
            }
          : undefined
      })
    }))
  }

  private publishFrameEvidence(
    phase: 'start' | 'complete',
    outcome?: 'rendered' | 'skipped' | 'failed'
  ): void {
    if (!hasCanvasPipelineEvidenceSubscribers(this)) {
      return
    }

    publishCanvasPipelineEvidence(this, () => ({
      kind: CanvasPipelineEvidenceKinds.FRAME,
      frameId: this.renderFrameId,
      phase,
      outcome,
      handoffCount: this.currentFrameHandoffCount
    }))
  }

  dispose(): void {
    let cleanupFailure: unknown
    let hasCleanupFailure = false

    this.teardownCleanups.forEach((cleanup) => {
      try {
        cleanup()
      } catch (error) {
        if (!hasCleanupFailure) {
          cleanupFailure = error
          hasCleanupFailure = true
        }
      }
    })
    if (hasCleanupFailure) {
      throw cleanupFailure
    }

    this.stop()
    this.interactionBridge.detach()
    this.unsubscribeEngineInteraction?.()
    this.unsubscribeEngineInteraction = null
    this.runtime?.detachResourceLifecycles()
    this.engine?.destroy()
    this.viewport.view.releaseRuntime()
    this.customLayerContainers.forEach((layer) => layer.releaseRuntime())
    this.attachedCustomLayers.clear()
    this.runtime = null
    this.engine = null
    this.app = null
    this.frameCompleteSubscribers.clear()
  }

  reset(): void {
    this.dispose()
  }

  /** Retire this instance's resources; shared registries have separate owners. */
  resetRuntime(): void {
    if (
      this.pendingInitializations > 0 ||
      this.flushingFrame ||
      this.updatingLayers ||
      this.resettingRuntime
    ) {
      throw new Error(
        'Render runtime reset requires idle initialization and frame work'
      )
    }

    this.resettingRuntime = true
    this.runtimeGeneration += 1
    const failures: unknown[] = []

    const attempt = (cleanup: () => void): void => {
      try {
        cleanup()
      } catch (error) {
        failures.push(error)
      }
    }

    try {
      attempt(() => this.stop())
      const cleanups = [...this.teardownCleanups]

      this.teardownCleanups.clear()
      cleanups.forEach(attempt)
      attempt(() => this.interactionBridge.resetRuntime())
      attempt(() => this.unsubscribeEngineInteraction?.())
      this.unsubscribeEngineInteraction = null
      attempt(() => this.runtime?.resetResourceLifecycles())
      attempt(() => this.engine?.destroy())
      attempt(() => this.viewport.view.releaseRuntime())
      this.customLayerContainers.forEach((layer) =>
        attempt(() => layer.releaseRuntime())
      )
      this.attachedCustomLayers.clear()
      this.customLayerContainers = []
      this.renderLayerRegistry.clear()
      this.interactionTargets.clear()
      this.interactionHandlers.clear()
      this.frameCompleteSubscribers.clear()
      this.runtime = null
      this.engine = null
      this.app = null
      this.providedEngine = null
      this.engineProvider = null
      this.providerToken = Symbol('render-engine-provider')
      this.viewport = new ViewportLayer(this.strategies)
      this.frameScheduled = false
      this.renderDirty = true
      this.nextFrameRenderDirty = false
      this.renderFrameId = 0
      this.currentFrameHandoffCount = 0
      this._animateHandler = this.createAnimateHandler()
      this.interactionBridge = this.createInteractionBridge()
    } finally {
      this.resettingRuntime = false
    }

    if (failures.length > 0) {
      throw failures[0]
    }
  }

  private createAnimateHandler(): () => void {
    const generation = this.runtimeGeneration

    return () => {
      if (generation !== this.runtimeGeneration || !this.frameScheduled) {
        return
      }

      this.frameScheduled = false
      this.flushFrame()
    }
  }

  private createInteractionBridge(): RenderInteractionBridge {
    const generation = this.runtimeGeneration

    return new RenderInteractionBridge(
      (event) =>
        generation === this.runtimeGeneration
          ? this.getPointerPositions(event)
          : null,
      this.interactionTargets,
      this.interactionHandlers,
      this.interactionOwner
    )
  }

  registerInteractionTargets(
    targets: RenderInteractionTarget | RenderInteractionTarget[],
    options?: { override?: boolean }
  ): void {
    if (Array.isArray(targets)) {
      this.interactionTargets.registerMany(targets, options)
    } else {
      this.interactionTargets.register(targets, options)
    }
  }

  updateInteractionTarget(
    targetId: string,
    patch:
      | Partial<RenderInteractionTarget>
      | ((current: RenderInteractionTarget) => Partial<RenderInteractionTarget>)
  ): void {
    this.interactionTargets.update(targetId, patch)
  }

  unregisterInteractionTarget(targetId: string): boolean {
    return this.interactionTargets.unregister(targetId)
  }

  clearInteractionTargets(): void {
    this.interactionTargets.clear()
  }

  registerInteractionHandler(
    targetId: string | RegExp,
    registration: RenderInteractionHandlerRegistration
  ): void {
    this.interactionHandlers.register(targetId, registration)
  }

  unregisterInteractionHandler(
    targetId: string,
    eventType?: RenderInteractionEventType
  ): void {
    this.interactionHandlers.unregister(targetId, eventType)
  }

  private getPointerPositions(
    event: PointerEvent
  ): RenderPointerPositions | null {
    if (!this.app?.canvas) {
      return null
    }

    const client = {
      x: event.clientX,
      y: event.clientY
    }
    const surface = this.app.canvas as HTMLCanvasElement & {
      getBoundingClientRect?: () => DOMRect
    }
    const bounds = surface.getBoundingClientRect?.()
    const canvas = bounds
      ? { x: client.x - bounds.left, y: client.y - bounds.top }
      : client
    const workspacePoint = this.viewport.view.toLocal(canvas)

    return {
      client,
      canvas,
      workspace: {
        x: workspacePoint.x,
        y: workspacePoint.y
      }
    }
  }

  private resolveEngineInteractionTarget(
    handle: RenderEngineObjectHandle | null
  ): string | null {
    let target = this.runtime?.getObject(handle) ?? null

    while (target && !target.interactionIdentity && target.parent) {
      target = target.parent
    }

    return target?.interactionIdentity || null
  }

  private resolveEngine(): RenderEngine {
    if (this.engine) {
      return this.engine
    }

    if (this.providedEngine) {
      return this.providedEngine
    }

    if (!this.engineProvider) {
      throw new MissingRenderEngineProviderError()
    }

    const engine = this.engineProvider()

    if (!engine) {
      throw new InvalidRenderEngineProviderResultError()
    }

    return engine
  }

  private requireEngine(): RenderEngine {
    if (!this.engine) {
      throw new Error('Render adapter is not initialized')
    }

    return this.engine
  }

  private assertProviderMutable(): void {
    if (this.app || this.engine) {
      throw new Error(
        'Render engine provider cannot change after initialization'
      )
    }
  }

  private replaceEngineProvider(
    providedEngine: RenderEngine | null,
    engineProvider: RenderEngineProvider | null
  ): RenderEngineProviderCleanup {
    this.assertProviderMutable()
    const previousProvider = {
      providedEngine: this.providedEngine,
      engineProvider: this.engineProvider,
      token: this.providerToken
    }
    const appliedToken = Symbol('render-engine-provider')

    this.providedEngine = providedEngine
    this.engineProvider = engineProvider
    this.engine = null
    this.providerToken = appliedToken

    return () => {
      if (this.providerToken !== appliedToken) {
        return
      }

      this.assertProviderMutable()
      this.providedEngine = previousProvider.providedEngine
      this.engineProvider = previousProvider.engineProvider
      this.engine = null
      this.providerToken = previousProvider.token
    }
  }
}

const render = new Render(
  {},
  interactionTargetRegistry,
  renderInteractionHandlerRegistry,
  renderStrategyRegistry
)

export default render
export { Render }
