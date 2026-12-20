import { expect, test } from '@playwright/test'

test('trackpad pinch zooms only the canvas around the pointer and wheel pans', async ({
  page
}, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(300, 240)
  await page.mouse.down()
  await page.mouse.move(480, 360)
  await page.mouse.up()
  const surface = page.getByRole('application')
  const zoom = page.getByRole('navigation', { name: 'Zoom controls' })
  const handle = page.getByRole('button', {
    name: 'Resize top left',
    exact: true
  })
  const before = await handle.boundingBox()
  const toolbar = page.getByRole('navigation', { name: 'Drawing tools' })
  const chrome = await toolbar.boundingBox()
  const viewport = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    ratio: devicePixelRatio,
    scale: visualViewport?.scale
  }))

  expect(
    await surface.evaluate((element) => {
      const event = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        clientX: 600,
        clientY: 400,
        deltaY: -100 * Math.log(1.5)
      })

      element.dispatchEvent(event)

      return event.defaultPrevented
    })
  ).toBe(true)
  await expect(zoom).toContainText('150%')
  const after = await handle.boundingBox()
  const scale = 1.5

  if (!before || !after) {
    throw new Error('Missing resize control')
  }

  expect(after.x + 10).toBeCloseTo(600 + (before.x + 10 - 600) * scale, 0)
  expect(after.y + 10).toBeCloseTo(400 + (before.y + 10 - 400) * scale, 0)
  await surface.dispatchEvent('wheel', {
    deltaX: 40,
    deltaY: 60,
    bubbles: true,
    cancelable: true
  })
  await expect(zoom).toContainText('150%')
  const panned = await handle.boundingBox()

  if (!panned) {
    throw new Error('Missing panned control')
  }

  expect(panned.x).toBeCloseTo(after.x - 40, 0)
  expect(panned.y).toBeCloseTo(after.y - 60, 0)
  await page.mouse.move(600, 400)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -100)
  await page.keyboard.up('Control')
  await expect(zoom).not.toContainText('150%')
  expect(await toolbar.boundingBox()).toEqual(chrome)
  expect(
    await page.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      ratio: devicePixelRatio,
      scale: visualViewport?.scale
    }))
  ).toEqual(viewport)
  await page.screenshot({ path: info.outputPath('pinch-canvas-only.png') })
})

test('wheel scrolling over properties stays native and read-only canvases still navigate', async ({
  page
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(300, 240)
  await page.mouse.down()
  await page.mouse.move(480, 360)
  await page.mouse.up()
  const panel = page.getByRole('complementary', { name: 'Object properties' })
  const zoom = page.getByRole('navigation', { name: 'Zoom controls' })

  expect(
    await panel.evaluate((element) => {
      const event = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: 80
      })

      element.dispatchEvent(event)

      return event.defaultPrevented
    })
  ).toBe(false)
  await expect(zoom).toContainText('100%')
  await page.goto(page.url() + '&readonly=1')
  const canvas = page.getByRole('application')

  await expect(canvas).toBeVisible()
  await canvas.dispatchEvent('wheel', {
    bubbles: true,
    cancelable: true,
    metaKey: true,
    deltaY: -100 * Math.log(1.5),
    clientX: 600,
    clientY: 400
  })
  await expect(zoom).toContainText('150%')
})

test.describe('touch navigation', () => {
  test.use({ hasTouch: true })

  test('two contacts translate and scale without changing the selection', async ({
    page
  }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
    await page.mouse.move(300, 240)
    await page.mouse.down()
    await page.mouse.move(480, 360)
    await page.mouse.up()
    const handle = page.getByRole('button', {
      name: 'Resize top left',
      exact: true
    })
    const before = await handle.boundingBox()

    if (!before) {
      throw new Error('Missing selected shape')
    }

    const session = await page.context().newCDPSession(page)

    const pair = (x: number, r: number) => [
      { id: 1, x: x - r, y: 400 },
      { id: 2, x: x + r, y: 400 }
    ]

    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: pair(600, 50)
      })
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: pair(630, 75)
      })
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: []
      })
      await expect(
        page.getByRole('navigation', { name: 'Zoom controls' })
      ).toContainText('150%')
      await expect
        .poll(async () => (await handle.boundingBox())?.x)
        .toBeCloseTo(630 + (before.x + 10 - 600) * 1.5 - 10, 0)
    } finally {
      await session.detach()
    }
  })
})
