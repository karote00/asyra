import { ThreeEngine } from '../../spatial-engine.js'
import { SPATIAL_PROPERTY } from '../../spatial-contract.js'
import type { SpatialDescriptor } from '../../spatial-contract.js'

type TriangleMesh = Extract<SpatialDescriptor, { kind: 'mesh' }>
type ProbeCamera = Extract<SpatialDescriptor, { kind: 'camera' }>

/** Exact full-detail grouping through the existing public spatial descriptor contract. */
export function groupMeshes(sources: readonly TriangleMesh[]) {
  const groups = new Map<
    string,
    {
      descriptor: TriangleMesh
      instances: NonNullable<TriangleMesh['instances']>[number][]
    }
  >()

  sources.forEach((source, index) => {
    if (source.instances?.length) {
      throw new Error('Input already contains instance groups')
    }

    const { position, rotation, scale, ...shared } = source
    const key = JSON.stringify(shared)
    let group = groups.get(key)

    if (!group) {
      const instances: NonNullable<TriangleMesh['instances']>[number][] = []

      group = {
        descriptor: {
          ...shared,
          position: [0, 0, 0],
          rotation: [0, 0, 0, 1],
          instances
        },
        instances
      }
      groups.set(key, group)
    }

    group.instances.push({
      id: String(index),
      position,
      rotation,
      ...(scale ? { scale } : {})
    })
  })

  return [...groups.values()].map((group) => group.descriptor)
}

interface Scene {
  sources: TriangleMesh[]
  width: number
  height: number
}

export function probeBatchOutput(input: Scene & { view: ProbeCamera }) {
  return compareInstances({ ...input, views: [input.view] }, 'raster')
}

export function probeInstances(input: Scene & { views: ProbeCamera[] }) {
  return compareInstances(input, 'hardware')
}

async function compareInstances(
  input: Scene & { views: ProbeCamera[] },
  purpose: 'raster' | 'hardware'
) {
  const started = performance.now()
  const grouped = groupMeshes(input.sources)
  const groupingMs = performance.now() - started
  const records = [],
    captures: { mode: string; data: Uint8Array; png: string }[] = []

  for (const mode of ['individual', 'instances'] as const) {
    const engine = new ThreeEngine(
      {},
      { batchMeshes: purpose === 'raster' && mode === 'instances' }
    )
    const initialized = engine.initialize({
      host: document.createElement('div'),
      width: input.width / 2,
      height: input.height / 2,
      resolution: 2,
      backgroundColor: 0xe6ebeb
    })
    const canvas = initialized.surface as HTMLCanvasElement
    const gl = canvas.getContext('webgl2')

    if (!gl) {
      throw new Error('Missing public provider raster')
    }

    let draws = 0,
      uploads = 0
    const elements = gl.drawElements,
      arrays = gl.drawArrays,
      instances = gl.drawElementsInstanced,
      arrayInstances = gl.drawArraysInstanced,
      data = gl.bufferData,
      subData = gl.bufferSubData

    gl.drawElements = function (...args) {
      draws++

      return elements.apply(this, args)
    }

    gl.drawArrays = function (...args) {
      draws++

      return arrays.apply(this, args)
    }

    gl.drawElementsInstanced = function (...args) {
      draws++

      return instances.apply(this, args)
    }

    gl.drawArraysInstanced = function (...args) {
      draws++

      return arrayInstances.apply(this, args)
    }

    gl.bufferData = function (...args: unknown[]) {
      uploads++

      return Reflect.apply(data, this, args)
    }

    gl.bufferSubData = function (...args: unknown[]) {
      uploads++

      return Reflect.apply(subData, this, args)
    }

    const pending: WebGLQuery[] = []
    const gpu: number[] = []

    try {
      const camera = engine.execute({
        type: 'create-object',
        requestId: 'probe-camera',
        objectType: 'container',
        properties: { [SPATIAL_PROPERTY]: input.views[0] }
      }).object

      if (!camera) {
        throw new Error('Camera command failed')
      }

      engine.execute({
        type: 'append-child',
        parent: initialized.root,
        child: camera
      })
      let sequence = 0

      for (const source of mode === 'instances' && purpose === 'hardware'
        ? grouped
        : input.sources) {
        const object = engine.execute({
          type: 'create-object',
          requestId: 'probe-mesh-' + sequence++,
          objectType: 'mesh',
          properties: { [SPATIAL_PROPERTY]: source }
        }).object

        if (!object) {
          throw new Error('Mesh command failed')
        }

        engine.execute({
          type: 'append-child',
          parent: initialized.root,
          child: object
        })
      }

      const beforeRaster = draws

      engine.execute({ type: 'flush' })
      const pixels = new Uint8Array(canvas.width * canvas.height * 4)

      gl.readPixels(
        0,
        0,
        canvas.width,
        canvas.height,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels
      )
      const imageCanvas = document.createElement('canvas')

      imageCanvas.width = canvas.width
      imageCanvas.height = canvas.height
      const context = imageCanvas.getContext('2d')

      if (!context) {
        throw new Error('Missing evidence canvas')
      }

      const image = context.createImageData(canvas.width, canvas.height)

      for (let y = 0; y < canvas.height; y++) {
        image.data.set(
          pixels.subarray(y * canvas.width * 4, (y + 1) * canvas.width * 4),
          (canvas.height - y - 1) * canvas.width * 4
        )
      }

      context.putImageData(image, 0, 0)
      captures.push({
        mode,
        data: pixels,
        png: imageCanvas.toDataURL('image/png')
      })
      if (purpose === 'raster') {
        records.push({ mode, frames: 1, drawsPerFrame: draws - beforeRaster })
        continue
      }

      const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')

      for (let i = 0; i < 8; i++) {
        await new Promise<void>((resolve) =>
          engine.requestFrame(() => {
            engine.execute({ type: 'flush' })
            resolve()
          })
        )
      }

      const before = { draws, uploads }
      const frames: number[] = [],
        frameSlots: number[] = [],
        cpu: number[] = []

      for (let i = 0; i < 120; i++) {
        await new Promise<void>((resolve) =>
          engine.requestFrame((time) => {
            frameSlots.push(time)
            const query = timer ? gl.createQuery() : null

            if (query) {
              gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
            }

            const start = performance.now()

            engine.execute({
              type: 'update-object',
              object: camera,
              properties: {
                [SPATIAL_PROPERTY]: input.views[i % input.views.length]
              }
            })
            engine.execute({ type: 'flush' })
            if (query) {
              gl.endQuery(timer.TIME_ELAPSED_EXT)
              pending.push(query)
            }

            cpu.push(performance.now() - start)
            frames.push(performance.now())
            resolve()
          })
        )
      }

      gl.flush()
      for (let wait = 0; pending.length && wait < 120; wait++) {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve())
        )
        if (timer && gl.getParameter(timer.GPU_DISJOINT_EXT)) {
          throw new Error('Provider timing disjoint')
        }

        for (let i = pending.length - 1; i >= 0; i--) {
          if (gl.getQueryParameter(pending[i], gl.QUERY_RESULT_AVAILABLE)) {
            gpu.push(gl.getQueryParameter(pending[i], gl.QUERY_RESULT) / 1e6)
            gl.deleteQuery(pending[i])
            pending.splice(i, 1)
          }
        }
      }

      if (pending.length) {
        throw new Error('Provider GPU timing unavailable')
      }

      const orderedCpu = [...cpu].sort((a, b) => a - b),
        orderedGpu = [...gpu].sort((a, b) => a - b)
      const gaps = frames
        .slice(1)
        .map((t, i) => t - frames[i])
        .sort((a, b) => a - b)
      const debug = gl.getExtension('WEBGL_debug_renderer_info')

      records.push({
        mode,
        backend: debug
          ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER),
        frames: frames.length,
        frameSlotSpan: frameSlots[frameSlots.length - 1] - frameSlots[0],
        frameSlotBudget: ((frameSlots.length - 1) * 1000) / 60,
        cpuP95: orderedCpu[Math.floor(orderedCpu.length * 0.95)],
        gpuP95:
          orderedGpu.length === 120
            ? orderedGpu[Math.floor(orderedGpu.length * 0.95)]
            : null,
        fps:
          ((frames.length - 1) * 1000) /
          (frames[frames.length - 1] - frames[0]),
        p95: gaps[Math.floor(gaps.length * 0.95)],
        maximum: gaps[gaps.length - 1],
        drawsPerFrame: (draws - before.draws) / 120,
        uploads: uploads - before.uploads,
        cpu
      })
    } finally {
      pending.forEach((query) => gl.deleteQuery(query))
      engine.destroy()
      gl.drawElements = elements
      gl.drawArrays = arrays
      gl.drawElementsInstanced = instances
      gl.drawArraysInstanced = arrayInstances
      gl.bufferData = data
      gl.bufferSubData = subData
    }
  }

  const foregroundPixels = [0, 0]
  let differingPixels = 0,
    maximumDifference = 0,
    absoluteDifference = 0

  for (let i = 0; i < captures[0].data.length; i += 4) {
    let different = false

    for (let mode = 0; mode < captures.length; mode++) {
      const values = captures[mode].data

      if (
        [0, 1, 2].some(
          (channel) => Math.abs(values[i + channel] - values[channel]) > 2
        )
      ) {
        foregroundPixels[mode]++
      }
    }

    for (let c = 0; c < 3; c++) {
      const difference = Math.abs(
        captures[0].data[i + c] - captures[1].data[i + c]
      )

      different ||= difference > 2
      maximumDifference = Math.max(maximumDifference, difference)
      absoluteDifference += difference
    }

    if (different) {
      differingPixels++
    }
  }

  return {
    members: input.sources.length,
    groups: grouped.length,
    groupingMs,
    instanceCount: grouped.reduce(
      (sum, group) => sum + (group.instances?.length ?? 0),
      0
    ),
    records,
    differingPixels,
    foregroundPixels,
    maximumDifference,
    meanDifference: absoluteDifference / (input.width * input.height * 3),
    captures: captures.map(({ data: _data, ...image }) => image),
    fullAppPerformanceVerified: false
  }
}
