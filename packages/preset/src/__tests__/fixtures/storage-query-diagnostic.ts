import {
  resolvePixel,
  type ProjectedFace
} from './general-coverage-reference.js'
import { resolveRegions } from './region-coverage.js'
import { storageDiagnosticShader } from './storage-visibility-shader.js'

/** Bounded complexity inspection after timing; not a full-scene visibility oracle. */
export async function inspectStorageQuery(
  device: GPUDevice,
  resources: {
    faces: GPUBuffer
    heads: GPUBuffer
    nodes: GPUBuffer
    counts: GPUBuffer
    offsets: GPUBuffer
    projectedEdges: GPUBuffer
  },
  counts: Uint32Array,
  width: number,
  sourceEnds: readonly number[]
) {
  const pixels: number[] = []

  for (let sample = 0; sample < 4; sample++) {
    let best = -1

    for (let pixel = 0; pixel < counts.length; pixel++) {
      if (counts[pixel] === 0 || (best >= 0 && counts[pixel] <= counts[best])) {
        continue
      }

      if (
        pixels.every(
          (other) =>
            ((other % width) - (pixel % width)) ** 2 +
              (Math.floor(other / width) - Math.floor(pixel / width)) ** 2 >
            256
        )
      ) {
        best = pixel
      }
    }

    if (best < 0) {
      break
    }

    pixels.push(best)
  }

  const maximum = pixels.length ? counts[pixels[0]] : 0

  const parameters = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  })
  const output = device.createBuffer({
    size: Math.max(128, maximum * 128),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
  })
  const readback = device.createBuffer({
    size: Math.max(128, maximum * 128),
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
  })

  try {
    const module = device.createShaderModule({ code: storageDiagnosticShader })
    const pipeline = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module, entryPoint: 'inspect' }
    })
    const bindings = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        parameters,
        resources.faces,
        resources.heads,
        resources.nodes,
        resources.counts,
        resources.offsets,
        output,
        resources.projectedEdges
      ].map((buffer, binding) => ({ binding, resource: { buffer } }))
    })
    const results = []

    for (const pixel of pixels) {
      device.queue.writeBuffer(
        parameters,
        0,
        new Uint32Array([pixel, counts[pixel], 0, 0])
      )
      const encoder = device.createCommandEncoder(),
        pass = encoder.beginComputePass()

      pass.setPipeline(pipeline)
      pass.setBindGroup(0, bindings)
      pass.dispatchWorkgroups(Math.ceil(counts[pixel] / 64))
      pass.end()
      encoder.copyBufferToBuffer(output, 0, readback, 0, counts[pixel] * 128)
      device.queue.submit([encoder.finish()])
      await readback.mapAsync(GPUMapMode.READ)
      const values = new Float32Array(
        readback.getMappedRange().slice(0, counts[pixel] * 128)
      )

      readback.unmap()
      const faces: ProjectedFace[] = []

      for (let i = 0; i < values.length; i += 32) {
        faces.push({
          id: values[i + 11],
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
          boundaryMask: values[i + 8],
          color: [values[i + 12], values[i + 13], values[i + 14]]
        })
      }

      const x = pixel % width,
        y = Math.floor(pixel / width),
        start = performance.now()
      const owners = new Map<number, number>()

      for (const face of faces) {
        const triangle = Math.floor(face.id / 3)
        let low = 0,
          high = sourceEnds.length

        while (low < high) {
          const middle = (low + high) >>> 1

          if (sourceEnds[middle] <= triangle) {
            low = middle + 1
          } else {
            high = middle
          }
        }

        if (low >= sourceEnds.length) {
          throw new Error(
            'Projected source identity is outside its owner range'
          )
        }

        owners.set(low, (owners.get(low) ?? 0) + 1)
      }

      let reference = null,
        regions = null,
        failure = null

      try {
        reference = resolvePixel(faces, x, y, [1, 1, 1])
        regions = resolveRegions(faces, x, y, [1, 1, 1])
      } catch (error) {
        failure = String(error)
      }

      results.push({
        pixel: [x, y],
        faces,
        sourceOwners: owners.size,
        largestOwnerFaces: Math.max(0, ...owners.values()),
        ownerCounts: [...owners]
          .map(([source, count]) => ({
            source,
            count,
            firstTriangle: source === 0 ? 0 : sourceEnds[source - 1],
            endTriangle: sourceEnds[source]
          }))
          .sort((a, b) => b.count - a.count),
        reference,
        regions,
        failure,
        cpuMs: performance.now() - start
      })
    }

    return results
  } finally {
    parameters.destroy()
    output.destroy()
    readback.destroy()
  }
}
