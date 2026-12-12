import * as THREE from 'three'
import { createWebGPUPlatform } from '../../spatial/webgpu-platform.js'
import { ThreeEngine } from '../../spatial-engine.js'
import { orbitSpatialCamera } from '../../spatial/camera-controls.js'
import { DEFAULT_SPATIAL_LIGHTING } from '../../spatial/lighting.js'
import {
  SPATIAL_PROPERTY,
  type SpatialDescriptor
} from '../../spatial-contract.js'

export async function probeBatchHostLifetime() {
  const platform = await createWebGPUPlatform()
  const host = platform.createBatchHost?.()

  if (!host) {
    throw new Error('Missing native batch host')
  }

  const group = host.object as import('three/webgpu').BundleGroup
  const geometry = new THREE.BoxGeometry()
  const material = new THREE.MeshBasicMaterial()
  const mesh = new THREE.InstancedMesh(geometry, material, 4)
  const successor = new THREE.InstancedMesh(geometry, material, 8)

  try {
    mesh.count = 2
    group.add(mesh)
    host.invalidate()
    const initial = group.version

    mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1, 2, 3))
    mesh.instanceMatrix.needsUpdate = true
    host.invalidate()
    const position = group.version

    mesh.count = 3
    host.invalidate()
    const count = group.version

    successor.count = 3
    group.remove(mesh)
    group.add(successor)
    host.invalidate()

    return {
      initial,
      position,
      count,
      replacement: group.version,
      static: group.static
    }
  } finally {
    geometry.dispose()
    material.dispose()
    mesh.dispose()
    successor.dispose()
    platform.dispose()
  }
}

/** Candidate platform uses the installed driver's own material and environment implementations. */
async function createHandoffPlatform(
  backend: 'webgl' | 'webgpu',
  retainDraws = false
) {
  const work = { conversions: 0, pipelines: 0, draws: 0, bundles: 0 }
  const platform =
    backend === 'webgpu'
      ? await createWebGPUPlatform(retainDraws)
      : {
          createDriver: () => {
            const renderer = new THREE.WebGLRenderer({
              antialias: true,
              alpha: false
            })

            renderer.toneMapping = THREE.ACESFilmicToneMapping

            return renderer
          }
        }

  if (!platform.createDriver) {
    throw new Error('Missing handoff driver')
  }

  const driver = platform.createDriver()

  platform.createDriver = () => driver
  let device: GPUDevice | undefined

  if (backend === 'webgpu') {
    const renderer = driver as unknown as import('three/webgpu').WebGPURenderer
    const native = renderer.backend as import('three/webgpu').WebGPUBackend

    device = native.device
    const pipeline = device.createRenderPipeline.bind(device)
    const pipelineAsync = device.createRenderPipelineAsync.bind(device)
    const draw = native.draw.bind(native)
    const createBundle = device.createRenderBundleEncoder.bind(device)

    device.createRenderBundleEncoder = (descriptor) => {
      work.bundles++

      return createBundle(descriptor)
    }

    const library = renderer.library as typeof renderer.library & {
      fromMaterial(
        source: THREE.Material
      ): import('three/webgpu').NodeMaterial | null
    }
    const convert = library.fromMaterial.bind(library)

    device.createRenderPipeline = (descriptor) => {
      work.pipelines++

      return pipeline(descriptor)
    }

    device.createRenderPipelineAsync = (descriptor) => {
      work.pipelines++

      return pipelineAsync(descriptor)
    }

    native.draw = (...args) => {
      work.draws++

      return draw(...args)
    }

    library.fromMaterial = (source) => {
      work.conversions++

      return convert(source)
    }
  }

  return { driver, device, work, platform }
}

/** Exercise the existing provider with a candidate driver before changing its owner. */
export async function probeRendererHandoff(
  backend: 'webgl' | 'webgpu',
  batchMeshes = true
) {
  const { driver, platform } = await createHandoffPlatform(backend)

  let depthPrograms = 0
  const materials = new Set<THREE.Material>()
  const render = driver.render.bind(driver)

  driver.render = (scene, camera) => {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) {
        return
      }

      for (const material of Array.isArray(object.material)
        ? object.material
        : [object.material]) {
        if (materials.has(material)) {
          continue
        }

        materials.add(material)
        const compile = material.onBeforeCompile

        material.onBeforeCompile = (shader, renderer) => {
          compile.call(material, shader, renderer)
          if (
            shader.fragmentShader.includes('triangleClipDepth') &&
            shader.fragmentShader.includes('gl_FragDepth = clamp(')
          ) {
            depthPrograms++
          }
        }
      }
    })
    render(scene, camera)
  }

  const engine = new ThreeEngine(platform, {
    batchMeshes,
    softwareShadowFallback: false,
    lighting: { ...DEFAULT_SPATIAL_LIGHTING, castShadows: false }
  })
  const host = document.createElement('div')
  const root = engine.initialize({
    host,
    width: 128,
    height: 128,
    resolution: 1,
    backgroundColor: 0xffffff
  }).root

  const add = (spatial: SpatialDescriptor) => {
    const object = engine.execute({
      type: 'create-object',
      requestId: 'renderer-handoff',
      objectType: spatial.kind === 'camera' ? 'container' : 'mesh',
      properties: { [SPATIAL_PROPERTY]: spatial }
    }).object

    if (!object) {
      throw new Error('Missing provider object')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })

    return object
  }

  try {
    add({
      kind: 'camera',
      position: [0, 0, 5],
      target: [0, 0, 0],
      fov: 40,
      near: 0.01,
      far: 100
    })
    const source: Extract<SpatialDescriptor, { kind: 'mesh' }> = {
      kind: 'mesh',
      position: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      shape: { kind: 'box', size: [2, 2, 1] },
      color: 0x247686,
      opacity: 1,
      roughness: 0.25,
      metalness: 0.35,
      wireframe: false,
      selectable: true
    }
    const object = add(source)

    engine.execute({ type: 'flush' })
    const canvas = document.createElement('canvas')

    canvas.width = canvas.height = 128
    const context = canvas.getContext('2d')

    if (!context) {
      throw new Error('Missing handoff image context')
    }

    context.drawImage(driver.domElement, 0, 0)
    const pixels = context.getImageData(0, 0, 128, 128).data
    const background = [...pixels.slice(0, 3)]
    let painted = 0

    for (let i = 0; i < pixels.length; i += 4) {
      if (
        background.some(
          (value, channel) => Math.abs(pixels[i + channel] - value) > 5
        )
      ) {
        painted++
      }
    }

    const hit = engine.query({ type: 'hit-test', point: { x: 64, y: 64 } })
    const physicalMaterials = [...materials].every(
      (material) => material instanceof THREE.MeshPhysicalMaterial
    )
    const initial = [...pixels]

    const read = () => {
      engine.execute({ type: 'flush' })
      context.clearRect(0, 0, 128, 128)
      context.drawImage(driver.domElement, 0, 0)

      return [...context.getImageData(0, 0, 128, 128).data]
    }

    const backgrounds = []

    for (const color of [0xffffff, 0x93aaa7, 0x101b29]) {
      driver.setClearColor(color, 1)
      const first = read()
      const repeated = read()

      backgrounds.push({
        expected: [(color >>> 16) & 255, (color >>> 8) & 255, color & 255],
        actual: first.slice(0, 3),
        repeated: repeated.slice(0, 3),
        stable: first.every((value, index) => value === repeated[index])
      })
    }

    driver.setClearColor(0xffffff, 1)
    let reflectionFailure: string | null = null
    let reflectedPixels = 0
    let restored = false
    let reflectedImage: string | null = null

    try {
      engine.execute({
        type: 'update-object',
        object,
        properties: {
          [SPATIAL_PROPERTY]: { ...source, environmentIntensity: 1 }
        }
      })
      const reflected = read()

      reflectedImage = canvas.toDataURL('image/png')
      for (let y = 30; y < 98; y++) {
        for (let x = 30; x < 98; x++) {
          const pixel = (y * 128 + x) * 4

          if (
            [0, 1, 2].some(
              (channel) =>
                Math.abs(
                  reflected[pixel + channel] - initial[pixel + channel]
                ) > 2
            )
          ) {
            reflectedPixels++
          }
        }
      }

      engine.execute({
        type: 'update-object',
        object,
        properties: { [SPATIAL_PROPERTY]: source }
      })
      const replay = read()

      restored = replay.every((value, index) => value === initial[index])
    } catch (error) {
      reflectionFailure = String(error)
    }

    return {
      backend,
      batchMeshes,
      backgrounds,
      reflectedPixels,
      restored,
      reflectedImage,
      depthPrograms,
      painted,
      background,
      pickedSource: hit.type === 'hit' && hit.target === object,
      physicalMaterials,
      reflectionFailure,
      image: canvas.toDataURL('image/png')
    }
  } finally {
    engine.destroy()
  }
}

/** Full-source provider proof, deliberately distinct from complete-App admission. */
export async function probeCompleteHandoff(input: {
  sources: Extract<SpatialDescriptor, { kind: 'mesh' }>[]
  camera: Extract<SpatialDescriptor, { kind: 'camera' }>
  width: number
  height: number
  exposedFace?: [number, number, number][]
  retainDraws?: boolean
}) {
  const { driver, platform, device, work } = await createHandoffPlatform(
    'webgpu',
    input.retainDraws ?? true
  )

  if (!device || !device.features.has('timestamp-query')) {
    driver.dispose()
    throw new Error('Native timestamp support is required')
  }

  const errors: string[] = []
  const matrixArrays = new Set<ArrayBufferLike>()
  const matrixTransfers: { offset: number; bytes: number }[] = []
  const writeBuffer = device.queue.writeBuffer.bind(device.queue)

  device.queue.writeBuffer = (buffer, offset, data, dataOffset = 0, size) => {
    const array = ArrayBuffer.isView(data) ? data.buffer : data

    if (matrixArrays.has(array)) {
      const unit =
        'BYTES_PER_ELEMENT' in data ? Number(data.BYTES_PER_ELEMENT) : 1

      matrixTransfers.push({
        offset,
        bytes: (size ?? data.byteLength / unit - dataOffset) * unit
      })
    }

    writeBuffer(buffer, offset, data, dataOffset, size)
  }

  device.addEventListener('uncapturederror', (event) =>
    errors.push(event.error.message)
  )
  let world: THREE.Scene | undefined
  const render = driver.render.bind(driver)

  driver.render = (scene, camera) => {
    if (camera instanceof THREE.PerspectiveCamera) {
      world = scene
    }

    render(scene, camera)
  }

  const engine = new ThreeEngine(platform, {
    batchMeshes: true,
    softwareShadowFallback: false,
    lighting: { ...DEFAULT_SPATIAL_LIGHTING, castShadows: false }
  })
  const root = engine.initialize({
    host: document.createElement('div'),
    width: input.width,
    height: input.height,
    resolution: 1,
    backgroundColor: 0xe6ecec
  }).root
  const queries = device.createQuerySet({ type: 'timestamp', count: 32 })
  const queryBuffer = device.createBuffer({
    size: 256,
    usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC
  })
  const readback = device.createBuffer({
    size: 256,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
  })

  const marker = device.createBuffer({
    size: 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
  })
  const markerRead = device.createBuffer({
    size: 4,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
  })
  const markerPipeline = await device.createComputePipelineAsync({
    layout: 'auto',
    compute: {
      module: device.createShaderModule({
        code: `
      @group(0) @binding(0) var<storage, read_write> count:atomic<u32>;
      @compute @workgroup_size(1) fn mark() { atomicAdd(&count, 1u); }
    `
      }),
      entryPoint: 'mark'
    }
  })
  const markerBindings = device.createBindGroup({
    layout: markerPipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: marker } }]
  })

  const mark = (index: number) => {
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass({
      timestampWrites: { querySet: queries, beginningOfPassWriteIndex: index }
    })

    // Empty passes may be elided by the backend and cannot prove a timestamp.
    pass.setPipeline(markerPipeline)
    pass.setBindGroup(0, markerBindings)
    pass.dispatchWorkgroups(1)
    pass.end()
    device.queue.submit([encoder.finish()])
  }

  const add = (spatial: SpatialDescriptor) => {
    const object = engine.execute({
      type: 'create-object',
      requestId: 'complete-handoff',
      objectType: spatial.kind === 'camera' ? 'container' : 'mesh',
      properties: { [SPATIAL_PROPERTY]: spatial }
    }).object

    if (!object) {
      throw new Error('Missing source handle')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })

    return object
  }

  const image = document.createElement('canvas')

  image.width = input.width
  image.height = input.height
  const context = image.getContext('2d', { willReadFrequently: true })

  if (!context) {
    throw new Error('Missing full-source capture context')
  }

  try {
    const cameraHandle = add(input.camera)
    const handles = input.sources.map(add)
    let camera = input.camera

    const draw = () => {
      engine.execute({
        type: 'update-object',
        object: cameraHandle,
        properties: {
          [`${SPATIAL_PROPERTY}.position`]: camera.position,
          [`${SPATIAL_PROPERTY}.target`]: camera.target,
          [`${SPATIAL_PROPERTY}.up`]: camera.up ?? [0, 1, 0]
        }
      })
      engine.execute({ type: 'flush' })
    }

    for (let i = 0; i < 8; i++) {
      draw()
    }

    await device.queue.onSubmittedWorkDone()
    const attributes = new Map<THREE.BufferAttribute, number>()
    const batches: THREE.InstancedMesh[] = []

    world?.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        const position = object.geometry.getAttribute('position')

        if (position instanceof THREE.BufferAttribute) {
          attributes.set(position, position.version)
        }
      }

      if (object instanceof THREE.InstancedMesh) {
        batches.push(object)
        attributes.set(object.instanceMatrix, object.instanceMatrix.version)
        matrixArrays.add(object.instanceMatrix.array.buffer)
      }
    })
    const cpuSamples: number[] = []
    const frameWork: (typeof work)[] = []
    const surfaces: { inspected: number; speckles: number; mode: number }[] = []

    const capture = () => {
      context.clearRect(0, 0, input.width, input.height)
      context.drawImage(driver.domElement, 0, 0)

      return context.getImageData(0, 0, input.width, input.height).data
    }

    for (let frame = 0; frame < 16; frame++) {
      camera = orbitSpatialCamera(camera, 0.03, 0.025)
      const beforeWork = { ...work }
      const started = performance.now()

      mark(frame * 2)
      draw()
      mark(frame * 2 + 1)
      cpuSamples.push(performance.now() - started)
      frameWork.push({
        conversions: work.conversions - beforeWork.conversions,
        pipelines: work.pipelines - beforeWork.pipelines,
        draws: work.draws - beforeWork.draws,
        bundles: work.bundles - beforeWork.bundles
      })
      if (input.exposedFace) {
        const data = capture()

        await device.queue.onSubmittedWorkDone()
        const projection = new THREE.PerspectiveCamera(
          camera.fov,
          input.width / input.height,
          camera.near,
          camera.far
        )

        projection.position.fromArray(camera.position)
        projection.up.fromArray(camera.up ?? [0, 1, 0])
        projection.lookAt(new THREE.Vector3().fromArray(camera.target))
        projection.updateMatrixWorld()
        const quad = input.exposedFace.map((point) => {
          const value = new THREE.Vector3().fromArray(point).project(projection)

          return [
            ((value.x + 1) * input.width) / 2,
            ((1 - value.y) * input.height) / 2
          ]
        })
        const counts = new Map<number, number>()
        let inspected = 0

        for (let y = 0; y < input.height; y++) {
          for (let x = 0; x < input.width; x++) {
            let sign = 0
            let inside = true

            for (let edge = 0; edge < quad.length; edge++) {
              const a = quad[edge],
                b = quad[(edge + 1) % quad.length]
              const cross =
                (b[0] - a[0]) * (y + 0.5 - a[1]) -
                (b[1] - a[1]) * (x + 0.5 - a[0])

              if (
                Math.abs(cross) / Math.hypot(b[0] - a[0], b[1] - a[1]) < 2 ||
                (sign && Math.sign(cross) !== sign)
              ) {
                inside = false
                break
              }

              sign = Math.sign(cross)
            }

            if (inside) {
              const value = data[(y * input.width + x) * 4]

              counts.set(value, (counts.get(value) ?? 0) + 1)
              inspected++
            }
          }
        }

        const mode = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
        const speckles = [...counts].reduce(
          (sum, [value, count]) =>
            sum + (Math.abs(value - mode) > 4 ? count : 0),
          0
        )

        surfaces.push({ inspected, speckles, mode })
      }
    }

    const encoder = device.createCommandEncoder()

    encoder.resolveQuerySet(queries, 0, 32, queryBuffer, 0)
    encoder.copyBufferToBuffer(queryBuffer, 0, readback, 0, 256)
    encoder.copyBufferToBuffer(marker, 0, markerRead, 0, 4)
    device.queue.submit([encoder.finish()])
    await readback.mapAsync(GPUMapMode.READ)
    const stamps = new BigUint64Array(readback.getMappedRange().slice(0))

    readback.unmap()
    await markerRead.mapAsync(GPUMapMode.READ)
    const markers = new Uint32Array(markerRead.getMappedRange())[0]

    markerRead.unmap()
    const gpuSamples = Array.from(
      { length: 16 },
      (_, index) => Number(stamps[index * 2 + 1] - stamps[index * 2]) / 1e6
    )
    const cameraUploadChanges = [...attributes].filter(
      ([attribute, version]) => attribute.version !== version
    ).length
    const cameraMatrixUploadBytes = matrixTransfers.reduce(
      (sum, transfer) => sum + transfer.bytes,
      0
    )
    const matrixWrites: number[] = []

    for (const mesh of batches) {
      const write = mesh.setMatrixAt.bind(mesh)

      mesh.setMatrixAt = (index, matrix) => {
        matrixWrites.push(index)
        write(index, matrix)
      }
    }

    let selected: { index: number; point: { x: number; y: number } } | undefined

    for (let row = 1; row < 10 && !selected; row++) {
      for (let col = 1; col < 10 && !selected; col++) {
        const point = {
          x: (input.width * col) / 10,
          y: (input.height * row) / 10
        }
        const hit = engine.query({ type: 'hit-test', point })
        const index =
          hit.type === 'hit' && hit.target ? handles.indexOf(hit.target) : -1

        if (index >= 0) {
          selected = { index, point }
        }
      }
    }

    if (!selected) {
      throw new Error('No full-source member could be picked')
    }

    draw()
    const before = [...capture()]
    const member = input.sources[selected.index]
    const object = handles[selected.index]

    const beforeEditDraws = work.draws
    const beforeEditBundles = work.bundles
    const beforeEditTransfers = matrixTransfers.length

    engine.execute({
      type: 'update-object',
      object,
      properties: {
        [`${SPATIAL_PROPERTY}.position`]: [
          member.position[0] + 1,
          member.position[1],
          member.position[2]
        ]
      }
    })
    draw()
    const edited = capture()
    const changedPixels = before.reduce(
      (count, value, index) => count + Number(value !== edited[index]),
      0
    )
    const editWrites = matrixWrites.length
    const editMatrixTransfers = matrixTransfers.slice(beforeEditTransfers)
    const beforeReplayTransfers = matrixTransfers.length
    const editDraws = work.draws - beforeEditDraws
    const beforeReplayDraws = work.draws
    const editBundles = work.bundles - beforeEditBundles
    const beforeReplayBundles = work.bundles

    engine.execute({
      type: 'update-object',
      object,
      properties: { [`${SPATIAL_PROPERTY}.position`]: member.position }
    })
    draw()
    const replay = capture()

    await device.queue.onSubmittedWorkDone()
    const restored = before.every((value, index) => value === replay[index])
    const hit = engine.query({ type: 'hit-test', point: selected.point })

    const percentile = (values: number[], fraction: number) =>
      [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]

    return {
      members: handles.length,
      markers,
      batches: batches.length,
      width: input.width,
      height: input.height,
      gpuSamples,
      cpuSamples,
      frameWork,
      gpuMs: percentile(gpuSamples, 0.5),
      gpuP95Ms: percentile(gpuSamples, 0.95),
      cpuMs: percentile(cpuSamples, 0.5),
      cameraUploadChanges,
      cameraMatrixUploadBytes,
      editMatrixTransfers,
      replayMatrixTransfers: matrixTransfers.slice(beforeReplayTransfers),
      changedPixels,
      editWrites,
      replayWrites: matrixWrites.length - editWrites,
      editDraws,
      editBundles,
      replayBundles: work.bundles - beforeReplayBundles,
      replayDraws: work.draws - beforeReplayDraws,
      pickedSource: hit.type === 'hit' && hit.target === object,
      restored,
      surfaces,
      errors,
      image: image.toDataURL('image/png')
    }
  } finally {
    queries.destroy()
    queryBuffer.destroy()
    readback.destroy()
    marker.destroy()
    markerRead.destroy()
    device.queue.writeBuffer = writeBuffer
    engine.destroy()
  }
}
