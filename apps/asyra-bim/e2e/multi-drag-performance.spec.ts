import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect as baseExpect, test } from '@playwright/test'
import { trackNativeWork } from './native-work.js'
import {
  compositorEvidence,
  type CompositorEvent
} from './compositor-evidence.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

for (const selectedCount of [1, 211]) {
  test(`${selectedCount} selected Taipei members follow pointer transport at 60 Hz with affected-only work`, async ({
    page
  }, info) => {
    await trackNativeWork(page)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click('#taipei')
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
    const point = await page.evaluate(async (selectedCount) => {
      const r = window.modelStudio

      await new Promise<void>((resolve) => {
        const release = r.core.subscribeToFrameComplete(() => {
          release()
          resolve()
        })

        r.actions.view('front')
      })
      const p = r.core.projectSpatialPoint([0, 235, 25]).point
      const viewport = document.querySelector('#viewport')

      if (!viewport) {
        throw new Error('Missing viewport')
      }

      const box = viewport.getBoundingClientRect()

      if (!p) {
        throw new Error('Missing projection')
      }

      const point = { x: p.x + box.x, y: p.y + box.y }
      const hit = r.core.pickSpatialAtClientPoint(point)

      if (hit?.kind !== 'spatial' || !hit.hit.elementId) {
        throw new Error('Missing hit')
      }

      const id = hit.hit.elementId
      const ids = [
        id,
        ...[...r.model.rows.values()]
          .filter((row) => row.id !== id)
          .sort(
            (a, b) =>
              Math.abs(a.member.position[1] - 235) -
              Math.abs(b.member.position[1] - 235)
          )
          .slice(0, selectedCount - 1)
          .map((row) => row.id)
      ]

      r.actions.selectMany(ids)
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)

      return { ...point, ids }
    }, selectedCount)
    const trace = await page.context().newCDPSession(page)
    const profile = process.env.MODEL_DRAG_STAGES === '1'

    if (profile) {
      await trace.send('Profiler.enable')
      await trace.send('Profiler.start')
    }

    await trace.send('Tracing.start', {
      categories:
        'benchmark,disabled-by-default-devtools.timeline.frame,blink.user_timing',
      transferMode: 'ReturnAsStream'
    })
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    const result = await page.evaluate(
      async ({ point, profile, utilsUrl }) => {
        const r = window.modelStudio
        const host = document.querySelector<HTMLElement>('#viewport')

        if (!host) {
          throw new Error('Missing viewport')
        }

        const row = (id: string) => {
          const value = r.model.rows.get(id)

          if (!value) {
            throw new Error('Missing dragged member')
          }

          return value
        }

        const phases: Record<
          string,
          { calls: number; total: number; maximum: number }
        > = {}

        let stop: () => void = () => undefined

        const restore: (() => void)[] = []
        const timeline: { name: string; at: number; input: number }[] = []
        let input = -1

        if (profile) {
          const { subscribeToBrowserDragPhases } = await import(
            /* @vite-ignore */ utilsUrl
          )

          const measure =
            <A extends unknown[], R>(
              name: string,
              operation: (...args: A) => R
            ) =>
            (...args: A): R => {
              const started = performance.now()

              try {
                return operation(...args)
              } finally {
                const ms = performance.now() - started
                const row = (phases[name] ??= {
                  calls: 0,
                  total: 0,
                  maximum: 0
                })

                row.calls++
                row.total += ms
                row.maximum = Math.max(row.maximum, ms)
              }
            }

          const update = r.core.updateElementProperties.bind(r.core)
          const project = r.model.applyComputedChanges.bind(r.model)
          const { render } = r.core.getPresetDependencies()
          const request = render.requestRender.bind(render)
          const engine = render.getEngine()

          if (!engine) {
            throw new Error('Missing live render engine')
          }

          const schedule = engine.requestFrame.bind(engine)
          const cancel = engine.cancelFrame.bind(engine)

          engine.requestFrame = (callback) => {
            timeline.push({ name: 'schedule', at: performance.now(), input })
            schedule((time) => {
              timeline.push({
                name: 'scheduled-callback',
                at: performance.now(),
                input
              })
              callback(time)
            })
          }

          engine.cancelFrame = () => {
            timeline.push({ name: 'cancel', at: performance.now(), input })
            cancel()
          }

          restore.push(() => {
            engine.requestFrame = schedule
            engine.cancelFrame = cancel
          })
          let requestedInput = -1

          render.requestRender = () => {
            if (requestedInput !== input) {
              timeline.push({ name: 'request', at: performance.now(), input })
              requestedInput = input
            }

            request()
          }

          restore.push(() => {
            render.requestRender = request
          })
          restore.push(
            r.core.subscribeToFrameComplete(() => {
              timeline.push({ name: 'complete', at: performance.now(), input })
            })
          )

          r.core.updateElementProperties = measure(
            'bim:canonical-write',
            update
          )
          r.model.applyComputedChanges = measure(
            'bim:applied-projection',
            project
          )
          restore.push(() => {
            r.core.updateElementProperties = update
            r.model.applyComputedChanges = project
          })

          stop = subscribeToBrowserDragPhases((name: string, ms: number) => {
            const row = (phases[name] ??= { calls: 0, total: 0, maximum: 0 })

            row.calls++
            row.total += ms
            row.maximum = Math.max(row.maximum, ms)
          })
        }

        const move = (i: number) => {
          input = i
          if (profile) {
            timeline.push({ name: 'input', at: performance.now(), input })
          }

          host.dispatchEvent(
            new PointerEvent('pointermove', {
              pointerId: 1,
              pointerType: 'mouse',
              isPrimary: true,
              bubbles: true,
              buttons: 1,
              clientX: point.x + 6 + i * 0.2,
              clientY: point.y + 3 + i * 0.1
            })
          )
        }

        for (let i = 0; i < 8; i++) {
          move(i)
          await new Promise(requestAnimationFrame)
        }

        await new Promise(requestAnimationFrame)
        const reads = r.model.reads,
          builds = r.model.preparation.builds
        const before = point.ids.map((id) => row(id).member.position)
        const shapes = point.ids.map((id) => row(id).shape)
        const untouched = [...r.model.rows].filter(
          ([id]) => !point.ids.includes(id)
        )
        let completed = 0,
          captures = 0
        const save = r.core.save.bind(r.core)

        r.core.save = (...args) => {
          captures++

          return save(...args)
        }

        const release = r.core.subscribeToFrameComplete(() => completed++)
        const slots: number[] = []
        const tasks = new MessageChannel()

        const nextInputTask = () =>
          new Promise<void>((resolve) => {
            tasks.port1.onmessage = () => resolve()
            tasks.port2.postMessage(null)
          })

        try {
          for (let i = 0; i < 121; i++) {
            await new Promise<void>((resolve) =>
              requestAnimationFrame((time) => {
                slots.push(time)
                if (i === 0) {
                  performance.mark('multi-drag-start')
                }

                if (i === 120) {
                  performance.mark('multi-drag-end')
                }

                resolve()
              })
            )
            if (i < 120) {
              // DOM input is a task, not an earlier callback in Render's own RAF
              // batch. Otherwise even the one-member control coalesces every pair.
              await nextInputTask()
              move(i + 8)
            }
          }

          await new Promise(requestAnimationFrame)
          await new Promise(requestAnimationFrame)
          const canvas = host.querySelector('canvas')

          if (!canvas) {
            throw new Error('Missing canvas')
          }

          return {
            completed,
            span: slots[120] - slots[0],
            reads: r.model.reads - reads,
            builds: r.model.preparation.builds - builds,
            captures,
            phases,
            ...(profile ? { timeline } : {}),
            members: r.model.rows.size,
            count: point.ids.length,
            width: canvas.width,
            height: canvas.height,
            stable: untouched.every(
              ([id, row]) => r.model.rows.get(id) === row
            ),
            sameShapes: point.ids.every((id, i) => row(id).shape === shapes[i]),
            moved: point.ids.every(
              (id, i) =>
                JSON.stringify(row(id).member.position) !==
                JSON.stringify(before[i])
            )
          }
        } finally {
          release()
          stop()
          restore.forEach((release) => release())
          r.core.save = save
          tasks.port1.close()
          tasks.port2.close()
        }
      },
      {
        point,
        profile,
        utilsUrl: '/@fs' + resolve('../../packages/utils/dist/index.js')
      }
    )
    const completed = new Promise<{ stream?: string }>((resolve) =>
      trace.once('Tracing.tracingComplete', resolve)
    )

    await trace.send('Tracing.end')
    if (profile) {
      const { profile: cpu } = await trace.send('Profiler.stop')

      await writeFile(info.outputPath('cpu.json'), JSON.stringify(cpu))
    }

    const { stream } = await completed

    if (!stream) {
      throw new Error('Missing trace')
    }

    let contents = ''

    for (;;) {
      const chunk = await trace.send('IO.read', { handle: stream })

      contents += chunk.data
      if (chunk.eof) {
        break
      }

      if (contents.length > 48 * 1024 * 1024) {
        throw new Error('Trace exceeds bound')
      }
    }

    await trace.send('IO.close', { handle: stream })
    const presentation = compositorEvidence(
      JSON.parse(contents).traceEvents as CompositorEvent[],
      'multi-drag',
      result.span
    )

    await writeFile(
      info.outputPath('drag.json'),
      JSON.stringify({ ...result, presentation }, null, 2)
    )
    await writeFile(info.outputPath('trace.json'), contents)
    await page.mouse.move(point.x + 6 + 127 * 0.2, point.y + 3 + 127 * 0.1)
    await page.mouse.up()
    expect(result.count).toBe(selectedCount)
    expect(result.members).toBe(9125)
    expect([result.width, result.height]).toEqual([1824, 1750])
    expect(result.stable && result.sameShapes && result.moved).toBe(true)
    expect(result.builds).toBe(0)
    expect(result.captures).toBe(0)
    expect(result.reads).toBe(120 * selectedCount)
    if (!profile) {
      expect(result.span).toBeLessThanOrEqual(2000.2)
      expect(result.completed).toBe(120)
      expect(presentation.frames).toBe(120)
      expect(presentation.duration).toBeLessThanOrEqual(2000.2)
    }
  })
}
