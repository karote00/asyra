import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect as baseExpect, test } from './render-test.js'
import { createDragInput } from './drag-input.js'
import { captureAreaStart, verifyAreaHistory } from './drag-history.js'
import { deliveryDragCases, observeDragDelivery } from './drag-delivery.js'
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
  ...deliveryDragCases,
  ...(process.env.MODEL_DRAG_PANELS === '1' ? panelDragCases : [])
] as const) {
  const { selectedCount, recorded } = scenario
  const panels = 'panels' in scenario ? scenario.panels : undefined
  const label =
    recorded && selectedCount !== 'area' ? 'recorded perspective ' : ''
  const delivery = 'delivery' in scenario ? scenario.delivery : undefined
  const diagnostic =
    (delivery && `delivery diagnostic - ${delivery}`) ||
    (panels && `panel diagnostic - ${panels}`)
  const title = diagnostic
    ? `${diagnostic} - recorded Taipei area drag`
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
    const areaStart =
      selectedCount === 'area'
        ? await captureAreaStart(page, point.ids)
        : undefined
    const probe = delivery ? await observeDragDelivery(page) : undefined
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
    const driver = await createDragInput(page, point)

    await page.mouse.move(point.x, point.y)
    const down = performance.now()

    await page.mouse.down()
    const downMs = performance.now() - down
    const result = await page.evaluate(
      async ({ driver, point, profile, owners, utilsUrl, ownersUrl }) => {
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

          const update = r.core.updateLocalComputedData.bind(r.core)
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

          r.core.updateLocalComputedData = measure(
            'bim:computed-preview',
            update
          )
          restore.push(() => {
            r.core.updateLocalComputedData = update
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

          driver.move(i)
        }

        const beginning = performance.now()
        let firstMovementFrame = 0
        const first = r.core.subscribeToFrameComplete(() => {
          firstMovementFrame = performance.now() - beginning
          first()
        })

        await driver.warmup(move)
        const renderUpdates = window.renderCounters.elementUpdates,
          fieldUpdates = window.renderCounters.fieldUpdates,
          fieldSubmissions = window.renderCounters.fieldSubmissions,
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

        try {
          const span = await driver.measure(move)
          const canvas = host.querySelector('canvas')

          if (!canvas) {
            throw new Error('Missing canvas')
          }

          return {
            firstMovementFrame,
            completed,
            span,
            renderUpdates: window.renderCounters.elementUpdates - renderUpdates,
            fieldUpdates: window.renderCounters.fieldUpdates - fieldUpdates,
            fieldSubmissions:
              window.renderCounters.fieldSubmissions - fieldSubmissions,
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
        }
      },
      {
        driver,
        point,
        profile,
        owners,
        utilsUrl: '/@fs' + resolve('../../packages/utils/dist/index.js'),
        ownersUrl: '/@fs' + resolve('e2e/drag-owner-phases.ts')
      }
    )

    await driver.dispose()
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
          downMs,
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
    const endPoint = { x: point.x + 6 + 127 * 0.2, y: point.y + 3 + 127 * 0.1 }

    await page.mouse.move(endPoint.x, endPoint.y)
    await page.mouse.up()
    if (probe) {
      // Keep screenshot capture outside the release measurement.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      )
    }

    if (areaStart) {
      await writeFile(
        info.outputPath('selection.json'),
        JSON.stringify(point, null, 2)
      )
      await page.screenshot({ path: info.outputPath('moved.png') })
      await verifyAreaHistory(page, info, areaStart, endPoint, probe)
    }

    expect(result.count).toBe(selectedCount === 'area' ? 4512 : selectedCount)
    expect(result.members).toBe(9125)
    expect([result.width, result.height]).toEqual(
      recorded ? [2400, 1594] : [1824, 1750]
    )
    expect(result.stable && result.sameShapes && result.moved).toBe(true)
    expect(result.builds).toBe(0)
    expect(result.captures).toBe(0)
    expect(result.renderUpdates).toBe(120 * result.count)
    expect(result.fieldUpdates).toBe(120 * result.count * (recorded ? 3 : 2))
    if (delivery === 'current') {
      expect(result.fieldSubmissions).toBe(120)
    }

    if (panels || delivery) {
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
