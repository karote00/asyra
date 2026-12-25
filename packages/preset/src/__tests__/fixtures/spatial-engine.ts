import { vi } from 'vitest'
import * as THREE from 'three'
import {
  ThreeEngine,
  type GraphicsDriver,
  type EnginePlatform,
  type SpatialEngineOptions
} from '../../spatial-engine.js'
import {
  SPATIAL_PROPERTY,
  type SpatialDescriptor
} from '../../spatial-contract.js'

export const camera: SpatialDescriptor = {
  kind: 'camera',
  position: [0, 0, 5],
  target: [0, 0, 0],
  fov: 60,
  near: 0.01,
  far: 100
}
export const box: SpatialDescriptor = {
  kind: 'mesh',
  position: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  shape: { kind: 'box', size: [1, 1, 1] },
  color: 0x00aaff,
  opacity: 1,
  wireframe: false,
  selectable: true
}

export const setup = (
  configureDriver?:
    | ((driver: GraphicsDriver) => void)
    | Pick<SpatialEngineOptions, 'enginePointerEvents'>,
  resolution = 1,
  batchMeshes = false,
  createEnvironment?: EnginePlatform['createEnvironment'],
  createBatchHost?: EnginePlatform['createBatchHost'],
  readDescriptor?: SpatialEngineOptions['readDescriptor'],
  refineRasterEdges?: EnginePlatform['refineRasterEdges']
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
  if (typeof configureDriver === 'function') {
    configureDriver(driver)
  }

  let pending: FrameRequestCallback | undefined
  const engine = new ThreeEngine(
    {
      createDriver: () => driver,

      refineRasterEdges,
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
    {
      batchMeshes,
      readDescriptor,
      ...(typeof configureDriver === 'object' ? configureDriver : {})
    }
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
