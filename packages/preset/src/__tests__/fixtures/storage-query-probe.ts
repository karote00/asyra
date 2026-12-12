import { exactVisibleFaces } from './exact-visibility.js'
import * as THREE from 'three'
import { certifyConvexSource } from './convex-source.js'
import { inspectStorageQuery } from './storage-query-diagnostic.js'
import {
  prepareMeshes,
  type TriangleMesh,
  type ProbeCamera
} from './general-mesh.js'
import { packVisibilityTriangles } from './visibility-hierarchy.js'
import {
  vertexDepthFace,
  resolvePixel,
  type ProjectedFace
} from './general-coverage-reference.js'
import {
  storagePrefixShader,
  storageAdmissionShader,
  storageScatterShader,
  storageProjectionShader,
  storageRasterShader,
  storageSimpleShader
} from './storage-visibility-shader.js'

export async function probeStorageQuery(input: {
  sources: TriangleMesh[]
  views: ProbeCamera[]
  width: number
  height: number
  resolveSimple?: boolean
  reference?: boolean
  inspectComplexity?: boolean
  sampleFrames?: 1 | 16
  measureAdmission?: boolean
  admissionBytes?: number
}) {
  const measuredFrames = input.sampleFrames ?? 1

  if (measuredFrames !== 1 && measuredFrames !== 16) {
    throw new Error('Invalid storage query measurement budget')
  }

  const warmFrames = measuredFrames === 16 ? 8 : 1
  const admissionBytes = input.admissionBytes ?? 32 * 1024 * 1024

  if (
    !Number.isInteger(admissionBytes) ||
    admissionBytes < 4 ||
    admissionBytes > 32 * 1024 * 1024 ||
    admissionBytes % 4
  ) {
    throw new Error('Invalid admission workspace budget')
  }

  const percentile = (values: readonly number[], fraction: number) =>
    [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]

  const preparationStart = performance.now()
  const prepared = prepareMeshes(input.sources)
  const packed = packVisibilityTriangles(
    prepared.meshes.map((mesh) => ({
      positions: mesh.world,
      indices: mesh.indices,
      color: mesh.color
    }))
  )
  const certificates = prepared.meshes.map((mesh) =>
    certifyConvexSource(mesh.world, mesh.indices)
  )
  const meshBounds = new Float32Array(certificates.length * 8)
  const sourceOwners = new Uint32Array(prepared.triangles)
  const sourceBoundaries = new Uint32Array(prepared.triangles)
  let sourceTriangle = 0

  certificates.forEach((certificate, index) => {
    if (certificate.direction) {
      meshBounds.set(
        [
          ...certificate.bounds.slice(0, 3),
          certificate.direction,
          ...certificate.bounds.slice(3),
          0
        ],
        index * 8
      )
    }

    sourceOwners.fill(
      index,
      sourceTriangle,
      sourceTriangle + prepared.meshes[index].indices.length / 3
    )
    sourceBoundaries.set(
      prepared.meshes[index].topology.boundaryMasks,
      sourceTriangle
    )
    sourceTriangle += prepared.meshes[index].indices.length / 3
  })
  const preparationMs = performance.now() - preparationStart
  let end = 0
  const sourceEnds = prepared.meshes.map(
    (mesh) => (end += mesh.indices.length / 3)
  )
  const adapter = await navigator.gpu?.requestAdapter({
    powerPreference: 'high-performance'
  })

  if (!adapter || !adapter.features.has('timestamp-query')) {
    throw new Error('Native storage and timestamp support required')
  }

  const pixels = input.width * input.height,
    faceCount = prepared.triangles * 3

  if (pixels > 4096 * 1024 || faceCount > 4096 * 1024) {
    throw new Error('Storage prefix viewport exceeds bounded workspace')
  }

  const nodeCapacity = Math.min(16777216, Math.max(65536, pixels * 8))
  const largestBuffer = Math.max(
    faceCount * 128,
    nodeCapacity * 4,
    packed.triangles.byteLength
  )
  const device = await adapter.requestDevice({
    requiredFeatures: ['timestamp-query'],
    requiredLimits: {
      maxStorageBufferBindingSize: Math.max(134217728, largestBuffer),
      maxBufferSize: Math.max(268435456, largestBuffer)
    }
  })
  const buffers: GPUBuffer[] = [],
    textures: GPUTexture[] = [],
    frames = []
  const errors: string[] = []
  let failure: string | null = null

  const buffer = (size: number, usage: GPUBufferUsageFlags) => {
    const result = device.createBuffer({
      size: Math.max(4, Math.ceil(size / 4) * 4),
      usage
    })

    buffers.push(result)

    return result
  }

  const readback = (size: number) =>
    buffer(size, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST)

  const storage = (size: number) =>
    buffer(
      size,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
    )

  const texture = (format: GPUTextureFormat, usage: GPUTextureUsageFlags) => {
    const result = device.createTexture({
      size: [input.width, input.height],
      format,
      usage
    })

    textures.push(result)

    return result
  }

  const read = async (source: GPUBuffer) => {
    await source.mapAsync(GPUMapMode.READ)
    const bytes = source.getMappedRange().slice(0)

    source.unmap()

    return bytes
  }

  const queryCount = input.resolveSimple ? 16 : 14
  const queryBytes = queryCount * 8
  const querySet = device.createQuerySet({
    type: 'timestamp',
    count: queryCount
  })

  device.addEventListener('uncapturederror', (event) =>
    errors.push(event.error.message)
  )
  try {
    const source = storage(packed.triangles.byteLength),
      faces = storage(faceCount * 128),
      visible = storage(faceCount * 4)
    const owners = storage(sourceOwners.byteLength),
      bounds = storage(meshBounds.byteLength),
      eligibility = storage(certificates.length * 4)
    const sourceEdges = storage(sourceBoundaries.byteLength),
      projectedEdges = storage(faceCount * 4)
    const admissionWork = storage(12),
      admissionWorkRead = readback(12)
    const rectangles = storage(faceCount * 16),
      rectangleCounts = storage(faceCount * 4),
      rectangleHeads = storage(faceCount * 4),
      rectangleOffsets = storage(Math.ceil(faceCount / 1024) * 4),
      admissionBits = storage(admissionBytes),
      rectangleAllocation = buffer(
        16,
        GPUBufferUsage.STORAGE |
          GPUBufferUsage.UNIFORM |
          GPUBufferUsage.COPY_SRC
      ),
      rectangleRead = readback(8)

    const scanParameters = (items: number, capacity: number) => {
      const result = buffer(
        16,
        GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      )

      device.queue.writeBuffer(
        result,
        0,
        new Uint32Array([items, capacity, 0, 0])
      )

      return result
    }

    const pixelScanParameters = scanParameters(pixels, nodeCapacity),
      rectangleScanParameters = scanParameters(faceCount, admissionBytes / 4)
    const eligibilityRead = readback(certificates.length * 4)
    const parameters = buffer(
      96,
      GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    )
    const indirect = buffer(
      20,
      GPUBufferUsage.STORAGE |
        GPUBufferUsage.INDIRECT |
        GPUBufferUsage.COPY_DST |
        GPUBufferUsage.COPY_SRC
    )
    const heads = storage(pixels * 4),
      nodes = storage(nodeCapacity * 4),
      allocation = storage(8),
      counts = storage(pixels * 4),
      offsets = storage(Math.ceil(pixels / 1024) * 4)
    const indices = new Uint16Array([
      0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0
    ])
    const index = buffer(
      indices.byteLength,
      GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST
    )

    device.queue.writeBuffer(index, 0, indices)
    device.queue.writeBuffer(source, 0, packed.triangles)
    device.queue.writeBuffer(owners, 0, sourceOwners)
    device.queue.writeBuffer(sourceEdges, 0, sourceBoundaries)
    device.queue.writeBuffer(bounds, 0, meshBounds)
    device.queue.writeBuffer(indirect, 0, new Uint32Array([15, 0, 0, 0, 0]))
    const depth = texture(
      'depth32float',
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
    )
    const covering = texture(
      'r32uint',
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
    )
    const empty = texture('r8unorm', GPUTextureUsage.RENDER_ATTACHMENT)
    const projectionModule = device.createShaderModule({
      code: storageProjectionShader
    })
    const rasterModule = device.createShaderModule({
      code: storageRasterShader
    })

    const prefixModule = device.createShaderModule({
      code: storagePrefixShader
    })

    for (const module of [projectionModule, rasterModule, prefixModule]) {
      const compilation = await module.getCompilationInfo()
      const failures = compilation.messages.filter(
        (message) => message.type === 'error'
      )

      if (failures.length) {
        throw new Error(
          failures
            .slice(0, 5)
            .map(
              (message) =>
                `${message.lineNum}:${message.linePos} ${message.message}`
            )
            .join('\n')
        )
      }
    }

    const projection = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: projectionModule, entryPoint: 'project' }
    })
    const rectangleModule = device.createShaderModule({
      code: storageAdmissionShader
    })
    const prepareRectangles = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: rectangleModule, entryPoint: 'prepare' }
    })
    const admission = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: projectionModule, entryPoint: 'admitMeshes' }
    })
    const occlusion = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: rasterModule, entryPoint: 'vertexMain' },
      fragment: {
        module: rasterModule,
        entryPoint: 'depthMain',
        targets: [{ format: 'r32uint' }]
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'greater-equal'
      }
    })
    const counting = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: rasterModule, entryPoint: 'vertexMain' },
      fragment: {
        module: rasterModule,
        entryPoint: 'countMain',
        constants: {
          measureAdmission: Number(input.measureAdmission === true)
        },
        targets: [{ format: 'r8unorm', writeMask: 0 }]
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' }
    })
    const scatterModule = device.createShaderModule({
      code: storageScatterShader
    })
    const gathering = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: scatterModule, entryPoint: 'scatter' }
    })

    const scanPixels = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: prefixModule, entryPoint: 'scanPixels' }
    })
    const scanBlocks = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: prefixModule, entryPoint: 'scanBlocks' }
    })

    const bind = (
      pipeline: GPUComputePipeline | GPURenderPipeline,
      entries: GPUBindGroupEntry[]
    ) =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries
      })

    const entry = (binding: number, source: GPUBuffer) => ({
      binding,
      resource: { buffer: source }
    })

    const projectionBindings = bind(projection, [
      entry(0, parameters),
      entry(1, source),
      entry(2, faces),
      entry(3, visible),
      entry(4, indirect),
      entry(5, owners),
      entry(6, eligibility),
      entry(8, sourceEdges),
      entry(9, projectedEdges)
    ])
    const admissionBindings = bind(admission, [
      entry(0, parameters),
      entry(6, eligibility),
      entry(7, bounds)
    ])
    const occlusionBindings = bind(occlusion, [
      entry(0, parameters),
      entry(1, faces),
      entry(2, visible),
      entry(11, rectangles),
      entry(12, rectangleHeads),
      entry(13, rectangleOffsets)
    ])
    const countBindings = bind(counting, [
      entry(0, parameters),
      entry(1, faces),
      entry(2, visible),
      { binding: 3, resource: depth.createView() },
      { binding: 9, resource: covering.createView() },
      entry(7, counts),
      entry(10, admissionWork),
      entry(11, rectangles),
      entry(12, rectangleHeads),
      entry(13, rectangleOffsets),
      entry(14, admissionBits)
    ])
    const scanPixelBindings = bind(scanPixels, [
      entry(0, pixelScanParameters),
      entry(1, counts),
      entry(2, heads),
      entry(3, offsets)
    ])
    const scanBlockBindings = bind(scanBlocks, [
      entry(0, pixelScanParameters),
      entry(3, offsets),
      entry(4, allocation)
    ])
    const gatheringBindings = bind(gathering, [
      entry(0, parameters),
      entry(1, rectangles),
      entry(2, rectangleHeads),
      entry(3, rectangleOffsets),
      entry(4, rectangleAllocation),
      entry(5, admissionBits),
      entry(6, heads),
      entry(7, offsets),
      entry(8, counts),
      entry(9, nodes)
    ])
    const rectangleBindings = bind(prepareRectangles, [
      entry(0, parameters),
      entry(1, faces),
      entry(2, visible),
      entry(3, indirect),
      entry(4, rectangles),
      entry(5, rectangleCounts)
    ])
    const rectangleScanBindings = bind(scanPixels, [
      entry(0, rectangleScanParameters),
      entry(1, rectangleCounts),
      entry(2, rectangleHeads),
      entry(3, rectangleOffsets)
    ])
    const rectangleBlockBindings = bind(scanBlocks, [
      entry(0, rectangleScanParameters),
      entry(3, rectangleOffsets),
      entry(4, rectangleAllocation)
    ])
    const integration = input.resolveSimple ? storage(48 + pixels * 16) : null
    const integrationRead = integration
      ? readback(input.reference ? integration.size : 48)
      : null
    const integrationPipeline = integration
      ? await device.createComputePipelineAsync({
          layout: 'auto',
          compute: {
            module: device.createShaderModule({ code: storageSimpleShader }),
            entryPoint: 'integrate'
          }
        })
      : null
    const integrationBindings =
      integrationPipeline && integration
        ? bind(
            integrationPipeline,
            [
              parameters,
              faces,
              heads,
              nodes,
              counts,
              offsets,
              owners,
              eligibility,
              integration
            ].map((value, index) => entry(index, value))
          )
        : null

    const queryResolve = buffer(
        queryBytes,
        GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC
      ),
      queryRead = readback(queryBytes * measuredFrames)
    const allocationRead = readback(8),
      countRead = readback(pixels * 4),
      drawRead = readback(20)
    const inspect = input.reference === true

    if (inspect && pixels > 65536) {
      throw new Error(
        'Source-query microscope exceeds bounded CPU reference size'
      )
    }

    const faceRead = inspect ? readback(faceCount * 128) : null,
      offsetRead = inspect ? readback(Math.ceil(pixels / 1024) * 4) : null,
      headRead = inspect ? readback(pixels * 4) : null,
      nodeRead = inspect ? readback(nodeCapacity * 4) : null

    for (let frame = 0; frame < input.views.length; frame++) {
      const view = input.views[frame]
      const camera = new THREE.PerspectiveCamera(
        view.fov,
        input.width / input.height,
        view.near,
        view.far
      )

      camera.position.fromArray(view.position)
      camera.up.fromArray(view.up ?? [0, 1, 0])
      camera.lookAt(new THREE.Vector3().fromArray(view.target))
      camera.updateMatrixWorld()
      const matrix = new THREE.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse
      )
      const values = new ArrayBuffer(96),
        floats = new Float32Array(values),
        integers = new Uint32Array(values)

      floats.set(matrix.elements)
      floats.set([input.width, input.height, view.near, view.far], 16)
      integers[20] = prepared.triangles
      integers[21] = nodeCapacity
      floats[22] = 0.5 + 1 / 16
      integers[23] = certificates.length
      device.queue.writeBuffer(parameters, 0, values)

      const timestamp = (start: number) => ({
        querySet,
        beginningOfPassWriteIndex: start,
        endOfPassWriteIndex: start + 1
      })

      let rasterDraws = 0

      const encode = (measurement: number | null, copy: boolean) => {
        const encoder = device.createCommandEncoder()
        const measured = measurement !== null

        const drawHull = (pass: GPURenderPassEncoder) => {
          if (measurement === measuredFrames - 1) {
            rasterDraws++
          }

          pass.drawIndexedIndirect(indirect, 0)
        }

        const admissionPass = encoder.beginComputePass({
          timestampWrites: measured ? timestamp(10) : undefined
        })

        admissionPass.setPipeline(admission)
        admissionPass.setBindGroup(0, admissionBindings)
        admissionPass.dispatchWorkgroups(Math.ceil(certificates.length / 64))
        admissionPass.end()
        encoder.clearBuffer(indirect, 4, 4)
        encoder.clearBuffer(heads)
        encoder.clearBuffer(counts)
        encoder.clearBuffer(allocation)
        encoder.clearBuffer(admissionWork)
        encoder.clearBuffer(rectangleCounts)
        encoder.clearBuffer(admissionBits)
        const projectionPass = encoder.beginComputePass({
          timestampWrites: measured ? timestamp(0) : undefined
        })

        projectionPass.setPipeline(projection)
        projectionPass.setBindGroup(0, projectionBindings)
        projectionPass.dispatchWorkgroups(Math.ceil(prepared.triangles / 64))
        projectionPass.end()
        const rectanglePass = encoder.beginComputePass({
          timestampWrites: measured ? timestamp(12) : undefined
        })

        rectanglePass.setPipeline(prepareRectangles)
        rectanglePass.setBindGroup(0, rectangleBindings)
        rectanglePass.dispatchWorkgroups(Math.ceil(faceCount / 64))
        rectanglePass.setPipeline(scanPixels)
        rectanglePass.setBindGroup(0, rectangleScanBindings)
        rectanglePass.dispatchWorkgroups(Math.ceil(faceCount / 1024))
        rectanglePass.setPipeline(scanBlocks)
        rectanglePass.setBindGroup(0, rectangleBlockBindings)
        rectanglePass.dispatchWorkgroups(1)
        rectanglePass.end()
        const depthPass = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: covering.createView(),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [0, 0, 0, 0]
            }
          ],
          depthStencilAttachment: {
            view: depth.createView(),
            depthClearValue: 0,
            depthLoadOp: 'clear',
            depthStoreOp: 'store'
          },
          timestampWrites: measured ? timestamp(2) : undefined
        })

        depthPass.setPipeline(occlusion)
        depthPass.setBindGroup(0, occlusionBindings)
        depthPass.setIndexBuffer(index, 'uint16')
        drawHull(depthPass)
        depthPass.end()
        const countPass = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: empty.createView(),
              loadOp: 'clear',
              storeOp: 'discard',
              clearValue: [0, 0, 0, 0]
            }
          ],
          timestampWrites: measured ? timestamp(4) : undefined
        })

        countPass.setPipeline(counting)
        countPass.setBindGroup(0, countBindings)
        countPass.setIndexBuffer(index, 'uint16')
        drawHull(countPass)
        countPass.end()
        const prefixPass = encoder.beginComputePass({
          timestampWrites: measured ? timestamp(6) : undefined
        })

        prefixPass.setPipeline(scanPixels)
        prefixPass.setBindGroup(0, scanPixelBindings)
        prefixPass.dispatchWorkgroups(Math.ceil(pixels / 1024))
        prefixPass.setPipeline(scanBlocks)
        prefixPass.setBindGroup(0, scanBlockBindings)
        prefixPass.dispatchWorkgroups(1)
        prefixPass.end()
        const gatherPass = encoder.beginComputePass({
          timestampWrites: measured ? timestamp(8) : undefined
        })

        gatherPass.setPipeline(gathering)
        gatherPass.setBindGroup(0, gatheringBindings)
        gatherPass.dispatchWorkgroups(Math.ceil(admissionBytes / 4 / 256))
        gatherPass.end()
        if (integration && integrationPipeline && integrationBindings) {
          encoder.clearBuffer(integration, 0, 48)
          const pass = encoder.beginComputePass({
            timestampWrites: measured ? timestamp(14) : undefined
          })

          pass.setPipeline(integrationPipeline)
          pass.setBindGroup(0, integrationBindings)
          pass.dispatchWorkgroups(Math.ceil(pixels / 64))
          pass.end()
          if (copy && integrationRead) {
            encoder.copyBufferToBuffer(
              integration,
              0,
              integrationRead,
              0,
              integrationRead.size
            )
          }
        }

        if (measurement !== null) {
          encoder.resolveQuerySet(querySet, 0, queryCount, queryResolve, 0)
          encoder.copyBufferToBuffer(
            queryResolve,
            0,
            queryRead,
            measurement * queryBytes,
            queryBytes
          )
        }

        if (copy) {
          encoder.copyBufferToBuffer(
            rectangleAllocation,
            0,
            rectangleRead,
            0,
            8
          )
          encoder.copyBufferToBuffer(admissionWork, 0, admissionWorkRead, 0, 12)
          encoder.copyBufferToBuffer(allocation, 0, allocationRead, 0, 8)
          encoder.copyBufferToBuffer(counts, 0, countRead, 0, pixels * 4)
          encoder.copyBufferToBuffer(indirect, 0, drawRead, 0, 20)
          encoder.copyBufferToBuffer(
            eligibility,
            0,
            eligibilityRead,
            0,
            certificates.length * 4
          )
          if (faceRead && headRead && nodeRead && offsetRead) {
            encoder.copyBufferToBuffer(
              offsets,
              0,
              offsetRead,
              0,
              Math.ceil(pixels / 1024) * 4
            )
            encoder.copyBufferToBuffer(faces, 0, faceRead, 0, faceCount * 128)
            encoder.copyBufferToBuffer(heads, 0, headRead, 0, pixels * 4)
            encoder.copyBufferToBuffer(nodes, 0, nodeRead, 0, nodeCapacity * 4)
          }
        }

        return encoder.finish()
      }

      const submissions: number[] = []

      for (let sample = -warmFrames; sample < measuredFrames; sample++) {
        const submitted = performance.now()

        device.queue.submit([
          encode(sample < 0 ? null : sample, sample === measuredFrames - 1)
        ])
        if (sample >= 0) {
          submissions.push(performance.now() - submitted)
        }

        await device.queue.onSubmittedWorkDone()
        if (errors.length) {
          throw new Error(errors.join('\n'))
        }
      }

      const submissionMs = percentile(submissions, 0.5)

      const [
        timeBytes,
        allocationBytes,
        countBytes,
        drawBytes,
        eligibilityBytes,
        admissionWorkBytes,
        rectangleBytes
      ] = await Promise.all([
        read(queryRead),
        read(allocationRead),
        read(countRead),
        read(drawRead),
        read(eligibilityRead),
        read(admissionWorkRead),
        read(rectangleRead)
      ])
      const times = new BigUint64Array(timeBytes),
        allocated = new Uint32Array(allocationBytes),
        pixelCounts = new Uint32Array(countBytes),
        draw = new Uint32Array(drawBytes)
      const cacheAllocation = new Uint32Array(rectangleBytes)
      const cacheFaults = new Uint32Array(admissionWorkBytes)[2]

      if (cacheAllocation[1] || cacheFaults) {
        throw new Error(
          `Admission workspace overflow or invalid address: at least ${cacheAllocation[0] * 4} bytes, budget ${admissionBytes}, faults ${cacheFaults}`
        )
      }

      const samples = (begin: number, end: number) =>
        Array.from(
          { length: measuredFrames },
          (_, sample) =>
            Number(
              times[sample * queryCount + end] -
                times[sample * queryCount + begin]
            ) / 1e6
        )

      const costs = [0, 2, 4, 6, 8].map((index) =>
        percentile(samples(index, index + 1), 0.5)
      )
      const gpuSamples = samples(10, input.resolveSimple ? 15 : 9)
      const histogram: Record<string, number> = {}
      let references = 0,
        maximumCandidates = 0

      for (const count of pixelCounts) {
        histogram[count] = (histogram[count] ?? 0) + 1
        references += count
        maximumCandidates = Math.max(maximumCandidates, count)
      }

      const integrationBytes = integrationRead
        ? await read(integrationRead)
        : null
      const statistics = integrationBytes
        ? new Uint32Array(integrationBytes, 0, 12)
        : null
      const simple = statistics
        ? {
            empty: statistics[0],
            single: statistics[1],
            convex: statistics[2],
            uniform: statistics[8],
            resolved:
              statistics[0] + statistics[1] + statistics[2] + statistics[8],
            unresolved: statistics[3],
            invalid: statistics[4],
            resolvedReferences: statistics[5],
            unresolvedReferences: statistics[6],
            clippedFaces: statistics[7],
            gpuMs: percentile(samples(14, 15), 0.5)
          }
        : null
      let completeness: null | ReturnType<typeof checkQuery> = null

      if (
        faceRead &&
        headRead &&
        nodeRead &&
        offsetRead &&
        allocated[1] === 0
      ) {
        const [faceBytes, headBytes, nodeBytes, offsetBytes] =
          await Promise.all([
            read(faceRead),
            read(headRead),
            read(nodeRead),
            read(offsetRead)
          ])

        completeness = checkQuery(
          new Float32Array(faceBytes),
          new Uint32Array(headBytes).map(
            (value, index) =>
              value + new Uint32Array(offsetBytes)[Math.floor(index / 1024)]
          ),
          new Uint32Array(nodeBytes),
          pixelCounts,
          input.width,
          input.height,
          allocated[0],
          integrationBytes ? new Float32Array(integrationBytes, 48) : undefined
        )
      }

      const complexity =
        input.inspectComplexity && frame === 0
          ? await inspectStorageQuery(
              device,
              { faces, heads, nodes, counts, offsets, projectedEdges },
              pixelCounts,
              input.width,
              sourceEnds
            )
          : null

      frames.push({
        simple,
        complexity,
        frame,
        rasterDraws,
        projectionMs: costs[0],
        occlusionMs: costs[1],
        countMs: costs[2],
        prefixMs: costs[3],
        gatherMs: costs[4],
        admissionMs: percentile(samples(10, 11), 0.5),
        admissionPreparationMs: percentile(samples(12, 13), 0.5),
        admissionCacheBytes: cacheAllocation[0] * 4,
        gpuMs: percentile(gpuSamples, 0.5),
        gpuP95Ms: percentile(gpuSamples, 0.95),
        gpuSamples,
        admissionCalls: Array.from(
          new Uint32Array(admissionWorkBytes).slice(0, 2)
        ),
        eligibleMeshes: new Int32Array(eligibilityBytes).filter(
          (direction) => direction !== 0
        ).length,
        submissionMs,
        drawInstances: draw[1],
        allocated: allocated[0],
        overflow: allocated[1],
        references,
        maximumCandidates,
        histogram,
        sourceUploadBytes:
          frame === 0
            ? packed.triangles.byteLength +
              sourceOwners.byteLength +
              sourceBoundaries.byteLength +
              meshBounds.byteLength
            : 0,
        parameterUploadBytes: 96,
        completeness
      })
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
  } finally {
    querySet.destroy()
    buffers.forEach((buffer) => buffer.destroy())
    textures.forEach((texture) => texture.destroy())
    device.destroy()
  }

  return {
    failure,
    device: {
      vendor: adapter.info.vendor,
      architecture: adapter.info.architecture
    },
    members: input.sources.length,
    triangles: prepared.triangles,
    width: input.width,
    height: input.height,
    nodeCapacity,
    allocatedBufferBytes: buffers.reduce((sum, buffer) => sum + buffer.size, 0),
    preparationMs,
    topologyPreparations: prepared.topologyPreparations,
    topologyFacesPrepared: prepared.topologyFacesPrepared,
    planarPatches: prepared.meshes.reduce(
      (sum, mesh) => sum + mesh.topology.patches.length,
      0
    ),
    planarBoundaryEdges: prepared.meshes.reduce(
      (sum, mesh) =>
        sum +
        mesh.topology.patches.reduce(
          (count, patch) => count + patch.edges.length,
          0
        ),
      0
    ),
    maximumPlanarPatch: Math.max(
      ...prepared.meshes.map((mesh) =>
        Math.max(0, ...mesh.topology.patches.map((patch) => patch.faces.length))
      )
    ),
    certifiedMeshes: certificates.filter(
      (certificate) => certificate.direction !== 0
    ).length,
    certificationTests: certificates.reduce(
      (sum, certificate) => sum + certificate.planeTests,
      0
    ),
    frames,
    remainingResources: { buffers: 0, textures: 0, devices: 0 }
  }
}

function checkQuery(
  values: Float32Array,
  heads: Uint32Array,
  nodes: Uint32Array,
  counts: Uint32Array,
  width: number,
  height: number,
  allocated: number,
  integrated?: Float32Array
) {
  const projected: ProjectedFace[] = []

  for (let i = 0; i < values.length; i += 32) {
    if (values[i + 11] > 0) {
      projected.push(
        vertexDepthFace({
          id: i / 32,
          polygon: [
            [values[i], values[i + 1]],
            [values[i + 2], values[i + 3]],
            [values[i + 4], values[i + 5]]
          ],
          depth: [
            values[i + 6],
            values[i + 7],
            values[i + 15] -
              values[i + 6] * values[i] -
              values[i + 7] * values[i + 1]
          ],
          vertexDepth: [values[i + 15], values[i + 30], values[i + 31]],
          color: [values[i + 12], values[i + 13], values[i + 14]]
        })
      )
    }
  }

  const tiles: ProjectedFace[][] = Array.from(
      { length: Math.ceil(width / 8) * Math.ceil(height / 8) },
      () => []
    ),
    tileWidth = Math.ceil(width / 8)

  for (const face of projected) {
    const lowX = Math.max(
        0,
        Math.floor(Math.min(...face.polygon.map((p) => p[0])) / 8)
      ),
      highX = Math.min(
        tileWidth - 1,
        Math.floor(Math.max(...face.polygon.map((p) => p[0])) / 8)
      )
    const lowY = Math.max(
        0,
        Math.floor(Math.min(...face.polygon.map((p) => p[1])) / 8)
      ),
      highY = Math.min(
        Math.ceil(height / 8) - 1,
        Math.floor(Math.max(...face.polygon.map((p) => p[1])) / 8)
      )

    for (let y = lowY; y <= highY; y++) {
      for (let x = lowX; x <= highX; x++) {
        tiles[y * tileWidth + x].push(face)
      }
    }
  }

  let duplicates = 0,
    missing = 0,
    missingArea = 0,
    inspected = 0,
    coverageChecked = 0,
    coverageError = 0
  const examples: { x: number; y: number; id: number; area: number }[] = []

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x,
        ids = new Set<number>()
      const start = heads[pixel]

      if (start + counts[pixel] > allocated) {
        throw new Error('Invalid storage query range')
      }

      for (let i = 0; i < counts[pixel]; i++) {
        const id = nodes[start + i]

        if (ids.has(id)) {
          duplicates++
        }

        ids.add(id)
      }

      const candidates = tiles[
        Math.floor(y / 8) * tileWidth + Math.floor(x / 8)
      ].filter(
        (face) =>
          Math.max(...face.polygon.map((p) => p[0])) > x &&
          Math.min(...face.polygon.map((p) => p[0])) < x + 1 &&
          Math.max(...face.polygon.map((p) => p[1])) > y &&
          Math.min(...face.polygon.map((p) => p[1])) < y + 1
      )

      if (integrated && integrated[pixel * 4 + 3] >= 0) {
        const reference = resolvePixel(candidates, x, y, [1, 1, 1])

        for (let channel = 0; channel < 3; channel++) {
          coverageError = Math.max(
            coverageError,
            Math.abs(reference.color[channel] - integrated[pixel * 4 + channel])
          )
        }

        coverageChecked++
      }

      const absent = new Set(
        candidates.filter((face) => !ids.has(face.id)).map((face) => face.id)
      )
      const missed = absent.size
        ? exactVisibleFaces(candidates, x, y, absent)
        : []

      for (const face of missed) {
        missing++
        missingArea += face.area
        examples.push({ x, y, id: face.id, area: face.area })
        examples.sort((a, b) => b.area - a.area)
        if (examples.length > 8) {
          examples.length = 8
        }
      }

      inspected++
    }
  }

  return {
    coverageChecked,
    coverageError,
    duplicates,
    missing,
    missingArea,
    inspected,
    examples: examples.map((example) => ({
      ...example,
      faces: tiles[
        Math.floor(example.y / 8) * tileWidth + Math.floor(example.x / 8)
      ].filter(
        (face) =>
          Math.max(...face.polygon.map((p) => p[0])) >= example.x &&
          Math.min(...face.polygon.map((p) => p[0])) <= example.x + 1 &&
          Math.max(...face.polygon.map((p) => p[1])) >= example.y &&
          Math.min(...face.polygon.map((p) => p[1])) <= example.y + 1
      )
    }))
  }
}
