import { expect, test, type CDPSession } from '@playwright/test'
import {
  clickCanvas,
  createRectangle,
  createTestDocumentURL,
  getSelectedElementRect,
  getSelectedElementClientCenter,
  getTransactionSnapshot,
  resetCanvas,
  undo,
  waitForAppReady
} from './test-utils'

test.use({ hasTouch: true })

const touchEvents = {
  start: 'touchStart',
  move: 'touchMove',
  end: 'touchEnd'
} as const
const penEvents = {
  start: 'mousePressed',
  move: 'mouseMoved',
  end: 'mouseReleased'
} as const

async function contact(
  session: CDPSession,
  device: 'touch' | 'pen',
  phase: 'start' | 'move' | 'end',
  x: number,
  y: number
) {
  if (device === 'touch') {
    await session.send('Input.dispatchTouchEvent', {
      type: touchEvents[phase],
      touchPoints: phase === 'end' ? [] : [{ x, y }]
    })

    return
  }

  await session.send('Input.dispatchMouseEvent', {
    type: penEvents[phase],
    pointerType: 'pen',
    x,
    y,
    button: 'left',
    buttons: phase === 'end' ? 0 : 1,
    clickCount: 1
  })
}

for (const device of ['touch', 'pen'] as const) {
  test(
    device + ' selects and moves a rectangle with a single undo step',
    async ({ page }) => {
      await page.goto(createTestDocumentURL())
      await waitForAppReady(page)
      await resetCanvas(page)
      await createRectangle(page, 0.4, 0.4)
      const before = await getSelectedElementRect(page)
      const center = await getSelectedElementClientCenter(page)

      if (!before || !center) {
        throw new Error('Expected a selected rectangle')
      }

      const x = Math.round(center.x),
        y = Math.round(center.y)

      await clickCanvas(page, 0.8, 0.8)
      await expect.poll(() => getSelectedElementRect(page)).toBeNull()
      const session = await page.context().newCDPSession(page)

      try {
        await contact(session, device, 'start', x, y)
        await contact(session, device, 'end', x, y)
        await expect.poll(() => getSelectedElementRect(page)).toEqual(before)
        await expect
          .poll(async () => (await getTransactionSnapshot(page)).isIdle)
          .toBe(true)
        const { undoCount } = await getTransactionSnapshot(page)

        await contact(session, device, 'start', x, y)
        for (const dx of [16, 32, 64]) {
          await contact(session, device, 'move', x + dx, y)
        }

        await expect
          .poll(async () => (await getSelectedElementClientCenter(page))?.x)
          .toBeCloseTo(center.x + 64, 0)
        await contact(session, device, 'end', x + 64, y)
        await expect
          .poll(() => getTransactionSnapshot(page))
          .toEqual({ isIdle: true, undoCount: undoCount + 1 })
        await undo(page)
        await expect.poll(() => getSelectedElementRect(page)).toEqual(before)
      } finally {
        await session.detach()
      }
    }
  )
}

test('touch cancellation closes the transaction and clears drag state before another press', async ({
  page
}) => {
  await page.goto(createTestDocumentURL())
  await waitForAppReady(page)
  await resetCanvas(page)
  await createRectangle(page, 0.4, 0.4)
  const center = await getSelectedElementClientCenter(page)

  if (!center) {
    throw new Error('Expected a selected rectangle')
  }

  const session = await page.context().newCDPSession(page)

  const state = () =>
    page.evaluate(async () => {
      const { core } = await import('../src/testing/runtime-access')
      const { mouseDown, mouseDragging } = core.getSystemContextSnapshot()

      return {
        mouseDown,
        mouseDragging,
        idle: core.isTransactionBoundaryIdle()
      }
    })

  try {
    const { x, y } = center

    await contact(session, 'touch', 'start', x, y)
    await contact(session, 'touch', 'move', x + 40, y)
    await expect
      .poll(state)
      .toEqual({ mouseDown: true, mouseDragging: true, idle: false })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchCancel',
      touchPoints: []
    })
    await expect
      .poll(state)
      .toEqual({ mouseDown: false, mouseDragging: false, idle: true })
  } finally {
    await session.detach()
  }
})
