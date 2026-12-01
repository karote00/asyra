import { expect, test } from '@playwright/test'

test('mechanical main bodies remain articulated during playback and report frame timing', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 1600, height: 1000 })
  await page.goto('/?example=robot')
  await expect(page.getByRole('status')).toHaveText('Local runtime ready')
  await expect(page.getByLabel('Candidate', { exact: true })).toHaveValue(/.+/)
  await page.getByLabel('Wireframe', { exact: true }).uncheck()
  await page.getByRole('button', { name: 'Experiments', exact: true }).click()
  await page.getByRole('tab', { name: 'Preview', exact: true }).click()
  const play = page.getByRole('button', {
    name: 'Play trajectory',
    exact: true
  })

  await expect(play).toBeInViewport()
  await page.screenshot({ path: info.outputPath('mechanical-overview.png') })
  await play.click()
  const samplingWindowMs = 5000
  const deltas = await page.evaluate(
    (samplingWindowMs) =>
      new Promise<number[]>((resolve) => {
        const samples: number[] = []
        let previous = 0
        let warmup = 15
        let frameRequestId = 0

        const finish = () => {
          window.clearTimeout(deadline)
          window.cancelAnimationFrame(frameRequestId)
          resolve(samples)
        }

        const deadline = window.setTimeout(finish, samplingWindowMs)

        const frame = (now: number) => {
          if (previous && warmup-- <= 0) {
            samples.push(now - previous)
          }

          previous = now
          if (samples.length >= 90) {
            finish()
          } else {
            frameRequestId = requestAnimationFrame(frame)
          }
        }

        frameRequestId = requestAnimationFrame(frame)
      }),
    samplingWindowMs
  )

  await page
    .getByRole('button', { name: 'Pause trajectory', exact: true })
    .click()
  const sorted = [...deltas].sort((a, b) => a - b)
  const metrics = {
    medianMs: sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : null,
    p95Ms:
      sorted.length > 0 ? sorted[Math.ceil((sorted.length - 1) * 0.95)] : null,
    maxMs: sorted.at(-1) ?? null,
    frames: deltas.length
  }

  await info.attach('frame-timing.json', {
    contentType: 'application/json',
    body: JSON.stringify({
      ...metrics,
      samplingWindowMs,
      baseURL: info.project.use.baseURL,
      viewport: page.viewportSize(),
      state:
        'complete original mechanical parts, wireframe off, saved trajectory playback',
      limitations:
        'Observation only; browser scheduling on this host, with no controlled reference host or cross-version baseline.'
    })
  })
  const slider = page.getByLabel('Sampled trajectory preview time')

  for (const [time, key] of [
    [0, 'Home'],
    [4, null],
    [8, 'End']
  ] as const) {
    await slider.focus()
    if (key) {
      await slider.press(key)
    } else {
      await slider.fill('4')
    }

    await page.screenshot({
      path: info.outputPath(`mechanical-pose-${time}.png`)
    })
  }

  await page.getByRole('button', { name: 'Return to editing pose' }).click()
  await page.getByRole('button', { name: 'Reset view' }).click()
  const canvas = page.locator('canvas')

  await canvas.hover()
  // Exercise the browser's explicit pinch-zoom signal for the close-up.
  await page.keyboard.down('Control')
  try {
    await page.mouse.wheel(0, -420)
  } finally {
    await page.keyboard.up('Control')
  }

  await page.screenshot({ path: info.outputPath('mechanical-closeup.png') })
})
