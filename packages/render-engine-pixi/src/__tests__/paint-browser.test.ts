import { expect, it } from 'vitest'
import type { Application, Graphics, Texture } from 'pixi.js'
import { withAdapter } from './with-adapter.js'

it.skipIf(process.env.HIERARCHY_PROBE_BROWSER !== '1')(
  'keeps live gradient ramps across placement changes and releases only unreferenced paint',
  () =>
    withAdapter(async (page) => {
      await page.setViewportSize({ width: 128, height: 64 })
      const warnings: string[] = []

      page.on('console', (msg) => {
        if (msg.text().includes('[BindGroup]')) {
          warnings.push(msg.text())
        }
      })
      const report = await page.evaluate(async () => {
        const { PixiRenderEngine } = (
          window as unknown as { pixiAdapter: typeof import('../index.js') }
        ).pixiAdapter
        const engine = new PixiRenderEngine()
        const { root, runtime } = await engine.initialize({
          host: document.body,
          width: 128,
          height: 64,
          resolution: 1
        })

        if (!root) {
          throw Error('Missing root')
        }

        const app = runtime as Application

        const object = (x: number) => {
          const { object } = engine.execute({
            type: 'create-object',
            requestId: 'paint',
            objectType: 'graphics',
            properties: { x, batched: false }
          })

          if (!object) {
            throw Error('Missing graphic')
          }

          engine.execute({ type: 'append-child', parent: root, child: object })

          return object
        }

        const left = object(0),
          right = object(64)

        const paint = (x: number, y: number, stop = 1) => {
          const { resource } = engine.execute({
            type: 'create-resource',
            requestId: 'paint',
            descriptor: {
              kind: 'gradient',
              data: {
                type: 'linear',
                textureSpace: 'local',
                start: { x: 0, y: 0 },
                end: { x, y },
                colorStops: [
                  { offset: 0, color: '#ff0000' },
                  { offset: stop, color: '#0000ff' }
                ]
              }
            }
          })

          if (!resource) {
            throw Error('Missing paint')
          }

          return resource
        }

        const draw = (
          target: typeof left,
          resource: ReturnType<typeof paint>
        ) => {
          engine.execute({
            type: 'draw',
            object: target,
            operations: [
              { type: 'clear' },
              { type: 'rect', x: 0, y: 0, width: 64, height: 64 },
              { type: 'fill', paint: { resource } }
            ]
          })
          engine.execute({ type: 'flush' })
        }

        const pixels = () =>
          app.renderer.extract
            .pixels({ target: app.stage, frame: app.screen, resolution: 1 })
            .pixels.slice()

        const texture = () => {
          const graphic = app.stage.children[0] as Graphics
          const fill = graphic.context.instructions.find(
            (i) => i.action === 'fill'
          )

          if (!fill || fill.action !== 'fill') {
            throw Error('Missing gradient instruction')
          }

          return fill.data.style.texture as Texture
        }

        const release = (resource: ReturnType<typeof paint>) =>
          engine.execute({ type: 'destroy-resource', resource })

        const first = paint(1, 0)

        draw(left, first)
        const ramp = texture()

        release(first)
        const aliveBeforeReplace = !ramp.destroyed
        const ramps = new Set([ramp])

        for (let step = 1; step < 64; step++) {
          const placement = paint(1 - step / 64, step / 64)

          draw(left, placement)
          ramps.add(texture())
          release(placement)
        }

        const next = paint(0, 1)

        draw(left, next)
        const reused = texture() === ramp

        draw(right, next)
        const baseline = pixels()
        const changed = paint(1, 0)

        draw(left, changed)
        const during = pixels()
        const edit = paint(1, 0, 0.5)

        release(changed)
        draw(left, edit)
        const edited = texture()
        const after = pixels()
        const restored = paint(0, 1)

        release(edit)
        draw(left, restored)
        const undo = pixels()
        const sharedStillLive = !ramp.destroyed && texture() === ramp

        release(restored)
        engine.execute({ type: 'destroy-object', object: left })
        const liveSibling = !ramp.destroyed

        release(next)
        const stripes = Array.from({ length: 60 }, (_, x) => ({
          type: 'rect' as const,
          x,
          y: 0,
          width: 1,
          height: 64
        }))
        const dense = paint(1, 0, 0.75)

        engine.execute({
          type: 'update-object',
          object: right,
          properties: { batched: true }
        })
        engine.execute({
          type: 'draw',
          object: right,
          operations: [
            { type: 'clear' },
            ...stripes,
            { type: 'fill', paint: { resource: dense } }
          ]
        })
        engine.execute({ type: 'flush' })
        const densePixels = pixels()
        const denseContrast = densePixels[(32 * 128 + 64) * 4 + 2]
        const retiredAtLastClear = ramp.destroyed

        release(dense)
        engine.destroy()

        const blue = (data: typeof baseline, x: number, y: number) =>
          data[(y * 128 + x) * 4 + 2]

        return {
          ramps: ramps.size,
          reportedLength: baseline.length,
          aliveBeforeReplace,
          reused,
          sharedStillLive,
          liveSibling,
          retiredAtLastClear,
          denseContrast,
          horizontal: blue(during, 48, 8) - blue(during, 8, 8),
          vertical: blue(baseline, 8, 48) - blue(baseline, 8, 8),
          stop: blue(after, 24, 8) - blue(during, 24, 8),
          unaffected: baseline.every(
            (v, i) => i % 512 < 256 || (during[i] === v && after[i] === v)
          ),
          undo: baseline.every((v, i) => undo[i] === v),
          replaced: edited !== ramp && edited.destroyed,
          retired: ramp.destroyed
        }
      })

      expect.soft(report).toMatchObject({
        ramps: 1,
        reportedLength: 128 * 64 * 4,
        aliveBeforeReplace: true,
        reused: true,
        sharedStillLive: true,
        liveSibling: true,
        retiredAtLastClear: true,
        unaffected: true,
        undo: true,
        replaced: true,
        retired: true
      })
      expect(report.denseContrast).toBeGreaterThan(115)
      expect(report.horizontal).toBeGreaterThan(145)
      expect(report.vertical).toBeGreaterThan(145)
      expect(report.stop).toBeGreaterThan(75)
      expect(warnings).toEqual([])
    })
)
