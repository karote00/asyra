import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { expect, it } from 'vitest'
import type { Application } from 'pixi.js'
import type { RenderEngineDrawOperation } from '@asyra/render-engine'

it.skipIf(process.env.HIERARCHY_PROBE_BROWSER !== '1')(
  'keeps complete raster output identical to independent path draws across edits and retirement',
  async () => {
    const bundle = await build({
      configFile: false,
      logLevel: 'error',
      build: {
        write: false,
        lib: {
          entry: resolve('src/index.ts'),
          name: 'pixiAdapter',
          formats: ['iife']
        }
      }
    })
    const [result] = Array.isArray(bundle) ? bundle : [bundle]

    if (!('output' in result)) {
      throw new Error('Expected a browser bundle')
    }

    const browser = await chromium.launch({ channel: 'chrome' })

    try {
      const page = await browser.newPage()

      await page.addScriptTag({ content: result.output[0].code })
      const comparisons = await page.evaluate(async () => {
        const { PixiRenderEngine } = (
          window as unknown as {
            pixiAdapter: typeof import('../index.js')
          }
        ).pixiAdapter
        const size = { width: 400, height: 160 }

        async function render(independent: boolean) {
          const engine = new PixiRenderEngine()
          const { root, runtime } = await engine.initialize({
            host: document.body,
            ...size,
            resolution: 2
          })

          if (!root) {
            throw new Error('Missing root')
          }

          const app = runtime as Application
          const handles = Array.from({ length: 40 }, (_, index) => {
            const { object } = engine.execute({
              type: 'create-object',
              requestId: String(index),
              objectType: 'graphics',
              properties: {
                x: 10 + (index % 8) * 48,
                y: 6 + Math.floor(index / 8) * 30
              }
            })

            if (!object) {
              throw new Error('Missing graphic')
            }

            engine.execute({
              type: 'append-child',
              parent: root,
              child: object
            })

            return object
          })
          const images = []

          try {
            for (const step of [0, 1, 2]) {
              handles.forEach((object, index) => {
                if (step === 2 && index % 5 === 0) {
                  engine.execute({ type: 'destroy-object', object })

                  return
                }

                if (step === 2 && index % 2) {
                  return
                }

                const operations: RenderEngineDrawOperation[] = [
                  { type: 'clear' },
                  { type: 'move-to', x: 0, y: 0 },
                  { type: 'line-to', x: 30 - 6 * step, y: 0 },
                  { type: 'line-to', x: 33, y: 19 },
                  {
                    type: 'stroke',
                    width: 3,
                    join: 'round',
                    paint: { color: 0x3682fe, alpha: 0.8 }
                  }
                ]

                if (independent) {
                  engine.execute({
                    type: 'draw',
                    object,
                    operations: operations.splice(0, 1)
                  })
                }

                engine.execute({ type: 'draw', object, operations })
              })
              engine.execute({ type: 'flush' })
              images.push(
                app.renderer.extract
                  .pixels({ target: app.stage, resolution: 2 })
                  .pixels.slice()
              )
            }

            return images
          } finally {
            engine.destroy()
          }
        }

        const expected = await render(true)
        const actual = await render(false)

        const same = (
          a: Uint8ClampedArray | Uint8Array,
          b: Uint8ClampedArray | Uint8Array
        ) => a.length === b.length && a.every((byte, i) => byte === b[i])

        return actual.map((bytes, i) => ({
          matches: same(bytes, expected[i]),
          changed: i === 0 ? bytes.length > 0 : !same(bytes, actual[i - 1])
        }))
      })

      expect(comparisons).toEqual(
        Array(3).fill({ matches: true, changed: true })
      )
    } finally {
      await browser.close()
    }
  }
)
