import { expect, test } from '@playwright/test'

test.describe.configure({ timeout: 0 })

test('registered canvas input preserves native subpixel coordinates in arrival order', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.evaluate(() => {
    const manager = window.modelStudio.core.getSessionManager()
    const input = manager.handleSessionInput.bind(manager)
    const points: unknown[] = []

    manager.handleSessionInput = (name, phase, read, reason) =>
      input(
        name,
        phase,
        () => {
          const value = read()
          const canvas = value.detail?.canvas as { point?: unknown } | undefined

          points.push(canvas?.point)
          sessionStorage.setItem('canvas-input-points', JSON.stringify(points))

          return value
        },
        reason
      )
  })
  const box = await page.locator('#viewport canvas').first().boundingBox()

  if (!box) {
    throw new Error('Missing renderer canvas')
  }

  const x = Math.floor(box.x + box.width / 2) + 0.25,
    y = Math.floor(box.y + box.height / 2) + 0.5

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 10, y + 10)
  await page.mouse.move(x + 10.25, y + 10.25)
  await page.mouse.move(x + 10, y + 10)
  await page.mouse.up()
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(sessionStorage.getItem('canvas-input-points') ?? '[]')
      )
    )
    .toEqual([
      { x, y },
      { x: x + 10, y: y + 10 },
      { x: x + 10.25, y: y + 10.25 },
      { x: x + 10, y: y + 10 },
      { x: x + 10, y: y + 10 }
    ])
})

test('BIM interprets pixels, lines and pages using the canvas height', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  const ratios = await page
    .locator('#viewport canvas')
    .first()
    .evaluate((canvas) => {
      const box = canvas.getBoundingClientRect()
      const distance = () => {
        const { position, target } = window.modelStudio.getCamera()

        return Math.hypot(...position.map((v, i) => v - target[i]))
      }

      return [
        [1, 2],
        [2, 32 / canvas.clientHeight],
        [0, 32],
        [1, -2]
      ].map(([deltaMode, deltaY]) => {
        const before = distance()
        const event = new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaMode,
          deltaY,
          clientX: box.left + box.width / 2,
          clientY: box.top + box.height / 2
        })

        canvas.dispatchEvent(event)

        return distance() / before
      })
    })

  for (const [index, ratio] of ratios.entries()) {
    expect(ratio).toBeCloseTo(Math.exp((index === 3 ? -32 : 32) * 0.002), 6)
  }
})

for (const ending of ['release', 'cancel'] as const) {
  test(`canvas input owns creation through the Framework session - ${ending}`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.evaluate(() => {
      const manager = window.modelStudio.core.getSessionManager()
      const input = manager.handleSessionInput.bind(manager)
      const phases: string[] = []

      manager.handleSessionInput = (...args) => {
        phases.push(args[1])
        sessionStorage.setItem('canvas-input-phases', JSON.stringify(phases))

        return input(...args)
      }
    })
    await page.click('#create-box')
    const box = await page.locator('#viewport canvas').first().boundingBox()

    if (!box) {
      throw new Error('Missing renderer canvas')
    }

    const x = box.x + box.width * 0.45,
      y = box.y + box.height * 0.55

    await page.mouse.move(x, y)
    await page.mouse.down()

    const state = () =>
      page.evaluate(() => {
        const r = window.modelStudio

        return {
          active: r.core.getSessionManager().getAllActiveSessions().size,
          history: r.core.getUndoHistoryDepth(),
          rows: r.model.rows.size,
          phases: JSON.parse(
            sessionStorage.getItem('canvas-input-phases') ?? '[]'
          )
        }
      })

    await expect.poll(state).toMatchObject({ active: 1, history: 0, rows: 1 })
    await page.mouse.move(x + 60, y - 40, { steps: 4 })
    await expect.poll(state).toMatchObject({ active: 1, history: 0, rows: 1 })
    if (ending === 'cancel') {
      await page.keyboard.press('Escape')
    }

    await page.mouse.up()
    await expect.poll(state).toMatchObject({
      active: 0,
      history: 1,
      rows: 1
    })
    const result = await state()

    expect(result.phases[0]).toBe('start')
    expect(
      result.phases.filter((phase: string) => phase === 'update')
    ).toHaveLength(4)
    if (ending === 'release') {
      expect(result.phases.at(-1)).toBe('end')
    }

    await page.evaluate(() => window.modelStudio.actions.undo())
    expect((await state()).rows).toBe(0)
    await page.evaluate(() => window.modelStudio.actions.redo())
    expect((await state()).rows).toBe(1)
  })
}

for (const control of ['orbit', 'pan', 'right-pan', 'middle-orbit'] as const) {
  test(`canvas ${control} uses one session without document history`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const box = await page.locator('#viewport canvas').first().boundingBox()

    if (!box) {
      throw new Error('Missing renderer canvas')
    }

    const before = await page.evaluate(() => window.modelStudio.getCamera())
    let button: 'left' | 'right' | 'middle' = 'left'

    if (control === 'right-pan') {
      button = 'right'
    } else if (control === 'middle-orbit') {
      button = 'middle'
    }

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    if (control === 'orbit' || control === 'pan') {
      await page.keyboard.down('Alt')
    }

    if (control === 'pan') {
      await page.keyboard.down('Shift')
    }

    await page.mouse.down({ button })
    await page.mouse.move(
      box.x + box.width / 2 + 40,
      box.y + box.height / 2 + 25,
      { steps: 4 }
    )
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.modelStudio.core.getSessionManager().getAllActiveSessions()
              .size
        )
      )
      .toBe(1)
    await page.mouse.up({ button })
    await page.keyboard.up('Alt')
    await page.keyboard.up('Shift')
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.modelStudio.core.getSessionManager().getAllActiveSessions()
              .size
        )
      )
      .toBe(0)
    const after = await page.evaluate(() => ({
      camera: window.modelStudio.getCamera(),
      history: window.modelStudio.core.getUndoHistoryDepth(),
      members: window.modelStudio.model.rows.size
    }))

    expect(after.camera.position).not.toEqual(before.position)
    expect(after.history).toBe(0)
    expect(after.members).toBe(0)
    if (control.endsWith('pan')) {
      before.position.forEach((value, i) => {
        expect(after.camera.position[i] - value).toBeCloseTo(
          after.camera.target[i] - before.target[i],
          8
        )
      })
    } else {
      before.target.forEach((value, i) =>
        expect(after.camera.target[i]).toBeCloseTo(value, 10)
      )
    }
  })
}

test.describe('touch navigation', () => {
  test.use({ hasTouch: true })

  test('pinch, translate and twist update the camera without editing the model', async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    const box = await page.locator('#viewport canvas').first().boundingBox()

    if (!box) {
      throw new Error('Missing renderer canvas')
    }

    const x = box.x + box.width / 2,
      y = box.y + box.height / 2

    const read = () =>
      page.evaluate(() => {
        const { core, getCamera, model } = window.modelStudio
        const { position, target } = getCamera()
        const axis = position.map((v, i) => v - target[i])
        const distance = Math.hypot(...axis)

        return {
          target,
          distance,
          direction: axis.map((v) => v / distance),
          history: core.getUndoHistoryDepth(),
          members: model.rows.size,
          idle: core.isTransactionBoundaryIdle()
        }
      })

    const before = await read()
    const session = await page.context().newCDPSession(page)

    const points = (dx: number, dy: number, shift = 0) =>
      [-1, 1].map((sign, i) => ({
        id: i + 1,
        x: x + shift + sign * dx,
        y: y + sign * dy
      }))

    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: points(60, 0)
      })
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: points(90, 0, 25)
      })
      await expect
        .poll(async () => (await read()).distance)
        .toBeLessThan(before.distance)
      expect((await read()).target).not.toEqual(before.target)
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: points(80, 40, 25)
      })
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: []
      })
      await expect
        .poll(async () => (await read()).direction[0])
        .not.toBeCloseTo(before.direction[0], 3)
      expect(await read()).toMatchObject({
        history: before.history,
        members: before.members,
        idle: true
      })
    } finally {
      await session.detach()
    }
  })
})
