import { test, expect as baseExpect } from './render-test.js'
import { trackRenderWork } from './render-work.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

for (const demo of ['taipei', 'bridge']) {
  test(
    `${demo} detailed model navigation retains geometry and bounded frame work`,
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
      const result = await page.evaluate(async () => {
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

        for (let i = 0; i < 6; i++) {
          await render()
        }

        const before = {
          ...window.modelRenderWork,
          builds: r.model.preparation.builds,
          renderUpdates: window.renderCounters.elementUpdates,
          revision: r.getRevision()
        }
        const frames = []

        for (let i = 0; i < 24; i++) {
          frames.push(await render())
        }

        const adapter = await navigator.gpu.requestAdapter()

        return {
          count: r.model.rows.size,
          frames,
          p95: [...frames].sort((a, b) => a - b)[22],
          drawsPerFrame: (window.modelRenderWork.draws - before.draws) / 24,
          uploads: window.modelRenderWork.uploads - before.uploads,
          builds: r.model.preparation.builds - before.builds,
          renderUpdates:
            window.renderCounters.elementUpdates - before.renderUpdates,
          revisions: r.getRevision() - before.revision,
          viewport: [innerWidth, innerHeight],
          dpr: devicePixelRatio,
          renderer: JSON.stringify(adapter?.info)
        }
      })

      await info.attach('landmark-frame-budget', {
        body: JSON.stringify({ demo, ...result }),
        contentType: 'application/json'
      })
      expect(result.uploads).toBe(0)
      expect(result.builds).toBe(0)
      expect(result.renderUpdates).toBe(0)
      expect(result.revisions).toBe(0)
      expect(result.drawsPerFrame).toBeLessThan(demo === 'taipei' ? 650 : 2000)
      if (process.env.MODEL_HARDWARE_RENDER === '1') {
        expect(result.renderer).not.toMatch(/SwiftShader|Software/i)
        expect(result.p95).toBeLessThan(35)
      }
    }
  )
}
