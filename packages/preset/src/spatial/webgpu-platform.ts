import { SamplingDirections } from './sampling-directions.js'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { NodeMaterial } from 'three/webgpu'
import type { EnginePlatform, GraphicsDriver } from './three-engine.js'

/** Native backend resources; shared Render remains the only frame scheduler. */
export async function createWebGPUPlatform(
  retainDraws = true
): Promise<EnginePlatform & { dispose: () => void }> {
  const directions = new SamplingDirections()
  const hosts = new Map<
    THREE.Group,
    { object: THREE.Group; depth: number; id: number; order: number }
  >()
  let createBatchHost: EnginePlatform['createBatchHost']
  const {
    WebGPURenderer,
    PMREMGenerator,
    BundleGroup,
    StorageInstancedBufferAttribute
  } = await import('three/webgpu')
  const { toneMapping, toneMappingExposure } = await import('three/tsl')

  {
    createBatchHost = () => {
      // Compare retained commands with the same GPU matrix representation.
      const object = retainDraws ? new BundleGroup() : new THREE.Group()
      let commandMesh: THREE.InstancedMesh | undefined
      let commandCount = -1

      if (object instanceof BundleGroup) {
        object.static = false
      }

      object.addEventListener('childadded', ({ child }) => {
        if (!(child instanceof THREE.InstancedMesh)) {
          throw new Error('The backend batch host requires an instance mesh')
        }

        const previous = child.instanceMatrix
        const attribute = new StorageInstancedBufferAttribute(
          previous.array,
          16
        )

        attribute.name = 'spatial-instance-matrix'
        attribute.setUsage(previous.usage)
        child.instanceMatrix = attribute
        const rendered = child.onAfterRender

        child.onAfterRender = (...args) => {
          // Initial allocation maps the entire current array; subsequent updates use its ranges.
          attribute.clearUpdateRanges()
          child.onAfterRender = rendered
          rendered.apply(child, args)
        }
      })
      hosts.set(object, { object, depth: 0, id: 0, order: 0 })
      object.addEventListener('removed', () => hosts.delete(object))

      return {
        object,
        direction: directions.createTracker(),

        invalidate: () => {
          if (object instanceof BundleGroup) {
            const mesh = object.children[0]

            if (!(mesh instanceof THREE.InstancedMesh)) {
              throw new Error('Missing native batch command mesh')
            }

            // Matrix contents and dynamic bindings do not change recorded draw commands.
            if (mesh !== commandMesh || mesh.count !== commandCount) {
              commandMesh = mesh
              commandCount = mesh.count
              object.needsUpdate = true
            }
          }
        }
      }
    }
  }

  const renderer = new WebGPURenderer({ antialias: true, alpha: false })

  try {
    await renderer.init()
  } catch (error) {
    renderer.dispose()
    throw error
  }

  if (
    !('isWebGPUBackend' in renderer.backend) ||
    renderer.backend.isWebGPUBackend !== true
  ) {
    renderer.dispose()
    throw new Error('The native spatial backend requires WebGPU')
  }

  const { createSpatialSampling } = await import('./spatial-sampling.js')
  const sampling = createSpatialSampling(renderer, directions)
  const { device } = renderer.backend as typeof renderer.backend & {
    device: { adapterInfo: { isFallbackAdapter: boolean } }
  }
  const software = device.adapterInfo.isFallbackAdapter

  const boundDepth = software
    ? (await import('./webgpu-depth.js')).boundTriangleDepth
    : undefined

  // Preserve WebGL's material-owned mapping; never remap an existing framebuffer.
  renderer.toneMapping = THREE.NoToneMapping
  // The installed runtime exposes this conversion; its published type omits it.
  const library = renderer.library as typeof renderer.library & {
    fromMaterial(source: THREE.Material): NodeMaterial | null
  }
  const convert = library.fromMaterial.bind(library)

  library.fromMaterial = (source) => {
    const material = convert(source)

    if (material && !('isNodeMaterial' in source && source.isNodeMaterial)) {
      boundDepth?.(material)

      const output = material.setupOutput

      material.setupOutput = (builder, color) => {
        const result = output.call(material, builder, color)

        return material.toneMapped &&
          (builder.renderer.isOutputTarget ||
            builder.renderer.getRenderTarget() === sampling.target)
          ? toneMapping(
              THREE.ACESFilmicToneMapping,
              toneMappingExposure,
              result
            )
          : result
      }
    }

    return material
  }

  const createEnvironment = () => {
    const room = new RoomEnvironment()
    const generator = new PMREMGenerator(renderer)

    try {
      return generator.fromScene(room, 0.04)
    } finally {
      room.dispose()
      generator.dispose()
    }
  }

  const driver = renderer as unknown as GraphicsDriver

  driver.render = (scene, camera) => {
    if (
      camera instanceof THREE.PerspectiveCamera &&
      renderer.getRenderTarget() === null &&
      renderer.getOutputRenderTarget() === null
    ) {
      sampling.draw(scene, camera)

      return
    }

    sampling.render(scene, camera)
  }

  if (retainDraws) {
    const drawScene = driver.render.bind(driver)
    const dispose = driver.dispose.bind(driver)
    const projection = new THREE.Matrix4()
    const point = new THREE.Vector4()
    let owner: THREE.Scene | undefined
    let dirty = true
    let slots: number[] = []
    let ordered: {
      object: THREE.Group
      depth: number
      id: number
      order: number
    }[] = []

    const changed = () => {
      dirty = true
    }

    const detach = () => {
      owner?.removeEventListener('childadded', changed)
      owner?.removeEventListener('childremoved', changed)
    }

    driver.render = (scene, camera) => {
      if (camera instanceof THREE.PerspectiveCamera) {
        if (owner !== scene) {
          detach()
          owner = scene
          owner.addEventListener('childadded', changed)
          owner.addEventListener('childremoved', changed)
          dirty = true
        }

        if (dirty) {
          slots = []
          ordered = []
          scene.children.forEach((child, index) => {
            const record = hosts.get(child as THREE.Group)

            if (record) {
              slots.push(index)
              ordered.push(record)
            }
          })
          dirty = false
        }

        projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse
        )
        for (const record of ordered) {
          const mesh = record.object.children[0]

          if (!(mesh instanceof THREE.Mesh)) {
            throw new Error('Missing opaque batch command')
          }

          if (!mesh.geometry.boundingSphere) {
            mesh.geometry.computeBoundingSphere()
          }

          const center = mesh.geometry.boundingSphere?.center

          if (!center) {
            throw new Error('Missing batch geometry center')
          }

          point
            .set(center.x, center.y, center.z, 1)
            .applyMatrix4(mesh.matrixWorld)
            .applyMatrix4(projection)
          record.depth = point.z
          record.id = mesh.id
          record.order = mesh.renderOrder
        }

        ordered.sort(
          (a, b) =>
            a.object.renderOrder - b.object.renderOrder ||
            a.order - b.order ||
            a.depth - b.depth ||
            a.id - b.id
        )
        ordered.forEach((record, index) => {
          scene.children[slots[index]] = record.object
        })
      }

      drawScene(scene, camera)
    }

    driver.dispose = () => {
      detach()
      hosts.clear()
      ordered = []
      slots = []
      dispose()
    }
  }

  const release = driver.dispose.bind(driver)
  let disposed = false

  driver.dispose = () => {
    if (!disposed) {
      disposed = true
      sampling.dispose()
      release()
    }
  }

  return {
    dispose: driver.dispose,

    refineRasterEdges: software
      ? (await import('./raster-edges.js')).refineRasterEdges
      : undefined,

    createDriver: () => driver,

    createEnvironment,
    createBatchHost
  }
}
