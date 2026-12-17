import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { expect, it } from 'vitest'
import type { Application } from 'pixi.js'
import type { RenderEngineDrawOperation } from '@asyra/render-engine'

async function withAdapter(
  run: (page: import('@playwright/test').Page) => Promise<void>
) {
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
    await run(page)
  } finally {
    await browser.close()
  }
}

it.skipIf(process.env.HIERARCHY_PROBE_BROWSER !== '1')(
  'keeps complete raster output identical to independent path draws across edits and retirement',
  () =>
    withAdapter(async (page) => {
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
          const submissions: number[] = []
          let count = 0
          const batch = app.renderer.renderPipes.batch
          const submit = batch.addToBatch.bind(batch)

          batch.addToBatch = (...args) => {
            count++

            return submit(...args)
          }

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
                  { type: 'line-to', x: 30 - 6 * step, y: 19 },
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
              // Structural changes force a fresh reference batch, independent of
              // retained positions and indices from any preceding frame.
              if (independent) {
                const { object } = engine.execute({
                  type: 'create-object',
                  objectType: 'container',
                  requestId: 'empty-' + step
                })

                if (!object) {
                  throw new Error('Missing container')
                }

                engine.execute({
                  type: 'append-child',
                  parent: root,
                  child: object
                })
              }

              count = 0
              engine.execute({ type: 'flush' })
              submissions.push(count)
              images.push(
                app.renderer.extract
                  .pixels({
                    target: app.stage,
                    frame: app.screen,
                    resolution: 2
                  })
                  .pixels.slice()
              )
            }

            return { images, submissions }
          } finally {
            engine.destroy()
          }
        }

        const { images: expected } = await render(true)
        const { images: actual, submissions } = await render(false)

        const same = (
          a: Uint8ClampedArray | Uint8Array,
          b: Uint8ClampedArray | Uint8Array
        ) => a.length === b.length && a.every((byte, i) => byte === b[i])

        return actual.map((bytes, i) => ({
          submissions: submissions[i],
          matches: same(bytes, expected[i]),
          changed: i === 0 ? bytes.length > 0 : !same(bytes, actual[i - 1])
        }))
      })

      expect(comparisons).toEqual(
        [40, 0, 32].map((submissions) => ({
          submissions,
          matches: true,
          changed: true
        }))
      )
    })
)

it.skipIf(process.env.HIERARCHY_PROBE_BROWSER !== '1')(
  'matches direct draws and spatial queries after a batched translation and partial edits',
  () =>
    withAdapter(async (page) => {
      const result = await page.evaluate(async () => {
        const { PixiRenderEngine } = (
          window as unknown as {
            pixiAdapter: typeof import('../index.js')
          }
        ).pixiAdapter

        async function draw(grouped: boolean) {
          const engine = new PixiRenderEngine()
          const { root, runtime } = await engine.initialize({
            host: document.body,
            width: 300,
            height: 150,
            resolution: 2
          })

          if (!root) {
            throw new Error('Missing root')
          }

          try {
            const handles = Array.from({ length: 256 }, (_, i) => {
              const { object } = engine.execute({
                type: 'create-object',
                requestId: String(i),
                objectType: 'graphics',
                properties: { x: (i % 32) * 8, y: Math.floor(i / 32) * 16 }
              })

              if (!object) {
                throw new Error('Missing object')
              }

              engine.execute({
                type: 'append-child',
                parent: root,
                child: object
              })
              engine.execute({
                type: 'draw',
                object,
                operations: [
                  { type: 'clear' },
                  { type: 'move-to', x: 0, y: 1 },
                  { type: 'line-to', x: 6, y: 9 },
                  {
                    type: 'stroke',
                    width: 2,
                    paint: { color: 0x279be0, alpha: 0.8 }
                  }
                ]
              })

              return object
            })

            const pixels = () => {
              engine.execute({ type: 'flush' })
              const app = runtime as Application

              return app.renderer.extract
                .pixels({ target: app.stage, frame: app.screen, resolution: 2 })
                .pixels.slice()
            }

            const images = [pixels()]
            const positions = handles.map((_, i) => ({
              x: (i % 32) * 8 + 6.5,
              y: Math.floor(i / 32) * 16 + 2
            }))

            if (grouped) {
              if (
                !engine.updateObjectPositions(
                  handles,
                  positions.map(({ x, y }) => ({
                    changes: [
                      { key: 'x', after: x },
                      { key: 'y', after: y }
                    ]
                  }))
                )
              ) {
                throw new Error('Rejected position rows')
              }
            } else {
              handles.forEach((object, i) =>
                engine.execute({
                  type: 'update-object',
                  object,
                  properties: positions[i]
                })
              )
            }

            images.push(pixels())
            const point = engine.query({
              type: 'to-global',
              object: handles[40],
              point: { x: 0, y: 0 }
            })

            engine.execute({
              type: 'update-object',
              object: handles[40],
              properties: { x: 15, alpha: 0.5 }
            })
            engine.execute({
              type: 'update-object',
              object: handles[150],
              properties: { x: 10, y: 12 }
            })
            images.push(pixels())

            return { images, point }
          } finally {
            engine.destroy()
          }
        }

        const reference = await draw(false)
        const actual = await draw(true)

        return {
          point: actual.point,
          same: actual.images.map(
            (frame, i) =>
              frame.length === reference.images[i].length &&
              frame.every((v, j) => v === reference.images[i][j])
          ),
          changed: actual.images
            .slice(1)
            .map((frame, i) => frame.some((v, j) => v !== actual.images[i][j]))
        }
      })

      expect(result).toEqual({
        point: { type: 'point', point: { x: 70.5, y: 18 } },
        same: [true, true, true],
        changed: [true, true]
      })
    })
)
