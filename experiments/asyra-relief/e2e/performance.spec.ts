import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { ready } from './desk'

for (const scenario of ['flood', 'fire']) {
  test(
    'six active surfaces with weather - ' + scenario,
    async ({ page, browser }, info) => {
      await ready(page, '/?exercise=' + scenario)
      await page.getByRole('button', { name: 'All cameras' }).click()
      await expect(
        page.getByRole('button', { name: 'Single camera' })
      ).toBeEnabled()
      await page.getByRole('button', { name: 'Map layers' }).click()
      await page.getByLabel('Weather grid').check()
      await page.getByRole('button', { name: 'Map layers' }).click()
      await expect(page.getByText('12,288 simulated stations')).toBeVisible()
      await page.getByRole('button', { name: 'Compare with live' }).click()
      await expect(
        page.getByRole('button', { name: 'Close comparison' })
      ).toBeEnabled()
      await page.getByRole('button', { name: 'Frame performance' }).click()
      await expect(page.locator('tbody tr')).toHaveCount(6)
      await page.screenshot({
        path: info.outputPath('wall-' + scenario + '.png')
      })
      const renderer = await page
        .frameLocator('#flight iframe')
        .locator('canvas')
        .evaluate((node) => {
          const gl = (node as HTMLCanvasElement).getContext('webgl2')
          const ext = gl?.getExtension('WEBGL_debug_renderer_info')

          return gl && ext
            ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
            : 'unavailable'
        })
      // Ignore the screenshot and the partial interval around it. Collect ten
      // complete consecutive two-second windows from real Core completions.
      const result = await page.locator('tbody').evaluate(
        (table) =>
          new Promise<
            {
              name: string
              count: number
              duration: number
              peak: number
              p95: number
            }[][]
          >((resolve) => {
            const windows: {
              name: string
              count: number
              duration: number
              peak: number
              p95: number
            }[][] = []
            let warmed = false
            const observer = new MutationObserver(() => {
              if (!warmed) {
                warmed = true

                return
              }

              const sample = Array.from(
                table.querySelectorAll('tr'),
                (row) => ({
                  name: row.cells[0].textContent ?? '',
                  count: Number(row.dataset.frames),
                  duration: Number(row.dataset.duration),
                  p95: Number(row.cells[2].textContent),
                  peak: Number(row.cells[3].textContent)
                })
              )

              windows.push(sample)
              if (windows.length === 10) {
                observer.disconnect()
                resolve(windows)
              }
            })

            observer.observe(table, {
              subtree: true,
              attributes: true,
              attributeFilter: ['data-end']
            })
          })
      )
      const summary = result[0].map(({ name }, i) => {
        const samples = result.map((window) => window[i])
        const duration = samples.reduce((sum, row) => sum + row.duration, 0)
        const count = samples.reduce((sum, row) => sum + row.count, 0)

        return {
          name,
          count,
          duration,
          fps: (count * 1000) / duration,
          slowest: Math.min(
            ...samples.map((s) => (s.count * 1000) / s.duration)
          ),
          worstP95: Math.max(...samples.map((s) => s.p95)),
          peak: Math.max(...samples.map((s) => s.peak))
        }
      })
      const report = {
        scenario,
        mode: info.project.name,
        renderer,
        chrome: browser.version(),
        viewport: page.viewportSize(),
        summary,
        result
      }

      const evidence = info.outputPath('completed-frames.json')

      await writeFile(evidence, JSON.stringify(report, null, 2) + '\n')
      await info.attach('completed-frames', {
        path: evidence,
        contentType: 'application/json'
      })
      process.stdout.write(
        JSON.stringify({ ...report, result: undefined }) + '\n'
      )
      expect(summary.map((r) => r.name)).toEqual([
        'map',
        'flight',
        'trace',
        'left',
        'right',
        'live'
      ])
      for (const row of summary) {
        expect(row.duration).toBeGreaterThanOrEqual(20000)
        if (info.project.name === 'uncapped') {
          expect(row.fps).toBeGreaterThanOrEqual(60)
          expect(row.slowest).toBeGreaterThanOrEqual(60)
        } else {
          // A paced display produces an integer number of refreshes. Accept
          // only the nearest count to 60 Hz over the entire measured span.
          expect(row.count).toBeGreaterThanOrEqual(
            Math.round((row.duration * 60) / 1000)
          )
        }
      }
    }
  )
}
