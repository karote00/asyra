import { test, expect } from '@playwright/test'
import { ready } from './desk'

interface Tick {
  timestamp: number
  arrival: number
}
interface Click {
  action: string
  start: number
  end: number
  before: number
}
type CaptureWindow = Window & {
  cameraEvents: { ticks: Tick[]; clicks: Click[] }
}

for (const input of ['locator', 'mouse', 'html']) {
  test(
    'click dispatch and frame pacing during repeated changes - ' + input,
    async ({ page }, info) => {
      const button = (name: string) =>
        page.getByRole('button', { name, exact: true })

      if (input === 'html') {
        // Match the first two-second sample in a same-origin document with
        // only one HTML button. No framework or app code is served here.
        await page.route('**/control.html', (route) =>
          route.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><title>Browser control</title><button aria-label="Toggle">First</button>'
          })
        )
        await page.goto('/control.html')
        await page.evaluate(async () => {
          const b = document.querySelector('button')

          if (!b) {
            throw new Error('Missing browser control')
          }

          b.onclick = () => {
            b.textContent = b.textContent === 'First' ? 'Second' : 'First'
          }

          const start = performance.now()

          while (performance.now() - start < 2000) {
            await new Promise(requestAnimationFrame)
          }
        })
      } else {
        await ready(page)
        await expect(button('Frame performance')).toContainText('FPS')
      }

      await page.evaluate(async () => {
        const ticks: Tick[] = []
        const clicks: Click[] = []

        function tick(timestamp: number) {
          ticks.push({ timestamp, arrival: performance.now() })
          requestAnimationFrame(tick)
        }

        requestAnimationFrame(tick)
        window.addEventListener(
          'click',
          (e) => {
            if (!(e.target instanceof Element)) {
              return
            }

            const action = e.target
              .closest('button')
              ?.getAttribute('aria-label')

            if (!action) {
              return
            }

            clicks.push({
              action,
              start: performance.now(),
              end: -1,
              before: ticks.length - 1
            })
          },
          true
        )
        window.addEventListener('click', () => {
          const click = clicks.at(-1)

          if (click) {
            click.end = performance.now()
          }
        })
        Object.assign(window, { cameraEvents: { ticks, clicks } })
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
      })

      async function activate(name: string) {
        const control = button(name)

        if (input === 'locator') {
          await control.click()

          return
        }

        const box = await control.boundingBox()

        if (!box) {
          throw new Error('Missing camera control')
        }

        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        await page.evaluate(async () => {
          await new Promise(requestAnimationFrame)
          await new Promise(requestAnimationFrame)
        })
      }

      if (input === 'html') {
        for (let i = 0; i < 40; i++) {
          await activate('Toggle')
          await expect(button('Toggle')).toHaveText(
            i % 2 === 0 ? 'Second' : 'First'
          )
        }
      } else {
        for (let i = 0; i < 8; i++) {
          await activate('All cameras')
          await expect(page.locator('iframe:visible')).toHaveCount(4)
          await activate('Compare with live')
          await expect(page.locator('iframe:visible')).toHaveCount(5)
          await activate('Close comparison')
          await expect(page.locator('iframe:visible')).toHaveCount(4)
          await activate('Single camera')
          await expect(page.locator('iframe:visible')).toHaveCount(2)
          await activate('Return to live')
        }
      }

      const { ticks, clicks } = await page.evaluate(async () => {
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)

        return (window as unknown as CaptureWindow).cameraEvents
      })

      expect(clicks).toHaveLength(40)
      const gaps = ticks.slice(1).map((t, i) => {
        const previous = ticks[i]
        const during = clicks.find((c) => c.before === i)
        const prior = clicks.find((c) => c.before === i - 1)
        const upcoming = clicks.find((c) => c.before === i + 1)
        let phase = 'between clicks'

        if (during) {
          phase = 'across click'
        } else if (prior) {
          phase = 'following frame'
        } else if (upcoming) {
          phase = 'before click'
        }

        return {
          phase,
          beforeClick: during ? during.start - previous.arrival : undefined,
          dispatch: during ? during.end - during.start : undefined,
          afterClick: during ? t.arrival - during.end : undefined,
          action: (during ?? prior ?? upcoming)?.action,
          clock: t.timestamp - previous.timestamp,
          arrival: t.arrival - previous.arrival
        }
      })
      const summary = {
        changes: clicks.length,
        input,
        frames: gaps.length,
        maxDispatch: Math.max(...clicks.map((c) => c.end - c.start)),
        peak: Math.max(...gaps.map((g) => g.clock)),
        peakArrival: Math.max(...gaps.map((g) => g.arrival)),
        over25: gaps.filter((g) => g.clock > 25 || g.arrival > 25)
      }

      process.stdout.write(JSON.stringify(summary) + '\n')
      await info.attach('camera-interactions', {
        body: JSON.stringify({ summary, ticks, clicks }),
        contentType: 'application/json'
      })
      expect(clicks.every((c) => c.end >= c.start)).toBe(true)
      expect(gaps.length).toBeGreaterThan(clicks.length)
    }
  )
}
