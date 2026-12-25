import {
  updateSpatialMaterial,
  spatialMaterialChanged
} from './mesh-material.js'
import { prepareTriangleDepth, installTriangleDepth } from './triangle-depth.js'
import { MeshCoordinateBindings } from './mesh-coordinate-bindings.js'
import { MeshBatches, type SpatialBatchHost } from './mesh-batches.js'
import { spatialFieldInput, SpatialPropertyKeys } from './field-properties.js'
import { readMeshAppearance } from './mesh-material.js'
import { applyCoordinates, applyMeshPose } from './mesh-pose.js'
import { createShadowFrame } from './shadow-frame.js'
import { TransmissionCapture } from './transmission-capture.js'
import { ReflectionEnvironment } from './reflection-environment.js'
import { EmissiveBloom, requireBloomRenderer } from './emissive-bloom.js'
import {
  DEFAULT_SPATIAL_LIGHTING,
  readSpatialLighting,
  readSpatialBloom,
  type SpatialPresentationOptions
} from './lighting.js'
import type { ApplyPresetOptions } from '../types.js'
import { SPATIAL_ENGINE_CAPABILITIES } from './lazy-engine.js'
import { SurfaceTextureStore } from './surface-textures.js'
import * as THREE from 'three'
import {
  RenderEngineCapabilities,
  isSpatialQuery,
  type RenderEngineSpatialQuery,
  type RenderEngineSpatialResult,
  type RenderEngineSpatialHit,
  type SpatialVector,
  type SpatialRay,
  UnsupportedRenderEngineCapabilityError
} from '@asyra/render-engine'
import type {
  RenderEngine,
  MeshCoordinateRow,
  RenderEngineCommand,
  RenderEngineCommandResult,
  RenderEngineInitializeOptions,
  RenderEngineInitializeResult,
  RenderEngineDestroyResult,
  RenderEngineObjectHandle,
  RenderEngineResourceHandle,
  RenderEngineObjectProperties,
  RenderEngineQuery,
  RenderEngineQueryResult,
  RenderEngineInteractionEvent,
  RenderEngineInteractionListener,
  RenderEngineFrameCallback,
  RenderEnginePaint,
  RenderEnginePoint
} from '@asyra/render-engine'
import {
  sameSpatialShape,
  SPATIAL_PROPERTY,
  type SpatialDescriptor,
  type SpatialShape
} from './spatial-contract.js'
import { disposeObject, drawGraphics } from './graphics.js'
import { syncWorldTranslation } from './world-translation.js'

const unsupportedQueryCapabilities = {
  'measure-text': RenderEngineCapabilities.TEXT_MEASUREMENT,
  snapshot: RenderEngineCapabilities.SNAPSHOT,
  'get-local-content-bounds': RenderEngineCapabilities.LOCAL_CONTENT_BOUNDS
} as const

const isUnsupportedQuery = (
  query: RenderEngineQuery
): query is Extract<
  RenderEngineQuery,
  { type: keyof typeof unsupportedQueryCapabilities }
> =>
  Object.prototype.hasOwnProperty.call(unsupportedQueryCapabilities, query.type)

export interface GraphicsDriver {
  domElement: HTMLCanvasElement
  autoClear: boolean
  shadowMap?: { enabled: boolean; type: THREE.ShadowMapType }
  getContext?: () => WebGLRenderingContext | WebGL2RenderingContext
  setSize(width: number, height: number, updateStyle?: boolean): void
  setPixelRatio(ratio: number): void
  setClearColor(color: number | string, alpha?: number): void
  clear(): void
  clearDepth(): void
  render(scene: THREE.Scene, camera: THREE.Camera): void
  dispose(): void
}

const usesSoftwareRenderer = (driver: GraphicsDriver): boolean => {
  if (!driver.getContext || !driver.shadowMap) {
    return false
  }

  const gl = driver.getContext()
  const extension = gl.getExtension('WEBGL_debug_renderer_info') as {
    UNMASKED_RENDERER_WEBGL: number
  } | null

  if (!extension) {
    return false
  }

  const renderer = gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)

  return (
    typeof renderer === 'string' &&
    /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(renderer)
  )
}

export interface EnginePlatform {
  refineRasterEdges?: (source: THREE.BufferGeometry) => THREE.BufferGeometry
  createDriver?: () => GraphicsDriver
  /** Optional backend environment factory; the engine owns and shares its target. */
  createEnvironment?: (driver: GraphicsDriver) => THREE.RenderTarget
  /** Optional backend command host; each batch invalidates only its own host. */
  createBatchHost?: () => SpatialBatchHost
  requestFrame?: (callback: FrameRequestCallback) => number
  cancelFrame?: (id: number) => void
}

const createDefaultDriver = (): GraphicsDriver => {
  const driver = new THREE.WebGLRenderer({ antialias: true, alpha: false })

  driver.toneMapping = THREE.ACESFilmicToneMapping
  driver.shadowMap.enabled = true
  driver.shadowMap.type = THREE.PCFSoftShadowMap

  return driver
}

export type { SpatialLighting } from './lighting.js'
export interface SpatialEngineOptions extends SpatialPresentationOptions {
  enginePointerEvents?: ApplyPresetOptions['enginePointerEvents']
  readDescriptor?: (value: unknown) => SpatialDescriptor
}

interface ObjectRecord {
  coordinates?: [number, number, number]
  handle: RenderEngineObjectHandle
  type: 'container' | 'graphics' | 'mesh'
  properties: Record<string, unknown>
  spatial?: SpatialDescriptor
  visual: THREE.Group
  content: THREE.Object3D | null
  parent: ObjectRecord | null
  children: ObjectRecord[]
}

const makeShapeGeometry = (shape: SpatialShape): THREE.BufferGeometry => {
  switch (shape.kind) {
    case 'box':
      return new THREE.BoxGeometry(...shape.size)
    case 'sphere':
      return new THREE.SphereGeometry(shape.radius, 32, 20)
    case 'capsule':
      return new THREE.CapsuleGeometry(shape.radius, shape.length, 8, 24)
    case 'triangles': {
      const geometry = new THREE.BufferGeometry()

      // Admitted arrays are frozen. Copy by index into the final owned GPU
      // buffers, avoiding generic iterable conversion and index array expansion.
      for (const [name, values] of [
        ['position', shape.positions],
        ['color', shape.colors],
        ['normal', shape.normals],
        ['uv', shape.uvs]
      ] as const) {
        if (!values) {
          continue
        }

        const array = new Float32Array(values.length)

        for (let i = 0; i < values.length; i++) {
          array[i] = values[i]
        }

        geometry.setAttribute(
          name,
          new THREE.BufferAttribute(array, name === 'uv' ? 2 : 3)
        )
      }

      const indices =
        shape.positions.length / 3 > 65535
          ? new Uint32Array(shape.indices.length)
          : new Uint16Array(shape.indices.length)

      for (let i = 0; i < shape.indices.length; i++) {
        indices[i] = shape.indices[i]
      }

      geometry.setIndex(new THREE.BufferAttribute(indices, 1))
      if (!shape.normals) {
        geometry.computeVertexNormals()
      }

      return geometry
    }
  }
}

const makeGeometry = (
  shape: SpatialShape,
  refine?: EnginePlatform['refineRasterEdges']
): THREE.BufferGeometry => {
  const original = makeShapeGeometry(shape)
  const source = refine ? refine(original) : original

  if (source !== original) {
    original.dispose()
  }

  const geometry = prepareTriangleDepth(source)

  if (geometry !== source) {
    source.dispose()
  }

  return geometry
}

const numberProperty = (
  properties: RenderEngineObjectProperties,
  key: string,
  fallback: number
) => {
  const value = properties[key]

  if (value === undefined) {
    return fallback
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid render property: ${key}`)
  }

  return value
}

const SCREEN_PROPERTIES = new Set([
  'x',
  'y',
  'width',
  'height',
  'scaleX',
  'scaleY',
  'skewX',
  'skewY',
  'visible',
  'renderable',
  'label',
  'alpha',
  'angle',
  'rotation',
  'zIndex',
  'eventMode',
  'cursor',
  'batched',
  SPATIAL_PROPERTY
])

/** A CUSTOM visual engine. It owns no editable state or analysis semantics. */
export class ThreeEngine implements RenderEngine {
  private readonly instanceDetail = new WeakMap<
    THREE.InstancedMesh,
    {
      instances: unknown
      world: THREE.Matrix4
      view: THREE.Matrix4
      projection: THREE.Matrix4
      geometry: THREE.BufferGeometry
      height: number
      error: number
      pixelRatio: number
      pixelError: number
    }
  >()

  private readonly surfaceTextures = new SurfaceTextureStore()

  readonly name = 'Preset CUSTOM Three.js 0.185.1'

  readonly capabilities = new Set<string>(SPATIAL_ENGINE_CAPABILITIES)

  private readonly objects = new Map<RenderEngineObjectHandle, ObjectRecord>()

  private readonly resources = new Map<
    RenderEngineResourceHandle,
    { color: number | string; alpha: number }
  >()

  private readonly listeners = new Set<RenderEngineInteractionListener>()

  private hierarchyDirty = true

  private cameraDirty = true

  private readonly matrixUpdates = new Set<THREE.Object3D>()

  private readonly detailMeshes = new Set<ObjectRecord>()

  private readonly screenCandidates = new Set<ObjectRecord>()

  private readonly unbatchedMeshes = new Set<ObjectRecord>()

  private readonly translationUpdates = new Set<THREE.Object3D>()

  private readonly visibilityUpdates = new Set<ObjectRecord>()

  private readonly cameras = new Set<ObjectRecord>()

  private readonly scene = new THREE.Scene()

  private readonly batchUpdates = new Map<
    ObjectRecord,
    'admit' | 'pose' | 'translation'
  >()

  private readonly slots = new MeshCoordinateBindings()

  private readonly batches: MeshBatches | undefined

  private readonly screen = new THREE.Scene()

  private readonly screenUpdates = new Set<ObjectRecord>()

  private readonly screenOrder = new WeakMap<THREE.Object3D, number>()

  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.01, 1000)

  private readonly screenCamera = new THREE.OrthographicCamera(
    0,
    1,
    0,
    1,
    -10000,
    10000
  )

  private driver: GraphicsDriver | null = null

  private bloom?: EmissiveBloom

  private readonly reflections: ReflectionEnvironment

  private readonly transmissionCapture = new TransmissionCapture()

  private root: ObjectRecord | null = null

  private readonly attachedRecords = new Set<ObjectRecord>()

  private width = 1

  private height = 1

  private pixelRatio = 1

  private frame: number | null = null

  private frameGeneration = 0

  private destroyed = false

  private readonly pointerDisposers: (() => void)[] = []

  constructor(
    private readonly platform: EnginePlatform = {},
    private readonly options: SpatialEngineOptions = {}
  ) {
    const createEnvironment = platform.createEnvironment

    this.reflections = new ReflectionEnvironment(
      createEnvironment
        ? () => createEnvironment(this.requireDriver())
        : undefined
    )
    this.batches = options.batchMeshes
      ? new MeshBatches(this.scene, platform.createBatchHost)
      : undefined
    this.camera.position.set(3, 2, 3)
    this.camera.lookAt(0, 0, 0)
    this.screenCamera.position.z = 100
    for (const object of [
      this.scene,
      this.screen,
      this.camera,
      this.screenCamera
    ]) {
      object.matrixWorldAutoUpdate = false
      this.matrixUpdates.add(object)
    }
  }

  initialize(
    options: RenderEngineInitializeOptions
  ): RenderEngineInitializeResult {
    if (this.destroyed || this.driver) {
      throw new Error('Engine is not available for initialization')
    }

    this.validateSize(options.width, options.height)
    const lighting = readSpatialLighting(
      this.options.lighting ?? DEFAULT_SPATIAL_LIGHTING
    )

    try {
      this.driver = this.platform.createDriver?.() ?? createDefaultDriver()
      this.driver.autoClear = false
      const softwareRenderer =
        this.options.softwareShadowFallback !== false &&
        usesSoftwareRenderer(this.driver)

      if (softwareRenderer && this.driver.shadowMap) {
        this.driver.shadowMap.enabled = false
      }

      this.pixelRatio = Math.min(
        options.resolution ?? globalThis.devicePixelRatio ?? 1,
        2
      )
      this.driver.setPixelRatio(this.pixelRatio)
      if (this.options.bloom !== undefined) {
        this.bloom = new EmissiveBloom(
          requireBloomRenderer(this.driver),
          readSpatialBloom(this.options.bloom)
        )
      }

      this.driver.setClearColor(options.backgroundColor ?? 0x101b29, 1)
      this.resize(options.width, options.height)
      this.root = this.create('container', {})
      this.scene.add(new THREE.HemisphereLight(...lighting.hemisphere))
      const key = new THREE.DirectionalLight(
        lighting.keyColor ?? 0xffffff,
        lighting.keyIntensity ?? 2.6
      )

      key.position.set(...lighting.keyPosition)
      key.castShadow = !softwareRenderer && (lighting.castShadows ?? true)
      key.shadow.mapSize.set(1024, 1024)
      Object.assign(key.shadow.camera, {
        left: -lighting.shadowExtent,
        right: lighting.shadowExtent,
        top: lighting.shadowExtent,
        bottom: -lighting.shadowExtent,
        near: 0.1,
        far: lighting.shadowFar
      })
      // Scale receiver offset to the world-space PCF footprint, not a fixed scene unit.
      key.shadow.normalBias =
        (2 * lighting.shadowExtent * 1.5) / key.shadow.mapSize.x
      key.shadow.bias = -0.0001
      this.scene.add(key)
      const fill = new THREE.DirectionalLight(
        lighting.fillColor ?? 0xffffff,
        lighting.fillIntensity ?? 1.2
      )

      fill.position.set(...lighting.fillPosition)
      this.scene.add(fill)
      this.attachPointerListeners(this.driver.domElement)

      return {
        surface: this.driver.domElement,
        inputTarget: this.driver.domElement,
        runtime: Object.freeze({ name: this.name }),
        root: this.root.handle
      }
    } catch (error) {
      this.destroy()
      throw error
    }
  }

  execute(command: RenderEngineCommand): RenderEngineCommandResult {
    this.assertActive()
    let object: RenderEngineObjectHandle | undefined
    let resource: RenderEngineResourceHandle | undefined
    let status: 'applied' | 'noop' = 'applied'

    switch (command.type) {
      case 'create-object':
        object = this.create(
          command.objectType,
          command.properties ?? {}
        ).handle
        break
      case 'update-object':
        this.update(this.owned(command.object), command.properties)
        break
      case 'destroy-object':
        this.remove(this.owned(command.object))
        break
      case 'append-child': {
        const parent = this.owned(command.parent),
          child = this.owned(command.child)

        for (
          let current: ObjectRecord | null = parent;
          current;
          current = current.parent
        ) {
          if (current === child) {
            throw new Error('Render hierarchy cycle')
          }
        }

        if (child === this.root) {
          throw new Error('Cannot reparent the engine root')
        }

        this.detach(child)
        child.parent = parent
        parent.children.push(child)
        break
      }

      case 'remove-child': {
        const parent = this.owned(command.parent),
          child = this.owned(command.child)

        if (child.parent === parent) {
          this.detach(child)
        } else {
          status = 'noop'
        }

        break
      }

      case 'set-child-index': {
        const parent = this.owned(command.parent),
          child = this.owned(command.child)

        if (
          child.parent !== parent ||
          !Number.isInteger(command.index) ||
          command.index < 0 ||
          command.index >= parent.children.length
        ) {
          throw new Error('Invalid child index')
        }

        parent.children.splice(parent.children.indexOf(child), 1)
        parent.children.splice(command.index, 0, child)
        this.hierarchyDirty = true
        break
      }

      case 'draw': {
        const record = this.owned(command.object)

        if (record.type !== 'graphics') {
          throw new Error('Draw requires a graphics object')
        }

        const content = drawGraphics(command.operations, (paint) =>
          this.paint(paint)
        )

        this.replaceContent(record, content)
        break
      }

      case 'create-resource': {
        if (command.descriptor.kind !== 'paint') {
          throw new Error('Unsupported resource descriptor')
        }

        const value = command.descriptor.data as RenderEnginePaint
        const paint = this.paint(value)

        resource = Object.freeze({}) as RenderEngineResourceHandle
        this.resources.set(resource, paint)
        break
      }

      case 'destroy-resource':
        if (!this.resources.delete(command.resource)) {
          throw new Error('Foreign or destroyed resource handle')
        }

        break
      case 'resize':
        this.resize(command.width, command.height)
        break
      case 'set-viewport':
        if (
          ![
            command.position.x,
            command.position.y,
            command.scale.x,
            command.scale.y
          ].every(Number.isFinite)
        ) {
          throw new Error('Invalid screen viewport')
        }

        this.screen.position.set(command.position.x, command.position.y, 0)
        this.screen.scale.set(command.scale.x, command.scale.y, 1)
        this.matrixUpdates.add(this.screen)
        break
      case 'flush': {
        const draw = createShadowFrame(this.requireDriver())

        this.syncProjection()
        this.updateInstanceDetail()
        const driver = this.requireDriver()
        const width = Math.max(1, Math.round(this.width * this.pixelRatio))
        const height = Math.max(1, Math.round(this.height * this.pixelRatio))

        this.transmissionCapture.render(
          driver as THREE.WebGLRenderer,
          this.scene,
          this.camera,
          width,
          height,
          draw,
          () => {
            driver.clear()
            draw(this.scene, this.camera)
          }
        )
        this.bloom?.render(this.scene, this.camera)
        this.requireDriver().clearDepth()
        this.requireDriver().render(this.screen, this.screenCamera)
        break
      }
    }

    return { commandType: command.type, status, object, resource }
  }

  query(query: RenderEngineQuery): RenderEngineQueryResult {
    this.assertActive()
    if (isUnsupportedQuery(query)) {
      throw new UnsupportedRenderEngineCapabilityError(this.name, [
        unsupportedQueryCapabilities[query.type]
      ])
    }

    this.syncProjection()
    if (isSpatialQuery(query)) {
      return this.spatialQuery(query)
    }

    if (query.type === 'hit-test') {
      return { type: 'hit', target: this.pick(query.point), point: query.point }
    }

    const record = this.owned(query.object)

    if (query.type === 'get-bounds') {
      const bounds = new THREE.Box3().setFromObject(record.visual)

      if (bounds.isEmpty()) {
        return { type: 'bounds', bounds: { x: 0, y: 0, width: 0, height: 0 } }
      }

      const points: THREE.Vector3[] = []

      for (const x of [bounds.min.x, bounds.max.x]) {
        for (const y of [bounds.min.y, bounds.max.y]) {
          for (const z of [bounds.min.z, bounds.max.z]) {
            points.push(new THREE.Vector3(x, y, z))
          }
        }
      }

      if (record.spatial) {
        points.forEach((p) => {
          p.project(this.camera)
          p.set(((p.x + 1) * this.width) / 2, ((1 - p.y) * this.height) / 2, 0)
        })
      }

      const minX = Math.min(...points.map((p) => p.x)),
        minY = Math.min(...points.map((p) => p.y))

      return {
        type: 'bounds',
        bounds: {
          x: minX,
          y: minY,
          width: Math.max(...points.map((p) => p.x)) - minX,
          height: Math.max(...points.map((p) => p.y)) - minY
        }
      }
    }

    if (record.spatial) {
      throw new Error(
        'Spatial local/global conversion requires an explicit 3D contract; screen queries are not 3D poses'
      )
    }

    const point = new THREE.Vector3(query.point.x, query.point.y, 0)

    if (this.attachedRecords.has(record)) {
      const matrix = record.visual.matrix.clone()

      for (let parent = record.parent; parent; parent = parent.parent) {
        if (!parent.spatial) {
          matrix.premultiply(parent.visual.matrix)
        }
      }

      matrix.premultiply(this.screen.matrixWorld)
      point.applyMatrix4(query.type === 'to-local' ? matrix.invert() : matrix)
    } else if (query.type === 'to-local') {
      record.visual.worldToLocal(point)
    } else {
      record.visual.localToWorld(point)
    }

    return { type: 'point', point: { x: point.x, y: point.y } }
  }

  subscribeToInteraction(
    listener: RenderEngineInteractionListener
  ): () => void {
    if (this.destroyed) {
      throw new Error('Engine is not active')
    }

    this.listeners.add(listener)

    return () => {
      this.listeners.delete(listener)
    }
  }

  dispatchInteraction(event: RenderEngineInteractionEvent): void {
    this.assertActive()
    if (event.target) {
      this.owned(event.target)
    }

    for (const listener of [...this.listeners]) {
      listener(event)
    }
  }

  requestFrame(callback: RenderEngineFrameCallback): void {
    this.assertActive()
    this.cancelFrame()
    const request =
      this.platform.requestFrame ??
      globalThis.requestAnimationFrame.bind(globalThis)
    const generation = ++this.frameGeneration

    this.frame = request((time) => {
      if (this.destroyed || generation !== this.frameGeneration) {
        return
      }

      this.frame = null
      this.frameGeneration++
      callback(time)
    })
  }

  cancelFrame(): void {
    this.frameGeneration++
    if (this.frame === null) {
      return
    }

    const cancel =
      this.platform.cancelFrame ??
      globalThis.cancelAnimationFrame.bind(globalThis)

    cancel(this.frame)
    this.frame = null
  }

  destroy(): RenderEngineDestroyResult {
    if (this.destroyed) {
      return {
        destroyedObjects: 0,
        destroyedResources: 0,
        alreadyDestroyed: true
      }
    }

    this.cancelFrame()
    const result = {
      destroyedObjects: this.objects.size,
      destroyedResources: this.resources.size,
      alreadyDestroyed: false
    }

    this.destroyed = true
    this.pointerDisposers.splice(0).forEach((dispose) => dispose())
    this.listeners.clear()
    this.batches?.dispose()
    this.batchUpdates.clear()
    for (const record of this.objects.values()) {
      disposeObject(record.visual)
    }

    this.objects.clear()
    this.attachedRecords.clear()
    this.matrixUpdates.clear()
    this.translationUpdates.clear()
    this.unbatchedMeshes.clear()
    this.screenCandidates.clear()
    this.detailMeshes.clear()
    this.screenUpdates.clear()
    this.visibilityUpdates.clear()
    this.cameras.clear()
    this.resources.clear()
    this.scene.traverse((object) => {
      if (object instanceof THREE.Light) {
        object.dispose()
      }
    })
    this.scene.clear()
    this.screen.clear()
    this.reflections.dispose()
    this.transmissionCapture.dispose()
    this.bloom?.dispose()
    this.bloom = undefined
    this.driver?.dispose()
    this.driver = null
    this.root = null

    return result
  }

  private assertActive(): void {
    if (this.destroyed || !this.driver) {
      throw new Error('Engine is not active')
    }
  }

  private requireDriver(): GraphicsDriver {
    this.assertActive()
    if (!this.driver) {
      throw new Error('Engine driver is unavailable')
    }

    return this.driver
  }

  private requireRecord(handle: RenderEngineObjectHandle): ObjectRecord {
    const record = this.objects.get(handle)

    if (!record) {
      throw new Error('Foreign or destroyed object handle')
    }

    return record
  }

  private owned(handle: RenderEngineObjectHandle): ObjectRecord {
    const record = this.requireRecord(handle)

    this.readPlacement(record)

    return record
  }

  // Detached batch slots own their current world position. Materialize the
  // logical object before any individual edit, query or hierarchy transition.
  private readPlacement(record: ObjectRecord) {
    if (record.spatial?.kind !== 'mesh') {
      return
    }

    const pose = this.batches?.takeTranslation(record.handle)

    if (!pose) {
      return
    }

    const { matrix, mask } = pose
    const e = matrix.elements

    applyCoordinates(
      record,
      record.spatial,
      mask & 1 ? e[12] : undefined,
      mask & 2 ? e[13] : undefined,
      mask & 4 ? e[14] : undefined
    )
    record.visual.matrix.setPosition(record.visual.position)
    record.visual.matrixWorld.setPosition(record.visual.position)
    record.content?.matrixWorld.setPosition(record.visual.position)
  }

  private create(
    type: ObjectRecord['type'],
    properties: RenderEngineObjectProperties
  ): ObjectRecord {
    const record: ObjectRecord = {
      handle: Object.freeze({}) as RenderEngineObjectHandle,
      type,
      properties: {},
      visual: new THREE.Group(),
      content: null,
      parent: null,
      children: []
    }

    record.visual.matrixAutoUpdate = false
    try {
      this.update(record, properties)
    } catch (error) {
      disposeObject(record.visual)
      throw error
    }

    this.objects.set(record.handle, record)

    return record
  }

  private translateMesh(record: ObjectRecord) {
    const { visual, content } = record

    visual.matrix.setPosition(visual.position)
    // Admitted detached slots have no parent transform. Their one native
    // mesh is identity-local, so both world translations equal the pose.
    if (
      this.batches &&
      !visual.parent &&
      content instanceof THREE.Mesh &&
      visual.children.length === 1 &&
      content.children.length === 0 &&
      !this.matrixUpdates.has(visual) &&
      this.batches.has(record.handle)
    ) {
      visual.matrixWorld.setPosition(visual.position)
      content.matrixWorld.setPosition(visual.position)
      visual.matrixWorldNeedsUpdate = content.matrixWorldNeedsUpdate = false
      if (!this.batchUpdates.has(record)) {
        this.batchUpdates.set(record, 'translation')
      }

      return
    }

    record.visual.matrixWorldNeedsUpdate = true
    if (!this.matrixUpdates.has(record.visual)) {
      this.translationUpdates.add(record.visual)
    }

    if (this.batches && !this.batchUpdates.has(record)) {
      this.batchUpdates.set(record, 'pose')
    }
  }

  /** Validate the complete submission before touching retained or native poses. */
  updateMeshCoordinates(
    handles: readonly RenderEngineObjectHandle[],
    rows: readonly MeshCoordinateRow[],
    values?: readonly Float64Array[]
  ): boolean {
    this.assertActive()
    if (this.options.readDescriptor || handles.length !== rows.length) {
      return false
    }

    if (
      this.batches &&
      !this.hierarchyDirty &&
      !this.visibilityUpdates.size &&
      !this.batchUpdates.size &&
      !this.matrixUpdates.size &&
      this.slots.apply(
        this.batches,
        handles,
        rows,
        (handle) => {
          // Eligibility inspects topology only. The instance slots still own
          // the latest coordinates, including axes omitted by this batch.
          const record = this.requireRecord(handle)

          return (
            record.spatial?.kind === 'mesh' &&
            !record.visual.parent &&
            record.visual.children.length === 1 &&
            record.content instanceof THREE.Mesh &&
            !record.content.children.length &&
            this.attachedRecords.has(record)
          )
        },
        values
      )
    ) {
      return true
    }

    const signature = rows[0]?.changes

    if (!signature?.length || signature.length > 3) {
      return false
    }

    const axes = signature.map((field) => field.key)
    const x = axes.indexOf('x'),
      y = axes.indexOf('y'),
      z = axes.indexOf('z')

    if (Number(x >= 0) + Number(y >= 0) + Number(z >= 0) !== axes.length) {
      return false
    }

    const records: ObjectRecord[] = []

    for (let i = 0; i < rows.length; i++) {
      const record = this.owned(handles[i])

      if (record.spatial?.kind !== 'mesh') {
        return false
      }

      const fields = rows[i].changes

      if (fields.length !== axes.length) {
        return false
      }

      for (let j = 0; j < fields.length; j++) {
        if (fields[j].key !== axes[j]) {
          return false
        }

        if (!Number.isFinite(fields[j].after)) {
          throw new Error('Invalid mesh coordinate')
        }
      }

      records.push(record)
    }

    for (let i = 0; i < records.length; i++) {
      const record = records[i],
        fields = rows[i].changes

      if (
        record.spatial?.kind === 'mesh' &&
        applyCoordinates(
          record,
          record.spatial,
          x < 0 ? undefined : (fields[x].after as number),
          y < 0 ? undefined : (fields[y].after as number),
          z < 0 ? undefined : (fields[z].after as number)
        ) === 'translated'
      ) {
        this.translateMesh(record)
      }
    }

    return true
  }

  private update(
    record: ObjectRecord,
    patch: RenderEngineObjectProperties
  ): void {
    const pose = !this.options.readDescriptor
      ? applyMeshPose(record, patch)
      : undefined

    if (pose) {
      if (pose !== 'unchanged') {
        if (pose === 'translated') {
          this.translateMesh(record)

          return
        } else {
          record.visual.updateMatrix()
          this.matrixUpdates.add(record.visual)
        }

        if (this.batches && !this.batchUpdates.has(record)) {
          this.batchUpdates.set(record, 'pose')
        }
      }

      return
    }

    const appearance = !this.options.readDescriptor
      ? readMeshAppearance(record.spatial, patch)
      : undefined

    const changesEdges =
      this.platform.refineRasterEdges &&
      appearance?.supplied.has('wireframe') &&
      record.spatial?.kind === 'mesh' &&
      appearance.values.wireframe !== record.spatial.wireframe

    if (appearance && record.spatial?.kind === 'mesh' && !changesEdges) {
      if (appearance.changed) {
        if (
          appearance.materialChanged &&
          record.content instanceof THREE.Mesh
        ) {
          updateSpatialMaterial(
            record.content,
            appearance.values as Extract<SpatialDescriptor, { kind: 'mesh' }>,
            record.spatial,
            this.reflections,
            this.transmissionCapture,
            this.requireDriver(),
            appearance.supplied
          )
        }

        Object.assign(record.spatial, appearance.values)
        if (appearance.materialChanged && this.batches) {
          this.batchUpdates.set(record, 'admit')
        }
      }

      Object.assign(record.properties, patch)

      return
    }

    const supplied = (key: string) =>
      Object.prototype.hasOwnProperty.call(patch, key)

    const readNumber = (key: string, fallback: number) =>
      numberProperty(supplied(key) ? patch : record.properties, key, fallback)

    for (const key of Object.keys(patch)) {
      if (!SCREEN_PROPERTIES.has(key) && !SpatialPropertyKeys.has(key)) {
        throw new Error(`Unsupported screen property: ${key}`)
      }
    }

    if (
      readNumber('skewX', 0) !== 0 ||
      readNumber('skewY', 0) !== 0 ||
      readNumber('alpha', 1) !== 1
    ) {
      throw new Error(
        'Unsupported screen skew or alpha; use spatial appearance for 3D meshes'
      )
    }

    const spatial = spatialFieldInput(
      record.spatial,
      patch,
      this.options.readDescriptor
    )

    if (spatial?.kind === 'camera' && record.type !== 'container') {
      throw new Error('Camera requires a spatial container')
    }

    if (spatial?.kind === 'mesh' && record.type !== 'mesh') {
      throw new Error('Spatial geometry requires a mesh')
    }

    if (record.type === 'mesh' && spatial?.kind !== 'mesh') {
      throw new Error('CUSTOM meshes require an explicit spatial descriptor')
    }

    const x = readNumber('x', 0),
      y = readNumber('y', 0)
    const sx = readNumber('scaleX', 1),
      sy = readNumber('scaleY', 1)
    const rotation = readNumber('rotation', 0)
    const order = readNumber('zIndex', 0)
    let content: THREE.Object3D | null = null
    const previous = record.spatial
    const reusable =
      spatial?.kind === 'mesh' &&
      previous?.kind === 'mesh' &&
      record.content instanceof THREE.Mesh &&
      (!this.platform.refineRasterEdges ||
        previous.wireframe === spatial.wireframe) &&
      sameSpatialShape(previous.shape, spatial.shape) &&
      previous.surface === spatial.surface &&
      Boolean(previous.distant) === Boolean(spatial.distant) &&
      (!previous.distant ||
        !spatial.distant ||
        sameSpatialShape(previous.distant.shape, spatial.distant.shape))

    if (
      reusable &&
      spatial?.kind === 'mesh' &&
      previous?.kind === 'mesh' &&
      record.content instanceof THREE.Mesh &&
      (Boolean(previous.instances) !== Boolean(spatial.instances) ||
        previous.instances?.length !== spatial.instances?.length)
    ) {
      const old = record.content

      content = spatial.instances
        ? new THREE.InstancedMesh(
            old.geometry,
            old.material,
            spatial.instances.length
          )
        : new THREE.Mesh(old.geometry, old.material)
      if (spatial.distant && spatial.instances) {
        const source = old.children[0]

        if (!(source instanceof THREE.InstancedMesh)) {
          throw new Error('Missing instance detail geometry')
        }

        const distant = new THREE.InstancedMesh(
          source.geometry,
          source.material,
          spatial.instances.length
        )

        content.frustumCulled = false
        distant.frustumCulled = false
        content.add(distant)
      }

      // Geometry/material ownership transfers; retire only superseded instance buffers.
      old.traverse((child) => {
        if (child instanceof THREE.InstancedMesh) {
          child.dispose()
        }
      })
      old.clear()
      old.removeFromParent()
      record.content = null
    }

    if (
      !content &&
      spatial?.kind === 'mesh' &&
      spatial !== previous &&
      !reusable
    ) {
      const refine = spatial.wireframe
        ? undefined
        : this.platform.refineRasterEdges
      const geometry = makeGeometry(spatial.shape, refine)
      const material = new THREE.MeshPhysicalMaterial({
        color: spatial.color,
        vertexColors:
          spatial.shape.kind === 'triangles' && Boolean(spatial.shape.colors),
        opacity: spatial.opacity,
        transparent: spatial.opacity < 1,
        wireframe: spatial.wireframe,
        side: THREE.DoubleSide,
        roughness: spatial.roughness ?? 0.65,
        metalness: spatial.metalness ?? 0.12,
        emissive: spatial.emissive ?? 0,
        emissiveIntensity: spatial.emissiveIntensity ?? 0,
        depthWrite: spatial.opacity >= 1
      })

      installTriangleDepth(material)
      this.reflections.apply(
        material,
        spatial.environmentIntensity ?? 0,
        this.requireDriver()
      )
      if (spatial.surface) {
        this.surfaceTextures.apply(material, spatial.surface)
      }

      content = spatial.instances
        ? new THREE.InstancedMesh(geometry, material, spatial.instances.length)
        : new THREE.Mesh(geometry, material)
      // Placement belongs to the retained parent; mesh-local transforms stay identity.
      content.matrixAutoUpdate = false
      if (spatial.distant && spatial.instances) {
        const distant = new THREE.InstancedMesh(
          makeGeometry(spatial.distant.shape, refine),
          material.clone(),
          spatial.instances.length
        )

        distant.matrixAutoUpdate = false
        installTriangleDepth(distant.material)
        distant.frustumCulled = false
        content.frustumCulled = false
        content.add(distant)
        geometry.computeBoundingSphere()
      }
    }

    const previousInstances =
      record.spatial?.kind === 'mesh' ? record.spatial.instances : undefined

    if (record.spatial?.kind !== spatial?.kind) {
      this.hierarchyDirty = true
    }

    if (
      (supplied('visible') && record.properties.visible !== patch.visible) ||
      (supplied('renderable') &&
        record.properties.renderable !== patch.renderable)
    ) {
      this.visibilityUpdates.add(record)
    }

    if (spatial?.kind === 'camera' && previous !== spatial) {
      this.cameraDirty = true
    }

    Object.assign(record.properties, patch)
    // Initial/native replacement admission establishes this object's own state.
    // Ordinary detail fields subsequently update that retained owner directly.
    record.spatial =
      spatial &&
      (!previous || supplied(SPATIAL_PROPERTY) || this.options.readDescriptor)
        ? { ...spatial }
        : spatial
    if (spatial?.kind === 'mesh' && spatial.instances && spatial.distant) {
      this.detailMeshes.add(record)
    } else {
      this.detailMeshes.delete(record)
    }

    if (!this.batches && record.spatial?.kind === 'mesh') {
      this.unbatchedMeshes.add(record)
    }

    if (content) {
      this.replaceContent(record, content)
    }

    const visual = record.visual
    const transformChanged =
      spatial?.kind === 'mesh'
        ? spatial.position.some(
            (value, axis) => value !== visual.position.getComponent(axis)
          ) ||
          spatial.rotation[0] !== visual.quaternion.x ||
          spatial.rotation[1] !== visual.quaternion.y ||
          spatial.rotation[2] !== visual.quaternion.z ||
          spatial.rotation[3] !== visual.quaternion.w ||
          [0, 1, 2].some(
            (axis) =>
              (spatial.scale?.[axis] ?? 1) !== visual.scale.getComponent(axis)
          )
        : visual.position.x !== x ||
          visual.position.y !== y ||
          visual.position.z !== 0 ||
          visual.rotation.x !== 0 ||
          visual.rotation.y !== 0 ||
          visual.rotation.z !== rotation ||
          visual.scale.x !== sx ||
          visual.scale.y !== sy ||
          visual.scale.z !== 1

    if (spatial?.kind === 'mesh') {
      if (
        record.content instanceof THREE.InstancedMesh &&
        spatial.instances &&
        !spatial.distant &&
        (content || previousInstances !== spatial.instances)
      ) {
        const matrix = new THREE.Matrix4()
        const translation = new THREE.Vector3()
        const rotation = new THREE.Quaternion()
        const scale = new THREE.Vector3(1, 1, 1)

        let placementsChanged = Boolean(content)

        spatial.instances.forEach((instance, index) => {
          const old = previousInstances?.[index]

          if (
            !content &&
            old &&
            instance.position.every((v, i) => v === old.position[i]) &&
            instance.rotation.every((v, i) => v === old.rotation[i]) &&
            [0, 1, 2].every(
              (i) => (instance.scale?.[i] ?? 1) === (old.scale?.[i] ?? 1)
            )
          ) {
            return
          }

          placementsChanged = true
          matrix.compose(
            translation.fromArray(instance.position),
            rotation.fromArray(instance.rotation),
            scale.fromArray(instance.scale ?? [1, 1, 1])
          )
          ;(record.content as THREE.InstancedMesh).setMatrixAt(index, matrix)
          ;(
            record.content as THREE.InstancedMesh
          ).instanceMatrix.addUpdateRange(index * 16, 16)
        })
        if (placementsChanged) {
          record.content.instanceMatrix.needsUpdate = true
          record.content.computeBoundingBox()
          record.content.computeBoundingSphere()
        }
      }

      if (
        record.content instanceof THREE.Mesh &&
        (content ||
          spatialMaterialChanged(
            spatial,
            previous?.kind === 'mesh' ? previous : undefined
          ))
      ) {
        updateSpatialMaterial(
          record.content,
          spatial,
          !content && previous?.kind === 'mesh' ? previous : undefined,
          this.reflections,
          this.transmissionCapture,
          this.requireDriver()
        )
      }

      if (transformChanged) {
        visual.position.fromArray(spatial.position)
        visual.quaternion.fromArray(spatial.rotation)
        visual.scale.fromArray(spatial.scale ?? [1, 1, 1])
      }
    } else if (transformChanged) {
      visual.position.set(x, y, 0)
      visual.rotation.set(0, 0, rotation)
      visual.scale.set(sx, sy, 1)
    }

    if (transformChanged) {
      visual.updateMatrix()
      this.matrixUpdates.add(visual)
    }

    record.visual.renderOrder = order
    if (
      this.batches &&
      spatial?.kind === 'mesh' &&
      (spatial !== previous || transformChanged || content)
    ) {
      this.batchUpdates.set(record, 'admit')
    }
  }

  /** Completed geometry is reused; only visible instance matrices change per frame. */
  private updateInstanceDetail(): void {
    if (!this.detailMeshes.size) {
      return
    }

    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(
        this.camera.projectionMatrix,
        this.camera.matrixWorldInverse
      )
    )
    const pixelsPerUnit =
      (this.height *
        this.pixelRatio *
        Math.abs(this.camera.projectionMatrix.elements[5])) /
      2
    const matrix = new THREE.Matrix4(),
      world = new THREE.Matrix4(),
      center = new THREE.Vector3(),
      sphere = new THREE.Sphere()

    for (const record of this.detailMeshes) {
      const spatial = record.spatial,
        full = record.content

      if (
        spatial?.kind !== 'mesh' ||
        !spatial.distant ||
        !spatial.instances ||
        !(full instanceof THREE.InstancedMesh) ||
        !record.visual.visible ||
        !this.attachedRecords.has(record)
      ) {
        continue
      }

      const distant = full.children[0]

      if (
        !(distant instanceof THREE.InstancedMesh) ||
        !full.geometry.boundingSphere
      ) {
        throw new Error('Missing instance detail geometry')
      }

      const previous = this.instanceDetail.get(full)

      if (
        previous &&
        previous.instances === spatial.instances &&
        previous.geometry === full.geometry &&
        previous.height === this.height &&
        previous.pixelRatio === this.pixelRatio &&
        previous.pixelError === (spatial.distant.pixelError ?? 2) &&
        previous.error === spatial.distant.maxError &&
        previous.world.equals(record.visual.matrixWorld) &&
        previous.view.equals(this.camera.matrixWorldInverse) &&
        previous.projection.equals(this.camera.projectionMatrix)
      ) {
        continue
      }

      let fullCount = 0,
        distantCount = 0

      for (const instance of spatial.instances) {
        matrix.compose(
          new THREE.Vector3(...instance.position),
          new THREE.Quaternion(...instance.rotation),
          new THREE.Vector3(...(instance.scale ?? [1, 1, 1]))
        )
        world.multiplyMatrices(record.visual.matrixWorld, matrix)
        sphere.copy(full.geometry.boundingSphere).applyMatrix4(world)
        if (!frustum.intersectsSphere(sphere)) {
          continue
        }

        center.copy(sphere.center).applyMatrix4(this.camera.matrixWorldInverse)
        const nearestDepth = Math.max(0.001, -center.z - sphere.radius)
        const errorPixels =
          (spatial.distant.maxError *
            world.getMaxScaleOnAxis() *
            pixelsPerUnit) /
          nearestDepth

        if (errorPixels <= (spatial.distant.pixelError ?? 2)) {
          distant.setMatrixAt(distantCount++, matrix)
        } else {
          full.setMatrixAt(fullCount++, matrix)
        }
      }

      full.count = fullCount
      distant.count = distantCount
      full.instanceMatrix.needsUpdate = true
      distant.instanceMatrix.needsUpdate = true
      this.instanceDetail.set(full, {
        instances: spatial.instances,
        geometry: full.geometry,
        height: this.height,
        pixelRatio: this.pixelRatio,
        pixelError: spatial.distant.pixelError ?? 2,
        error: spatial.distant.maxError,
        world: record.visual.matrixWorld.clone(),
        view: this.camera.matrixWorldInverse.clone(),
        projection: this.camera.projectionMatrix.clone()
      })
    }
  }

  private replaceContent(record: ObjectRecord, content: THREE.Object3D): void {
    if (record.content) {
      disposeObject(record.content)
    }

    record.content = content
    record.visual.add(content)
    this.matrixUpdates.add(record.visual)
    if (!record.spatial) {
      content.renderOrder = this.screenOrder.get(record.visual) ?? 0
      this.screenUpdates.add(record)
    }
  }

  /** Screen output owns native attachment; logical membership remains unchanged. */
  private syncScreenBranch(record: ObjectRecord): void {
    let current: ObjectRecord | null = record

    while (current) {
      let ancestor: ObjectRecord | null = current.parent

      while (ancestor?.spatial) {
        ancestor = ancestor.parent
      }

      const visual = current.visual
      const content = current.content
      const hasOutput =
        Boolean(content?.children.length) ||
        visual.children.some((child) => child !== content)

      if (current.type === 'graphics') {
        if (hasOutput) {
          this.screenCandidates.add(current)
        } else {
          this.screenCandidates.delete(current)
        }
      }

      if (hasOutput) {
        const parent = ancestor?.visual ?? this.screen

        if (visual.parent === parent) {
          break
        }

        parent.add(visual)
        const order = this.screenOrder.get(visual) as number
        const index = parent.children.findIndex(
          (child) => (this.screenOrder.get(child) ?? -Infinity) > order
        )

        if (index >= 0) {
          parent.children.pop()
          parent.children.splice(index, 0, visual)
        }

        this.matrixUpdates.add(visual)
      } else {
        visual.removeFromParent()
      }

      current = ancestor
    }
  }

  private detach(record: ObjectRecord): void {
    if (record.parent) {
      record.parent.children.splice(record.parent.children.indexOf(record), 1)
    }

    record.parent = null
    record.visual.removeFromParent()
    this.hierarchyDirty = true
  }

  private remove(record: ObjectRecord): void {
    if (record === this.root) {
      throw new Error('Use destroy to release the engine root')
    }

    this.batches?.remove(record.handle)
    this.batchUpdates.delete(record)
    this.detach(record)
    for (const child of [...record.children]) {
      this.detach(child)
    }

    disposeObject(record.visual)
    this.objects.delete(record.handle)
    this.unbatchedMeshes.delete(record)
    this.screenCandidates.delete(record)
    this.detailMeshes.delete(record)
    this.matrixUpdates.delete(record.visual)
    this.translationUpdates.delete(record.visual)
    this.screenUpdates.delete(record)
    this.visibilityUpdates.delete(record)
    this.cameras.delete(record)
  }

  private validateSize(width: number, height: number): void {
    if (
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0 ||
      width > 16384 ||
      height > 16384
    ) {
      throw new Error('Invalid surface size')
    }
  }

  private resize(width: number, height: number): void {
    this.validateSize(width, height)
    this.width = width
    this.height = height
    this.requireDriver().setSize(width, height)
    this.bloom?.setSize(width, height, this.pixelRatio)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.screenCamera.right = width
    this.screenCamera.bottom = height
    this.screenCamera.updateProjectionMatrix()
  }

  private syncProjection(): void {
    if (this.hierarchyDirty) {
      const attached = new Set<THREE.Object3D>()
      const ordered = new Map<THREE.Object3D, THREE.Object3D[]>()

      this.cameras.clear()
      this.screenCandidates.clear()
      this.attachedRecords.clear()
      let screenOrder = 0

      const walk = (
        record: ObjectRecord,
        visible: boolean,
        screenParent: THREE.Object3D
      ): boolean => {
        this.readPlacement(record)
        this.attachedRecords.add(record)
        if (!record.spatial && record.content) {
          record.content.renderOrder = screenOrder
        }

        this.screenOrder.set(record.visual, screenOrder++)
        const shown =
          visible &&
          record.properties.visible !== false &&
          record.properties.renderable !== false
        const parent = record.spatial ? this.scene : screenParent
        const children = ordered.get(parent) ?? []

        children.push(record.visual)
        ordered.set(parent, children)
        record.visual.visible = shown
        if (this.batches && record.spatial?.kind === 'mesh') {
          this.batchUpdates.set(record, 'admit')
        }

        if (record.spatial?.kind === 'camera') {
          this.cameras.add(record)
        }

        let screenOutput = Boolean(
          !record.spatial && record.content?.children.length
        )

        for (const child of record.children) {
          screenOutput =
            walk(child, shown, record.spatial ? screenParent : record.visual) ||
            screenOutput
        }

        if (!record.spatial && record.type === 'graphics' && screenOutput) {
          this.screenCandidates.add(record)
        }

        if (record.spatial || screenOutput) {
          attached.add(record.visual)
          if (record.visual.parent !== parent) {
            parent.add(record.visual)
            this.matrixUpdates.add(record.visual)
          }
        }

        return screenOutput
      }

      if (this.root) {
        walk(this.root, true, this.screen)
      }

      const visuals = new Set(
        [...this.objects.values()].map((record) => record.visual)
      )

      if (this.batches) {
        for (const record of this.objects.values()) {
          if (record.spatial?.kind === 'mesh' && !attached.has(record.visual)) {
            this.batchUpdates.set(record, 'admit')
          }
        }
      }

      for (const visual of visuals) {
        if (!attached.has(visual)) {
          visual.removeFromParent()
        }
      }

      for (const [parent, children] of ordered) {
        const next = [
          ...parent.children.filter(
            (child) => !visuals.has(child as THREE.Group)
          ),
          ...children.filter((child) => attached.has(child))
        ]

        if (next.some((child, index) => parent.children[index] !== child)) {
          parent.children.splice(0, parent.children.length, ...next)
        }
      }

      this.hierarchyDirty = false
      this.cameraDirty = true
      this.visibilityUpdates.clear()
      this.screenUpdates.clear()
    } else if (this.visibilityUpdates.size) {
      const update = (record: ObjectRecord, visible: boolean) => {
        record.visual.visible =
          visible &&
          record.properties.visible !== false &&
          record.properties.renderable !== false
        if (this.batches && record.spatial?.kind === 'mesh') {
          this.batchUpdates.set(record, 'admit')
        }

        if (record.spatial?.kind === 'camera') {
          this.cameraDirty = true
        }

        record.children.forEach((child) => update(child, record.visual.visible))
      }

      for (const record of this.visibilityUpdates) {
        let ancestor = record.parent

        while (ancestor && !this.visibilityUpdates.has(ancestor)) {
          ancestor = ancestor.parent
        }

        if (!ancestor) {
          update(record, record.parent?.visual.visible ?? true)
        }
      }

      this.visibilityUpdates.clear()
    }

    for (const record of this.screenUpdates) {
      if (this.attachedRecords.has(record)) {
        this.syncScreenBranch(record)
      }
    }

    this.screenUpdates.clear()

    if (this.cameraDirty) {
      const active = [...this.cameras].filter((record) => record.visual.visible)

      if (active.length > 1) {
        throw new Error('Only one active spatial camera is supported')
      }

      const descriptor = active[0]?.spatial

      if (descriptor?.kind === 'camera') {
        this.camera.matrixWorldAutoUpdate = true
        try {
          this.camera.up.fromArray(descriptor.up ?? [0, 1, 0])
          this.camera.position.fromArray(descriptor.position)
          this.camera.lookAt(...descriptor.target)
          this.camera.fov = descriptor.fov
          this.camera.near = descriptor.near
          this.camera.far = descriptor.far
          this.camera.updateProjectionMatrix()
          this.camera.updateMatrixWorld(true)
        } finally {
          this.camera.matrixWorldAutoUpdate = false
        }

        this.matrixUpdates.delete(this.camera)
      }

      this.cameraDirty = false
    }

    for (const object of this.translationUpdates) {
      if (!this.matrixUpdates.has(object)) {
        syncWorldTranslation(object)
      }
    }

    const translationsOnly = this.matrixUpdates.size === 0

    for (const object of this.matrixUpdates) {
      let ancestor = object.parent

      while (ancestor && !this.matrixUpdates.has(ancestor)) {
        ancestor = ancestor.parent
      }

      if (ancestor) {
        continue
      }

      const automatic = object.matrixWorldAutoUpdate

      object.matrixWorldAutoUpdate = true
      try {
        object.updateMatrixWorld(true)
      } finally {
        object.matrixWorldAutoUpdate = automatic
      }
    }

    this.matrixUpdates.clear()
    if (this.batches) {
      for (const [record, update] of this.batchUpdates) {
        if (
          record.spatial?.kind === 'mesh' &&
          record.content instanceof THREE.Mesh
        ) {
          const shown =
            record.visual.visible && this.attachedRecords.has(record)

          if (update === 'admit') {
            this.readPlacement(record)
            this.batches.set(
              record.handle,
              record.spatial,
              record.content,
              record.visual.matrixWorld,
              shown
            )
            // Logical attachment owns queries and visibility. A batched member
            // needs no duplicate native Group in every render-pass traversal.
            if (this.batches.has(record.handle)) {
              this.unbatchedMeshes.delete(record)
              record.visual.removeFromParent()
            } else {
              this.unbatchedMeshes.add(record)
              if (this.attachedRecords.has(record)) {
                this.scene.add(record.visual)
              }
            }
          } else {
            this.batches.updatePlacement(
              record.handle,
              record.visual.matrixWorld,
              shown,
              translationsOnly &&
                (update === 'translation' ||
                  this.translationUpdates.has(record.visual))
            )
          }
        }
      }

      this.batchUpdates.clear()
      this.batches.flush()
    }

    this.translationUpdates.clear()
  }

  private pickScreen(
    point: RenderEnginePoint
  ): RenderEngineObjectHandle | null {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw new Error('Invalid screen point')
    }

    if (
      point.x < 0 ||
      point.y < 0 ||
      point.x >= this.width ||
      point.y >= this.height
    ) {
      return null
    }

    const ray = new THREE.Raycaster()
    const screenPoint = new THREE.Vector2(
      (point.x / this.width) * 2 - 1,
      1 - (point.y / this.height) * 2
    )

    ray.setFromCamera(screenPoint, this.screenCamera)
    const screenRecords = [...this.screenCandidates].filter(
      (record) =>
        !record.spatial &&
        record.type === 'graphics' &&
        record.visual.visible &&
        record.visual.parent !== null &&
        record.properties.eventMode !== 'none'
    )
    const screenHits = ray.intersectObjects(
      screenRecords.map((record) => record.visual),
      true
    )

    for (const intersection of screenHits) {
      for (
        let visual: THREE.Object3D | null = intersection.object;
        visual;
        visual = visual.parent
      ) {
        const record = screenRecords.find((item) => item.visual === visual)

        if (record) {
          return record.handle
        }
      }
    }

    return null
  }

  private pick(point: RenderEnginePoint): RenderEngineObjectHandle | null {
    const result = this.spatialQuery({ type: 'spatial-pick', point })

    if (result.type !== 'spatial-pick') {
      throw new Error('Invalid picking result')
    }

    return result.overlay ?? result.hit?.object ?? null
  }

  private vector(value: THREE.Vector3): SpatialVector {
    return [value.x, value.y, value.z]
  }

  private point(value: SpatialVector): THREE.Vector3 {
    if (
      !Array.isArray(value) ||
      value.length !== 3 ||
      !value.every(Number.isFinite)
    ) {
      throw new Error('Invalid spatial point')
    }

    return new THREE.Vector3(...value)
  }

  private *spatialCandidates(ray: THREE.Ray): Iterable<ObjectRecord> {
    if (this.batches) {
      for (const handle of this.batches.candidates(ray)) {
        const record = this.objects.get(handle as RenderEngineObjectHandle)

        if (record) {
          this.readPlacement(record)
          yield record
        }
      }
    }

    yield* this.unbatchedMeshes
  }

  private spatialObject(handle: RenderEngineObjectHandle): ObjectRecord {
    const record = this.owned(handle)

    if (!this.attachedRecords.has(record)) {
      throw new Error('Detached spatial object')
    }

    return record
  }

  private spatialMatrix(
    record: ObjectRecord,
    index: number | undefined,
    world: boolean
  ): THREE.Matrix4 {
    const matrix = world
      ? record.visual.matrixWorld.clone()
      : new THREE.Matrix4()

    if (index !== undefined) {
      const instances =
        record.spatial?.kind === 'mesh' ? record.spatial.instances : undefined

      if (
        !Number.isInteger(index) ||
        index < 0 ||
        !instances ||
        index >= instances.length
      ) {
        throw new Error('Invalid source instance index')
      }

      const instance = instances[index]

      matrix.multiply(
        new THREE.Matrix4().compose(
          new THREE.Vector3(...instance.position),
          new THREE.Quaternion(...instance.rotation),
          new THREE.Vector3(...(instance.scale ?? [1, 1, 1]))
        )
      )
    }

    return matrix
  }

  private spatialQuery(
    query: RenderEngineSpatialQuery
  ): RenderEngineSpatialResult {
    if (query.type === 'spatial-pick') {
      const ray = this.spatialQuery({ type: 'spatial-ray', point: query.point })

      if (ray.type !== 'spatial-ray') {
        throw new Error('Invalid screen ray result')
      }

      if (!ray.ray) {
        return { type: 'spatial-pick', overlay: null, hit: null }
      }

      const overlay = this.pickScreen(query.point)

      return {
        type: 'spatial-pick',
        overlay,
        hit: overlay ? null : (this.spatialHits(ray.ray)[0] ?? null)
      }
    }

    if (query.type === 'spatial-project') {
      const point = this.point(query.point)
      const clip = new THREE.Vector4(point.x, point.y, point.z, 1)
        .applyMatrix4(this.camera.matrixWorldInverse)
        .applyMatrix4(this.camera.projectionMatrix)

      if (clip.w === 0) {
        return {
          type: 'spatial-projection',
          point: null,
          depth: null,
          inFrustum: false
        }
      }

      const x = clip.x / clip.w,
        y = clip.y / clip.w,
        z = clip.z / clip.w

      if (![x, y, z].every(Number.isFinite)) {
        throw new Error('Nonfinite spatial projection')
      }

      return {
        type: 'spatial-projection',
        point: {
          x: ((x + 1) * this.width) / 2,
          y: ((1 - y) * this.height) / 2
        },
        depth: z,
        inFrustum:
          clip.w > 0 && Math.abs(x) <= 1 && Math.abs(y) <= 1 && Math.abs(z) <= 1
      }
    }

    if (query.type === 'spatial-ray') {
      const { x, y } = query.point

      if (![x, y].every(Number.isFinite)) {
        throw new Error('Invalid surface point')
      }

      if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
        return { type: 'spatial-ray', ray: null }
      }

      const ray = new THREE.Raycaster()

      ray.setFromCamera(
        new THREE.Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2),
        this.camera
      )

      return {
        type: 'spatial-ray',
        ray: {
          origin: this.vector(ray.ray.origin),
          direction: this.vector(ray.ray.direction)
        }
      }
    }

    if (query.type === 'spatial-raycast') {
      return { type: 'spatial-hits', hits: this.spatialHits(query.ray) }
    }

    const record = this.spatialObject(query.object)

    if (query.type === 'spatial-convert') {
      if (
        record.spatial?.kind !== 'mesh' ||
        !['local', 'world'].includes(query.to)
      ) {
        throw new Error('Invalid spatial conversion')
      }

      const matrix = this.spatialMatrix(record, query.instanceIndex, true)

      if (query.to === 'local') {
        matrix.invert()
      }

      return {
        type: 'spatial-point',
        point: this.vector(this.point(query.point).applyMatrix4(matrix))
      }
    }

    if (!['local', 'world'].includes(query.space)) {
      throw new Error('Invalid bounds space')
    }

    if (query.instanceIndex !== undefined) {
      this.spatialMatrix(record, query.instanceIndex, false)
    }

    if (
      record.spatial?.kind !== 'mesh' ||
      !(record.content instanceof THREE.Mesh)
    ) {
      return { type: 'spatial-bounds', bounds: null }
    }

    const geometry = record.content.geometry

    if (!geometry.boundingBox) {
      geometry.computeBoundingBox()
    }

    const local = geometry.boundingBox

    if (!local || local.isEmpty()) {
      return { type: 'spatial-bounds', bounds: null }
    }

    const result = new THREE.Box3()
    let indices: (number | undefined)[] = [undefined]

    if (query.instanceIndex !== undefined) {
      indices = [query.instanceIndex]
    } else if (record.spatial.instances) {
      indices = record.spatial.instances.map((_, index) => index)
    }

    for (const index of indices) {
      result.union(
        local
          .clone()
          .applyMatrix4(
            this.spatialMatrix(record, index, query.space === 'world')
          )
      )
    }

    return {
      type: 'spatial-bounds',
      bounds: { min: this.vector(result.min), max: this.vector(result.max) }
    }
  }

  private spatialHits(input: SpatialRay): RenderEngineSpatialHit[] {
    const origin = this.point(input.origin),
      direction = this.point(input.direction)
    const length = direction.length()

    if (!Number.isFinite(length) || length === 0) {
      throw new Error('Invalid spatial ray direction')
    }

    direction.divideScalar(length)
    const ray = new THREE.Raycaster(origin, direction),
      hits: RenderEngineSpatialHit[] = []

    for (const record of this.spatialCandidates(ray.ray)) {
      const spatial = record.spatial,
        content = record.content

      if (
        spatial?.kind !== 'mesh' ||
        !spatial.selectable ||
        !record.visual.visible ||
        !this.attachedRecords.has(record) ||
        !(content instanceof THREE.Mesh)
      ) {
        continue
      }

      // Borrow the owned full geometry/material. No GPU resource or LoD slot is created.
      const mesh = new THREE.Mesh(content.geometry, content.material)
      const indices = spatial.instances
        ? spatial.instances.map((_, index) => index)
        : [undefined]

      for (const index of indices) {
        mesh.matrixWorld.copy(this.spatialMatrix(record, index, true))
        const intersections: THREE.Intersection[] = []

        mesh.raycast(ray, intersections)
        intersections.sort((a, b) => a.distance - b.distance)
        const hit = intersections[0]

        if (!hit) {
          continue
        }

        hits.push({
          object: record.handle,
          ...(index === undefined
            ? {}
            : {
                instanceIndex: index,
                ...(spatial.instances?.[index].id === undefined
                  ? {}
                  : { instanceId: spatial.instances[index].id })
              }),
          distance: hit.distance,
          point: this.vector(hit.point)
        })
      }
    }

    // The spatial index may enumerate tied candidates in a different order
    // after compaction. Hierarchy sync already records their submission order.
    return hits.sort(
      (a, b) =>
        a.distance - b.distance ||
        (this.screenOrder.get(this.owned(a.object).visual) as number) -
          (this.screenOrder.get(this.owned(b.object).visual) as number)
    )
  }

  private paint(paint: RenderEnginePaint): {
    color: number | string
    alpha: number
  } {
    if (!paint || typeof paint !== 'object') {
      throw new Error('Invalid paint')
    }

    let base = { color: paint.color ?? 0xffffff, alpha: paint.alpha ?? 1 }

    if (paint.resource) {
      const stored = this.resources.get(paint.resource)

      if (!stored) {
        throw new Error('Foreign or destroyed resource handle')
      }

      base = { color: stored.color, alpha: paint.alpha ?? stored.alpha }
    }

    if (!Number.isFinite(base.alpha) || base.alpha < 0 || base.alpha > 1) {
      throw new Error('Invalid paint opacity')
    }

    return base
  }

  private attachPointerListeners(canvas: HTMLCanvasElement): void {
    const types = [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'pointerover',
      'pointerout'
    ] as const

    const mode = this.options.enginePointerEvents ?? 'all'

    for (const type of types) {
      if (mode === 'none' || (mode === 'move' && type !== 'pointermove')) {
        continue
      }

      const handler = (event: Event) => {
        if (this.destroyed) {
          return
        }

        const pointer = event as PointerEvent,
          rect = canvas.getBoundingClientRect()

        if (rect.width <= 0 || rect.height <= 0) {
          return
        }

        const position = {
          x: ((pointer.clientX - rect.left) * this.width) / rect.width,
          y: ((pointer.clientY - rect.top) * this.height) / rect.height
        }
        const result = this.query({ type: 'hit-test', point: position })

        this.dispatchInteraction({
          type,
          pointerId: pointer.pointerId ?? 0,
          button: pointer.button,
          buttons: pointer.buttons,
          position,
          modifiers: {
            altKey: pointer.altKey,
            ctrlKey: pointer.ctrlKey,
            metaKey: pointer.metaKey,
            shiftKey: pointer.shiftKey
          },
          target: result.type === 'hit' ? result.target : null,
          timestamp: event.timeStamp
        })
      }

      canvas.addEventListener(type, handler)
      this.pointerDisposers.push(() =>
        canvas.removeEventListener(type, handler)
      )
    }
  }
}
