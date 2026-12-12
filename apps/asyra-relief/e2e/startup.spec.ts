import { test, expect } from '@playwright/test'
import { ready } from './desk'
import { traditionalChinese as zh } from '../src/i18n/zh-TW'

for (const lang of ['zh-TW', 'en']) {
  test(
    'opening flight monitors from a cold page - ' + lang,
    async ({ page }, info) => {
      const label = (s: string) => (lang === 'en' ? s : zh[s])

      const button = (s: string) =>
        page.getByRole('button', { name: label(s), exact: true })

      await page.addInitScript(() => {
        if (window !== window.parent) {
          return
        }

        const stamps: number[] = []
        const tasks: { time: number; duration: number }[] = []
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            tasks.push({ time: entry.startTime, duration: entry.duration })
          }
        })

        observer.observe({ type: 'longtask', buffered: true })

        function sample(time: number) {
          stamps.push(time)
          requestAnimationFrame(sample)
        }

        requestAnimationFrame(sample)
        Object.assign(window, { bootMetrics: { stamps, tasks } })
      })
      await ready(page, '/?lang=' + lang)
      const loaded = await page.evaluate(() => performance.now())

      await button('All cameras').click()
      await expect(button('Single camera')).toBeEnabled()
      const wall = await page.evaluate(() => performance.now())

      await button('Map layers').click()
      await page.getByLabel(label('Weather grid')).check()
      await button('Map layers').click()
      await button('Frame performance').click()
      await expect(page.locator('tbody tr')).toHaveCount(5)
      const windows = await page.locator('tbody tr').allTextContents()
      const report = await page.evaluate(
        ({ loaded, wall }) => {
          const { stamps, tasks } = (
            window as unknown as {
              bootMetrics: {
                stamps: number[]
                tasks: { time: number; duration: number }[]
              }
            }
          ).bootMetrics
          const current = stamps.filter((stamp) => stamp > loaded)
          const gaps = current.slice(1).map((time, i) => time - current[i])

          return {
            loaded,
            wall,
            frames: gaps.length,
            peak: Math.max(...gaps),
            over25: gaps.filter((gap) => gap > 25).length,
            tasks: tasks.slice(-10)
          }
        },
        { loaded, wall }
      )

      await info.attach('startup', {
        body: JSON.stringify({ report, windows }),
        contentType: 'application/json'
      })
      process.stdout.write(JSON.stringify({ lang, report, windows }) + '\n')
      expect(report.frames).toBeGreaterThan(0)
    }
  )
}
