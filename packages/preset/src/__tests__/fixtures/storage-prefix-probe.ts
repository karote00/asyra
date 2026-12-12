import { storagePrefixShader } from './storage-visibility-shader.js'

/** Verify bounded allocation with actual unsigned GPU arithmetic. */
export async function probeStoragePrefix() {
  const adapter = await navigator.gpu?.requestAdapter()

  if (!adapter) {
    throw new Error('Native storage support required')
  }

  const device = await adapter.requestDevice()
  const buffers: GPUBuffer[] = []
  const output = []

  const buffer = (size: number, usage: GPUBufferUsageFlags) => {
    const value = device.createBuffer({ size, usage })

    buffers.push(value)

    return value
  }

  try {
    const module = device.createShaderModule({ code: storagePrefixShader })
    const scan = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module, entryPoint: 'scanPixels' }
    })
    const blocks = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module, entryPoint: 'scanBlocks' }
    })

    for (const values of [
      [0, 0],
      [2, 0, 3],
      [2147483648, 2147483648],
      [4294967295, 1],
      [2147483648, ...Array<number>(1023).fill(0), 2147483648]
    ]) {
      const capacity = 8
      const parameters = buffer(
        16,
        GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      )
      const counts = buffer(
        values.length * 4,
        GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      )
      const heads = buffer(values.length * 4, GPUBufferUsage.STORAGE)
      const offsets = buffer(
        Math.ceil(values.length / 1024) * 4,
        GPUBufferUsage.STORAGE
      )
      const allocation = buffer(
        8,
        GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
      )
      const read = buffer(8, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST)

      device.queue.writeBuffer(
        parameters,
        0,
        new Uint32Array([values.length, capacity, 0, 0])
      )
      device.queue.writeBuffer(counts, 0, new Uint32Array(values))

      const entry = (binding: number, value: GPUBuffer) => ({
        binding,
        resource: { buffer: value }
      })

      const encoder = device.createCommandEncoder()
      const pass = encoder.beginComputePass()

      pass.setPipeline(scan)
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: scan.getBindGroupLayout(0),
          entries: [
            entry(0, parameters),
            entry(1, counts),
            entry(2, heads),
            entry(3, offsets)
          ]
        })
      )
      pass.dispatchWorkgroups(Math.ceil(values.length / 1024))
      pass.setPipeline(blocks)
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: blocks.getBindGroupLayout(0),
          entries: [
            entry(0, parameters),
            entry(3, offsets),
            entry(4, allocation)
          ]
        })
      )
      pass.dispatchWorkgroups(1)
      pass.end()
      encoder.copyBufferToBuffer(allocation, 0, read, 0, 8)
      device.queue.submit([encoder.finish()])
      await read.mapAsync(GPUMapMode.READ)
      const [allocated, overflow] = new Uint32Array(read.getMappedRange())

      output.push({
        total: values.reduce((sum, value) => sum + value, 0),
        capacity,
        allocated,
        overflow
      })
      read.unmap()
    }

    return output
  } finally {
    buffers.forEach((value) => value.destroy())
    device.destroy()
  }
}
