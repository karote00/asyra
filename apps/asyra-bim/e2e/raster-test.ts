/// <reference types="@webgpu/types" />
import { test as base } from '@playwright/test'

interface FrameRaster {
  canvas: HTMLCanvasElement
  renderer: string
  samples: number
  depthFormat?: string
  read: (
    x: number,
    y: number,
    width: number,
    height: number
  ) => Uint8ClampedArray
}

declare global {
  interface Window {
    inspectFrame: (
      inspect: (frame: FrameRaster) => void,
      reject: (error: unknown) => void
    ) => void
  }
}

// Observe native attachments and copy the resolved surface before presentation.
// Keep the lower-left pixel origin used by the source-space coverage oracles.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      const attachments = new WeakMap<GPUDevice, Map<string, number>>()
      const raster = new WeakMap<GPUDevice, GPUTexture>()
      const create = GPUDevice.prototype.createTexture

      GPUDevice.prototype.createTexture = function (descriptor) {
        const texture = create.call(this, descriptor)

        if (texture.usage & GPUTextureUsage.RENDER_ATTACHMENT) {
          if (texture.label === 'spatial-coverage-msaa') {
            raster.set(this, texture)
          }

          let sizes = attachments.get(this)

          if (!sizes) {
            sizes = new Map()
            attachments.set(this, sizes)
          }

          sizes.set(
            [texture.width, texture.height, texture.format].join('/'),
            texture.sampleCount
          )
        }

        return texture
      }

      window.inspectFrame = (inspect, reject) => {
        const release = window.modelStudio.core.subscribeToFrameComplete(
          async () => {
            release()
            let buffer: GPUBuffer | undefined

            try {
              const canvas =
                document.querySelector<HTMLCanvasElement>('#viewport canvas')
              const context = canvas?.getContext('webgpu')
              const config = context?.getConfiguration()

              if (!canvas || !config || !context) {
                throw new Error('Missing configured WebGPU viewport')
              }

              const attachment = raster.get(config.device)

              if (
                !attachment ||
                attachment.width < canvas.width ||
                attachment.height < canvas.height
              ) {
                throw new Error('Missing full-resolution spatial raster target')
              }

              const size = attachment.width + '/' + attachment.height + '/'
              const samples = attachment.sampleCount
              const depthFormat = [...(attachments.get(config.device) ?? [])]
                .find(
                  ([key, count]) =>
                    key.startsWith(size + 'depth') && count === samples
                )?.[0]
                .slice(size.length)

              if (!depthFormat) {
                throw new Error('Missing matching multisample depth buffer')
              }

              // Three configures COPY_SRC. Submit while this frame still owns the
              // swap texture, then wait for the bytes rather than the compositor.
              const texture = context.getCurrentTexture()
              const { width, height, format } = texture
              const { device } = config

              if (
                !(texture.usage & GPUTextureUsage.COPY_SRC) ||
                (format !== 'rgba8unorm' && format !== 'bgra8unorm') ||
                width !== canvas.width ||
                height !== canvas.height
              ) {
                throw new Error('Unexpected WebGPU presentation texture')
              }

              const bytesPerRow = Math.ceil(width / 64) * 256

              buffer = device.createBuffer({
                size: bytesPerRow * height,
                usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
              })
              const encoder = device.createCommandEncoder()

              encoder.copyTextureToBuffer(
                { texture },
                { buffer, bytesPerRow },
                { width, height }
              )
              device.queue.submit([encoder.finish()])
              await buffer.mapAsync(GPUMapMode.READ)
              const bytes = new Uint8Array(buffer.getMappedRange())

              inspect({
                canvas,
                samples,
                depthFormat,
                renderer: config.device.adapterInfo.architecture,

                read: (x, y, w, h) => {
                  if (x < 0 || y < 0 || x + w > width || y + h > height) {
                    throw new Error('Raster inspection outside the viewport')
                  }

                  const pixels = new Uint8ClampedArray(w * h * 4)

                  for (let row = 0; row < h; row++) {
                    const offset = (height - 1 - y - row) * bytesPerRow + x * 4

                    pixels.set(
                      bytes.subarray(offset, offset + w * 4),
                      row * w * 4
                    )
                  }

                  if (format === 'bgra8unorm') {
                    for (let i = 0; i < pixels.length; i += 4) {
                      const blue = pixels[i]

                      pixels[i] = pixels[i + 2]
                      pixels[i + 2] = blue
                    }
                  }

                  return pixels
                }
              })
            } catch (error) {
              reject(error)
            } finally {
              buffer?.destroy()
            }
          }
        )
      }
    })
    await use(page)
  }
})

export { expect } from '@playwright/test'
