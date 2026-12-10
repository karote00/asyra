import landmarks from './landmark-pixel-cases.json'
import vertexLandmarks from './landmark-vertex-cases.json'
import ownerRanges from './landmark-owner-ranges.json'
import { resolveRegions } from './region-coverage.js'
import type { ProjectedFace } from './general-coverage-reference.js'
import { vertexDepthFace } from './general-coverage-reference.js'
import { createStorageRegionShader } from './storage-region-shader.js'
import { storageFaceShader } from './storage-face-shader.js'
import { createStorageFootprintShader } from './storage-footprint-shader.js'
import { intersectConvex } from './coverage-oracle.js'
import {
  footprintCases,
  uniformSurfaceCase,
  hiddenSurfaceCases,
  continuityCases,
  hiddenIntersectionCase,
  uncoveredSliverCases
} from './footprint-cases.js'
import { createStorageEnvelopeShader } from './storage-envelope-shader.js'
import { resolveEnvelope } from './visibility-envelope.js'

/** Native GPU replay only; this does not render the App or admit a backend. */
export async function probeStorageRegions(
  lanes: 1 | 32 | 64 = 64,
  mode: 'regions' | 'faces' | 'footprints' | 'envelopes' = 'regions',
  divisions = 1,
  reverseInputs = false,
  sourceCases?: readonly {
    name: string
    pixel: readonly number[]
    faces: readonly ProjectedFace[]
  }[],
  reuseSourceBoundaries = true
) {
  if (
    ![1, 2, 4, 8, 16, 32].includes(divisions) ||
    (mode !== 'regions' && divisions !== 1)
  ) {
    throw new Error('Invalid coverage replay subdivision')
  }

  const preparationStart = performance.now()
  const captured =
    mode === 'footprints'
      ? landmarks.flatMap((sample) => {
          const ranges = ownerRanges.find((value) => value.name === sample.name)

          if (!ranges) {
            throw new Error('Missing source footprint ownership')
          }

          return ranges.owners.map((owner) => ({
            ...sample,
            name: `${sample.name} - source ${owner.source}`,
            faces: sample.faces.filter(
              (face) =>
                face.id / 3 >= owner.firstTriangle &&
                face.id / 3 < owner.endTriangle
            )
          }))
        })
      : landmarks
  const inputs: {
    name: string
    pixel: readonly number[]
    faces: readonly ProjectedFace[]
  }[] = (
    sourceCases ??
    (mode === 'footprints' || mode === 'envelopes'
      ? [...captured, ...footprintCases()]
      : captured)
  ).map((sample) => ({
    ...sample,
    faces: sourceCases
      ? (sample.faces as ProjectedFace[]).map((face) =>
          face.vertexDepth ? vertexDepthFace(face) : face
        )
      : (sample.faces as ProjectedFace[])
  }))

  if (mode === 'envelopes' && !sourceCases) {
    inputs.push(
      uniformSurfaceCase(),
      ...hiddenSurfaceCases(),
      ...continuityCases(),
      hiddenIntersectionCase(),
      ...uncoveredSliverCases(),
      ...vertexLandmarks.map((sample) => ({
        ...sample,
        faces: (sample.faces as ProjectedFace[]).map(vertexDepthFace)
      }))
    )
  }

  const maximumFaces = Math.max(...inputs.map((sample) => sample.faces.length))
  const maximumBoundaries = maximumFaces * 8 + 4
  const boundaryParts = 1
  const maximumEdges = Math.max(
    ...inputs.map((sample) => sample.faces.length * 3 + 4)
  )
  let referenceMs = 0
  const sourceValues: number[] = [],
    sourceMasks: number[] = [],
    metadata: number[] = [],
    expected: {
      original: number[]
      packed: number[]
      area?: number
      envelope?: ReturnType<typeof resolveEnvelope>
    }[] = []

  for (const sample of inputs) {
    let faces = reverseInputs ? [...sample.faces].reverse() : [...sample.faces]
    const [x, y] = sample.pixel

    if (mode === 'faces') {
      faces = faces
        .map((face) => ({
          face,
          near: Math.min(
            ...intersectConvex(face.polygon, [
              [x, y],
              [x + 1, y],
              [x + 1, y + 1],
              [x, y + 1]
            ]).map(
              (p) => face.depth[0] * p[0] + face.depth[1] * p[1] + face.depth[2]
            )
          )
        }))
        .sort((a, b) => a.near - b.near || a.face.id - b.face.id)
        .map((value) => value.face)
    }

    const reference = faces.reduce((lowest, face) =>
      face.id < lowest.id ? face : lowest
    )
    const referenceDepth =
      reference.depth[0] * (x + 0.5) +
      reference.depth[1] * (y + 0.5) +
      reference.depth[2]

    metadata.push(
      sourceValues.length / 16,
      faces.length,
      Number(faces.every((face) => face.vertexDepth)),
      Number(reuseSourceBoundaries)
    )
    const packed: ProjectedFace[] = []

    for (const face of faces) {
      const mask = face.boundaryMask ?? 7

      if (!Number.isInteger(mask) || mask < 0 || mask > 7) {
        throw new Error('Invalid source boundary mask')
      }

      sourceMasks.push(mask)
      const values = new Float32Array([
        face.polygon[0][0] - x,
        face.polygon[0][1] - y,
        face.polygon[1][0] - x,
        face.polygon[1][1] - y,
        face.polygon[2][0] - x,
        face.polygon[2][1] - y,
        face.depth[0],
        face.depth[1],
        face.depth[2] + face.depth[0] * x + face.depth[1] * y - referenceDepth,
        ...face.color,
        face.id,
        ...(face.vertexDepth?.map((v) => v - referenceDepth) ?? [0, 0, 0])
      ])

      const vertices = [
        [values[0], values[1]],
        [values[2], values[3]],
        [values[4], values[5]]
      ]

      if (mode === 'footprints' || mode === 'envelopes') {
        sourceValues.push(...values)
      } else {
        for (let edge = 0; edge < 3; edge++) {
          const a = vertices[edge],
            b = vertices[(edge + 1) % 3]

          sourceValues.push(
            a[1] - b[1],
            b[0] - a[0],
            (b[1] - a[1]) * a[0] - (b[0] - a[0]) * a[1],
            values[6 + edge]
          )
        }

        sourceValues.push(values[9], values[10], values[11], face.id)
      }

      packed.push({
        id: face.id,
        polygon: [
          [values[0], values[1]],
          [values[2], values[3]],
          [values[4], values[5]]
        ],
        depth: [values[6], values[7], values[8]],
        color: [values[9], values[10], values[11]]
      })
      if (face.vertexDepth) {
        packed[packed.length - 1].vertexDepth = [
          values[13],
          values[14],
          values[15]
        ]
      }
    }

    const referenceStart = performance.now()

    expected.push({
      original: resolveRegions(faces, x, y, [1, 1, 1]).color,
      packed: resolveRegions(packed, 0, 0, [1, 1, 1]).color,
      envelope:
        mode === 'envelopes'
          ? resolveEnvelope(packed, 0, 0, [1, 1, 1])
          : undefined,
      area:
        mode === 'footprints'
          ? 1 -
            resolveRegions(
              faces.map((face) => ({ ...face, color: [0, 0, 0] })),
              x,
              y,
              [1, 1, 1],
              0
            ).color[0]
          : undefined
    })
    referenceMs += performance.now() - referenceStart
  }

  const preparationMs = performance.now() - preparationStart - referenceMs

  const adapter = await navigator.gpu?.requestAdapter({
    powerPreference: 'high-performance'
  })

  if (!adapter || !adapter.features.has('timestamp-query')) {
    throw new Error('Native GPU timestamp support required')
  }

  const device = await adapter.requestDevice({
    requiredFeatures: ['timestamp-query'],
    requiredLimits: { maxComputeWorkgroupStorageSize: 32768 }
  })
  const buffers: GPUBuffer[] = []

  const buffer = (size: number, usage: GPUBufferUsageFlags) => {
    const value = device.createBuffer({ size, usage })

    buffers.push(value)

    return value
  }

  let failure: string | null = null,
    gpuMs: number | null = null,
    gpuP95Ms: number | null = null,
    boundaryGroups = 0,
    intersectionGroups = 0
  const gpuSamples: number[] = []
  const warmFrames = mode === 'envelopes' ? 8 : 1
  const measuredFrames = mode === 'envelopes' ? 16 : 1

  const percentile = (samples: readonly number[], fraction: number) =>
    [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * fraction) - 1]

  const phases: { name: string; gpuMs: number }[] = []
  const results = []
  const errors: string[] = []

  device.addEventListener('uncapturederror', (event) =>
    errors.push(event.error.message)
  )
  const constructionEntries =
    mode === 'envelopes'
      ? [
          'admitSources',
          'countColors',
          'buildBoundaries',
          'prepareIntersectionJobs',
          'buildIntersections',
          'orderSources',
          'prepareEnvelopeJobs'
        ]
      : []
  const queryCount =
    (constructionEntries.length +
      1 +
      Number(mode !== 'regions' || divisions > 1)) *
    2
  const queries = device.createQuerySet({
    type: 'timestamp',
    count: queryCount
  })

  try {
    const source = buffer(
      sourceValues.length * 4,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
    )
    const cases = buffer(
      metadata.length * 4,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
    )
    const output = buffer(
      inputs.length * 32 * divisions * divisions,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
    )
    const reduced =
      divisions > 1
        ? buffer(
            inputs.length * 32,
            GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
          )
        : null
    const readback = buffer(
      inputs.length * 32,
      GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
    )
    const timing = buffer(
      queryCount * 8,
      GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC
    )
    const timingRead = buffer(
      queryCount * 8 * measuredFrames,
      GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
    )

    device.queue.writeBuffer(source, 0, new Float32Array(sourceValues))
    device.queue.writeBuffer(cases, 0, new Uint32Array(metadata))
    const configuration = {
      regions: {
        code: () => createStorageRegionShader(lanes, divisions),

        entry: 'resolve',
        reduction: 'reduceCells',
        contributionBytes: 0
      },
      faces: {
        code: () => storageFaceShader,

        entry: 'resolveFaces',
        reduction: 'reduceFaces',
        contributionBytes: sourceValues.length * 2
      },
      footprints: {
        code: () => createStorageFootprintShader(maximumEdges),

        entry: 'footprintEdges',
        reduction: 'reduceFootprints',
        contributionBytes: inputs.length * maximumEdges * 16
      },
      envelopes: {
        code: () => createStorageEnvelopeShader(maximumFaces, boundaryParts),

        entry: 'resolveEnvelopes',
        reduction: 'reduceEnvelopes',
        contributionBytes:
          inputs.length * maximumBoundaries * boundaryParts * 32
      }
    }[mode]
    const contributions = configuration.contributionBytes
      ? buffer(configuration.contributionBytes, GPUBufferUsage.STORAGE)
      : null
    const boundaries =
      mode === 'envelopes'
        ? buffer(
            inputs.length * maximumBoundaries * 48,
            GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
          )
        : null
    const counters =
      mode === 'envelopes'
        ? buffer(
            inputs.length * 32,
            GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
          )
        : null
    const masks =
      mode === 'envelopes'
        ? buffer(
            sourceMasks.length * 4,
            GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
          )
        : null
    const edgeProof =
      mode === 'envelopes'
        ? buffer(
            sourceMasks.length * 48,
            GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
          )
        : null

    if (masks) {
      device.queue.writeBuffer(masks, 0, new Uint32Array(sourceMasks))
    }

    const ordered =
      mode === 'envelopes'
        ? buffer(
            inputs.length * maximumFaces * 24,
            GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
          )
        : null
    const schedule =
      mode === 'envelopes'
        ? buffer(
            16 +
              inputs.length *
                Math.ceil((maximumBoundaries * boundaryParts) / 4) *
                8,
            GPUBufferUsage.STORAGE |
              GPUBufferUsage.INDIRECT |
              GPUBufferUsage.COPY_SRC
          )
        : null
    const pairSchedule =
      mode === 'envelopes'
        ? buffer(
            16 +
              inputs.reduce(
                (sum, sample) =>
                  sum +
                  Math.ceil(
                    (sample.faces.length * (sample.faces.length - 1)) / 128
                  ),
                0
              ) *
                8,
            GPUBufferUsage.STORAGE |
              GPUBufferUsage.INDIRECT |
              GPUBufferUsage.COPY_SRC |
              GPUBufferUsage.COPY_DST
          )
        : null
    const pairProof =
      mode === 'envelopes'
        ? buffer(
            inputs.length * 16,
            GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
          )
        : null

    if (pairSchedule) {
      device.queue.writeBuffer(pairSchedule, 0, new Uint32Array([0, 1, 1, 0]))
    }

    const module = device.createShaderModule({
        code: configuration.code()
      }),
      compilation = await module.getCompilationInfo()
    const messages = compilation.messages.filter(
      (message) => message.type === 'error'
    )

    if (messages.length) {
      throw new Error(
        messages
          .slice(0, 5)
          .map(
            (message) =>
              `${message.lineNum}:${message.linePos} ${message.message}`
          )
          .join('\n')
      )
    }

    const pipeline = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: {
        module,
        entryPoint: configuration.entry
      }
    })
    const bindings = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        ...(contributions
          ? [source, cases, contributions]
          : [source, cases, output]
        ).map((value, binding) => ({
          binding: contributions && binding === 2 ? 3 : binding,
          resource: { buffer: value }
        })),
        ...(boundaries && counters && ordered
          ? [
              { binding: 4, resource: { buffer: boundaries } },
              { binding: 5, resource: { buffer: counters } },
              { binding: 6, resource: { buffer: ordered } },
              { binding: 8, resource: { buffer: schedule as GPUBuffer } }
            ]
          : [])
      ]
    })
    const reduction =
      contributions || reduced
        ? await device.createComputePipelineAsync({
            layout: 'auto',
            compute: {
              module,
              entryPoint: configuration.reduction
            }
          })
        : null
    const reductionBindings =
      reduction && (contributions || reduced)
        ? device.createBindGroup({
            layout: reduction.getBindGroupLayout(0),
            entries: contributions
              ? [
                  ...(mode === 'footprints'
                    ? [{ binding: 0, resource: { buffer: source } }]
                    : []),
                  { binding: 1, resource: { buffer: cases } },
                  { binding: 2, resource: { buffer: output } },
                  { binding: 3, resource: { buffer: contributions } },
                  ...(counters
                    ? [{ binding: 5, resource: { buffer: counters } }]
                    : [])
                ]
              : [
                  { binding: 2, resource: { buffer: output } },
                  { binding: 3, resource: { buffer: reduced as GPUBuffer } }
                ]
          })
        : null
    const construction = []

    if (boundaries && counters && ordered) {
      for (const entry of constructionEntries) {
        const builder = await device.createComputePipelineAsync({
          layout: 'auto',
          compute: { module, entryPoint: entry }
        })
        let entries = [
          { binding: 0, resource: { buffer: source } },
          { binding: 1, resource: { buffer: cases } },
          ...(entry === 'admitSources'
            ? []
            : [{ binding: 5, resource: { buffer: counters } }]),
          { binding: 6, resource: { buffer: ordered } }
        ]

        if (entry === 'prepareEnvelopeJobs') {
          entries = [
            { binding: 1, resource: { buffer: cases } },
            { binding: 5, resource: { buffer: counters } },
            { binding: 7, resource: { buffer: schedule as GPUBuffer } }
          ]
        } else if (entry === 'buildBoundaries') {
          entries.push(
            { binding: 4, resource: { buffer: boundaries } },
            { binding: 9, resource: { buffer: masks as GPUBuffer } },
            { binding: 10, resource: { buffer: edgeProof as GPUBuffer } }
          )
        } else if (entry === 'prepareIntersectionJobs') {
          entries = [
            { binding: 1, resource: { buffer: cases } },
            { binding: 5, resource: { buffer: counters } },
            { binding: 6, resource: { buffer: ordered } },
            { binding: 11, resource: { buffer: pairSchedule as GPUBuffer } },
            { binding: 13, resource: { buffer: pairProof as GPUBuffer } }
          ]
        } else if (entry === 'buildIntersections') {
          entries.push(
            { binding: 4, resource: { buffer: boundaries } },
            { binding: 12, resource: { buffer: pairSchedule as GPUBuffer } },
            { binding: 13, resource: { buffer: pairProof as GPUBuffer } }
          )
        }

        const preparesJobs =
          entry === 'prepareEnvelopeJobs' || entry === 'prepareIntersectionJobs'

        construction.push({
          name: entry,
          rows: preparesJobs ? 1 : inputs.length,
          pipeline: builder,
          bindings: device.createBindGroup({
            layout: builder.getBindGroupLayout(0),
            entries
          }),
          groups: preparesJobs
            ? Math.ceil(inputs.length / 64)
            : Math.ceil(
                (entry !== 'buildBoundaries'
                  ? maximumFaces
                  : maximumFaces * 3 + 4) / 64
              )
        })
      }
    }

    let groups = inputs.length,
      rows = 1

    if (reduction && reductionBindings) {
      if (mode === 'envelopes') {
        groups = Math.ceil((maximumBoundaries * boundaryParts) / 4)
        rows = inputs.length
      } else if (contributions) {
        groups = Math.ceil(
          (maximumFaces * (mode === 'footprints' ? 3 : 1) +
            (mode === 'footprints' ? 4 : 0)) /
            64
        )
        rows = inputs.length
      } else {
        groups = inputs.length * divisions * divisions
      }
    }

    const stages = [
      ...construction,
      { name: configuration.entry, pipeline, bindings, groups, rows }
    ]

    if (reduction && reductionBindings) {
      stages.push({
        name: configuration.reduction,
        pipeline: reduction,
        bindings: reductionBindings,
        groups: Math.ceil(inputs.length / 64),
        rows: 1
      })
    }

    if (stages.length * 2 !== queryCount) {
      throw new Error('Missing native stage timestamps')
    }

    for (
      let passIndex = 0;
      passIndex < warmFrames + measuredFrames;
      passIndex++
    ) {
      const encoder = device.createCommandEncoder()

      if (pairSchedule) {
        encoder.clearBuffer(pairSchedule, 0, 4)
      }

      for (let index = 0; index < stages.length; index++) {
        const step = stages[index]
        const pass = encoder.beginComputePass({
          timestampWrites: {
            querySet: queries,
            beginningOfPassWriteIndex: index * 2,
            endOfPassWriteIndex: index * 2 + 1
          }
        })

        pass.setPipeline(step.pipeline)
        pass.setBindGroup(0, step.bindings)
        if (pairSchedule && step.name === 'buildIntersections') {
          pass.dispatchWorkgroupsIndirect(pairSchedule, 0)
        } else if (schedule && step.name === configuration.entry) {
          pass.dispatchWorkgroupsIndirect(schedule, 0)
        } else {
          pass.dispatchWorkgroups(step.groups, step.rows)
        }

        pass.end()
      }

      if (passIndex >= warmFrames) {
        encoder.resolveQuerySet(queries, 0, queryCount, timing, 0)
        encoder.copyBufferToBuffer(
          timing,
          0,
          timingRead,
          (passIndex - warmFrames) * queryCount * 8,
          queryCount * 8
        )
      }

      encoder.copyBufferToBuffer(
        reduced ?? output,
        0,
        readback,
        0,
        inputs.length * 32
      )
      device.queue.submit([encoder.finish()])
      await device.queue.onSubmittedWorkDone()
      if (errors.length) {
        throw new Error(errors.slice(0, 5).join('\n'))
      }
    }

    await timingRead.mapAsync(GPUMapMode.READ)
    const times = new BigUint64Array(timingRead.getMappedRange().slice(0))

    timingRead.unmap()
    for (let frame = 0; frame < measuredFrames; frame++) {
      const start = frame * queryCount

      gpuSamples.push(
        Number(times[start + queryCount - 1] - times[start]) / 1e6
      )
    }

    gpuMs = percentile(gpuSamples, 0.5)
    gpuP95Ms = percentile(gpuSamples, 0.95)
    stages.forEach((stage, index) =>
      phases.push({
        name: stage.name,
        gpuMs: percentile(
          Array.from({ length: measuredFrames }, (_, frame) => {
            const start = frame * queryCount + index * 2

            return Number(times[start + 1] - times[start]) / 1e6
          }),
          0.5
        )
      })
    )
    await readback.mapAsync(GPUMapMode.READ)
    const values = new Float32Array(readback.getMappedRange().slice(0))

    readback.unmap()
    if (schedule) {
      const scheduledRead = buffer(
        16,
        GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      )
      const encoder = device.createCommandEncoder()

      encoder.copyBufferToBuffer(schedule, 0, scheduledRead, 0, 16)
      device.queue.submit([encoder.finish()])
      await scheduledRead.mapAsync(GPUMapMode.READ)
      boundaryGroups = new Uint32Array(scheduledRead.getMappedRange())[0]
      scheduledRead.unmap()
    }

    const duplicateOriginalBoundaries: number[] = []
    const intervalWrites: number[] = []
    const certificateTests: number[] = []
    const retainedSources: number[] = []
    const admissionTests: number[] = []
    const spanEvaluations: number[] = []
    const boundaryComparisons: number[] = []
    const interiorComparisons: number[] = []
    const preparedInteriorEdges: number[] = []
    const expectedIntersectionPairs: number[] = []
    const intersectionPairs: number[] = []
    const visitedIntersectionPairs: number[] = []
    const sampleIntersectionGroups: number[] = []

    if (pairSchedule && pairProof) {
      const pairRead = buffer(
        16 + pairProof.size,
        GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      )
      const encoder = device.createCommandEncoder()

      encoder.copyBufferToBuffer(pairSchedule, 0, pairRead, 0, 16)
      encoder.copyBufferToBuffer(pairProof, 0, pairRead, 16, pairProof.size)
      device.queue.submit([encoder.finish()])
      await pairRead.mapAsync(GPUMapMode.READ)
      const values = new Uint32Array(pairRead.getMappedRange())

      intersectionGroups = values[0]
      for (let sample = 0; sample < inputs.length; sample++) {
        intersectionPairs.push(values[4 + sample * 4])
        visitedIntersectionPairs.push(values[5 + sample * 4])
        sampleIntersectionGroups.push(values[6 + sample * 4])
      }

      pairRead.unmap()
    }

    if (ordered) {
      const admissionBytes = inputs.length * maximumFaces * 4
      const admittedRead = buffer(
        admissionBytes,
        GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
      )
      const encoder = device.createCommandEncoder()

      encoder.copyBufferToBuffer(
        ordered,
        admissionBytes * 2,
        admittedRead,
        0,
        admissionBytes
      )
      device.queue.submit([encoder.finish()])
      await admittedRead.mapAsync(GPUMapMode.READ)
      const admitted = new Uint32Array(admittedRead.getMappedRange())

      for (let sample = 0; sample < inputs.length; sample++) {
        const counts = new Map<string, number>()
        let total = 0

        for (let face = 0; face < inputs[sample].faces.length; face++) {
          if (!admitted[sample * maximumFaces + face]) {
            continue
          }

          const at = (metadata[sample * 4] + face) * 16 + 9
          const color = sourceValues.slice(at, at + 3).join(',')

          counts.set(color, (counts.get(color) ?? 0) + 1)
          total++
        }

        expectedIntersectionPairs.push(
          total < 2
            ? 0
            : (total * (total - 1) -
                [...counts.values()].reduce(
                  (sum, count) => sum + count * (count - 1),
                  0
                )) /
                2
        )
      }

      admittedRead.unmap()
    }

    if (edgeProof) {
      const readEdges = buffer(
        edgeProof.size,
        GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
      )
      const encoder = device.createCommandEncoder()

      encoder.copyBufferToBuffer(edgeProof, 0, readEdges, 0, edgeProof.size)
      device.queue.submit([encoder.finish()])
      await readEdges.mapAsync(GPUMapMode.READ)
      const records = new Uint32Array(readEdges.getMappedRange().slice(0))

      readEdges.unmap()
      for (let sample = 0; sample < inputs.length; sample++) {
        let total = 0,
          interior = 0,
          prepared = 0
        const start = metadata[sample * 4] * 12

        for (let edge = 0; edge < inputs[sample].faces.length * 3; edge++) {
          const at = start + edge * 4

          total += records[at + 1]
          if (records[at] === 0) {
            interior += records[at + 1]
            prepared++
          }
        }

        boundaryComparisons.push(total)
        interiorComparisons.push(interior)
        preparedInteriorEdges.push(prepared)
      }
    }

    if (boundaries && counters) {
      const proof = buffer(
        boundaries.size + counters.size,
        GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
      )
      const encoder = device.createCommandEncoder()

      encoder.copyBufferToBuffer(boundaries, 0, proof, 0, boundaries.size)
      encoder.copyBufferToBuffer(
        counters,
        0,
        proof,
        boundaries.size,
        counters.size
      )
      device.queue.submit([encoder.finish()])
      await proof.mapAsync(GPUMapMode.READ)
      const records = new Float32Array(proof.getMappedRange().slice(0))

      proof.unmap()
      const recordKeys = new Uint32Array(records.buffer)

      for (let sample = 0; sample < inputs.length; sample++) {
        const seen = new Set<string>()
        let duplicates = 0

        for (let job = 0; job < values[sample * 8 + 3]; job++) {
          const start = (sample * maximumBoundaries + job) * 12

          if (
            records[start + 5] <= records[start + 4] ||
            recordKeys[start + 8] >= maximumFaces * 3 + 4
          ) {
            continue
          }

          const a = [records[start], records[start + 1]],
            b = [records[start + 2], records[start + 3]]
          const key = (
            a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1])
              ? [...a, ...b]
              : [...b, ...a]
          ).join(',')

          if (seen.has(key)) {
            duplicates++
          }

          seen.add(key)
        }

        duplicateOriginalBoundaries.push(duplicates)
        intervalWrites.push(recordKeys[boundaries.size / 4 + sample * 8 + 3])
        certificateTests.push(recordKeys[boundaries.size / 4 + sample * 8 + 4])
        retainedSources.push(recordKeys[boundaries.size / 4 + sample * 8 + 5])
        admissionTests.push(recordKeys[boundaries.size / 4 + sample * 8 + 6])
        spanEvaluations.push(recordKeys[boundaries.size / 4 + sample * 8 + 7])
      }
    }

    for (let i = 0; i < inputs.length; i++) {
      const color = Array.from(values.slice(i * 8, i * 8 + 3))

      results.push({
        name: inputs[i].name,
        color,
        expected: expected[i],
        area: values[i * 8 + 3],
        expectedArea: expected[i].area,
        duplicateOriginalBoundaries: duplicateOriginalBoundaries[i],
        work: values[i * 8 + 4],
        totalWork:
          values[i * 8 + 7] +
          (mode === 'envelopes'
            ? values[i * 8 + 4] + certificateTests[i] + admissionTests[i]
            : 0),
        intervalWrites: intervalWrites[i],
        certificateTests: certificateTests[i],
        retainedSources: retainedSources[i],
        admissionTests: admissionTests[i],
        spanEvaluations: spanEvaluations[i],
        boundaryComparisons: boundaryComparisons[i],
        interiorComparisons: interiorComparisons[i],
        preparedInteriorEdges: preparedInteriorEdges[i],
        expectedIntersectionPairs: expectedIntersectionPairs[i],
        intersectionPairs: intersectionPairs[i],
        visitedIntersectionPairs: visitedIntersectionPairs[i],
        intersectionGroups: sampleIntersectionGroups[i],
        ownershipTests: mode === 'envelopes' ? values[i * 8 + 7] : undefined,
        maximumStack: values[i * 8 + 5],
        overflow: values[i * 8 + 6],
        maximumError: Math.max(
          ...color.map((value, channel) =>
            Math.abs(value - expected[i].original[channel])
          )
        ),
        packedError: Math.max(
          ...color.map((value, channel) =>
            Math.abs(value - expected[i].packed[channel])
          )
        )
      })
    }
  } catch (error) {
    failure = String(error)
  } finally {
    queries.destroy()
    buffers.forEach((value) => value.destroy())
    device.destroy()
  }

  return {
    failure,
    lanes,
    mode,
    divisions,
    preparationMs,
    referenceMs,
    gpuMs,
    gpuP95Ms,
    gpuSamples,
    boundaryGroups,
    intersectionGroups,
    phases,
    cases: results,
    device: {
      vendor: adapter.info.vendor,
      architecture: adapter.info.architecture
    },
    remainingResources: { buffers: 0, devices: 0 }
  }
}
