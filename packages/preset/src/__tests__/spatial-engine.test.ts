// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { runRenderEngineContract } from '@asyra/render-engine/testing'
import type {
  RenderEngineCommand,
  RenderEngineObjectHandle
} from '@asyra/render-engine'
import {
  ThreeEngine,
  createSpatialRenderEngine,
  type GraphicsDriver,
  type EnginePlatform
} from '../spatial-engine.js'
import {
  SPATIAL_PROPERTY,
  type SpatialDescriptor
} from '../spatial-contract.js'

const camera: SpatialDescriptor = {
  kind: 'camera',
  position: [0, 0, 5],
  target: [0, 0, 0],
  fov: 60,
  near: 0.01,
  far: 100
}
const box: SpatialDescriptor = {
  kind: 'mesh',
  position: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  shape: { kind: 'box', size: [1, 1, 1] },
  color: 0x00aaff,
  opacity: 1,
  wireframe: false,
  selectable: true
}

const hit = (engine: ThreeEngine, x = 320, y = 240) => {
  const result = engine.query({ type: 'hit-test', point: { x, y } })

  if (result.type !== 'hit') {
    throw new Error('Expected a hit-query result')
  }

  return result.target
}

const setup = (
  configureDriver?: (driver: GraphicsDriver) => void,
  resolution = 1,
  batchMeshes = false,
  createEnvironment?: EnginePlatform['createEnvironment'],
  createBatchHost?: EnginePlatform['createBatchHost']
) => {
  const canvas = document.createElement('canvas')

  canvas.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 640,
    bottom: 480,
    width: 640,
    height: 480,

    toJSON: () => ({})
  })
  const driver: GraphicsDriver = {
    domElement: canvas,
    autoClear: true,
    shadowMap: { enabled: true, type: THREE.PCFSoftShadowMap },
    setSize: vi.fn(),
    setPixelRatio: vi.fn(),
    setClearColor: vi.fn(),
    clear: vi.fn(),
    clearDepth: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn()
  }
  let renderTarget: THREE.WebGLRenderTarget | null = null

  Object.assign(driver, {
    getRenderTarget: () => renderTarget,

    getActiveCubeFace: () => 0,

    getActiveMipmapLevel: () => 0,

    setRenderTarget: (value: THREE.WebGLRenderTarget | null) => {
      renderTarget = value
    }
  })
  configureDriver?.(driver)
  let pending: FrameRequestCallback | undefined
  const engine = new ThreeEngine(
    {
      createDriver: () => driver,

      createEnvironment,
      createBatchHost,

      requestFrame: (cb) => {
        pending = cb

        return 1
      },

      cancelFrame: () => {
        pending = undefined
      }
    },
    { batchMeshes }
  )
  const root = engine.initialize({
    host: document.createElement('div'),
    width: 640,
    height: 480,
    resolution
  }).root

  const add = (spatial: SpatialDescriptor) => {
    const handle = engine.execute({
      type: 'create-object',
      requestId: 'test',
      objectType: spatial.kind === 'camera' ? 'container' : 'mesh',
      properties: { [SPATIAL_PROPERTY]: spatial }
    }).object

    if (!handle) {
      throw new Error('Expected an object handle')
    }

    engine.execute({ type: 'append-child', parent: root, child: handle })

    return handle
  }

  return {
    engine,
    driver,
    canvas,
    root,
    add,

    frame: () => {
      const cb = pending

      pending = undefined
      cb?.(1)
    }
  }
}

describe('CUSTOM Three engine', () => {
  it('disables shadow mapping for a detected software WebGL renderer', () => {
    const extension = { UNMASKED_RENDERER_WEBGL: 0x9246 }
    const getExtension = vi.fn((name: string) =>
      name === 'WEBGL_debug_renderer_info' ? extension : null
    )
    const getParameter = vi.fn(() => 'Google SwiftShader')
    let driver!: GraphicsDriver & {
      getContext: () => WebGLRenderingContext
    }
    const fixture = setup((value) => {
      driver = value as typeof driver
      driver.getContext = () =>
        ({ getExtension, getParameter }) as unknown as WebGLRenderingContext
    })

    fixture.engine.execute({ type: 'flush' })

    expect(getExtension).toHaveBeenCalledWith('WEBGL_debug_renderer_info')
    expect(getParameter).toHaveBeenCalledWith(extension.UNMASKED_RENDERER_WEBGL)
    expect(driver.shadowMap?.enabled).toBe(false)
    fixture.engine.destroy()
  })

  it('does not advertise or simulate unsupported subtree snapshots', () => {
    const { engine, driver, root } = setup()

    expect(engine.capabilities.has('snapshot')).toBe(false)
    expect(engine.capabilities.has('local-content-bounds')).toBe(false)
    expect(() =>
      engine.query({ type: 'get-local-content-bounds', object: root })
    ).toThrow(/does not support required capabilities: local-content-bounds/)
    expect(() =>
      engine.query({ type: 'snapshot', object: root, maxDimension: 1024 })
    ).toThrow(/does not support required capabilities: snapshot/)
    expect(driver.render).not.toHaveBeenCalled()
    engine.destroy()
  })

  it('uses explicit shadow flags independently of selection and releases the light', () => {
    const { engine, driver, add } = setup()

    add(camera)
    add({ ...box, selectable: false, castShadow: true, receiveShadow: true })
    engine.execute({ type: 'flush' })
    const scene = vi.mocked(driver.render).mock.calls[0][0]
    const key = scene.children.find(
      (value) => value instanceof THREE.DirectionalLight
    )

    if (!(key instanceof THREE.DirectionalLight)) {
      throw new Error('Missing key light')
    }

    const ambient = scene.children.find(
      (value) => value instanceof THREE.HemisphereLight
    )

    if (!(ambient instanceof THREE.HemisphereLight)) {
      throw new Error('Missing ambient light')
    }

    // Generic lighting has no App-specific daylight policy.
    expect(ambient.intensity).toBe(1)
    expect(key.castShadow).toBe(true)
    expect(key.shadow.mapSize.toArray()).toEqual([1024, 1024])
    const mesh = scene.getObjectsByProperty('isMesh', true)[0]

    expect(mesh.castShadow).toBe(true)
    expect(mesh.receiveShadow).toBe(true)
    const dispose = vi.spyOn(key, 'dispose')

    engine.destroy()
    engine.destroy()
    expect(dispose).toHaveBeenCalledOnce()
  })
  it('retains live GPU resources for pose and appearance updates and replaces changed geometry', () => {
    const { engine, driver, add } = setup()

    add(camera)
    const handle = add(box)

    const renderedMesh = () => {
      engine.execute({ type: 'flush' })
      const scene = vi
        .mocked(driver.render)
        .mock.calls.find(([value]) =>
          value.children.some(
            (child) => child.getObjectsByProperty('isMesh', true).length
          )
        )?.[0]
      const mesh = scene?.getObjectsByProperty('isMesh', true)[0]

      if (!(mesh instanceof THREE.Mesh)) {
        throw new Error('Missing rendered mesh')
      }

      return mesh as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.MeshStandardMaterial
      >
    }

    const original = renderedMesh()
    const disposeGeometry = vi.spyOn(original.geometry, 'dispose')
    const disposeMaterial = vi.spyOn(original.material, 'dispose')

    for (let frame = 1; frame <= 120; frame++) {
      engine.execute({
        type: 'update-object',
        object: handle,
        properties: {
          [SPATIAL_PROPERTY]: {
            ...box,
            position: [frame / 120, 0, 0],
            color: 0xffffff,
            opacity: 0.5,
            wireframe: true
          }
        }
      })
      const mesh = renderedMesh()

      expect(mesh.geometry).toBe(original.geometry)
      expect(mesh.material).toBe(original.material)
      expect(mesh.material.opacity).toBe(0.5)
      expect(mesh.material.depthWrite).toBe(false)
      expect(mesh.material.color.getHex()).toBe(0xffffff)
    }

    expect(disposeGeometry).not.toHaveBeenCalled()
    expect(disposeMaterial).not.toHaveBeenCalled()
    engine.execute({
      type: 'update-object',
      object: handle,
      properties: {
        [SPATIAL_PROPERTY]: { ...box, shape: { kind: 'box', size: [2, 1, 1] } }
      }
    })
    expect(renderedMesh().geometry).not.toBe(original.geometry)
    expect(disposeGeometry).toHaveBeenCalledTimes(1)
    expect(disposeMaterial).toHaveBeenCalledTimes(1)
    engine.destroy()
  })
  it('rejects unsupported screen bridge properties and thick strokes instead of ignoring them', () => {
    const { engine, root } = setup()

    const create = (properties: Record<string, unknown> = {}) =>
      engine.execute({
        type: 'create-object',
        objectType: 'graphics',
        requestId: 'bridge',
        properties
      }).object

    for (const properties of [
      { skewX: 0.1 },
      { skewY: 0.1 },
      { alpha: 0.5 },
      { filters: [] }
    ]) {
      expect(() => create(properties)).toThrow('Unsupported screen')
    }

    expect(() =>
      engine.execute({
        type: 'create-object',
        objectType: 'mesh',
        requestId: 'unimplemented-mesh',
        properties: {}
      })
    ).toThrow('spatial descriptor')
    const object = create()

    if (!object) {
      throw new Error('Missing graphic')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })
    engine.execute({
      type: 'draw',
      object,
      operations: [
        { type: 'rect', x: 100, y: 100, width: 20, height: 20 },
        { type: 'fill', paint: { color: 0xffffff } }
      ]
    })
    expect(hit(engine, 110, 110)).toBe(object)
    expect(() =>
      engine.execute({
        type: 'draw',
        object,
        operations: [
          { type: 'move-to', x: 0, y: 0 },
          { type: 'line-to', x: 50, y: 50 },
          { type: 'stroke', width: 5, paint: { color: 0xffffff } }
        ]
      })
    ).toThrow('one device pixel')
    expect(hit(engine, 110, 110)).toBe(object)
    engine.destroy()
  })
  it('passes the shared engine lifecycle and opaque-handle contract', async () => {
    const fixture = setup()

    fixture.engine.destroy()
    const operations: string[] = []
    const report = await runRenderEngineContract({
      createEngine: () => {
        const engine = new ThreeEngine({ createDriver: () => fixture.driver })
        const execute = engine.execute.bind(engine)

        engine.execute = (command) => {
          operations.push(command.type)

          return execute(command)
        }

        return engine
      },

      emitInteraction: (engine, event) => engine.dispatchInteraction(event),

      getOperationTypes: () => operations
    })

    expect(report.interactions).toHaveLength(1)
    expect(report.operationTypes).toEqual([
      'create-resource',
      'create-object',
      'create-object',
      'append-child',
      'append-child',
      'draw',
      'update-object',
      'resize',
      'flush',
      'destroy-resource'
    ])
    expect(report.destroyResult.alreadyDestroyed).toBe(false)
    expect(report.engine.destroy().alreadyDestroyed).toBe(true)
  })

  it('uses perspective depth for selection and reflects complete pose updates', () => {
    const { engine, add } = setup()

    add(camera)
    const far = add({ ...box, position: [0, 0, -2] })
    const near = add(box)

    expect(hit(engine)).toBe(near)
    engine.execute({
      type: 'update-object',
      object: near,
      properties: { [SPATIAL_PROPERTY]: { ...box, position: [3, 0, 0] } }
    })
    expect(hit(engine)).toBe(far)
    engine.destroy()
  })

  it('projects camera changes and resize without changing geometry', () => {
    const { engine, add } = setup()
    const view = add(camera)
    const object = add(box)
    const first = engine.query({ type: 'get-bounds', object })

    expect(first.type).toBe('bounds')
    if (first.type !== 'bounds') {
      throw new Error('Expected bounds')
    }

    expect(first.bounds.x).toBeLessThan(320)
    expect(first.bounds.x + first.bounds.width).toBeGreaterThan(320)
    engine.execute({ type: 'resize', width: 1280, height: 960 })
    const resized = engine.query({ type: 'get-bounds', object })

    if (resized.type !== 'bounds') {
      throw new Error('Expected bounds')
    }

    expect(resized.bounds.width).toBeCloseTo(first.bounds.width * 2, 8)
    engine.execute({
      type: 'update-object',
      object: view,
      properties: { [SPATIAL_PROPERTY]: { ...camera, position: [0, 0, 10] } }
    })
    const distant = engine.query({ type: 'get-bounds', object })

    if (distant.type !== 'bounds') {
      throw new Error('Expected bounds')
    }

    expect(distant.bounds.width).toBeLessThan(resized.bounds.width)
    engine.destroy()
  })

  it('rejects invalid updates atomically and never accepts foreign handles', () => {
    const { engine, add } = setup()

    add(camera)
    const object = add(box)

    expect(() =>
      engine.execute({
        type: 'update-object',
        object,
        properties: { [SPATIAL_PROPERTY]: { ...box, rotation: [0, 0, 0, 0] } }
      })
    ).toThrow('Invalid spatial mesh')
    expect(hit(engine)).toBe(object)
    expect(() =>
      engine.query({
        type: 'get-bounds',
        object: {} as RenderEngineObjectHandle
      })
    ).toThrow('Foreign or destroyed')
    engine.destroy()
  })

  it('has one-shot scheduling and renders only on explicit flush', () => {
    const { engine, driver, frame } = setup()
    const callback = vi.fn()

    engine.requestFrame(callback)
    frame()
    frame()
    expect(callback).toHaveBeenCalledTimes(1)
    expect(driver.render).not.toHaveBeenCalled()
    engine.execute({ type: 'flush' })
    expect(driver.render).toHaveBeenCalledTimes(2)
    engine.requestFrame(callback)
    engine.cancelFrame()
    frame()
    expect(callback).toHaveBeenCalledTimes(1)
    engine.destroy()
    expect(driver.dispose).toHaveBeenCalledOnce()
    expect(() => engine.execute({ type: 'flush' })).toThrow('not active')
  })

  it('preserves hierarchy on cycle errors and releases detached objects', () => {
    const { engine, root } = setup()

    const create = () => {
      const handle = engine.execute({
        type: 'create-object',
        objectType: 'container',
        requestId: 'group'
      }).object

      if (!handle) {
        throw new Error('Expected an object handle')
      }

      return handle
    }

    const parent = create(),
      child = create()

    engine.execute({ type: 'append-child', parent: root, child: parent })
    engine.execute({ type: 'append-child', parent, child })
    expect(() =>
      engine.execute({ type: 'append-child', parent: child, child: parent })
    ).toThrow('cycle')
    engine.execute({ type: 'remove-child', parent, child })
    engine.execute({ type: 'destroy-object', object: child })
    expect(engine.destroy().destroyedObjects).toBe(2)
  })

  it('keeps ordinary screen graphics selectable independently of spatial picking', () => {
    const { engine, root } = setup()
    const object = engine.execute({
      type: 'create-object',
      objectType: 'graphics',
      requestId: 'screen'
    }).object

    if (!object) {
      throw new Error('Expected an object handle')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })
    engine.execute({
      type: 'draw',
      object,
      operations: [
        { type: 'rect', x: 0, y: 0, width: 20, height: 10 },
        { type: 'fill', paint: { color: 0xff0000 } }
      ]
    })
    engine.execute({
      type: 'update-object',
      object,
      properties: { x: 12, y: 24 }
    })
    expect(hit(engine, 20, 28)).toBe(object)
    expect(hit(engine, 40, 40)).toBeNull()
    engine.destroy()
  })

  it('suppresses stale callbacks even when a platform callback survives cancellation', () => {
    const fixture = setup()

    fixture.engine.destroy()
    const callbacks: FrameRequestCallback[] = []
    const engine = new ThreeEngine({
      createDriver: () => fixture.driver,

      requestFrame: (cb) => callbacks.push(cb),

      cancelFrame: () => undefined
    })

    engine.initialize({ host: {}, width: 10, height: 10 })
    const first = vi.fn(),
      second = vi.fn()

    engine.requestFrame(first)
    engine.requestFrame(second)
    callbacks[0](1)
    callbacks[1](2)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('normalizes pointer coordinates and removes listeners on teardown', () => {
    const { engine, canvas, add } = setup()

    add(camera)
    const target = add(box)
    const listener = vi.fn()

    engine.subscribeToInteraction(listener)
    const event = new MouseEvent('pointerdown', {
      clientX: 320,
      clientY: 240,
      button: 0
    })

    canvas.dispatchEvent(event)
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'pointerdown',
        target,
        position: { x: 320, y: 240 }
      })
    )
    expect(listener.mock.calls[0][0].target).toBe(target)
    engine.destroy()
    canvas.dispatchEvent(event)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it.each([
    {
      type: 'create-resource',
      requestId: 'bad',
      descriptor: { kind: 'remote-url', data: 'https://invalid.example' }
    },
    { type: 'resize', width: 0, height: 2 }
  ] satisfies RenderEngineCommand[])(
    'rejects unsupported or invalid command $type',
    (command) => {
      const { engine } = setup()

      expect(() => engine.execute(command)).toThrow()
      engine.destroy()
    }
  )
})

it('cleans up a driver when initialization fails and rejects a second startup', () => {
  const fixture = setup()

  fixture.engine.destroy()
  const dispose = vi.mocked(fixture.driver.dispose)

  dispose.mockClear()
  fixture.driver.setSize = vi.fn(() => {
    throw new Error('Driver resize failed')
  })
  const engine = new ThreeEngine({ createDriver: () => fixture.driver })

  expect(() =>
    engine.initialize({
      host: document.createElement('div'),
      width: 640,
      height: 480
    })
  ).toThrow('Driver resize failed')
  expect(dispose).toHaveBeenCalledTimes(1)
  expect(() =>
    engine.initialize({
      host: document.createElement('div'),
      width: 640,
      height: 480
    })
  ).toThrow()
  engine.destroy()
  expect(dispose).toHaveBeenCalledTimes(1)
})

it('rejects retired object handles while the runtime is still active', () => {
  const { engine, add } = setup()
  const object = add(box)

  engine.execute({ type: 'destroy-object', object })
  expect(() =>
    engine.execute({ type: 'update-object', object, properties: {} })
  ).toThrow()
  expect(() =>
    engine.query({ type: 'to-global', object, point: { x: 0, y: 0 } })
  ).toThrow()
  engine.destroy()
})

it('initializes the real deferred adapter and retains its resource lifetime', async () => {
  const fixture = setup()

  fixture.engine.destroy()
  vi.mocked(fixture.driver.dispose).mockClear()
  const engine = createSpatialRenderEngine({
    createDriver: () => fixture.driver
  })
  const { root } = await engine.initialize({
    host: document.createElement('div'),
    width: 640,
    height: 480
  })

  for (const descriptor of [camera, box]) {
    const object = engine.execute({
      type: 'create-object',
      requestId: 'deferred',
      objectType: descriptor.kind === 'mesh' ? 'mesh' : 'container',
      properties: { [SPATIAL_PROPERTY]: descriptor }
    }).object

    if (!object) {
      throw new Error('Missing spatial object')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })
  }

  expect(
    engine.query({ type: 'hit-test', point: { x: 320, y: 240 } })
  ).toMatchObject({ type: 'hit', target: expect.any(Object) })
  engine.execute({ type: 'flush' })
  expect(fixture.driver.render).toHaveBeenCalled()
  engine.destroy()
  expect(fixture.driver.dispose).toHaveBeenCalledTimes(1)
})

it('rejects foreign and retired paint handles without consuming the owning resource', () => {
  const a = setup(),
    b = setup()
  const resource = a.engine.execute({
    type: 'create-resource',
    requestId: 'paint',
    descriptor: { kind: 'paint', data: { color: 0x123456 } }
  }).resource

  if (!resource) {
    throw new Error('Missing paint resource')
  }

  expect(() =>
    b.engine.execute({ type: 'destroy-resource', resource })
  ).toThrow(/Foreign/)
  expect(a.engine.execute({ type: 'destroy-resource', resource }).status).toBe(
    'applied'
  )
  expect(() =>
    a.engine.execute({ type: 'destroy-resource', resource })
  ).toThrow(/destroyed/)
  expect(a.engine.destroy().destroyedResources).toBe(0)
  b.engine.destroy()
})

it('reuses instance detail until real pose, visibility or pixel-policy dependencies change', () => {
  const { engine, driver, add } = setup()

  add(camera)
  const descriptor: SpatialDescriptor = {
    ...box,
    instances: [{ id: 'visible', position: [0, 0, 0], rotation: [0, 0, 0, 1] }],
    distant: {
      shape: { kind: 'box', size: [0.5, 0.5, 0.5] },
      maxError: 0.01,
      pixelError: 100
    }
  }
  const object = add(descriptor)

  engine.execute({ type: 'flush' })
  const scene = vi.mocked(driver.render).mock.calls[0][0]
  const full = scene.getObjectsByProperty(
    'isInstancedMesh',
    true
  )[0] as THREE.InstancedMesh
  const distant = full.children[0] as THREE.InstancedMesh

  expect(full.count).toBe(0)
  expect(distant.count).toBe(1)
  const write = vi.spyOn(full, 'setMatrixAt'),
    otherWrite = vi.spyOn(distant, 'setMatrixAt'),
    release = vi.spyOn(full.geometry, 'dispose')

  engine.execute({ type: 'flush' })
  expect(write).not.toHaveBeenCalled()
  expect(otherWrite).not.toHaveBeenCalled()
  engine.execute({
    type: 'update-object',
    object,
    properties: {
      visible: false,
      [SPATIAL_PROPERTY]: {
        ...descriptor,
        scale: [2, 3, 4],
        distant: { ...descriptor.distant, pixelError: 0.001 }
      }
    }
  })
  engine.execute({ type: 'flush' })
  expect(write).not.toHaveBeenCalled()
  engine.execute({
    type: 'update-object',
    object,
    properties: { visible: true }
  })
  engine.execute({ type: 'flush' })
  expect(full.count).toBe(1)
  expect(distant.count).toBe(0)
  expect(write).toHaveBeenCalledTimes(1)
  expect(release).not.toHaveBeenCalled()
  engine.destroy()
  expect(release).toHaveBeenCalledTimes(1)
})

it('uses physical pixel error independently for each surface DPR', () => {
  for (const resolution of [1, 2]) {
    const { engine, driver, add } = setup(undefined, resolution)

    add(camera)
    add({
      ...box,
      instances: [
        { id: 'sample', position: [0, 0, 0], rotation: [0, 0, 0, 1] }
      ],
      distant: {
        shape: { kind: 'box', size: [0.5, 0.5, 0.5] },
        maxError: 0.01,
        pixelError: 2
      }
    })
    engine.execute({ type: 'flush' })
    const full = vi
      .mocked(driver.render)
      .mock.calls[0][0].getObjectsByProperty(
        'isInstancedMesh',
        true
      )[0] as THREE.InstancedMesh

    expect(full.count).toBe(resolution === 1 ? 0 : 1)
    engine.destroy()
  }
})

it('rejects invalid explicit lighting before allocating a driver', () => {
  const createDriver = vi.fn()
  const engine = new ThreeEngine(
    { createDriver },
    {
      lighting: {
        hemisphere: [0xffffff, 0, 1],
        keyPosition: [0, 1, 0],
        fillPosition: [1, 1, 1],
        shadowExtent: 10,
        shadowFar: 50,
        keyIntensity: NaN
      }
    }
  )

  expect(() => engine.initialize({ host: {}, width: 10, height: 10 })).toThrow(
    /lighting/
  )
  expect(createDriver).not.toHaveBeenCalled()
})

it('updates only the changed instance matrix and retains sibling placements', () => {
  const { engine, driver, add } = setup()

  add(camera)
  const instances: NonNullable<
    Extract<SpatialDescriptor, { kind: 'mesh' }>['instances']
  > = Array.from({ length: 128 }, (_, index) => ({
    id: `member-${index}`,
    position: [index * 2, 0, 0] as const,
    rotation: [0, 0, 0, 1] as const
  }))
  const descriptor: SpatialDescriptor = { ...box, instances }
  const object = add(descriptor)

  engine.execute({ type: 'flush' })
  const scene = vi.mocked(driver.render).mock.calls[0][0]
  const mesh = scene.getObjectsByProperty(
    'isInstancedMesh',
    true
  )[0] as THREE.InstancedMesh
  const write = vi.spyOn(mesh, 'setMatrixAt')
  const geometry = mesh.geometry
  const before = Array.from(mesh.instanceMatrix.array)
  const next = [...instances]

  next[17] = { ...instances[17], position: [34, 3, 0] }
  try {
    engine.execute({
      type: 'update-object',
      object,
      properties: { [SPATIAL_PROPERTY]: { ...descriptor, instances: next } }
    })
    engine.execute({ type: 'flush' })
    expect(mesh.geometry).toBe(geometry)
    expect(mesh.instanceMatrix.array[17 * 16 + 13]).toBe(3)
    for (let index = 0; index < 128; index++) {
      if (index !== 17) {
        expect(
          Array.from(
            mesh.instanceMatrix.array.slice(index * 16, (index + 1) * 16)
          )
        ).toEqual(before.slice(index * 16, (index + 1) * 16))
      }
    }

    expect(write.mock.calls.map(([index]) => index)).toEqual([17])
  } finally {
    engine.destroy()
  }
})

it('retains geometry and material when instance placement count changes', () => {
  const { engine, driver, add } = setup()

  add(camera)
  const instance = {
    id: 'one',
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1]
  } as const
  const descriptor: SpatialDescriptor = { ...box, instances: [instance] }
  const object = add(descriptor)

  engine.execute({ type: 'flush' })
  const scene = vi.mocked(driver.render).mock.calls[0][0]
  const original = scene.getObjectsByProperty(
    'isInstancedMesh',
    true
  )[0] as THREE.InstancedMesh
  const disposeGeometry = vi.spyOn(original.geometry, 'dispose'),
    disposeMaterial = vi.spyOn(original.material as THREE.Material, 'dispose')

  engine.execute({
    type: 'update-object',
    object,
    properties: {
      [SPATIAL_PROPERTY]: {
        ...descriptor,
        instances: [instance, { ...instance, id: 'two', position: [2, 0, 0] }]
      }
    }
  })
  engine.execute({ type: 'flush' })
  const next = scene.getObjectsByProperty(
    'isInstancedMesh',
    true
  )[0] as THREE.InstancedMesh

  expect(next.count).toBe(2)
  expect(next.geometry).toBe(original.geometry)
  expect(next.material).toBe(original.material)
  expect(disposeGeometry).not.toHaveBeenCalled()
  expect(disposeMaterial).not.toHaveBeenCalled()
  engine.destroy()
  expect(disposeGeometry).toHaveBeenCalledTimes(1)
  expect(disposeMaterial).toHaveBeenCalledTimes(1)
})

it('offsets shadow receivers by the light texel footprint while retaining cast shadows', () => {
  const { engine, driver, add } = setup()

  add(camera)
  add(box)
  engine.execute({ type: 'flush' })
  const scene = vi.mocked(driver.render).mock.calls[0][0]
  const key = scene.children.find(
    (object) => object instanceof THREE.DirectionalLight && object.castShadow
  ) as THREE.DirectionalLight

  expect(key).toBeDefined()
  const texel =
    (key.shadow.camera.right - key.shadow.camera.left) / key.shadow.mapSize.x

  // PCF receiver neighbours must not sample the same plane as an occluder.
  expect(key.shadow.normalBias).toBeGreaterThanOrEqual(texel)
  expect(key.shadow.normalBias).toBeLessThanOrEqual(texel * 2)
  expect(key.shadow.bias).toBeLessThan(0)
  expect(key.shadow.bias).toBeGreaterThan(-0.001)
  expect(driver.shadowMap?.enabled).toBe(true)
  engine.destroy()
})

it.each([false, true])(
  'applies emission and updates it without rebuilding material or geometry; instances=%s',
  (instanced) => {
    const { engine, driver, add } = setup()

    add(camera)
    const descriptor = {
      ...box,
      emissive: 0xffdba0,
      emissiveIntensity: 2.5,
      ...(instanced
        ? {
            instances: [
              { id: 'lamp', position: [0, 0, 0], rotation: [0, 0, 0, 1] }
            ],
            distant: {
              shape: { kind: 'box', size: [0.8, 0.8, 0.8] },
              maxError: 0.1
            }
          }
        : {})
    } as SpatialDescriptor
    const object = add(descriptor)

    engine.execute({ type: 'flush' })
    const scene = vi.mocked(driver.render).mock.calls[0][0]
    const mesh = scene.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh
    const material = mesh.material as THREE.MeshStandardMaterial
    const geometry = mesh.geometry
    const release = vi.spyOn(geometry, 'dispose')

    expect(material.emissive.getHex()).toBe(0xffdba0)
    expect(material.emissiveIntensity).toBe(2.5)
    for (const [emissive, emissiveIntensity] of [
      [0xff8800, 4],
      [0, 0]
    ]) {
      engine.execute({
        type: 'update-object',
        object,
        properties: {
          [SPATIAL_PROPERTY]: { ...descriptor, emissive, emissiveIntensity }
        }
      })
      engine.execute({ type: 'flush' })
      expect(mesh.geometry).toBe(geometry)
      expect(mesh.material).toBe(material)
      expect(release).not.toHaveBeenCalled()
      expect(material.emissive.getHex()).toBe(emissive)
      expect(material.emissiveIntensity).toBe(emissiveIntensity)
      for (const child of mesh.children) {
        if (child instanceof THREE.InstancedMesh) {
          const distantMaterial = child.material as THREE.MeshStandardMaterial

          expect(distantMaterial.emissive.getHex()).toBe(emissive)
          expect(distantMaterial.emissiveIntensity).toBe(emissiveIntensity)
        }
      }
    }

    engine.destroy()
  }
)

it('updates transmissive optical materials without rebuilding geometry and resets when omitted', () => {
  const { engine, driver, add } = setup()

  add(camera)
  const optics = {
    transmission: 1,
    ior: 1.33,
    thickness: 0.06,
    attenuationColor: 0xa85a16,
    attenuationDistance: 0.08
  }
  const handle = add({ ...box, optics })

  engine.execute({ type: 'flush' })
  const scene = vi.mocked(driver.render).mock.calls[0]?.[0]

  if (!scene) {
    throw new Error('Missing render scene')
  }

  const mesh = scene.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh
  const material = mesh.material as THREE.MeshPhysicalMaterial

  expect(material.isMeshPhysicalMaterial).toBe(true)
  expect(material.transmission).toBe(1)
  expect(material.side).toBe(THREE.FrontSide)
  expect(material.ior).toBe(1.33)
  expect(material.thickness).toBe(0.06)
  expect(material.attenuationColor.getHex()).toBe(0xa85a16)
  expect(material.attenuationDistance).toBe(0.08)
  expect(material.opacity).toBe(1)
  expect(material.transparent).toBe(false)
  const geometry = mesh.geometry

  engine.execute({
    type: 'update-object',
    object: handle,
    properties: {
      [SPATIAL_PROPERTY]: {
        ...box,
        optics: { ...optics, transmission: 0.8, thickness: 0.01 }
      }
    }
  })
  engine.execute({ type: 'flush' })
  expect(mesh.geometry).toBe(geometry)
  expect(mesh.material).toBe(material)
  expect(material.transmission).toBe(0.8)
  engine.execute({
    type: 'update-object',
    object: handle,
    properties: { [SPATIAL_PROPERTY]: box }
  })
  engine.execute({ type: 'flush' })
  expect(material.transmission).toBe(0)
  expect(material.side).toBe(THREE.DoubleSide)
  expect(material.thickness).toBe(0)
  expect(mesh.geometry).toBe(geometry)
  engine.destroy()
})

it('uploads authored normals and invalidates geometry only when their values change', () => {
  const { engine, driver, add } = setup()

  add(camera)
  const normals = [0, 0.6, 0.8, 0, 0.6, 0.8, 0, 0.6, 0.8]
  const descriptor: SpatialDescriptor = {
    ...box,
    shape: {
      kind: 'triangles',
      positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
      indices: [0, 1, 2],
      normals
    }
  } as SpatialDescriptor
  const handle = add(descriptor)

  const mesh = () => {
    engine.execute({ type: 'flush' })
    for (const [scene] of vi.mocked(driver.render).mock.calls) {
      const item = scene.getObjectsByProperty('isMesh', true)[0]

      if (item instanceof THREE.Mesh) {
        return item
      }
    }

    throw new Error('Missing mesh')
  }

  const before = mesh().geometry

  expect(Array.from(before.getAttribute('normal').array)).toEqual(
    normals.map(Math.fround)
  )
  engine.execute({
    type: 'update-object',
    object: handle,
    properties: { [SPATIAL_PROPERTY]: { ...descriptor, position: [1, 0, 0] } }
  })
  expect(mesh().geometry).toBe(before)
  engine.execute({
    type: 'update-object',
    object: handle,
    properties: {
      [SPATIAL_PROPERTY]: {
        ...descriptor,
        shape: { ...descriptor.shape, normals: [0, 0, 1, 0, 0, 1, 0, 0, 1] }
      }
    }
  })
  expect(mesh().geometry).not.toBe(before)
  expect(Array.from(mesh().geometry.getAttribute('normal').array)).toEqual([
    0, 0, 1, 0, 0, 1, 0, 0, 1
  ])
  engine.destroy()
})

it('leaves ordinary transmission on the native scene path without an extra full-screen capture', () => {
  const fixture = setup()

  fixture.add(camera)
  fixture.add({
    ...box,
    optics: {
      transmission: 1,
      ior: 1.5,
      thickness: 0.01,
      attenuationColor: 0xffffff,
      attenuationDistance: 1
    }
  })
  fixture.driver.render = vi.fn()
  fixture.engine.execute({ type: 'flush' })
  // One scene render and one overlay render. Native transmission owns its background.
  expect(fixture.driver.render).toHaveBeenCalledTimes(2)
  fixture.engine.destroy()
})

it('shares invariant shadows across optical passes and the scene, but refreshes next flush', () => {
  let shadowPasses = 0
  let opaquePasses = 0
  let target: THREE.WebGLRenderTarget | null = null
  const fixture = setup((driver) => {
    Object.assign(driver, {
      shadowMap: {
        enabled: true,
        type: THREE.PCFSoftShadowMap,
        autoUpdate: true,
        needsUpdate: false
      },
      xr: { enabled: false },

      getRenderTarget: () => target,

      getActiveCubeFace: () => 0,

      getActiveMipmapLevel: () => 0,

      setRenderTarget: (value: THREE.WebGLRenderTarget | null) => {
        target = value
      },

      render: vi.fn((scene: THREE.Scene) => {
        if (!scene.getObjectsByProperty('isDirectionalLight', true).length) {
          return
        }

        scene.traverseVisible((object) => {
          if (
            object instanceof THREE.Mesh &&
            object.castShadow &&
            !Array.isArray(object.material) &&
            object.material.visible
          ) {
            opaquePasses++
          }
        })
        const shadow = (driver as unknown as THREE.WebGLRenderer).shadowMap

        if (shadow.enabled && (shadow.autoUpdate || shadow.needsUpdate)) {
          shadowPasses++
          shadow.needsUpdate = false
        }
      })
    })
  })

  fixture.add(camera)
  fixture.add({ ...box, castShadow: true })
  for (const captureLayer of [0, 1, 2]) {
    fixture.add({
      ...box,
      castShadow: false,
      optics: {
        transmission: 1,
        ior: 1.33,
        thickness: 0.06,
        attenuationColor: 0xa85a16,
        attenuationDistance: 0.08,
        captureLayer
      }
    })
  }

  fixture.engine.execute({ type: 'flush' })
  expect(shadowPasses).toBe(1)
  expect(opaquePasses).toBe(1)
  fixture.engine.execute({ type: 'flush' })
  expect(shadowPasses).toBe(2)
  expect(opaquePasses).toBe(2)
  fixture.engine.destroy()
})

it('applies a spatial position field through the common update-object command', () => {
  const { engine, add } = setup()

  add(camera)
  const object = add(box)

  engine.execute({
    type: 'update-object',
    object,
    properties: { 'spatialV0.position': [3, 0, 0] }
  })
  const result = engine.query({
    type: 'spatial-bounds',
    object,
    space: 'world'
  })

  expect(result).toMatchObject({
    bounds: { min: [2.5, -0.5, -0.5], max: [3.5, 0.5, 0.5] }
  })
  engine.destroy()
})

it('batches logical opaque meshes while retaining per-object queries and one-slot placement updates', () => {
  const { engine, driver, add } = setup(undefined, 1, true)

  add(camera)
  const objects = Array.from({ length: 128 }, (_, i) =>
    add({ ...box, position: [i * 2, 0, 0] })
  )

  engine.execute({ type: 'flush' })
  const scene = vi.mocked(driver.render).mock.calls[0][0]
  const batches = scene.getObjectsByProperty(
    'isInstancedMesh',
    true
  ) as THREE.InstancedMesh[]

  try {
    expect(batches).toHaveLength(1)
    const batch = batches[0]

    expect(batch.count).toBe(128)
    const write = vi.spyOn(batch, 'setMatrixAt')
    const geometry = batch.geometry

    batch.instanceMatrix.onUploadCallback()
    engine.execute({
      type: 'update-object',
      object: objects[17],
      properties: { 'spatialV0.position': [34, 3, 0] }
    })
    engine.execute({ type: 'flush' })
    expect(write.mock.calls.map(([index]) => index)).toEqual([17])
    expect(batch.instanceMatrix.updateRanges).toEqual([
      { start: 17 * 16, count: 16 }
    ])
    expect(batch.geometry).toBe(geometry)
    const raycasts = vi.spyOn(THREE.Mesh.prototype, 'raycast')
    const ray = engine.query({
      type: 'spatial-raycast',
      ray: { origin: [34, 3, 10], direction: [0, 0, -1] }
    })

    expect(ray).toMatchObject({ hits: [{ object: objects[17] }] })
    expect(raycasts).toHaveBeenCalledTimes(1)
    raycasts.mockRestore()
  } finally {
    engine.destroy()
  }
})

it('keeps batch membership, bounds and queries correct through flags, material edits and slot reuse', () => {
  const { engine, driver, add } = setup(undefined, 1, true)

  add(camera)
  const a = add(box),
    b = add({ ...box, position: [3, 0, 0] })

  const flush = () => engine.execute({ type: 'flush' })

  const hits = (x: number) =>
    engine.query({
      type: 'spatial-raycast',
      ray: { origin: [x, 0, 5], direction: [0, 0, -1] }
    })

  flush()
  const scene = vi.mocked(driver.render).mock.calls[0][0]

  const batches = () =>
    scene.getObjectsByProperty('isInstancedMesh', true) as THREE.InstancedMesh[]

  const geometry = batches()[0].geometry
  const disposed = vi.spyOn(geometry, 'dispose')

  engine.execute({
    type: 'update-object',
    object: a,
    properties: { visible: false }
  })
  expect(hits(0)).toMatchObject({ hits: [] })
  expect(hits(3)).toMatchObject({ hits: [{ object: b }] })
  engine.execute({
    type: 'update-object',
    object: a,
    properties: { visible: true, 'spatialV0.selectable': false }
  })
  expect(hits(0)).toMatchObject({ hits: [] })
  engine.execute({
    type: 'update-object',
    object: a,
    properties: { 'spatialV0.selectable': true, 'spatialV0.color': 0xff0000 }
  })
  flush()
  expect(batches()).toHaveLength(2)
  expect(hits(0)).toMatchObject({ hits: [{ object: a }] })
  expect(disposed).not.toHaveBeenCalled()
  engine.execute({
    type: 'update-object',
    object: a,
    properties: { 'spatialV0.color': box.kind === 'mesh' ? box.color : 0 }
  })
  flush()
  expect(batches()).toHaveLength(1)
  expect(batches()[0].geometry).toBe(geometry)
  expect(() =>
    engine.execute({
      type: 'update-object',
      object: a,
      properties: { 'spatialV0.position': [NaN, 0, 0] }
    })
  ).toThrow()
  expect(hits(0)).toMatchObject({ hits: [{ object: a }] })
  engine.execute({ type: 'destroy-object', object: a })
  expect(hits(0)).toMatchObject({ hits: [] })
  const c = add({ ...box, position: [6, 0, 0] })

  expect(hits(6)).toMatchObject({ hits: [{ object: c }] })
  flush()
  expect(batches()[0].count).toBe(2)
  expect(disposed).not.toHaveBeenCalled()
  engine.destroy()
  expect(disposed).toHaveBeenCalledTimes(1)
})

it('retains exact triangle depth attributes across placement and material edits', () => {
  const { engine, driver, add } = setup()

  add(camera)
  const source: Extract<SpatialDescriptor, { kind: 'mesh' }> = {
    ...(box as Extract<SpatialDescriptor, { kind: 'mesh' }>),
    shape: {
      kind: 'triangles',
      positions: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
      indices: [0, 1, 2, 0, 2, 3],
      normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
      uvs: [0, 0, 1, 0, 1, 1, 0, 1]
    }
  }
  const sourceBytes = JSON.stringify(source)
  const handle = add(source)

  engine.execute({ type: 'flush' })
  const scene = vi.mocked(driver.render).mock.calls[0][0]
  const mesh = scene.getObjectsByProperty('isMesh', true)[0] as THREE.Mesh
  const geometry = mesh.geometry

  expect(geometry.getAttribute('triangleCorner0')).toBeDefined()
  expect(geometry.index).toBeNull()
  const positions = geometry.getAttribute('position')

  expect(positions.count).toBe(6)
  for (let triangle = 0; triangle < 2; triangle++) {
    for (let corner = 0; corner < 3; corner++) {
      const attribute = geometry.getAttribute(`triangleCorner${corner}`)
      const point = new THREE.Vector3().fromBufferAttribute(
        positions,
        triangle * 3 + corner
      )

      for (let vertex = 0; vertex < 3; vertex++) {
        expect(
          new THREE.Vector3().fromBufferAttribute(
            attribute,
            triangle * 3 + vertex
          )
        ).toEqual(point)
      }
    }
  }

  expect(geometry.getAttribute('uv').count).toBe(6)
  expect(geometry.getAttribute('normal').count).toBe(6)
  const corner = geometry.getAttribute('triangleCorner0')
  const expand = vi.spyOn(THREE.BufferGeometry.prototype, 'toNonIndexed')

  engine.execute({
    type: 'update-object',
    object: handle,
    properties: {
      [SPATIAL_PROPERTY]: { ...source, position: [0.1, 0, 0], color: 0xff0000 }
    }
  })
  engine.execute({ type: 'flush' })
  expect(mesh.geometry).toBe(geometry)
  expect(mesh.geometry.getAttribute('triangleCorner0')).toBe(corner)
  expect(expand).not.toHaveBeenCalled()
  expect(JSON.stringify(source)).toBe(sourceBytes)
  const release = vi.spyOn(geometry, 'dispose')

  engine.destroy()
  expect(release).toHaveBeenCalledOnce()
  expand.mockRestore()
})

it('preserves the triangle depth program when meshes enter instance batches', () => {
  const { engine, driver, add } = setup(undefined, 1, true)

  add(camera)
  add(box)
  add({ ...box, position: [2, 0, 0] })
  engine.execute({ type: 'flush' })
  const scene = vi.mocked(driver.render).mock.calls[0][0]
  const batch = scene.getObjectsByProperty(
    'isInstancedMesh',
    true
  )[0] as THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>

  expect(batch.count).toBeGreaterThanOrEqual(2)
  expect(batch.geometry.getAttribute('triangleCorner0')).toBeDefined()
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader
  } as Parameters<THREE.Material['onBeforeCompile']>[0]

  batch.material.onBeforeCompile(shader, {
    capabilities: { reversedDepthBuffer: false }
  } as THREE.WebGLRenderer)
  expect(shader.fragmentShader).toContain(
    'clamp(triangleClipDepth.x / triangleClipDepth.y'
  )
  expect(batch.material.customProgramCacheKey()).toContain('triangle-depth-v1')
  engine.destroy()
})

it('uses one platform environment for reflective members and releases it with the engine', () => {
  const target = new THREE.RenderTarget(8, 8)
  const release = vi.spyOn(target, 'dispose')
  const createEnvironment = vi.fn(() => target)
  const { engine, driver } = setup(undefined, 1, true, createEnvironment)

  expect(createEnvironment).not.toHaveBeenCalled()
  const first = engine.execute({
    type: 'create-object',
    requestId: 'reflective-member',
    objectType: 'mesh',
    properties: { [SPATIAL_PROPERTY]: { ...box, environmentIntensity: 1 } }
  }).object

  if (!first) {
    throw new Error('Missing reflective source')
  }

  engine.execute({
    type: 'create-object',
    requestId: 'second-reflective-member',
    objectType: 'mesh',
    properties: { [SPATIAL_PROPERTY]: { ...box, environmentIntensity: 0.5 } }
  })
  for (const environmentIntensity of [0, 0.8, 1.2]) {
    engine.execute({
      type: 'update-object',
      object: first,
      properties: { [SPATIAL_PROPERTY]: { ...box, environmentIntensity } }
    })
  }

  expect(createEnvironment).toHaveBeenCalledOnce()
  expect(createEnvironment).toHaveBeenCalledWith(driver)
  expect(release).not.toHaveBeenCalled()
  engine.destroy()
  engine.destroy()
  expect(release).toHaveBeenCalledOnce()
})

it('invalidates only the changed backend batch host and retains commands during camera motion', () => {
  const hosts: { object: THREE.Group; invalidate: ReturnType<typeof vi.fn> }[] =
    []

  const createBatchHost = () => {
    const host = { object: new THREE.Group(), invalidate: vi.fn() }

    hosts.push(host)

    return host
  }

  const { engine, add } = setup(undefined, 1, true, undefined, createBatchHost)
  const view = add(camera)
  const first = add(box)

  add({ ...box, color: 0xff0000 })
  engine.execute({ type: 'flush' })
  expect(hosts).toHaveLength(2)
  for (const host of hosts) {
    host.invalidate.mockClear()
    expect(host.object.parent).not.toBeNull()
    expect(host.object.children[0].frustumCulled).toBe(false)
  }

  engine.execute({
    type: 'update-object',
    object: view,
    properties: { 'spatialV0.position': [2, 3, 5] }
  })
  engine.execute({ type: 'flush' })
  expect(hosts.every((host) => host.invalidate.mock.calls.length === 0)).toBe(
    true
  )
  engine.execute({
    type: 'update-object',
    object: first,
    properties: { 'spatialV0.position': [0.1, 0, 0] }
  })
  engine.execute({ type: 'flush' })
  expect(hosts[0].invalidate).toHaveBeenCalledOnce()
  expect(hosts[1].invalidate).not.toHaveBeenCalled()
  engine.destroy()
  expect(hosts.every((host) => host.object.parent === null)).toBe(true)
})
