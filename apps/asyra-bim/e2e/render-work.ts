import type { Page } from '@playwright/test'

export async function trackRenderWork(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const work = { draws: 0, uploads: 0 }

    window.modelRenderWork = work
    const proto = WebGL2RenderingContext.prototype
    const elements = proto.drawElements,
      arrays = proto.drawArrays
    const instances = proto.drawElementsInstanced,
      arrayInstances = proto.drawArraysInstanced
    const buffer = proto.bufferData
    const subBuffer = proto.bufferSubData

    proto.drawElements = function (...args) {
      work.draws++

      return elements.apply(this, args)
    }

    proto.drawArrays = function (...args) {
      work.draws++

      return arrays.apply(this, args)
    }

    proto.drawElementsInstanced = function (...args) {
      work.draws++

      return instances.apply(this, args)
    }

    proto.drawArraysInstanced = function (...args) {
      work.draws++

      return arrayInstances.apply(this, args)
    }

    proto.bufferData = function (
      this: WebGL2RenderingContext,
      ...args: unknown[]
    ) {
      work.uploads++

      return Reflect.apply(buffer, this, args)
    }

    proto.bufferSubData = function (
      this: WebGL2RenderingContext,
      ...args: unknown[]
    ) {
      work.uploads++

      return Reflect.apply(subBuffer, this, args)
    }
  })
}
