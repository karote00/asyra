import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect as baseExpect, test } from './render-test.js'
import { trackNativeWork } from './native-work.js'
import {
  dragMainThreadWork,
  openDragScene,
  panelDragCases
} from './drag-panels.js'
import { selectRecordedArea } from './recorded-area-selection.js'
import {
  compositorEvidence,
  type CompositorEvent
} from './compositor-evidence.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

for (const scenario of [
  { selectedCount: 1, recorded: false },
  { selectedCount: 211, recorded: false },
  { selectedCount: 'area', recorded: true },
  { selectedCount: 1, recorded: true },
  { selectedCount: 211, recorded: true },
  ...(process.env.MODEL_DRAG_PANELS === '1' ? panelDragCases : [])
] as const) {
  const { selectedCount, recorded } = scenario
  const panels = 'panels' in scenario ? scenario.panels : undefined
  const label =
    recorded && selectedCount !== 'area' ? 'recorded perspective ' : ''
  const title = panels
    ? `panel diagnostic - ${panels} - recorded Taipei area drag`
    : `${label}${selectedCount} selected Taipei members follow pointer transport at 60 Hz with affected-only work`

  test(title, async ({ page }, info) => {
    if (recorded) {
      await page.setViewportSize({ width: 1728, height: 882 })
    }

    await trackNativeWork(page)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await openDragScene(page, panels)
    const adapter = await page.evaluate(async () => {
      const adapter = await navigator.gpu.requestAdapter()

      if (!adapter) {
        throw new Error('Missing WebGPU adapter')
      }

      return {
        vendor: adapter.info.vendor,
        architecture: adapter.info.architecture,
        description: adapter.info.description,
        fallback: adapter.info.isFallbackAdapter
      }
    })

    await writeFile(info.outputPath('adapter.json'), JSON.stringify(adapter))
    if (process.env.MODEL_HARDWARE_RENDER === '1') {
      expect(adapter.fallback).toBe(false)
    }

    const point = recorded
      ? await selectRecordedArea(
          page,
          selectedCount === 'area' ? undefined : selectedCount
        )
      : await page.evaluate(async (selectedCount) => {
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
    const initialPositions =
      selectedCount === 'area'
        ? await page.evaluate(
            (ids) =>
              ids.map(
                (id) => window.modelStudio.model.rows.get(id)?.member.position
              ),
            point.ids
          )
        : []
    const trace = await page.context().newCDPSession(page)
    const profile = process.env.MODEL_DRAG_STAGES === '1'
    const owners = process.env.MODEL_DRAG_STAGES === 'owners'
    const captureCPU = profile || process.env.MODEL_DRAG_STAGES === 'cpu'
    const captureAllocations = process.env.MODEL_DRAG_STAGES === 'allocations'

    if (captureCPU) {
      await trace.send('Profiler.enable')
      await trace.send('Profiler.start')
    }

    if (captureAllocations) {
      await trace.send('HeapProfiler.startSampling', {
        samplingInterval: 32768,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true
      })
    }

    await trace.send('Tracing.start', {
      categories:
        'benchmark,disabled-by-default-devtools.timeline.frame,blink.user_timing' +
        (panels ? ',devtools.timeline' : ''),
      transferMode: 'ReturnAsStream'
    })
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    const result = await page.evaluate(
      async ({ point, profile, owners, utilsUrl, ownersUrl }) => {
        const r = window.modelStudio
        const host = document.querySelector<HTMLElement>('#viewport')

        const inputCanvas = host?.querySelector('canvas')

        if (!host || !inputCanvas) {
          throw new Error('Missing viewport input canvas')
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
        let ownerPhases: Record<string, unknown> | undefined

        if (owners) {
          const { observeDragOwners } = await import(
            /* @vite-ignore */ ownersUrl
          )
          const observation = observeDragOwners(r)

          ownerPhases = observation.phases
          restore.push(() => observation.dispose())
        }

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
          restore.push(() => {
            r.core.updateElementProperties = update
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

          // Browsers emit precise PointerEvent metadata before compatibility mouse input.
          inputCanvas.dispatchEvent(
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
          inputCanvas.dispatchEvent(
            new MouseEvent('mousemove', {
              bubbles: true,
              buttons: 1,
              clientX: point.x + 6 + i * 0.2,
              clientY: point.y + 3 + i * 0.1
            })
          )
        }

        const beginning = performance.now()
        let firstMovementFrame = 0
        const first = r.core.subscribeToFrameComplete(() => {
          firstMovementFrame = performance.now() - beginning
          first()
        })

        for (let i = 0; i < 8; i++) {
          move(i)
          await new Promise(requestAnimationFrame)
        }

        await new Promise(requestAnimationFrame)
        const renderUpdates = window.renderCounters.elementUpdates,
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
        const nativeBefore = {
          draws: window.nativeRenderWork.draws,
          uploads: window.nativeRenderWork.uploads,
          submissions: window.nativeRenderWork.submissions,
          ranges: window.nativeRenderWork.matrices.length
        }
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
            firstMovementFrame,
            completed,
            span: slots[120] - slots[0],
            renderUpdates: window.renderCounters.elementUpdates - renderUpdates,
            builds: r.model.preparation.builds - builds,
            captures,
            native: {
              draws: window.nativeRenderWork.draws - nativeBefore.draws,
              uploads: window.nativeRenderWork.uploads - nativeBefore.uploads,
              submissions:
                window.nativeRenderWork.submissions - nativeBefore.submissions,
              ranges:
                window.nativeRenderWork.matrices.length - nativeBefore.ranges
            },
            phases,
            ...(owners ? { ownerPhases } : {}),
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
        owners,
        utilsUrl: '/@fs' + resolve('../../packages/utils/dist/index.js'),
        ownersUrl: '/@fs' + resolve('e2e/drag-owner-phases.ts')
      }
    )
    const completed = new Promise<{ stream?: string }>((resolve) =>
      trace.once('Tracing.tracingComplete', resolve)
    )

    await trace.send('Tracing.end')
    if (captureCPU) {
      const { profile: cpu } = await trace.send('Profiler.stop')

      await writeFile(info.outputPath('cpu.json'), JSON.stringify(cpu))
    }

    if (captureAllocations) {
      const { profile: allocations } = await trace.send(
        'HeapProfiler.stopSampling'
      )

      await writeFile(
        info.outputPath('allocations.json'),
        JSON.stringify(allocations)
      )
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
    const events = JSON.parse(contents).traceEvents
    const presentation = compositorEvidence(
      events as CompositorEvent[],
      'multi-drag',
      result.span
    )

    await writeFile(
      info.outputPath('drag.json'),
      JSON.stringify(
        {
          ...result,
          presentation,
          ...(panels
            ? { panels, mainThreadMs: dragMainThreadWork(events) }
            : {})
        },
        null,
        2
      )
    )
    await writeFile(info.outputPath('trace.json'), contents)
    await page.mouse.move(point.x + 6 + 127 * 0.2, point.y + 3 + 127 * 0.1)
    await page.mouse.up()
    if (selectedCount === 'area') {
      await writeFile(
        info.outputPath('selection.json'),
        JSON.stringify(point, null, 2)
      )
      await page.screenshot({ path: info.outputPath('moved.png') })
      const history = await page.evaluate(
        async ({ ids, initialPositions, origin }) => {
          const r = window.modelStudio

          const positions = () =>
            ids.map((id) => r.model.rows.get(id)?.member.position)

          const moved = positions()

          await r.actions.undo()
          const undone = positions()

          await r.actions.redo()
          const redo = JSON.stringify(positions()) === JSON.stringify(moved)

          const hit = r.core.pickSpatialAtClientPoint(origin)

          if (
            hit?.kind !== 'spatial' ||
            !hit.hit.elementId ||
            !ids.includes(hit.hit.elementId) ||
            !(await r.actions.beginGesture(origin, hit.hit.elementId))
          ) {
            throw new Error('Full-selection cancellation session did not start')
          }

          await r.actions.updateGesture({ x: origin.x + 9, y: origin.y - 6 })
          const changed = positions().every(
            (position, index) =>
              JSON.stringify(position) !== JSON.stringify(moved[index])
          )

          await r.actions.finishGesture(false)

          return {
            undo: JSON.stringify(undone) === JSON.stringify(initialPositions),
            redo,
            cancel:
              changed && JSON.stringify(positions()) === JSON.stringify(moved)
          }
        },
        {
          ids: point.ids,
          initialPositions,
          origin: { x: point.x + 6 + 127 * 0.2, y: point.y + 3 + 127 * 0.1 }
        }
      )

      await writeFile(info.outputPath('history.json'), JSON.stringify(history))
      expect(history).toEqual({ undo: true, redo: true, cancel: true })
      expect(result.count).toBe(4512)
    } else {
      expect(result.count).toBe(selectedCount)
    }

    expect(result.members).toBe(9125)
    expect([result.width, result.height]).toEqual(
      recorded ? [2400, 1594] : [1824, 1750]
    )
    expect(result.stable && result.sameShapes && result.moved).toBe(true)
    expect(result.builds).toBe(0)
    expect(result.captures).toBe(0)
    expect(result.renderUpdates).toBe(120 * result.count)
    if (panels) {
      expect(result.completed).toBe(120)
      expect(presentation.frames).toBeGreaterThan(0)
    } else if (!profile && !owners) {
      expect(result.span).toBeLessThanOrEqual(2000.2)
      expect(result.completed).toBe(120)
      expect(presentation.frames).toBe(120)
      expect(presentation.duration).toBeLessThanOrEqual(2000.2)
    }
  })
}
