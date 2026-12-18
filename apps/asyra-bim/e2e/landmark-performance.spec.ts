import { test, expect as baseExpect } from './render-test.js'
import { trackRenderWork } from './render-work.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

const hardware = process.env.MODEL_HARDWARE_RENDER === '1'
const samples = 24
const windows = ['taipei', 'bridge'].flatMap((demo) => {
  // Leave room for the original six warm-up frames on the first worker.
  const starts = demo === 'bridge' && !hardware ? [0, 2, 8, 14, 20] : [0]

  return starts.map((offset, i) => ({
    demo,
    offset,
    size: (starts[i + 1] ?? samples) - offset
  }))
})

for (const { demo, offset, size } of windows) {
  const range =
    size === samples ? '' : ' - frames ' + (offset + 1) + '-' + (offset + size)

  test(
    `${demo} detailed model navigation retains geometry and bounded frame work${range}`,
    { tag: '@full-model' },
    async ({ page }, info) => {
      await trackRenderWork(page)
      await page.goto('/')
      await expect(page.locator('#status')).toHaveText(
        'Ready - dimensions in metres'
      )
      await page.click(`#${demo}`)
      await expect(page.locator('#status')).toContainText(
        'public-source reconstruction'
      )
      const result = await page.evaluate(
        async ({ offset, size }) => {
          const r = window.modelStudio

          const render = () =>
            new Promise<number>((resolve) => {
              const start = performance.now()
              const release = r.core.subscribeToFrameComplete(() => {
                release()
                resolve(performance.now() - start)
              })

              r.actions.orbit(0.01, 0.002)
            })

          // Replay every previous input. A later worker only needs to
          // present the preceding pose to establish its baseline.
          const warmup = offset === 0 ? 6 : 1
          const prefix = 6 + offset - warmup

          for (let i = 0; i < prefix; i++) {
            r.actions.orbit(0.01, 0.002)
          }

          const lead = []

          for (let i = 0; i < warmup; i++) {
            await render()
            lead.push(r.getCamera())
          }

          const before = {
            ...window.modelRenderWork,
            builds: r.model.preparation.builds,
            renderUpdates: window.renderCounters.elementUpdates,
            revision: r.getRevision()
          }
          const frames = []
          const cameras = []

          for (let i = 0; i < size; i++) {
            frames.push(await render())
            cameras.push(r.getCamera())
          }

          const adapter = await navigator.gpu.requestAdapter()

          return {
            count: r.model.rows.size,
            offset,
            lead,
            cameras,
            frames,
            p95: [...frames].sort((a, b) => a - b)[Math.ceil(size * 0.95) - 1],
            drawsPerFrame: (window.modelRenderWork.draws - before.draws) / size,
            uploads: window.modelRenderWork.uploads - before.uploads,
            builds: r.model.preparation.builds - before.builds,
            renderUpdates:
              window.renderCounters.elementUpdates - before.renderUpdates,
            revisions: r.getRevision() - before.revision,
            viewport: [innerWidth, innerHeight],
            dpr: devicePixelRatio,
            renderer: JSON.stringify(adapter?.info)
          }
        },
        { offset, size }
      )

      await info.attach('landmark-frame-budget', {
        body: JSON.stringify({ demo, ...result }),
        contentType: 'application/json'
      })
      expect(result.frames).toHaveLength(size)
      expect(result.lead).toHaveLength(offset === 0 ? 6 : 1)
      if (demo === 'bridge' && !hardware) {
        expect(result.lead.length + result.frames.length).toBeLessThanOrEqual(8)
      }

      expect(
        new Set(result.cameras.map((camera) => JSON.stringify(camera.position)))
          .size
      ).toBe(size)
      expect(result.drawsPerFrame).toBeGreaterThan(0)
      expect(result.uploads).toBe(0)
      expect(result.builds).toBe(0)
      expect(result.renderUpdates).toBe(0)
      expect(result.revisions).toBe(0)
      expect(result.drawsPerFrame).toBeLessThan(demo === 'taipei' ? 650 : 2000)
      if (hardware) {
        expect(result.frames).toHaveLength(samples)
        expect(result.renderer).not.toMatch(/SwiftShader|Software/i)
        expect(result.p95).toBeLessThan(35)
      }
    }
  )
}
