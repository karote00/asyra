/// <reference types="@webgpu/types" />
import type { Page } from '@playwright/test'

declare global {
  interface Window {
    nativeRenderWork: {
      draws: number
      submissions: number
      uploads: number
      matrices: { offset: number; bytes: number }[]
    }
  }
}

/** Observe real native queue writes without adding an App diagnostics API. */
export async function trackNativeWork(page: Page) {
  await page.addInitScript(() => {
    const work = {
      draws: 0,
      submissions: 0,
      uploads: 0,
      matrices: [] as { offset: number; bytes: number }[]
    }

    window.nativeRenderWork = work
    const recorded = new WeakMap<object, number>()
    const bundles = new WeakMap<GPURenderBundle, number>()

    for (const prototype of [
      GPURenderPassEncoder.prototype,
      GPURenderBundleEncoder.prototype
    ]) {
      for (const method of [
        'draw',
        'drawIndexed',
        'drawIndirect',
        'drawIndexedIndirect'
      ] as const) {
        const original = prototype[method]

        Object.defineProperty(prototype, method, {
          configurable: true,
          writable: true,

          value: function (this: object, ...args: unknown[]) {
            if (this instanceof GPURenderPassEncoder) {
              work.draws++
            } else {
              recorded.set(this, (recorded.get(this) ?? 0) + 1)
            }

            return Reflect.apply(original, this, args)
          }
        })
      }
    }

    const finish = GPURenderBundleEncoder.prototype.finish

    GPURenderBundleEncoder.prototype.finish = function (...args) {
      const bundle = finish.apply(this, args)

      bundles.set(bundle, recorded.get(this) ?? 0)
      recorded.delete(this)

      return bundle
    }

    const execute = GPURenderPassEncoder.prototype.executeBundles

    GPURenderPassEncoder.prototype.executeBundles = function (input) {
      const commands = Array.from(input)

      for (const bundle of commands) {
        work.draws += bundles.get(bundle) ?? 0
      }

      return execute.call(this, commands)
    }

    const submit = GPUQueue.prototype.submit
    const write = GPUQueue.prototype.writeBuffer

    GPUQueue.prototype.submit = function (...args) {
      work.submissions++

      return submit.apply(this, args)
    }

    GPUQueue.prototype.writeBuffer = function (
      buffer,
      offset,
      data,
      dataOffset = 0,
      size
    ) {
      let unit = 1

      if (ArrayBuffer.isView(data) && 'BYTES_PER_ELEMENT' in data) {
        unit = Number(data.BYTES_PER_ELEMENT)
      }

      const bytes =
        size === undefined ? data.byteLength - dataOffset * unit : size * unit

      if (buffer.label === 'spatial-instance-matrix') {
        work.matrices.push({ offset, bytes })
      }

      if (
        buffer.usage & (GPUBufferUsage.VERTEX | GPUBufferUsage.INDEX) ||
        buffer.label === 'spatial-instance-matrix'
      ) {
        work.uploads++
      }

      return write.call(this, buffer, offset, data, dataOffset, size)
    }
  })
}
