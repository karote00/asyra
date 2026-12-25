import type { Page } from '@playwright/test'
import { offerDrag, type Point, type Rate } from './area-input'
import { intervals, prefix, report, startTrace } from './area-presentation'

export async function idleFrames(page: Page, count = 3) {
  const frames = await page.evaluate(async (n) => {
    const times: number[] = []

    for (let i = 0; i < n; i++) {
      times.push(
        await new Promise<number>((resolve) => requestAnimationFrame(resolve))
      )
    }

    return times
  }, count)

  return intervals(frames)
}

export async function watchArea(page: Page, control = false) {
  return page.evaluateHandle(
    async ({ prefix, control }) => {
      const runtime = control
        ? undefined
        : await import('../src/testing/runtime-access')
      const phases: Record<string, number[]> = {}
      const unsubscribe = runtime?.subscribeToBrowserDragPhases((name, ms) => {
        if (inputs) {
          ;(phases[name] ??= []).push(ms)
        }
      })
      const selection = runtime?.core.getSelection('element')
      let inputs = 0
      let completed = 0
      let finalPoint: { x: number; y: number } | undefined
      let inArea = false
      const marker = control
        ? document.body.appendChild(document.createElement('div'))
        : undefined

      if (marker) {
        marker.style.cssText =
          'width:12px;height:12px;background:black;position:fixed'
      }

      let raf = 0

      const finish = () => {
        if (completed === inputs) {
          return
        }

        completed = inputs
        performance.mark(prefix + 'done-' + completed)
      }

      const move = (event: PointerEvent) => {
        if (!event.isTrusted || !(event.buttons & 1)) {
          return
        }

        performance.mark(prefix + 'input-' + ++inputs)
        finalPoint = { x: event.clientX, y: event.clientY }
        if (marker && !raf) {
          raf = requestAnimationFrame(() => {
            raf = 0
            if (!finalPoint) {
              throw new Error('Missing pointer sample for the control frame')
            }

            marker.style.transform =
              'translate(' + finalPoint.x + 'px,' + finalPoint.y + 'px)'
            finish()
          })
        }
      }

      const dispose = runtime?.core.subscribeToFrameComplete(() => {
        if (completed !== inputs && !inArea) {
          inArea = !!runtime.core.getSystemProperty('areaSelection')
        }

        finish()
      })

      window.addEventListener('pointermove', move, true)

      return () => {
        window.removeEventListener('pointermove', move, true)
        dispose?.()
        unsubscribe?.()
        if (raf) {
          cancelAnimationFrame(raf)
        }

        marker?.remove()
        for (let i = 1; i <= inputs; i++) {
          performance.clearMarks(prefix + 'input-' + i)
          performance.clearMarks(prefix + 'done-' + i)
        }

        return {
          inputs,
          completed,
          inArea,
          finalPoint,
          phases,
          selected: selection?.getSelectedIds().size
        }
      }
    },
    { prefix, control }
  )
}

/** The blank-page control uses the same driver and timestamps with one moving DOM marker. */
export async function measureAreaCadence(
  page: Page,
  from: Point,
  to: Point,
  rate: Rate,
  deep = true,
  control = false
) {
  const session = await page.context().newCDPSession(page)

  try {
    await page.mouse.move(from.x, from.y)
    if (deep) {
      await page.keyboard.down('Meta')
    }

    await page.mouse.down()
    await idleFrames(page)
    const observer = await watchArea(page, control)

    try {
      await session.send('Performance.enable')
      const stop = await startTrace(session)

      const metrics = async () =>
        Object.fromEntries(
          (await session.send('Performance.getMetrics')).metrics.map((m) => [
            m.name,
            m.value
          ])
        )

      const before = await metrics()
      const driver = await offerDrag(session, from, to, rate, deep)

      await idleFrames(page)
      const after = await metrics()
      const events = await stop()
      const observed = await observer.evaluate((read) => read())

      if (!control && !observed.inArea) {
        throw new Error('No live area selection')
      }

      if (
        !observed.finalPoint ||
        Math.abs(observed.finalPoint.x - to.x) > 0.1 ||
        Math.abs(observed.finalPoint.y - to.y) > 0.1
      ) {
        throw new Error('The final pointer position did not reach the page')
      }

      const timing = report(events, driver.sent)

      if (timing.input.count !== observed.inputs) {
        throw new Error('Missing pointer trace events')
      }

      const duration = (key: string) =>
        key in before && key in after ? (after[key] - before[key]) * 1000 : null

      const tasks = ['MajorGC', 'MinorGC', 'GPUTask'].map((name) => {
        const timings = events.filter(
          (t) => t.name === name && t.dur !== undefined
        )

        return {
          name,
          count: timings.length,
          ms: timings.length
            ? timings.reduce((s, e) => s + Number(e.dur), 0) / 1000
            : null
        }
      })

      return {
        ...timing,
        driver,
        observed,
        resources: {
          taskMs: duration('TaskDuration'),
          scriptMs: duration('ScriptDuration'),
          layoutMs: duration('LayoutDuration'),
          tasks
        }
      }
    } finally {
      await observer.dispose()
    }
  } finally {
    await session.detach()
    await page.mouse.up()
    if (deep) {
      await page.keyboard.up('Meta')
    }
  }
}
