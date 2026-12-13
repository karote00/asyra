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

      const copy = document.createElement('canvas')
      const context = copy.getContext('2d', { willReadFrequently: true })

      window.inspectFrame = (inspect, reject) => {
        const release = window.modelStudio.core.subscribeToFrameComplete(() => {
          release()
          try {
            const canvas =
              document.querySelector<HTMLCanvasElement>('#viewport canvas')
            const config = canvas?.getContext('webgpu')?.getConfiguration()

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

            if (copy.width !== canvas.width || copy.height !== canvas.height) {
              copy.width = canvas.width
              copy.height = canvas.height
            }

            context.setTransform(1, 0, 0, -1, 0, canvas.height)
            context.globalCompositeOperation = 'copy'
            context.drawImage(canvas, 0, 0)
            inspect({
              canvas,
              samples,
              depthFormat,
              renderer: config.device.adapterInfo.architecture,

              read: (x, y, w, h) => context.getImageData(x, y, w, h).data
            })
          } catch (error) {
            reject(error)
          }
        })
      }
    })
    await use(page)
  }
})

export { expect } from '@playwright/test'
