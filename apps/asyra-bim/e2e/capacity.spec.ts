import { createColumn } from './member-input.js'
import { test, expect } from '@playwright/test'
import { MemberKeys } from '../src/domain/member'

declare global {
  interface Window {
    modelRenderWork: { draws: number; uploads: number }
  }
}

test('declared model capacity preserves automatic storage and reopening', async ({
  page
}, info) => {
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
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await createColumn(page)
  const metrics = await page.evaluate(() => {
    const r = window.modelStudio
    const source = [...r.model.rows.values()][0].member
    const before = r.model.preparation.builds
    const start = performance.now()

    r.actions.add(
      Array.from({ length: 9999 }, (_, i) => ({
        ...source,
        name: `Capacity member ${i + 2}`,
        position: [(i % 100) * 2, 0, Math.floor(i / 100) * 2] as const
      }))
    )

    return {
      count: r.model.rows.size,
      createMs: performance.now() - start,
      builds: r.model.preparation.builds - before
    }
  })

  await info.attach('capacity', {
    body: JSON.stringify(metrics),
    contentType: 'application/json'
  })
  expect(metrics.count).toBe(10000)
  expect(metrics.builds).toBe(0)
  expect(metrics.createMs).toBeLessThan(10000)
  await expect(page.locator('#save-error')).toBeHidden()
  await expect(page.locator('#saved')).toHaveText('Saved')
  const characters = await page.evaluate(
    (key) => localStorage.getItem(key)?.length ?? 0,
    MemberKeys.storage
  )

  await info.attach('storage', {
    body: JSON.stringify({ characters }),
    contentType: 'application/json'
  })
  expect(characters).toBeGreaterThan(0)
  const navigation = await page.evaluate(async () => {
    const r = window.modelStudio

    const render = (action: () => void) =>
      new Promise<number>((resolve) => {
        const start = performance.now()
        const release = r.core.subscribeToFrameComplete(() => {
          release()
          resolve(performance.now() - start)
        })

        action()
      })

    r.actions.select(null)
    await render(() => r.actions.fit())
    const before = {
      reads: r.model.reads,
      builds: r.model.preparation.builds,
      revision: r.getRevision()
    }
    const graphics = { ...window.modelRenderWork }
    const frames: number[] = []

    for (let i = 0; i < 12; i++) {
      frames.push(await render(() => r.actions.orbit(0.01, 0)))
    }

    return {
      frames,
      draws: window.modelRenderWork.draws - graphics.draws,
      uploads: window.modelRenderWork.uploads - graphics.uploads,
      reads: r.model.reads - before.reads,
      builds: r.model.preparation.builds - before.builds,
      revisions: r.getRevision() - before.revision,
      viewport: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
      browser: navigator.userAgent,
      renderer: (() => {
        const canvas =
          document.querySelector<HTMLCanvasElement>('#viewport canvas')
        const gl = canvas?.getContext('webgl2')
        const debug = gl?.getExtension('WEBGL_debug_renderer_info')

        return gl && debug
          ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
          : 'Unavailable'
      })()
    }
  })

  await info.attach('navigation', {
    body: JSON.stringify(navigation),
    contentType: 'application/json'
  })
  expect(navigation.draws).toBeLessThan(1200)
  expect(navigation.uploads).toBe(0)
  expect(navigation.reads).toBe(0)
  expect(navigation.builds).toBe(0)
  expect(navigation.revisions).toBe(0)
  expect(navigation.frames).toHaveLength(12)
  await page.reload()
  await expect
    .poll(() => page.evaluate(() => window.modelStudio?.model.rows.size), {
      timeout: 20000
    })
    .toBe(10000)
  expect(await page.locator('#members button').count()).toBeLessThan(50)
})
