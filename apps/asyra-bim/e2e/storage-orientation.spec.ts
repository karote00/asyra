import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const bitsBuffer = new ArrayBuffer(4)
const floatBits = new Float32Array(bitsBuffer)
const wordBits = new Uint32Array(bitsBuffer)

function component(value: number) {
  floatBits[0] = value
  const bits = wordBits[0],
    exponent = (bits >>> 23) & 255

  return {
    value:
      BigInt((bits & 0x7fffff) | (exponent ? 0x800000 : 0)) *
      (bits >>> 31 ? -1n : 1n),
    exponent: exponent ? exponent - 150 : -149
  }
}

/** Independent exact dyadic determinant and nearest-even IEEE encoding. */
function expectedBits(values: number[]) {
  const terms = [
    [0, 3, 1n],
    [2, 5, 1n],
    [4, 1, 1n],
    [1, 2, -1n],
    [3, 4, -1n],
    [5, 0, -1n]
  ].map(([a, b, sign]) => {
    const left = component(values[Number(a)]),
      right = component(values[Number(b)])

    return {
      value: left.value * right.value * BigInt(sign),
      exponent: left.exponent + right.exponent
    }
  })
  const minimum = Math.min(...terms.map((term) => term.exponent))
  const sum = terms.reduce(
    (sum, term) => sum + (term.value << BigInt(term.exponent - minimum)),
    0n
  )

  if (sum === 0n) {
    return 0
  }

  const sign = sum < 0n ? 0x80000000 : 0,
    magnitude = sum < 0n ? -sum : sum
  const highest = magnitude.toString(2).length - 1,
    exponent = minimum + highest

  if (exponent > 127) {
    return (sign | 0x7f800000) >>> 0
  }

  const shift = Math.max(highest - 23, -149 - minimum)
  let mantissa =
    shift <= 0 ? magnitude << BigInt(-shift) : magnitude >> BigInt(shift)

  if (shift > 0) {
    const remainder = magnitude - (mantissa << BigInt(shift)),
      half = 1n << BigInt(shift - 1)

    if (remainder > half || (remainder === half && (mantissa & 1n) !== 0n)) {
      mantissa++
    }
  }

  return (
    (sign |
      (exponent < -126
        ? Number(mantissa)
        : (exponent + 126) * 0x800000 + Number(mantissa))) >>>
    0
  )
}

function predicateCases() {
  const a = [34.84264373779297, 34.84264373779297],
    b = [382.96063232421875, 382.96063232421875]
  const captured = [0, 2 ** -19, -(2 ** -20)].map((delta) => [
    ...a,
    ...b,
    16,
    16 + delta
  ])
  const result = [
    ...captured,
    ...captured.map((v) => [v[2], v[3], v[0], v[1], v[4], v[5]])
  ]

  for (const scale of [-60, -30, 0, 30, 60]) {
    for (const translation of [0, 2 ** 20, -(2 ** 20)]) {
      for (const points of captured) {
        const v = points.map((value) =>
          Math.fround((value + translation) * 2 ** scale)
        )

        for (const order of [
          [0, 1, 2],
          [1, 2, 0],
          [2, 0, 1],
          [1, 0, 2],
          [0, 2, 1],
          [2, 1, 0]
        ]) {
          result.push(
            order.flatMap((index) => v.slice(index * 2, index * 2 + 2))
          )
        }
      }
    }
  }

  // Widely separated exponents exercise the whole integer accumulator, not only adjacent words.
  for (const tiny of [2 ** -149, 2 ** -127, 2 ** -126 - 2 ** -149]) {
    // Endpoints can be distinct even when floating point comparisons flush
    // their difference to zero. Include both winding orders.
    for (const height of [1, 2 ** 100]) {
      result.push([0, 0, 0, height, tiny, 0], [0, height, 0, 0, tiny, 0])
    }
  }

  for (const exponent of [-149, -120, -70, -20, 20, 70, 120]) {
    const small = 2 ** exponent,
      large = 2 ** Math.min(120, -exponent)

    result.push(
      [small, large, large, small, -small, -large],
      [0, 0, small, 0, 0, small],
      [0, 0, large, 0, 0, large]
    )
  }

  let seed = 0x12345678

  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0

    return seed
  }

  for (let i = 0; i < 256; i++) {
    result.push(
      Array.from({ length: 6 }, () => {
        wordBits[0] = (next() & 0x807fffff) | (((next() % 254) + 1) << 23)

        return floatBits[0]
      })
    )
  }

  return result
}

test('native orientation preserves exact finite coordinates across cancellation, scale and permutation', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const path =
    '/@fs/' +
    resolve(
      '../../packages/preset/src/__tests__/fixtures/storage-orientation.ts'
    )
  const cases = predicateCases(),
    expected = cases.map(expectedBits)
  const result = await page.evaluate(
    async ({ path, cases }) => {
      const { storageOrientation } = await import(/* @vite-ignore */ path)
      const adapter = await navigator.gpu?.requestAdapter()

      if (!adapter) {
        throw new Error('Native GPU required')
      }

      const device = await adapter.requestDevice()
      const source = device.createBuffer({
        size: cases.length * 32,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      })
      const output = device.createBuffer({
        size: cases.length * 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
      })
      const readback = device.createBuffer({
        size: cases.length * 16,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
      })

      try {
        device.queue.writeBuffer(
          source,
          0,
          new Float32Array(cases.flatMap((values) => [...values, 0, 0]))
        )
        const module = device.createShaderModule({
          code:
            storageOrientation +
            `
        @group(0) @binding(0) var<storage,read> source:array<vec4f>;
        @group(0) @binding(1) var<storage,read_write> output:array<vec4u>;
        @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id:vec3u) {
          let a=source[id.x*2u];let b=source[id.x*2u+1u];output[id.x]=vec4u(bitcast<u32>(exactOrientation(a.xy,a.zw,b.xy)),bitcast<u32>(orientation(a.xy,a.zw,b.xy)),bitcast<u32>(orientationSign(a.xy,a.zw,b.xy)),0u);
        }`
        })
        const pipeline = await device.createComputePipelineAsync({
          layout: 'auto',
          compute: { module, entryPoint: 'main' }
        })
        const bindings = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: source } },
            { binding: 1, resource: { buffer: output } }
          ]
        })
        const encoder = device.createCommandEncoder(),
          pass = encoder.beginComputePass()

        pass.setPipeline(pipeline)
        pass.setBindGroup(0, bindings)
        pass.dispatchWorkgroups(cases.length)
        pass.end()
        encoder.copyBufferToBuffer(output, 0, readback, 0, output.size)
        device.queue.submit([encoder.finish()])
        await readback.mapAsync(GPUMapMode.READ)
        const words = [...new Uint32Array(readback.getMappedRange().slice(0))]

        readback.unmap()

        return { cases, words }
      } finally {
        source.destroy()
        output.destroy()
        readback.destroy()
        device.destroy()
      }
    },
    { path, cases }
  )
  const failures = cases.flatMap((values, index) => {
    const actual = result.words[index * 4],
      adaptive = result.words[index * 4 + 1],
      reference = expected[index]

    wordBits[0] = reference
    const target = floatBits[0]

    wordBits[0] = adaptive
    const found = floatBits[0]

    wordBits[0] = result.words[index * 4 + 2]
    const direction = floatBits[0]

    return actual !== reference ||
      (Math.sign(direction) || 0) !== (Math.sign(target) || 0) ||
      (target === 0
        ? found !== 0
        : Math.sign(found) !== Math.sign(target) ||
          (Number.isFinite(target) &&
            Math.abs((found - target) / target) > 0.00002))
      ? [{ index, values, actual, adaptive, reference, target, found }]
      : []
  })

  await writeFile(
    info.outputPath('orientation.json'),
    JSON.stringify({ count: cases.length, failures }, null, 2)
  )
  expect(failures).toEqual([])
})
