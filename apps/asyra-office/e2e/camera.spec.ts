import { expect, test } from '@playwright/test'

// Exercise the same live scene at a supported laptop viewport.
test.use({ viewport: { width: 1024, height: 768 } })

// Frame counts observe presentation progress, not a machine-dependent FPS budget.
async function frames(page: import('@playwright/test').Page, count: number) {
  await page.evaluate(
    (remaining) =>
      new Promise<void>((resolve) => {
        function next() {
          if (--remaining <= 0) {
            resolve()
          } else {
            requestAnimationFrame(next)
          }
        }

        requestAnimationFrame(next)
      }),
    count
  )
}

test('held camera input progresses without repeat', async ({ page }, info) => {
  await page.goto('/')
  // Wait for the scene readiness signal before interacting.
  await page
    .getByRole('status', { name: 'Scene status' })
    .filter({ hasText: /^Demo scene ready$/ })
    .waitFor()
  const canvas = page.locator('canvas')
  const bounds = await canvas.boundingBox()

  if (!bounds) {
    throw new Error('Scene viewport missing')
  }

  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2
  )
  await page.mouse.down()
  await page.mouse.move(
    bounds.x + bounds.width / 2 + 80,
    bounds.y + bounds.height / 2,
    { steps: 3 }
  )
  await page.mouse.up()
  await page.keyboard.down('w')
  await frames(page, 3)
  // The viewport is already visible and fixed. Capture its known rectangle
  // without locator scroll/stability work while the camera is continuously moving.
  const first = await page.screenshot({
    clip: bounds,
    path: info.outputPath('moving-first.png')
  })

  await frames(page, 3)
  const second = await page.screenshot({
    clip: bounds,
    path: info.outputPath('moving-later.png')
  })

  expect(second.equals(first)).toBe(false)
  await page.keyboard.up('w')
  await page.getByRole('searchbox').focus()
})

test('release settles without continued movement', async ({ page }, info) => {
  await page.goto('/')
  await page
    .getByRole('status', { name: 'Scene status' })
    .filter({ hasText: /^Demo scene ready$/ })
    .waitFor()
  const canvas = page.locator('canvas')

  await canvas.click()
  await page.keyboard.down('d')
  await frames(page, 3)
  await page.keyboard.up('d')
  // Wait on elapsed presentation time for the documented release tail to settle.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const start = performance.now()

        function next(now: number) {
          if (now - start >= 800) {
            resolve()
          } else {
            requestAnimationFrame(next)
          }
        }

        requestAnimationFrame(next)
      })
  )
  const released = await canvas.screenshot({
    path: info.outputPath('released.png')
  })

  await frames(page, 3)
  expect((await canvas.screenshot()).equals(released)).toBe(true)
})

test('text focus immediately cancels held camera movement', async ({
  page
}, info) => {
  await page.goto('/')
  await page
    .getByRole('status', { name: 'Scene status' })
    .filter({ hasText: /^Demo scene ready$/ })
    .waitFor()
  const canvas = page.locator('canvas')

  await canvas.click()
  await page.keyboard.down('w')
  await frames(page, 3)
  const search = page.getByRole('searchbox')

  await search.focus()
  const stopped = await canvas.screenshot({
    path: info.outputPath('text-focus.png')
  })

  await search.fill('wasd')
  await frames(page, 3)
  // Restore the same overlay state before comparing the rendered scene.
  await search.fill('')
  expect((await canvas.screenshot()).equals(stopped)).toBe(true)
  await page.keyboard.up('w')

  await info.attach('review-state', {
    body: JSON.stringify({
      url: page.url(),
      viewport: page.viewportSize(),
      scenario: 'held W, text focus cancellation, held D and release',
      animation: 'real app camera, no repeat events injected'
    }),
    contentType: 'application/json'
  })
})

test('mouse orbit, wheel and touch share one scene and release on cancellation', async ({
  page
}, info) => {
  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByLabel('Scene status')).toHaveText('Demo scene ready')
  const canvas = page.locator('canvas')
  const view = page.getByLabel('Current view')
  const bounds = await canvas.boundingBox()

  if (!bounds) {
    throw new Error('Missing scene canvas')
  }

  const x = Math.round(bounds.x + bounds.width / 2)
  const y = Math.round(bounds.y + bounds.height / 2)

  // Only compare the scene. Status text and hover feedback occupy the top and bottom.
  const scene = (path?: string) =>
    page.screenshot({
      path,
      clip: { ...bounds, y: bounds.y + 80, height: bounds.height - 160 }
    })

  await frames(page, 3)
  const original = await scene(info.outputPath('initial.png'))

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 92, y + 32, { steps: 4 })
  await page.mouse.up()
  await expect(view).toHaveText('Free view')
  await frames(page, 3)
  const orbit = await scene(info.outputPath('orbit.png'))

  expect(orbit.equals(original)).toBe(false)
  await page.mouse.move(x, y)
  await frames(page, 3)
  expect((await scene()).equals(orbit)).toBe(true)
  await page.mouse.wheel(0, -230)
  await frames(page, 4)
  expect((await scene()).equals(orbit)).toBe(false)
  await page.getByRole('button', { name: /overview/i }).click()
  await expect(view).toHaveText('Overview')
  await frames(page, 3)
  expect((await scene()).equals(original)).toBe(true)

  const session = await page.context().newCDPSession(page)

  try {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }]
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x - 70, y }]
    })
    await expect(view).toHaveText('Free view')
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchCancel',
      touchPoints: []
    })
    await frames(page, 3)
    const stopped = await scene(info.outputPath('touch.png'))

    expect(stopped.equals(original)).toBe(false)
    await frames(page, 3)
    expect((await scene()).equals(stopped)).toBe(true)
  } finally {
    await session.detach()
  }

  expect(errors).toEqual([])
})
