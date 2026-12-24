import {
  verifyTextLifecycle,
  verifyOffscreenText
} from './text-lifecycle-cases.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runRenderEngineContract } from '@asyra/render-engine/testing'
import type { RenderEngineInteractionEvent } from '@asyra/render-engine'

const frameCallbacks: FrameRequestCallback[] = []

type MockFunction = ReturnType<typeof vi.fn>

interface MockStageRecord {
  children: MockStageRecord[]
  isRenderGroup: boolean
  emit: (type: string, event: unknown) => void
  position: { set: MockFunction }
}

interface MockApplicationRecord {
  stage: MockStageRecord
  canvas: unknown
  renderer: {
    resize: MockFunction
    extract: {
      canvas: ReturnType<typeof vi.fn<(...args: unknown[]) => unknown>>
    }
    events: {
      features: { move: boolean }
      rootBoundary: {
        rootTarget: MockStageRecord | null
        hitTest: MockFunction
      }
    }
  }
  ticker: {
    add: MockFunction
    remove: MockFunction
    start: MockFunction
    stop: MockFunction
  }
  init: MockFunction
  render: MockFunction
  destroy: MockFunction
}

interface MockGraphicsRecord {
  children: unknown[]
  destroyed: boolean
  skew: { set: MockFunction }
  position: { set: MockFunction }
  context: { batchMode: 'auto' | 'batch' | 'no-batch' }
  drawOperations: { type: string; args: unknown[] }[]
  scale: { set: MockFunction }
  x: number
  y: number
  visible: boolean
}

interface MockTextureRecord {
  destroy: MockFunction
}

interface MockGradientRecord {
  options: Record<string, unknown>
  transform?: MockMatrixRecord
  buildGradient: MockFunction
  destroy: MockFunction
}

interface MockPatternRecord {
  textureSpace?: string
  texture: MockTextureRecord
  repeat: string
  transform?: MockMatrixRecord
  setTransform: MockFunction
}

interface MockMatrixRecord {
  operations: { type: string; args: number[] }[]
}

interface MockMeshGeometryRecord {
  positions: Float32Array
  indices: Uint32Array
  uvs: Float32Array
  positionUpdate: MockFunction
  uvUpdate: MockFunction
  indexUpdate: MockFunction
  batchMode: string
  destroy: MockFunction
}

interface MockMeshRecord {
  geometry: MockMeshGeometryRecord
  cursor: string
  width: number
  height: number
  batched: boolean
}

const pixiState = vi.hoisted(() => ({
  applications: [] as MockApplicationRecord[],
  graphics: [] as MockGraphicsRecord[],
  texts: [] as {
    options: Record<string, unknown>
    destroyed: boolean
    resolution: number
    resolutionWrites: number[]
    transformReads: number
    width: number
    height: number
    x: number
    y: number
  }[],
  textures: [] as MockTextureRecord[],
  gradients: [] as MockGradientRecord[],
  patterns: [] as MockPatternRecord[],
  matrices: [] as MockMatrixRecord[],
  meshes: [] as MockMeshRecord[],
  operationTypes: [] as string[],
  nextInitError: null as Error | null,
  nextDestroyError: null as Error | null
}))

vi.mock('pixi.js', async () => {
  const actual = await vi.importActual<typeof import('pixi.js')>('pixi.js')

  class MockContainer {
    isRenderGroup = false

    readonly children: MockContainer[] = []

    readonly listeners = new Map<string, Set<(event: unknown) => void>>()

    readonly position = {
      set: vi.fn((x: number, y: number) => {
        this.x = x
        this.y = y
      })
    }

    readonly scale = {
      x: 1,
      y: 1,
      set: vi.fn((x: number, y = x) => {
        this.scale.x = x
        this.scale.y = y
      })
    }

    readonly skew = {
      x: 0,
      y: 0,
      set: vi.fn((x: number, y = x) => {
        this.skew.x = x
        this.skew.y = y
      })
    }

    parent: MockContainer | null = null

    x = 0

    y = 0

    width = 0

    height = 0

    alpha = 1

    angle = 0

    rotation = 0

    zIndex = 0

    label = ''

    visible = true

    renderable = true

    eventMode = 'auto'

    cursor = 'default'

    batched = true

    destroyed = false

    effects: unknown[] = []

    addEffect(effect: unknown) {
      this.effects.push(effect)
    }

    removeEffect(effect: unknown) {
      this.effects = this.effects.filter((item) => item !== effect)
    }

    addChild(child: MockContainer) {
      child.parent = this
      this.children.push(child)
      pixiState.operationTypes.push('append-child')

      return child
    }

    removeChild(child: MockContainer) {
      const index = this.children.indexOf(child)

      if (index >= 0) {
        this.children.splice(index, 1)
      }

      child.parent = null

      return child
    }

    setChildIndex(child: MockContainer, index: number) {
      this.removeChild(child)
      this.children.splice(index, 0, child)
      child.parent = this
    }

    on(type: string, listener: (event: unknown) => void) {
      const listeners = this.listeners.get(type) ?? new Set()

      listeners.add(listener)
      this.listeners.set(type, listeners)

      return this
    }

    off(type: string, listener: (event: unknown) => void) {
      this.listeners.get(type)?.delete(listener)

      return this
    }

    emit(type: string, event: unknown) {
      this.listeners.get(type)?.forEach((listener) => listener(event))
    }

    transformReads = 0

    getGlobalTransform() {
      this.transformReads++
      let a = this.scale.x,
        d = this.scale.y
      let parent = this.parent
      let tx = this.x,
        ty = this.y

      while (parent) {
        tx = parent.x + parent.scale.x * tx
        ty = parent.y + parent.scale.y * ty
        a *= parent.scale.x
        d *= parent.scale.y
        parent = parent.parent
      }

      return { a, b: 0, c: 0, d, tx, ty }
    }

    get localTransform() {
      return { a: this.scale.x, b: 0, c: 0, d: this.scale.y }
    }

    updateLocalTransform() {
      return this.localTransform
    }

    getLocalBounds() {
      return { x: 0, y: 0, width: this.width, height: this.height }
    }

    getBounds() {
      return { x: this.x, y: this.y, width: this.width, height: this.height }
    }

    toLocal(point: { x: number; y: number }) {
      return { x: point.x - this.x, y: point.y - this.y }
    }

    toGlobal(point: { x: number; y: number }) {
      return { x: point.x + this.x, y: point.y + this.y }
    }

    destroy() {
      this.destroyed = true
    }
  }

  class MockGraphics extends MockContainer {
    readonly context = {
      destroy: vi.fn(),
      batchMode: 'auto' as 'auto' | 'batch' | 'no-batch'
    }

    readonly drawOperations: { type: string; args: unknown[] }[] = []

    constructor() {
      super()
      pixiState.graphics.push(this)
    }

    private record(type: string, ...args: unknown[]) {
      this.drawOperations.push({ type, args })

      return this
    }

    clear() {
      return this.record('clear')
    }

    rect(...args: unknown[]) {
      return this.record('rect', ...args)
    }

    ellipse(...args: unknown[]) {
      return this.record('ellipse', ...args)
    }

    circle(...args: unknown[]) {
      return this.record('circle', ...args)
    }

    poly(...args: unknown[]) {
      return this.record('poly', ...args)
    }

    moveTo(...args: unknown[]) {
      return this.record('move-to', ...args)
    }

    lineTo(...args: unknown[]) {
      return this.record('line-to', ...args)
    }

    bezierCurveTo(...args: unknown[]) {
      return this.record('bezier-curve-to', ...args)
    }

    closePath() {
      return this.record('close-path')
    }

    fill(...args: unknown[]) {
      ;(
        args[0] as { buildGradient?: () => void } | undefined
      )?.buildGradient?.()

      return this.record('fill', ...args)
    }

    stroke(...args: unknown[]) {
      return this.record('stroke', ...args)
    }
  }

  class MockMeshGeometry {
    batchMode = 'auto'

    positions: Float32Array

    indices: Uint32Array

    uvs: Float32Array

    readonly positionUpdate = vi.fn()

    readonly uvUpdate = vi.fn()

    readonly indexUpdate = vi.fn()

    readonly destroy = vi.fn()

    constructor(readonly options: Record<string, unknown>) {
      this.positions = options.positions as Float32Array
      this.indices = options.indices as Uint32Array
      this.uvs = options.uvs as Float32Array
    }

    getBuffer(name: string) {
      return name === 'aPosition'
        ? { update: this.positionUpdate }
        : { update: this.uvUpdate }
    }

    getIndex() {
      return { update: this.indexUpdate }
    }
  }

  class MockTexture {
    static readonly WHITE = new MockTexture('white')

    readonly destroy = vi.fn()

    readonly width: number

    readonly height: number

    constructor(readonly source: unknown) {
      const options = source as {
        source?: { options?: { width?: number; height?: number } }
      }

      this.width = options?.source?.options?.width ?? 256
      this.height = options?.source?.options?.height ?? 256
      pixiState.textures.push(this)
    }

    static from(source: unknown) {
      return new MockTexture(source)
    }
  }

  class MockMesh extends MockContainer {
    onViewUpdate = vi.fn()

    tint = 0xffffff

    readonly geometry: MockMeshGeometry

    constructor(readonly options: Record<string, unknown>) {
      super()
      this.geometry = options.geometry as MockMeshGeometry
      pixiState.meshes.push(this)
    }
  }

  class MockMatrix {
    readonly operations: { type: string; args: number[] }[] = []

    constructor() {
      pixiState.matrices.push(this)
    }

    scale(...args: number[]) {
      this.operations.push({ type: 'scale', args })

      return this
    }

    rotate(...args: number[]) {
      this.operations.push({ type: 'rotate', args })

      return this
    }

    translate(...args: number[]) {
      this.operations.push({ type: 'translate', args })

      return this
    }
  }

  class MockCanvasSource {
    constructor(readonly options: Record<string, unknown>) {}
  }

  class MockFillGradient {
    transform?: MockMatrix

    readonly buildGradient = vi.fn()

    readonly destroy = vi.fn()

    constructor(readonly options: Record<string, unknown>) {
      pixiState.gradients.push(this)
    }
  }

  class MockFillPattern {
    textureSpace = 'global'

    transform?: MockMatrix

    readonly setTransform = vi.fn((transform: MockMatrix) => {
      this.transform = transform
    })

    constructor(
      readonly texture: MockTexture,
      readonly repeat: string
    ) {
      pixiState.patterns.push(this)
    }
  }

  class MockApplication {
    readonly stage = new MockContainer()

    readonly canvas = {
      parentNode: null,

      getBoundingClientRect: () => ({ left: 0, top: 0 })
    }

    readonly renderer = {
      screen: { width: 800, height: 600 },
      resolution: 1,
      extract: {
        canvas: vi.fn(() => ({
          width: 1024,
          height: 512,
          toDataURL: vi.fn(() => 'data:image/png;base64,cG5n')
        }))
      },
      resize: vi.fn(),
      render: vi.fn(),
      events: {
        features: { move: true },
        rootBoundary: {
          rootTarget: null as MockContainer | null,
          hitTest: vi.fn(function (this: { rootTarget: MockContainer | null }) {
            // Pixi dereferences rootTarget before traversing interactive children.
            if (!this.rootTarget) {
              throw new TypeError(
                "Cannot read properties of null (reading 'eventMode')"
              )
            }

            return null
          })
        }
      }
    }

    readonly ticker = {
      add: vi.fn(),
      remove: vi.fn(),
      start: vi.fn(),
      stop: vi.fn()
    }

    readonly render = vi.fn(() => {
      pixiState.operationTypes.push('flush')
    })

    readonly destroy = vi.fn(() => {
      if (pixiState.nextDestroyError) {
        const error = pixiState.nextDestroyError

        pixiState.nextDestroyError = null
        throw error
      }
    })

    readonly init = vi.fn(async (options: { resolution?: number }) => {
      this.renderer.resolution = options.resolution ?? 1
      pixiState.operationTypes.push('initialize')
      if (pixiState.nextInitError) {
        const error = pixiState.nextInitError

        pixiState.nextInitError = null
        throw error
      }
    })

    constructor() {
      pixiState.applications.push(this)
    }
  }

  class MockText extends MockContainer {
    resolutionWrites: number[] = []

    private textResolution = 1

    get resolution() {
      return this.textResolution
    }

    set resolution(value: number) {
      this.textResolution = value
      this.resolutionWrites.push(value)
    }

    constructor(readonly options: Record<string, unknown>) {
      super()
      this.width = 60
      this.height = 24
      pixiState.texts.push(this)
    }
  }

  return {
    ...actual,
    Text: MockText,
    Application: MockApplication,
    CanvasSource: MockCanvasSource,
    Container: MockContainer,
    FillGradient: MockFillGradient,
    FillPattern: MockFillPattern,
    Graphics: MockGraphics,
    Rectangle: class {
      constructor(
        public x: number,
        public y: number,
        public width: number,
        public height: number
      ) {}
    },
    Matrix: MockMatrix,
    Mesh: MockMesh,
    MeshGeometry: MockMeshGeometry,
    Texture: MockTexture
  }
})

import { PixiRenderEngine } from '../index.js'
import { Texture } from 'pixi.js'

const getLastApplication = (): MockApplicationRecord => {
  const application = pixiState.applications.slice(-1)[0]

  if (!application) {
    throw new Error('Expected a Pixi application test instance')
  }

  return application
}

describe('PixiRenderEngine', () => {
  it('rejects spatial queries explicitly without changing legacy screen queries', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 100, height: 100 })
    expect(() =>
      engine.query({ type: 'spatial-project', point: [0, 0, 0] })
    ).toThrow(/spatial-queries/)
    expect(engine.query({ type: 'hit-test', point: { x: 0, y: 0 } }).type).toBe(
      'hit'
    )
    engine.destroy()
  })

  it('shares equivalent gradient resources only for the lifetime of their handles', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 100, height: 100 })
    const descriptor = {
      kind: 'gradient',
      data: {
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 1, y: 0 },
        colorStops: [
          { offset: 0, color: '#ffffff' },
          { offset: 1, color: '#000000' }
        ]
      }
    }

    const create = (value = descriptor) => {
      const resource = engine.execute({
        type: 'create-resource',
        requestId: 'gradient',
        descriptor: value
      }).resource

      if (!resource) {
        throw new Error('Missing gradient handle')
      }

      return resource
    }

    const first = create()
    const second = create(structuredClone(descriptor))

    expect(first).not.toBe(second)
    expect(pixiState.gradients).toHaveLength(1)
    descriptor.data.end.y = 1
    const changed = create()

    expect(pixiState.gradients).toHaveLength(2)
    engine.execute({ type: 'destroy-resource', resource: first })
    expect(pixiState.gradients[0].destroy).not.toHaveBeenCalled()
    engine.execute({ type: 'destroy-resource', resource: second })
    expect(pixiState.gradients[0].destroy).toHaveBeenCalledOnce()
    engine.destroy()
    expect(pixiState.gradients[1].destroy).toHaveBeenCalledOnce()
    expect(changed).toBeDefined()
    const successor = new PixiRenderEngine()

    await successor.initialize({ host: {}, width: 100, height: 100 })
    successor.execute({ type: 'create-resource', requestId: 'new', descriptor })
    expect(pixiState.gradients).toHaveLength(3)
    successor.destroy()
  })
  it('applies transform domains only to explicitly requested containers', async () => {
    const engine = new PixiRenderEngine()
    const { root } = await engine.initialize({
      host: {},
      width: 100,
      height: 100
    })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'camera',
      objectType: 'container',
      properties: { transformGroup: true }
    })
    const { object: child } = engine.execute({
      type: 'create-object',
      requestId: 'child',
      objectType: 'container'
    })

    if (!object || !child) {
      throw new Error('Missing transform handles')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })
    engine.execute({ type: 'append-child', parent: object, child: child })
    const camera = getLastApplication().stage.children[0]

    expect(camera.isRenderGroup).toBe(true)
    expect(camera.children[0].isRenderGroup).toBe(false)
    const retainedChild = camera.children[0]

    engine.execute({
      type: 'update-object',
      object: object,
      properties: { x: 50, scaleX: 2, scaleY: 2 }
    })
    expect(camera.children[0]).toBe(retainedChild)
    engine.execute({
      type: 'update-object',
      object: object,
      properties: { transformGroup: false }
    })
    expect(camera.isRenderGroup).toBe(false)
    engine.destroy()
  })
  beforeEach(() => {
    pixiState.applications.length = 0
    pixiState.graphics.length = 0
    pixiState.texts.length = 0
    pixiState.textures.length = 0
    pixiState.gradients.length = 0
    pixiState.patterns.length = 0
    pixiState.matrices.length = 0
    pixiState.meshes.length = 0
    frameCallbacks.length = 0
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        frameCallbacks.push(callback)

        return frameCallbacks.length
      })
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    pixiState.operationTypes.length = 0
    pixiState.nextInitError = null
    pixiState.nextDestroyError = null
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('delivers demanded frames without comparing frame timestamps to request time', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 100, height: 100 })
    const now = vi.spyOn(performance, 'now')
    const callback = vi.fn()

    try {
      for (let index = 0; index < 6; index++) {
        now.mockReturnValue(20 + index * 16)
        engine.requestFrame(callback)
        frameCallbacks[index](16 + index * 16)
        expect(callback).toHaveBeenCalledTimes(index + 1)
        expect(callback).toHaveBeenLastCalledWith(16 + index * 16)
      }
    } finally {
      engine.destroy()
      now.mockRestore()
    }
  })

  it('updates text density for zoom and inherited scale without work on stable flush or pan', async () => {
    const engine = new PixiRenderEngine()
    const { root } = await engine.initialize({
      host: {},
      width: 800,
      height: 600,
      resolution: 2
    })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'text-density',
      objectType: 'graphics'
    })

    if (!root || !object) {
      throw new Error('Missing handles')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })
    engine.execute({
      type: 'draw',
      object,
      operations: [
        {
          type: 'text',
          text: 'Readable text',
          x: 0,
          y: 0,
          width: 200,
          height: 40,
          fontFamily: 'sans-serif',
          fontSize: 24,
          fontWeight: 'normal',
          fontStyle: 'normal',
          align: 'left',
          lineHeight: 30,
          letterSpacing: 0,
          paint: { color: '#000000', alpha: 0.4 }
        }
      ]
    })
    engine.execute({ type: 'flush' })
    const text = pixiState.texts[0]

    expect(text.resolution).toBe(2)
    engine.execute({
      type: 'set-viewport',
      position: { x: 0, y: 0 },
      scale: { x: 1.5, y: 1.5 }
    })
    engine.execute({ type: 'flush' })
    expect(text.resolution).toBe(3)
    const reads = text.transformReads,
      writes = text.resolutionWrites.length

    for (let i = 0; i < 5; i++) {
      engine.execute({
        type: 'set-viewport',
        position: { x: i, y: i },
        scale: { x: 1.5, y: 1.5 }
      })
      engine.execute({ type: 'flush' })
    }

    expect(text.transformReads).toBe(reads)
    expect(text.resolutionWrites).toHaveLength(writes)
    const measured = vi.fn(() => 60)

    Object.defineProperty(text, 'width', { configurable: true, get: measured })
    for (const zoom of [1.49, 1.47, 1.5]) {
      engine.execute({
        type: 'set-viewport',
        position: { x: 0, y: 0 },
        scale: { x: zoom, y: zoom }
      })
      engine.execute({ type: 'flush' })
      expect(text.resolution).toBeGreaterThanOrEqual(zoom * 2)
    }

    expect(text.resolutionWrites).toHaveLength(writes)
    expect(measured).not.toHaveBeenCalled()
    Object.defineProperty(text, 'width', {
      configurable: true,
      writable: true,
      value: 60
    })
    engine.execute({
      type: 'update-object',
      object,
      properties: { scaleX: 2, scaleY: 2 }
    })
    engine.execute({ type: 'flush' })
    expect(text.resolution).toBe(4)
    text.width = 10000
    engine.execute({
      type: 'set-viewport',
      position: { x: 0, y: 0 },
      scale: { x: 2, y: 2 }
    })
    engine.execute({ type: 'flush' })
    expect(text.resolution * text.width).toBeLessThanOrEqual(4096)
    text.width = 2000
    text.height = 2000
    engine.execute({
      type: 'set-viewport',
      position: { x: 0, y: 0 },
      scale: { x: 3, y: 3 }
    })
    engine.execute({ type: 'flush' })
    expect(text.resolution ** 2 * text.width * text.height).toBeLessThanOrEqual(
      4 * 1024 * 1024
    )
    const beforeClear = text.transformReads

    engine.execute({ type: 'draw', object, operations: [{ type: 'clear' }] })
    engine.execute({
      type: 'set-viewport',
      position: { x: 0, y: 0 },
      scale: { x: 1, y: 1 }
    })
    engine.execute({ type: 'flush' })
    expect(text.transformReads).toBe(beforeClear)
    expect(text.destroyed).toBe(true)
    engine.destroy()
  })

  it('retains text across overview zoom, edits and fill removal, and releases the final owner', () =>
    verifyTextLifecycle(pixiState.texts))

  it('prepares original text off screen and upgrades only when the viewport or the label reaches it', () =>
    verifyOffscreenText(pixiState.texts))

  it('materializes literal text and releases only owned text on clear and destroy', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 800, height: 600 })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'text',
      objectType: 'graphics'
    })
    const { object: child } = engine.execute({
      type: 'create-object',
      requestId: 'child',
      objectType: 'graphics'
    })

    if (!object || !child) {
      throw new Error('Missing objects')
    }

    engine.execute({ type: 'append-child', parent: object, child })
    const operation = {
      type: 'text' as const,
      text: '<b>世界</b>',
      x: 12,
      y: 20,
      width: 240,
      height: 80,
      fontFamily: 'sans-serif',
      fontSize: 24,
      fontWeight: 'bold' as const,
      fontStyle: 'normal' as const,
      align: 'left' as const,
      lineHeight: 30,
      letterSpacing: 1,
      paint: { color: '#123456', alpha: 0.4 }
    }

    engine.execute({ type: 'draw', object, operations: [operation] })
    expect(pixiState.texts).toHaveLength(1)
    expect(pixiState.texts[0]).toMatchObject({
      x: 12,
      y: 20,
      options: {
        text: '<b>世界</b>',
        style: {
          fontSize: 24,
          fontWeight: 'bold',
          wordWrap: true,
          wordWrapWidth: 240,
          lineHeight: 30,
          letterSpacing: 1,
          fill: { color: '#123456', alpha: 0.4 }
        }
      }
    })
    const before = pixiState.operationTypes.length

    engine.execute({
      type: 'draw',
      object,
      operations: [
        { type: 'clear' },
        { type: 'rect', x: 0, y: 0, width: 240, height: 80 },
        operation
      ]
    })
    expect(pixiState.operationTypes.slice(before)).not.toContain('append-child')
    expect(pixiState.texts).toHaveLength(1)
    expect(pixiState.graphics[0].children).toEqual([
      pixiState.graphics[1],
      pixiState.texts[0]
    ])
    engine.execute({ type: 'draw', object, operations: [{ type: 'clear' }] })
    expect(pixiState.texts[0].destroyed).toBe(true)
    expect(pixiState.graphics[0]).toHaveProperty('children', [
      pixiState.graphics[1]
    ])
    expect(pixiState.graphics[1]).toHaveProperty('destroyed', false)
    engine.execute({ type: 'draw', object, operations: [operation] })
    engine.execute({ type: 'destroy-object', object })
    expect(pixiState.texts[1].destroyed).toBe(true)
    engine.destroy()
  })

  it('uses native glyphs as a resource paint mask and releases both children on clear', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 800, height: 600 })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'painted-text',
      objectType: 'graphics'
    })
    const paintValue = { color: '#ff0000', alpha: 0.25 }
    const { resource } = engine.execute({
      type: 'create-resource',
      requestId: 'text-paint',
      descriptor: { kind: 'paint', data: paintValue }
    })

    if (!object || !resource) {
      throw new Error('Missing handles')
    }

    const painted = {
      type: 'text',
      text: 'Painted',
      x: 0,
      y: 0,
      width: 200,
      height: 80,
      fontFamily: 'sans-serif',
      fontSize: 24,
      fontWeight: 'normal',
      fontStyle: 'normal',
      align: 'left',
      lineHeight: 30,
      letterSpacing: 0,
      paint: { resource }
    } as const

    engine.execute({ type: 'draw', object, operations: [painted] })
    const text = pixiState.texts[0]
    const paint = pixiState.graphics[1]

    expect(paint).toHaveProperty('effects', [
      expect.objectContaining({
        mask: text,
        channel: 'alpha',
        renderMaskToTexture: true
      })
    ])
    expect(paint.drawOperations).toContainEqual({
      type: 'fill',
      args: [paintValue]
    })
    expect(pixiState.graphics[0].children).toEqual([paint, text])
    engine.execute({
      type: 'draw',
      object,
      operations: [{ type: 'clear' }, painted]
    })
    expect(paint.destroyed).toBe(false)
    expect(pixiState.graphics[0].children).toEqual([paint, text])
    engine.execute({ type: 'draw', object, operations: [{ type: 'clear' }] })
    expect(text.destroyed).toBe(true)
    expect(paint.destroyed).toBe(true)
    expect(pixiState.graphics[0].children).toEqual([])
    engine.destroy()
  })

  it('aligns short text within its explicit layout box', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 800, height: 600 })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'aligned-text',
      objectType: 'graphics'
    })

    if (!object) {
      throw new Error('Missing object')
    }

    for (const align of ['center', 'right'] as const) {
      engine.execute({
        type: 'draw',
        object,
        operations: [
          {
            type: 'text',
            text: 'Short',
            x: 10,
            y: 0,
            width: 240,
            height: 40,
            fontFamily: 'sans-serif',
            fontSize: 20,
            fontWeight: 'normal',
            fontStyle: 'normal',
            align,
            lineHeight: 24,
            letterSpacing: 0,
            paint: { color: '#000000', alpha: 0.4 }
          }
        ]
      })
    }

    expect(pixiState.texts.map((text) => text.x)).toEqual([100, 190])
    engine.destroy()
  })

  it('captures text at target-relative density and restores screen density on success and failure', async () => {
    const engine = new PixiRenderEngine()
    const { root } = await engine.initialize({
      host: {},
      width: 800,
      height: 600,
      resolution: 2
    })

    const create = (parent: NonNullable<typeof root>, name: string) => {
      const { object } = engine.execute({
        type: 'create-object',
        requestId: name,
        objectType: 'graphics'
      })

      if (!object) {
        throw new Error('Missing object')
      }

      engine.execute({ type: 'append-child', parent, child: object })

      return object
    }

    if (!root) {
      throw new Error('Missing root')
    }

    const target = create(root, 'capture')

    engine.execute({
      type: 'update-object',
      object: target,
      properties: { width: 400, height: 200 }
    })
    const nested = create(target, 'nested')
    const unrelated = create(root, 'unrelated')

    for (const object of [nested, unrelated]) {
      engine.execute({
        type: 'draw',
        object,
        operations: [
          {
            type: 'text',
            text: 'Sharp text',
            x: 0,
            y: 0,
            width: 100,
            height: 30,
            fontFamily: 'sans-serif',
            fontSize: 20,
            fontWeight: 'normal',
            fontStyle: 'normal',
            align: 'left',
            lineHeight: 25,
            letterSpacing: 0,
            paint: { color: '#000000', alpha: 0.4 }
          }
        ]
      })
    }

    engine.execute({
      type: 'update-object',
      object: nested,
      properties: { scaleX: 0.5, scaleY: 0.5 }
    })
    engine.execute({
      type: 'set-viewport',
      position: { x: 0, y: 0 },
      scale: { x: 0.25, y: 0.25 }
    })
    engine.execute({ type: 'flush' })
    const [text, outside] = pixiState.texts
    const screen = text.resolution,
      outsideWrites = outside.resolutionWrites.length
    const extract = pixiState.applications[0].renderer.extract.canvas
    const original = extract.getMockImplementation()

    if (!original) {
      throw new Error('Missing extractor')
    }

    const inspectCapture = (...args: unknown[]) => {
      expect(text.resolution).toBe(1.28)
      expect(outside.resolutionWrites).toHaveLength(outsideWrites)

      return original(...args)
    }

    extract.mockImplementationOnce(inspectCapture)
    engine.query({ type: 'snapshot', object: target, maxDimension: 1024 })
    expect(text.resolution).toBe(screen)
    extract.mockImplementationOnce((...args: unknown[]) => {
      inspectCapture(...args)
      throw new Error('Extraction failed')
    })
    expect(() =>
      engine.query({ type: 'snapshot', object: target, maxDimension: 1024 })
    ).toThrow('Extraction failed')
    expect(text.resolution).toBe(screen)
    expect(outside.resolutionWrites).toHaveLength(outsideWrites)
  })

  it('measures native local content without snapshot extraction or world coordinates', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 800, height: 600 })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'content',
      objectType: 'graphics'
    })

    if (!object) {
      throw new Error('Missing object')
    }

    engine.execute({
      type: 'update-object',
      object,
      properties: { x: 80, y: 40, width: 210, height: 55 }
    })
    expect(engine.capabilities.has('local-content-bounds')).toBe(true)
    expect(engine.query({ type: 'get-local-content-bounds', object })).toEqual({
      type: 'bounds',
      bounds: { x: 0, y: 0, width: 210, height: 55 }
    })
    expect(engine.query({ type: 'get-bounds', object })).toEqual({
      type: 'bounds',
      bounds: { x: 80, y: 40, width: 210, height: 55 }
    })
    engine.execute({ type: 'destroy-object', object })
    expect(() =>
      engine.query({ type: 'get-local-content-bounds', object })
    ).toThrow()
    engine.destroy()
  })

  it('preserves native pixels and captures explicit regions without downsampling', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 800, height: 600 })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'native-snapshot',
      objectType: 'graphics'
    })

    if (!object) {
      throw new Error('Missing target')
    }

    engine.execute({
      type: 'update-object',
      object,
      properties: { width: 4000, height: 2000 }
    })
    const extract = pixiState.applications[0].renderer.extract.canvas

    expect(() =>
      engine.query({
        type: 'snapshot',
        object,
        maxDimension: 1024,
        nativeResolution: true
      })
    ).toThrow('Native-resolution snapshot exceeds')
    expect(extract).not.toHaveBeenCalled()
    const region = { x: 1200, y: 300, width: 800, height: 600 }

    extract.mockReturnValueOnce({
      width: 800,
      height: 600,

      toDataURL: () => 'data:image/png;base64,cG5n'
    })
    expect(
      engine.query({
        type: 'snapshot',
        object,
        maxDimension: 1024,
        nativeResolution: true,
        region
      })
    ).toMatchObject({ width: 800, height: 600, bounds: region })
    expect(extract).toHaveBeenCalledWith(
      expect.objectContaining({
        resolution: 1,
        frame: expect.objectContaining(region)
      })
    )
    expect(() =>
      engine.query({
        type: 'snapshot',
        object,
        maxDimension: 1024,
        nativeResolution: true,
        region: { ...region, x: 3999 }
      })
    ).toThrow('inside target bounds')
    engine.destroy()
  })

  it('extracts the real target at bounded resolution and rejects empty captures', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 800, height: 600 })
    const created = engine.execute({
      type: 'create-object',
      requestId: 'snapshot-target',
      objectType: 'graphics'
    })
    const object = created.object

    if (!object) {
      throw new Error('Missing created object')
    }

    engine.execute({
      type: 'update-object',
      object,
      properties: { width: 4000, height: 2000 }
    })
    const result = engine.query({
      type: 'snapshot',
      object,
      maxDimension: 1024
    })

    expect(result).toMatchObject({
      type: 'snapshot',
      width: 1024,
      height: 512,
      dataUrl: 'data:image/png;base64,cG5n'
    })
    const extract = pixiState.applications[0].renderer.extract.canvas

    expect(extract).toHaveBeenCalledOnce()
    expect(extract).toHaveBeenCalledWith(
      expect.objectContaining({
        target: pixiState.graphics[0],
        resolution: 1024 / 4000,
        clearColor: '#ffffff'
      })
    )
    expect(() =>
      engine.query({ type: 'snapshot', object, maxDimension: 2048 })
    ).toThrow()
    extract.mockReturnValueOnce({
      width: 2048,
      height: 512,

      toDataURL: () => 'data:image/png;base64,cG5n'
    })
    expect(() =>
      engine.query({ type: 'snapshot', object, maxDimension: 1024 })
    ).toThrow('Snapshot image unavailable')
    Object.assign(pixiState.graphics[0], {
      getLocalBounds: () => ({ x: 0, y: 0, width: 0, height: 0 })
    })
    expect(() =>
      engine.query({ type: 'snapshot', object, maxDimension: 1024 })
    ).toThrow('Snapshot target has no finite visible bounds')
    engine.destroy()
    expect(() =>
      engine.query({ type: 'snapshot', object, maxDimension: 1024 })
    ).toThrow()
  })

  it.each([
    [249.98, 249.99999999999997, 250, 250],
    [250.00000000000003, 250, 250, 250],
    [0.25, 0.75, 1, 1],
    [1024.25, 512.5, 1025, 513]
  ])(
    'captures fractional bounds %s x %s without truncating content',
    async (width, height, frameWidth, frameHeight) => {
      const engine = new PixiRenderEngine()

      await engine.initialize({ host: {}, width: 800, height: 600 })
      const { object } = engine.execute({
        type: 'create-object',
        requestId: 'fractional-snapshot',
        objectType: 'graphics'
      })

      if (!object) {
        throw new Error('Missing target')
      }

      Object.assign(pixiState.graphics[0], {
        getLocalBounds: () => ({ x: -0.25, y: 1.125, width, height })
      })
      const result = engine.query({
        type: 'snapshot',
        object,
        maxDimension: 1024
      })

      expect(
        pixiState.applications[0].renderer.extract.canvas
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          frame: expect.objectContaining({
            x: -0.25,
            y: 1.125,
            width: frameWidth,
            height: frameHeight
          }),
          resolution: Math.min(4, 1024 / Math.max(frameWidth, frameHeight))
        })
      )
      expect(result).toMatchObject({
        bounds: { x: -0.25, y: 1.125, width: frameWidth, height: frameHeight }
      })
      engine.destroy()
    }
  )

  it('preserves the current bounded device resolution and resize target', async () => {
    const runtimeWindow = { devicePixelRatio: 3 }

    vi.stubGlobal('window', runtimeWindow)
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 100, height: 80 })

    expect(getLastApplication().init).toHaveBeenCalledWith(
      expect.objectContaining({
        autoStart: false,
        resolution: 2,
        resizeTo: runtimeWindow
      })
    )
    const initializeOptions = getLastApplication().init.mock.calls[0]?.[0]

    expect(initializeOptions).not.toHaveProperty('backgroundColor')
    expect(initializeOptions).not.toHaveProperty('backgroundAlpha')
    await engine.destroy()
  })

  it('executes the abstract contract through a Pixi-specific test adapter', async () => {
    const engine = new PixiRenderEngine()

    const report = await runRenderEngineContract({
      createEngine: () => engine,

      emitInteraction: (_targetEngine, event) => {
        getLastApplication().stage.emit(event.type, {
          ...event,
          global: event.position,
          target: pixiState.graphics.slice(-1)[0]
        })
      },

      getOperationTypes: () => [...pixiState.operationTypes]
    })

    expect(report.engine).toBe(engine)
    expect(report.initializationResult.runtime).toBe(getLastApplication())
    expect(report.interactions).toEqual([
      expect.objectContaining({
        type: 'pointerdown',
        target: expect.any(Object)
      })
    ])
    expect(report.destroyResult).toEqual({
      destroyedObjects: 2,
      destroyedResources: 0,
      alreadyDestroyed: false
    })
    expect(getLastApplication().destroy).toHaveBeenCalledOnce()
  })

  it('suspends only federated move delivery on a state transition and detaches with the engine', async () => {
    let enable: (active: boolean) => void = () => {
      throw new Error('Binding was not installed')
    }

    const release = vi.fn()
    const engine = new PixiRenderEngine((set) => {
      enable = set

      return release
    }, 'move')

    await engine.initialize({ host: {}, width: 320, height: 240 })
    expect(getLastApplication().init.mock.calls[0][0]).toMatchObject({
      eventFeatures: { click: false }
    })
    const { features, rootBoundary } = getLastApplication().renderer.events

    enable(false)
    expect(features.move).toBe(false)
    engine.query({ type: 'hit-test', point: { x: 0, y: 0 } })
    expect(rootBoundary.hitTest).toHaveBeenCalledOnce()
    enable(true)
    expect(features.move).toBe(true)
    engine.destroy()
    engine.destroy()
    expect(release).toHaveBeenCalledOnce()
  })

  it('allows explicit queries without automatic pointer targeting', async () => {
    const engine = new PixiRenderEngine(undefined, 'none')

    await engine.initialize({ host: {}, width: 320, height: 240 })
    const app = getLastApplication()

    expect(app.init.mock.calls[0][0]).toMatchObject({
      eventFeatures: { click: false, move: false }
    })
    engine.query({ type: 'hit-test', point: { x: 0, y: 0 } })
    expect(app.renderer.events.rootBoundary.hitTest).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('hit-tests an empty stage before any pointer event without rendering', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 320, height: 240 })
    const app = getLastApplication()
    const point = { x: 10, y: 20 }

    expect(app.init).toHaveBeenCalledWith(
      expect.objectContaining({
        eventFeatures: { wheel: false, globalMove: false }
      })
    )
    expect(engine.query({ type: 'hit-test', point })).toEqual({
      type: 'hit',
      target: null,
      point
    })
    expect(app.renderer.events.rootBoundary.rootTarget).toBe(app.stage)
    expect(app.renderer.events.rootBoundary.hitTest).toHaveBeenCalledWith(
      10,
      20
    )
    expect(app.render).not.toHaveBeenCalled()
    engine.destroy()
  })

  it('hit-tests the owned stage and maps its target after the event root changes', async () => {
    const engine = new PixiRenderEngine()
    const { root } = await engine.initialize({
      host: {},
      width: 320,
      height: 240
    })
    const app = getLastApplication()
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'hit-target',
      objectType: 'graphics'
    })

    if (!object) {
      throw new Error('Missing graphics handle')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })
    const boundary = app.renderer.events.rootBoundary

    boundary.hitTest.mockImplementation(() => {
      expect(boundary.rootTarget).toBe(app.stage)

      return pixiState.graphics[0]
    })
    const point = { x: 12, y: 34 }

    expect(engine.query({ type: 'hit-test', point })).toEqual({
      type: 'hit',
      target: object,
      point
    })

    // EventSystem may replace its boundary root with the last rendered object.
    boundary.rootTarget = {
      children: [],
      isRenderGroup: false,
      emit: vi.fn(),
      position: { set: vi.fn() }
    }
    expect(engine.query({ type: 'hit-test', point })).toEqual({
      type: 'hit',
      target: object,
      point
    })
    boundary.rootTarget = null
    expect(engine.query({ type: 'hit-test', point })).toEqual({
      type: 'hit',
      target: object,
      point
    })
    expect(boundary.hitTest).toHaveBeenCalledTimes(3)
    expect(app.render).not.toHaveBeenCalled()
    engine.destroy()
  })

  it('maps object, draw, viewport, query, resize, frame, and flush commands', async () => {
    const appendChild = vi.fn()
    const engine = new PixiRenderEngine()
    const initialized = await engine.initialize({
      host: { appendChild },
      width: 320,
      height: 240,
      backgroundColor: 0x112233,
      resolution: 2
    })
    const app = getLastApplication()

    expect(appendChild).toHaveBeenCalledWith(app.canvas)
    expect(initialized.surface).toBe(app.canvas)

    const container = await engine.execute({
      type: 'create-object',
      requestId: 'container',
      objectType: 'container',
      properties: { label: 'container', x: 3, y: 4 }
    })
    const graphics = await engine.execute({
      type: 'create-object',
      requestId: 'graphics',
      objectType: 'graphics'
    })
    const resource = await engine.execute({
      type: 'create-resource',
      requestId: 'paint',
      descriptor: { kind: 'paint', data: { color: 0xff0000 } }
    })
    const containerHandle = container.object
    const graphicsHandle = graphics.object

    if (!containerHandle || !graphicsHandle) {
      throw new Error('Expected Pixi object handles')
    }

    await engine.execute({
      type: 'append-child',
      parent: initialized.root,
      child: containerHandle
    })
    await engine.execute({
      type: 'append-child',
      parent: containerHandle,
      child: graphicsHandle
    })
    await engine.execute({
      type: 'draw',
      object: graphicsHandle,
      operations: [
        { type: 'clear' },
        { type: 'rect', x: 1, y: 2, width: 20, height: 10 },
        {
          type: 'poly',
          points: [
            { x: 1, y: 2 },
            { x: 3, y: 4 }
          ],
          close: true
        },
        { type: 'move-to', x: 1, y: 2 },
        { type: 'line-to', x: 3, y: 4 },
        {
          type: 'bezier-curve-to',
          controlPoint1: { x: 1, y: 2 },
          controlPoint2: { x: 3, y: 4 },
          destination: { x: 5, y: 6 }
        },
        { type: 'close-path' },
        { type: 'fill', paint: { resource: resource.resource } },
        { type: 'stroke', paint: { color: '#000000' }, width: 2 }
      ]
    })
    await engine.execute({
      type: 'update-object',
      object: graphicsHandle,
      properties: {
        x: 12,
        y: 24,
        visible: false,
        scaleX: 2,
        scaleY: 3,
        skewX: 0.2,
        skewY: 0.1
      }
    })
    await engine.execute({
      type: 'set-viewport',
      position: { x: 30, y: 40 },
      scale: { x: 1.5, y: 1.5 }
    })
    await engine.execute({ type: 'resize', width: 640, height: 480 })
    await engine.execute({ type: 'flush' })

    const graphic = pixiState.graphics[0]

    expect(graphic.drawOperations.map((item) => item.type)).toEqual([
      'clear',
      'rect',
      'poly',
      'move-to',
      'line-to',
      'bezier-curve-to',
      'close-path',
      'fill',
      'stroke'
    ])
    expect(graphic).toMatchObject({ x: 12, y: 24, visible: false })
    expect(graphic.scale.set).toHaveBeenCalledWith(2, 3)
    expect(graphic.skew.set).toHaveBeenCalledWith(0.2, 0.1)
    expect(app.stage.position.set).toHaveBeenCalledWith(30, 40)
    expect(app.renderer.resize).toHaveBeenCalledWith(640, 480)
    expect(app.render).toHaveBeenCalledOnce()
    app.render.mockClear()

    const local = await engine.query({
      type: 'to-local',
      object: graphicsHandle,
      point: { x: 20, y: 30 }
    })

    expect(local).toEqual({ type: 'point', point: { x: 8, y: 6 } })

    const frame = vi.fn()

    engine.requestFrame(frame)
    expect(frameCallbacks).toHaveLength(1)
    expect(app.ticker.add).not.toHaveBeenCalled()
    expect(app.ticker.start).not.toHaveBeenCalled()
    frameCallbacks[0](123)
    expect(frame).toHaveBeenCalledExactlyOnceWith(123)
    frameCallbacks[0](124)
    expect(frame).toHaveBeenCalledOnce()
    expect(app.render).not.toHaveBeenCalled()

    engine.execute({ type: 'flush' })
    expect(app.render).toHaveBeenCalledOnce()
    engine.requestFrame(frame)
    engine.cancelFrame()
    expect(cancelAnimationFrame).toHaveBeenCalledWith(2)
    frameCallbacks[1](456)
    expect(frame).toHaveBeenCalledOnce()

    engine.requestFrame(frame)
    engine.destroy()
    expect(cancelAnimationFrame).toHaveBeenCalledWith(3)
    frameCallbacks[2](789)
    expect(frame).toHaveBeenCalledOnce()
    expect(app.ticker.remove).not.toHaveBeenCalled()
    expect(app.ticker.stop).not.toHaveBeenCalled()
  })

  it('omits undefined optional paint fields while preserving explicit alpha', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })
    const graphics = await engine.execute({
      type: 'create-object',
      requestId: 'paint-graphics',
      objectType: 'graphics'
    })

    if (!graphics.object) {
      throw new Error('Expected Pixi graphics handle')
    }

    await engine.execute({
      type: 'draw',
      object: graphics.object,
      operations: [
        { type: 'rect', x: 0, y: 0, width: 10, height: 10 },
        { type: 'fill', paint: { color: '#cccccc' } },
        {
          type: 'stroke',
          paint: { color: '#000000', alpha: 0.5 },
          width: 2
        }
      ]
    })

    const operations = pixiState.graphics[0].drawOperations

    expect(operations[1].args[0]).toStrictEqual({ color: '#cccccc' })
    expect(operations[2].args[0]).toStrictEqual({
      color: '#000000',
      alpha: 0.5,
      width: 2
    })
  })

  it.each(['round', 'bevel', 'miter'] as const)(
    'preserves the engine-neutral %s stroke join at the Pixi boundary',
    async (join) => {
      const engine = new PixiRenderEngine()

      await engine.initialize({ host: {}, width: 10, height: 10 })
      const graphics = engine.execute({
        type: 'create-object',
        requestId: 'joined-stroke',
        objectType: 'graphics'
      })

      if (!graphics.object) {
        throw new Error('Expected Pixi graphics handle')
      }

      engine.execute({
        type: 'draw',
        object: graphics.object,
        operations: [
          { type: 'stroke', paint: { color: '#334155' }, width: 2, join }
        ]
      })
      expect(pixiState.graphics[0].drawOperations[0].args[0]).toStrictEqual({
        color: '#334155',
        width: 2,
        join
      })
    }
  )

  it('admits immutable handle order once while checking every new coordinate', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })
    const handle = engine.execute({
      type: 'create-object',
      requestId: 'shape',
      objectType: 'graphics'
    }).object

    if (!handle) {
      throw new Error('Missing handle')
    }

    let reads = 0
    const handles = new Proxy(Object.freeze([handle]), {
      get(target, key) {
        if (key === '0') {
          reads++
        }

        return Reflect.get(target, key)
      }
    })
    const rows = [
      {
        changes: [
          { key: 'x', after: 1 },
          { key: 'y', after: 2 }
        ]
      }
    ]

    expect(engine.updateObjectPositions(handles, rows)).toBe(true)
    expect(reads).toBeGreaterThan(0)
    reads = 0
    rows[0].changes[0].after = 4
    expect(engine.updateObjectPositions(handles, rows)).toBe(true)
    expect(reads).toBe(0)
    rows[0].changes[0].after = NaN
    expect(engine.updateObjectPositions(handles, rows)).toBe(false)
    expect(pixiState.graphics[0].position.set.mock.calls).toEqual([
      [1, 2],
      [4, 2]
    ])
    engine.destroy()
  })

  it('applies ordered XY rows through Pixi only after admitting the complete batch', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })
    const handles = ['a', 'b'].map((requestId) => {
      const { object } = engine.execute({
        type: 'create-object',
        requestId,
        objectType: 'graphics'
      })

      if (!object) {
        throw new Error('Missing graphics handle')
      }

      return object
    })
    const [a, b] = pixiState.graphics
    const x = { key: 'x', after: 27 }
    const y = { key: 'y', after: -4 }
    const first = { changes: [y, x] }

    a.position.set.mockClear()
    b.position.set.mockClear()
    for (const changes of [
      [x],
      [x, x],
      [x, { key: 'width', after: 4 }],
      [x, { ...y, after: NaN }],
      [x, y, y]
    ]) {
      expect(engine.updateObjectPositions(handles, [first, { changes }])).toBe(
        false
      )
    }

    expect(engine.updateObjectPositions(handles, [first])).toBe(false)
    expect(a.position.set).not.toHaveBeenCalled()
    expect(b.position.set).not.toHaveBeenCalled()
    expect(
      engine.updateObjectPositions(handles, [
        first,
        { changes: [{ ...x, after: 0 }, y] }
      ])
    ).toBe(true)
    expect(a.position.set.mock.calls).toEqual([[27, -4]])
    expect(b.position.set.mock.calls).toEqual([[0, -4]])
    const missing = handles.slice(0, 1)

    missing.length = 2
    a.position.set.mockClear()
    expect(() => engine.updateObjectPositions(missing, [first, first])).toThrow(
      /does not own/
    )
    expect(a.position.set).not.toHaveBeenCalled()
    const lookup = vi.spyOn(Map.prototype, 'get')

    try {
      engine.updateObjectPositions([...handles], [first, first])
      const calls = lookup.mock.calls.filter(
        ([key]) => key === handles[0] || key === handles[1]
      )

      expect(calls).toHaveLength(0)
    } finally {
      lookup.mockRestore()
    }

    expect(b.position.set).toHaveBeenLastCalledWith(27, -4)
    expect(
      engine.updateObjectPositions(handles, [first, { changes: [x, x] }])
    ).toBe(false)
    expect(a.position.set).toHaveBeenCalledTimes(1)
    handles.reverse()
    engine.updateObjectPositions(handles, [
      first,
      { changes: [{ ...x, after: 5 }, y] }
    ])
    expect(a.position.set).toHaveBeenLastCalledWith(5, -4)
    handles.reverse()
    engine.updateObjectPositions(handles, [first, first])
    a.position.set.mockClear()
    engine.execute({ type: 'destroy-object', object: handles[1] })
    expect(() => engine.updateObjectPositions(handles, [first, first])).toThrow(
      /does not own/
    )
    expect(a.position.set).not.toHaveBeenCalled()
    engine.destroy()
  })

  it('sends pure translations through the native position API and preserves mixed commands', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'xy',
      objectType: 'graphics'
    })

    if (!object) {
      throw new Error('Expected Pixi graphics handle')
    }

    const graphic = pixiState.graphics[0]

    graphic.position.set.mockClear()
    engine.execute({
      type: 'update-object',
      object,
      properties: { y: 4, x: -19 }
    })
    expect(graphic.position.set.mock.calls).toEqual([[-19, 4]])
    engine.execute({
      type: 'update-object',
      object,
      properties: { x: 20, y: 6, visible: false }
    })
    expect(graphic).toMatchObject({ x: 20, y: 6, visible: false })
    engine.execute({
      type: 'update-object',
      object,
      properties: { x: NaN, y: -2 }
    })
    expect(graphic).toMatchObject({ x: 20, y: -2 })
    const mixed = Object.assign(Object.create({ x: 50, y: 3 }), {
      visible: true,
      rotation: 0.5
    })

    engine.execute({ type: 'update-object', object, properties: mixed })
    expect(graphic).toMatchObject({ x: 50, y: 3, visible: true, rotation: 0.5 })
    engine.destroy()
  })

  it('maps the engine-neutral Graphics batching property to Pixi batch mode', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })
    const graphics = await engine.execute({
      type: 'create-object',
      requestId: 'non-batched-graphics',
      objectType: 'graphics',
      properties: { batched: false }
    })

    if (!graphics.object) {
      throw new Error('Expected Pixi graphics handle')
    }

    expect(pixiState.graphics[0].context.batchMode).toBe('no-batch')

    await engine.execute({
      type: 'update-object',
      object: graphics.object,
      properties: { batched: true }
    })

    expect(pixiState.graphics[0].context.batchMode).toBe('auto')
  })

  it('normalizes Pixi pointer events to opaque handles', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })
    const graphics = await engine.execute({
      type: 'create-object',
      requestId: 'event-target',
      objectType: 'graphics'
    })
    const events: RenderEngineInteractionEvent[] = []

    engine.subscribeToInteraction((event) => events.push(event))
    const graphicsHandle = graphics.object

    if (!graphicsHandle) {
      throw new Error('Expected a Pixi interaction object handle')
    }

    getLastApplication().stage.emit('pointerdown', {
      type: 'pointerdown',
      pointerId: 9,
      button: 1,
      buttons: 2,
      global: { x: 14, y: 28 },
      altKey: true,
      ctrlKey: false,
      metaKey: false,
      shiftKey: true,
      target: pixiState.graphics[0],
      timeStamp: 99
    })

    expect(events).toEqual([
      {
        type: 'pointerdown',
        pointerId: 9,
        button: 1,
        buttons: 2,
        position: { x: 14, y: 28 },
        modifiers: {
          altKey: true,
          ctrlKey: false,
          metaKey: false,
          shiftKey: true
        },
        target: graphicsHandle,
        timestamp: 99
      }
    ])
  })

  it('translates abstract gradient and raster descriptors into Pixi fill resources', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })
    const graphics = await engine.execute({
      type: 'create-object',
      requestId: 'resource-graphics',
      objectType: 'graphics'
    })
    const gradient = await engine.execute({
      type: 'create-resource',
      requestId: 'gradient',
      descriptor: {
        kind: 'gradient',
        data: {
          type: 'linear',
          start: { x: 0.2, y: 0.3 },
          end: { x: 0.8, y: 0.9 },
          colorStops: [
            { offset: 0, color: '#ffffff' },
            { offset: 1, color: '#000000' }
          ],
          textureSpace: 'local'
        }
      }
    })
    const rasterSource = { kind: 'offscreen-canvas' }
    const raster = await engine.execute({
      type: 'create-resource',
      requestId: 'raster-pattern',
      descriptor: {
        kind: 'raster-pattern',
        data: {
          source: rasterSource,
          width: 4,
          height: 8,
          repeat: 'no-repeat',
          scale: { x: 0.25, y: 0.125 }
        }
      }
    })

    if (!graphics.object || !gradient.resource || !raster.resource) {
      throw new Error('Expected Pixi resource handles')
    }

    await engine.execute({
      type: 'draw',
      object: graphics.object,
      operations: [
        { type: 'rect', x: 0, y: 0, width: 10, height: 10 },
        { type: 'fill', paint: { resource: gradient.resource } },
        { type: 'fill', paint: { resource: raster.resource } }
      ]
    })

    expect(pixiState.gradients).toHaveLength(1)
    expect(pixiState.gradients[0].options).toMatchObject({
      type: 'linear',
      colorStops: [
        { offset: 0, color: '#ffffff' },
        { offset: 1, color: '#000000' }
      ],
      textureSpace: 'local'
    })
    expect(pixiState.gradients[0].transform).toBeDefined()
    expect(pixiState.patterns).toHaveLength(1)
    expect(pixiState.patterns[0].repeat).toBe('no-repeat')
    expect(pixiState.patterns[0].textureSpace).toBe('local')
    expect(pixiState.patterns[0].transform?.operations).toContainEqual({
      type: 'scale',
      args: [1, 1]
    })
    expect(pixiState.graphics[0].drawOperations.slice(-2)[0]?.args[0]).toBe(
      pixiState.gradients[0]
    )
    expect(pixiState.graphics[0].drawOperations.slice(-1)[0]?.args[0]).toBe(
      pixiState.patterns[0]
    )

    await engine.execute({
      type: 'destroy-resource',
      resource: raster.resource
    })
    const rasterTexture = pixiState.patterns[0].texture
    const target = graphics.object

    expect(rasterTexture.destroy).not.toHaveBeenCalled()
    await engine.execute({
      type: 'destroy-resource',
      resource: gradient.resource
    })
    expect(pixiState.gradients[0].destroy).not.toHaveBeenCalled()
    expect(() =>
      engine.execute({
        type: 'draw',
        object: target,
        operations: [{ type: 'fill', paint: { resource: gradient.resource } }]
      })
    ).toThrow('does not own resource')
    engine.execute({
      type: 'draw',
      object: graphics.object,
      operations: [{ type: 'clear' }]
    })
    expect(rasterTexture.destroy).toHaveBeenCalledOnce()
    expect(pixiState.gradients[0].destroy).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('updates Pixi mesh geometry and engine-facing object properties', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })
    const mesh = await engine.execute({
      type: 'create-object',
      requestId: 'mesh',
      objectType: 'mesh',
      properties: {
        geometry: {
          positions: new Float32Array([0, 0, 1, 0, 1, 1]),
          indices: new Uint32Array([0, 1, 2]),
          uvs: new Float32Array([0, 0, 1, 0, 1, 1])
        }
      }
    })

    if (!mesh.object) {
      throw new Error('Expected Pixi mesh handle')
    }

    const positions = new Float32Array([0, 0, 2, 0, 2, 2, 0, 2])
    const indices = new Uint32Array([0, 1, 2, 0, 2, 3])
    const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1])

    await engine.execute({
      type: 'update-object',
      object: mesh.object,
      properties: {
        geometry: { positions, indices, uvs },
        cursor: 'pointer',
        width: 20,
        height: 30,
        batched: false
      }
    })

    const pixiMesh = pixiState.meshes[0]

    expect(pixiMesh.geometry.positions).toEqual(positions)
    expect(pixiMesh.geometry.indices).toEqual(indices)
    expect(pixiMesh.geometry.uvs).toEqual(uvs)
    expect(pixiMesh.geometry.positionUpdate).toHaveBeenCalledOnce()
    expect(pixiMesh.geometry.uvUpdate).toHaveBeenCalledOnce()
    expect(pixiMesh.geometry.indexUpdate).toHaveBeenCalledOnce()
    expect(pixiMesh).toMatchObject({
      cursor: 'pointer',
      width: 20,
      height: 30,
      geometry: expect.objectContaining({ batchMode: 'no-batch' })
    })
  })

  it('destroys engine-owned mesh geometry without destroying the shared texture', async () => {
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })

    const createMesh = (requestId: string) =>
      engine.execute({
        type: 'create-object',
        requestId,
        objectType: 'mesh',
        properties: {
          geometry: {
            positions: new Float32Array([0, 0, 1, 0, 1, 1]),
            indices: new Uint32Array([0, 1, 2]),
            uvs: new Float32Array([0, 0, 1, 0, 1, 1])
          }
        }
      })

    const removed = await createMesh('removed-mesh')
    const retained = await createMesh('retained-mesh')

    if (!removed.object || !retained.object) {
      throw new Error('Expected Pixi mesh handles')
    }

    await engine.execute({ type: 'destroy-object', object: removed.object })
    expect(pixiState.meshes[0].geometry.destroy).toHaveBeenCalledOnce()
    expect(pixiState.meshes[1].geometry.destroy).not.toHaveBeenCalled()

    await engine.destroy()
    expect(pixiState.meshes[1].geometry.destroy).toHaveBeenCalledOnce()
    expect(Texture.WHITE.destroy).not.toHaveBeenCalled()
  })

  it('creates procedural Pixi resources for radial, angular, and diamond gradients', async () => {
    class TestOffscreenCanvas {
      readonly context = {
        clearRect: () => undefined,

        fillRect: () => undefined,

        fillStyle: '',

        getImageData: () => ({ data: new Uint8ClampedArray([255, 0, 0, 255]) }),

        createImageData: (width: number, height: number) => ({
          data: new Uint8ClampedArray(width * height * 4)
        }),

        putImageData: () => undefined
      }

      constructor(
        readonly width: number,
        readonly height: number
      ) {}

      getContext(): typeof this.context {
        return this.context
      }
    }
    vi.stubGlobal('OffscreenCanvas', TestOffscreenCanvas)
    const engine = new PixiRenderEngine()

    await engine.initialize({ host: {}, width: 10, height: 10 })
    const resources = []

    for (const type of ['radial', 'angular', 'diamond'] as const) {
      const resource = await engine.execute({
        type: 'create-resource',
        requestId: type,
        descriptor: {
          kind: 'gradient',
          data: {
            type,
            start: { x: 0.5, y: 0.5 },
            end: { x: 1, y: 0.5 },
            colorStops: [
              { offset: 0, color: '#ff0000' },
              { offset: 1, color: '#0000ff' }
            ]
          }
        }
      })

      if (!resource.resource) {
        throw new Error(`Expected ${type} Pixi resource handle`)
      }

      resources.push(resource.resource)
    }

    expect(pixiState.patterns).toHaveLength(3)
    resources.forEach((resource) => {
      engine.execute({ type: 'destroy-resource', resource })
    })
    expect(
      pixiState.textures
        .slice(-3)
        .every((texture) =>
          vi.mocked(texture.destroy).mock.calls.some((call) => call[0] === true)
        )
    ).toBe(true)
  })

  it('isolates instances and cleans partial initialization deterministically', async () => {
    const first = new PixiRenderEngine()
    const second = new PixiRenderEngine()

    await first.initialize({ host: {}, width: 10, height: 10 })
    await second.initialize({ host: {}, width: 20, height: 20 })
    await first.execute({
      type: 'create-object',
      requestId: 'first',
      objectType: 'container'
    })
    await second.execute({
      type: 'create-object',
      requestId: 'second',
      objectType: 'container'
    })
    await second.execute({
      type: 'create-resource',
      requestId: 'second-texture',
      descriptor: { kind: 'texture', data: { source: 'texture-source' } }
    })

    expect(await first.destroy()).toEqual({
      destroyedObjects: 1,
      destroyedResources: 0,
      alreadyDestroyed: false
    })
    expect(pixiState.applications[0].destroy).toHaveBeenCalledOnce()
    expect(pixiState.applications[1].destroy).not.toHaveBeenCalled()
    expect(await second.destroy()).toEqual({
      destroyedObjects: 1,
      destroyedResources: 1,
      alreadyDestroyed: false
    })
    expect(pixiState.textures[0].destroy).toHaveBeenCalledOnce()

    pixiState.nextInitError = new Error('pixi init failed')
    pixiState.nextDestroyError = new Error('partial Pixi cleanup failed')
    const partial = new PixiRenderEngine()

    await expect(
      partial.initialize({ host: {}, width: 30, height: 30 })
    ).rejects.toThrow('pixi init failed')
    const partialApp = getLastApplication()

    expect(partialApp.destroy).toHaveBeenCalledOnce()
    expect(await partial.destroy()).toEqual({
      destroyedObjects: 0,
      destroyedResources: 0,
      alreadyDestroyed: false
    })
    expect(await partial.destroy()).toEqual({
      destroyedObjects: 0,
      destroyedResources: 0,
      alreadyDestroyed: true
    })
  })
})
