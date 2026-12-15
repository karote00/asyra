import { test, expect } from '@playwright/test'
test('measure paired model presentation during playback, rotation and scrubbing', async ({
  page,
  context
}, info) => {
  await page.goto('/prepare.html?lang=en#assessment')
  await page.getByRole('button', { name: 'Time history' }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('article')).toHaveCount(2)
  const client = await context.newCDPSession(page)
  const stamps: number[] = []

  client.on('Tracing.dataCollected', ({ value }) => {
    for (const item of value) {
      if (
        item.name === 'AnimationFrame::Presentation' &&
        typeof item.ts === 'number'
      ) {
        stamps.push(item.ts / 1000)
      }
    }
  })
  await client.send('Tracing.start', {
    categories: 'devtools.timeline',
    transferMode: 'ReportEvents'
  })
  const data = await page.evaluate(
    () =>
      new Promise<{ draws: number; delay: number; geometryWindows: number[] }>(
        (resolve, reject) => {
          const sliders = document.querySelectorAll<HTMLInputElement>(
            'input[type="range"]'
          )
          const setter = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value'
          )?.set
          const geometry = document.querySelector('article svg')

          if (!setter || !geometry || sliders.length < 4) {
            reject(Error('Missing paired controls'))

            return
          }

          let draws = 0,
            last = 0,
            delay = 0
          const geometryWindows = Array<number>(10).fill(0)
          const observer = new MutationObserver(() => {
            if (last) {
              delay = Math.max(delay, performance.now() - last)
              last = 0
            }

            const slot = Math.floor((performance.now() - start - 2000) / 2000)

            if (slot >= 0 && slot < 10) {
              geometryWindows[slot]++
            }

            draws++
          })

          observer.observe(geometry, {
            subtree: true,
            attributes: true,
            attributeFilter: ['d']
          })
          const start = performance.now()

          function frame(now: number) {
            const elapsed = now - start

            if (elapsed > 22500) {
              observer.disconnect()
              resolve({ draws, delay, geometryWindows })

              return
            }

            if (elapsed > 7000) {
              const n = elapsed < 14000 ? 1 : 3

              if (!last) {
                last = performance.now()
              }

              setter?.call(
                sliders[n],
                String(
                  Math.floor(elapsed / (n === 1 ? 9 : 5)) %
                    Number(sliders[n].max)
                )
              )
              sliders[n].dispatchEvent(new Event('input', { bubbles: true }))
            }

            requestAnimationFrame(frame)
          }

          requestAnimationFrame(frame)
        }
      )
  )
  const finished = new Promise<void>((resolve) =>
    client.once('Tracing.tracingComplete', () => resolve())
  )

  await client.send('Tracing.end')
  await finished
  const unique = Array.from(new Set(stamps)).sort((a, b) => a - b)
  const start = unique[0] + 2000
  const frames = unique.filter((t) => t >= start && t < start + 20000)
  const counts = Array.from(
    { length: 10 },
    (_, i) =>
      frames.filter((t) => t >= start + 2000 * i && t < start + 2000 * (i + 1))
        .length
  )
  const intervals = frames.slice(1).map((time, i) => time - frames[i])
  const gaps = intervals.filter((n) => n > 25).length
  const longest = Math.max(...intervals)
  const details = {
    browser: context.browser()?.version(),
    mode: info.project.name,
    counts,
    gaps,
    longest,
    ...data
  }

  await info.attach('presentation', {
    body: JSON.stringify(details),
    contentType: 'application/json'
  })
  expect(frames.length).toBeGreaterThan(0)
  expect(data.draws).toBeGreaterThan(100)
  if (info.project.name === 'uncapped') {
    expect(
      Math.min(...data.geometryWindows),
      JSON.stringify(details)
    ).toBeGreaterThanOrEqual(120)
    expect(Math.min(...counts), JSON.stringify(details)).toBeGreaterThanOrEqual(
      120
    )
  }
})

test('measure visible paired roof changes during default static playback', async ({
  page
}, info) => {
  await page.goto('/prepare.html?lang=en#assessment')
  await page.getByLabel('Position', { exact: true }).fill('0')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  const result = await page.evaluate(
    () =>
      new Promise<{ ticks: number; changes: number[]; elapsed: number }>(
        (resolve, reject) => {
          const roofs = Array.from(
            document.querySelectorAll(
              'article svg g:last-of-type path:last-of-type'
            )
          )

          if (roofs.length !== 2) {
            reject(Error('Expected two roof plates'))

            return
          }

          let start = 0,
            ticks = 0
          const last = roofs.map((roof) => roof.getAttribute('d'))
          const changes = [0, 0]

          const tick = (now: number) => {
            if (!start) {
              start = now
            } else {
              ticks++
              roofs.forEach((plate, i) => {
                const path = plate.getAttribute('d')

                if (path !== last[i]) {
                  changes[i]++
                }

                last[i] = path
              })
            }

            if (now - start < 4000) {
              requestAnimationFrame(tick)
            } else {
              resolve({ ticks, changes, elapsed: now - start })
            }
          }

          requestAnimationFrame(tick)
        }
      )
  )

  await info.attach('roofs', {
    body: JSON.stringify(result),
    contentType: 'application/json'
  })
  for (const count of result.changes) {
    // At high uncapped refresh rates two projections may round to the same SVG coordinate.
    const expectation =
      info.project.name === 'uncapped'
        ? Math.ceil(result.elapsed * 0.06)
        : result.ticks * 0.98

    expect(count, JSON.stringify(result)).toBeGreaterThanOrEqual(expectation)
  }
})
