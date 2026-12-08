import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { trackRenderWork } from './render-work.js'
import {
  compositorEvidence,
  type CompositorEvent
} from './compositor-evidence.js'

for (const demo of ['taipei', 'bridge']) {
  test(`${demo} full UI sustains 60 completed navigation frames per second`, async ({
    page
  }, info) => {
    await trackRenderWork(page)
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click(`#${demo}`)
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
    const session = await page.context().newCDPSession(page)

    const traced = process.env.MODEL_NAV_TRACE === '1'
    const fenced = process.env.MODEL_NAV_FENCES !== '0'

    if (traced) {
      await session.send('Tracing.start', {
        categories:
          'benchmark,disabled-by-default-devtools.timeline.frame,blink.user_timing',
        transferMode: 'ReturnAsStream'
      })
    }

    const result = await page.evaluate(async (fenced) => {
      const r = window.modelStudio
      const canvas =
        document.querySelector<HTMLCanvasElement>('#viewport canvas')
      const gl = canvas?.getContext('webgl2')

      if (!canvas || !gl) {
        throw new Error('Missing full App raster')
      }

      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      const rows = [...r.model.rows.values()]
      const shapes = rows.map((row) => row.shape)
      const triangles = rows.reduce(
        (sum, row) =>
          sum +
          (row.descriptor.shape.kind === 'triangles'
            ? row.descriptor.shape.indices.length / 3
            : 0),
        0
      )

      const counts = () => ({
        ...window.modelRenderWork,
        builds: r.model.preparation.builds,
        reads: r.model.reads,
        revision: r.getRevision()
      })

      const phases = []

      for (const action of ['orbit', 'pan', 'zoom'] as const) {
        r.actions.beginNavigation({
          x: canvas.clientWidth / 2,
          y: canvas.clientHeight / 2
        })
        // Warm ordinary Render scheduling; no direct renderer call or extra render loop.
        for (let i = 0; i < 8; i++) {
          r.actions.orbit(0.002, 0.001)
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve())
          )
        }

        const before = counts()
        const submitted: number[] = [],
          completed: number[] = [],
          frames: number[] = []
        let fence: WebGLSync | null = null,
          unretiredAtProbe = 0,
          renderedAtBoundary = 0
        const release = r.core.subscribeToFrameComplete(() => {
          completed.push(performance.now())
          if (fence) {
            gl.deleteSync(fence)
          }

          if (fenced) {
            fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
            gl.flush()
          }
        })

        for (let i = 0; i < 121; i++) {
          await new Promise<void>((resolve) =>
            requestAnimationFrame((time) => {
              frames.push(time)
              if (i === 0) {
                performance.mark(`model-navigation-${action}-start`)
              }

              if (i === 120) {
                performance.mark(`model-navigation-${action}-end`)
              }

              if (fence) {
                const status = gl.clientWaitSync(fence, 0, 0)

                if (status === gl.TIMEOUT_EXPIRED) {
                  unretiredAtProbe++
                } else if (status === gl.WAIT_FAILED) {
                  throw new Error('GPU fence failed')
                } else {
                  renderedAtBoundary++
                }

                gl.deleteSync(fence)
                fence = null
              }

              if (i < 120) {
                submitted.push(performance.now())
                if (action === 'orbit') {
                  r.actions.orbit(0.004, 0.001)
                }

                if (action === 'pan') {
                  r.actions.pan(i < 60 ? 1 : -1, 0.25)
                }

                if (action === 'zoom') {
                  r.actions.zoom(i < 60 ? 1.002 : 1 / 1.002)
                }
              }

              resolve()
            })
          )
        }

        release()
        if (fence) {
          gl.deleteSync(fence)
        }

        r.actions.endNavigation()
        const after = counts()
        const gaps = completed
          .slice(1)
          .map((t, i) => t - completed[i])
          .sort((a, b) => a - b)

        phases.push({
          action,
          submitted: submitted.length,
          completed: completed.length,
          renderedAtBoundary,
          unretiredAtProbe,
          fps:
            ((completed.length - 1) * 1000) /
            (completed[completed.length - 1] - completed[0]),
          p95: gaps[Math.floor(gaps.length * 0.95)],
          maximum: gaps[gaps.length - 1],
          cadence: frames.slice(1).map((t, i) => t - frames[i]),
          frameSlotSpan: frames[frames.length - 1] - frames[0],
          frameSlotBudget: ((frames.length - 1) * 1000) / 60,
          uploads: after.uploads - before.uploads,
          builds: after.builds - before.builds,
          reads: after.reads - before.reads,
          revisions: after.revision - before.revision,
          draws: after.draws - before.draws
        })
      }

      return {
        members: rows.length,
        triangles,
        phases,
        sourceUnchanged: rows.every((row, i) => row.shape === shapes[i]),
        backend: debug
          ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER),
        buffer: [canvas.width, canvas.height],
        css: [canvas.clientWidth, canvas.clientHeight],
        dpr: devicePixelRatio
      }
    }, fenced)

    await writeFile(
      info.outputPath('navigation.json'),
      JSON.stringify({ demo, traced, fenced, ...result }, null, 2)
    )
    if (traced) {
      // Retain presentation feedback for the final measured frame before closing
      // the trace. These drain frames are outside all phase markers and budgets.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
      )
      const complete = new Promise<{ stream?: string }>((resolve) =>
        session.once('Tracing.tracingComplete', resolve)
      )

      await session.send('Tracing.end')
      const { stream } = await complete

      if (!stream) {
        throw new Error('Compositor trace stream unavailable')
      }

      let trace = ''

      for (;;) {
        const chunk = await session.send('IO.read', { handle: stream })

        trace += chunk.data
        if (chunk.eof) {
          break
        }

        if (trace.length > 48 * 1024 * 1024) {
          throw new Error('Trace exceeds bounded evidence budget')
        }
      }

      await session.send('IO.close', { handle: stream })
      await writeFile(info.outputPath('compositor-trace.json'), trace)
      const names: Record<string, number> = {}

      const events = JSON.parse(trace).traceEvents as CompositorEvent[]

      for (const event of events) {
        if (
          /DrawFrame|FramePresented|Presentation|SwapBuffers|SubmitCompositorFrame/.test(
            event.name
          )
        ) {
          names[event.name] = (names[event.name] ?? 0) + 1
        }
      }

      const presented = result.phases.map((phase) => ({
        action: phase.action,
        ...compositorEvidence(
          events,
          `model-navigation-${phase.action}`,
          phase.frameSlotSpan
        )
      }))

      await writeFile(
        info.outputPath('presentation.json'),
        JSON.stringify(presented, null, 2)
      )
      for (const phase of presented) {
        expect
          .soft(
            phase.frames,
            `${demo} ${phase.action} complete compositor frames`
          )
          .toBeGreaterThan(1)
        expect
          .soft(
            phase.duration,
            `${demo} ${phase.action} complete presented frames per 60-Hz window`
          )
          .toBeLessThanOrEqual(phase.budget + 0.2)
        expect
          .soft(
            phase.drain,
            `${demo} ${phase.action} presentation queue stays bounded`
          )
          .toBeLessThanOrEqual(1000 / 60 + 0.2)
      }

      await writeFile(
        info.outputPath('navigation.json'),
        JSON.stringify({ demo, ...result, compositorEvents: names }, null, 2)
      )
    }

    await session.detach()
    await page.screenshot({ path: info.outputPath('full-ui.png') })
    expect(result.sourceUnchanged).toBe(true)
    expect(result.backend).not.toMatch(/SwiftShader|Software/i)
    for (const phase of result.phases) {
      expect
        .soft(phase.uploads, `${demo} ${phase.action} geometry uploads`)
        .toBe(0)
      expect.soft(phase.builds).toBe(0)
      expect.soft(phase.reads).toBe(0)
      expect.soft(phase.revisions).toBe(0)
      expect
        .soft(phase.completed, `${demo} ${phase.action} rendered updates`)
        .toBeGreaterThanOrEqual(120)
      expect
        .soft(phase.frameSlotSpan, `${demo} ${phase.action} 60-Hz cadence`)
        .toBeLessThanOrEqual(phase.frameSlotBudget + 0.2)
      // The fence can belong to the current frame and is a retirement probe,
      // not evidence of a missed presentation deadline.
    }
  })
}
