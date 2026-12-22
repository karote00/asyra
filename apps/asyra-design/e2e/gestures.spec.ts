import { expect, test } from '@playwright/test'
import {
  createRectangle,
  createTestDocumentURL,
  getCanvasPosition,
  getSelectedElementRect,
  getSelectedElementClientCenter,
  undo,
  getTransactionSnapshot,
  waitForAppReady
} from './test-utils'

test.use({ hasTouch: true })

test('two contacts navigate and three contacts replay history without starting a drag', async ({
  page
}) => {
  await page.goto(createTestDocumentURL())
  await waitForAppReady(page)
  const { x, y } = await getCanvasPosition(page, 0.5, 0.5)

  const viewport = () =>
    page.evaluate(async () => {
      const { core } = await import('../src/testing/runtime-access')

      return {
        ...core.getViewportPosition(),
        scale: core.getViewportScale(),
        ids: core.getSelectedElementIds()
      }
    })

  const session = await page.context().newCDPSession(page)

  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    offsets: number[]
  ) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: offsets.map((offset, id) => ({
        id: id + 1,
        x: x + offset,
        y
      }))
    })

  try {
    await createRectangle(page, 0.35, 0.4)
    const before = await viewport()
    const rect = await getSelectedElementRect(page)
    const history = await getTransactionSnapshot(page)

    expect(before.ids).toHaveLength(1)
    await touch('touchStart', [-50, 50])
    await touch('touchMove', [-45, 105])
    await touch('touchEnd', [])
    await expect
      .poll(async () => (await viewport()).scale)
      .toBeCloseTo(before.scale * 1.5, 3)
    const next = await viewport()

    expect(next.x).toBeCloseTo(x + 30 + (before.x - x) * 1.5, 1)
    expect(next.ids).toEqual(before.ids)
    expect(await getSelectedElementRect(page)).toEqual(rect)
    expect(await getTransactionSnapshot(page)).toEqual(history)
    for (const sign of [-1, 1]) {
      const initial = [-80, 0, 80]

      await touch('touchStart', initial)
      await touch(
        'touchMove',
        initial.map((value) => value + sign * 70)
      )
      await touch('touchEnd', [])
      await expect
        .poll(() => getTransactionSnapshot(page))
        .toEqual({
          isIdle: true,
          undoCount: history.undoCount + (sign < 0 ? -1 : 0)
        })
    }
  } finally {
    await session.detach()
  }
})

test('change the long press action, reload, disable it and restore defaults', async ({
  page
}, info) => {
  await page.goto(createTestDocumentURL())
  await waitForAppReady(page)
  const open = page.getByRole('button', { name: 'Gesture settings' })
  const hold = page.getByRole('combobox', { name: 'Long press' })
  const left = page.getByRole('combobox', { name: 'Three-finger swipe left' })
  const close = page.getByRole('button', { name: 'Done', exact: true })

  await open.click()
  await expect(hold).toHaveValue('off')
  await hold.selectOption('undo')
  await left.selectOption('redo')
  await page.reload()
  await waitForAppReady(page)
  await open.click()
  await expect(hold).toHaveValue('undo')
  await expect(left).toHaveValue('redo')
  await page
    .getByRole('dialog', { name: 'Canvas gestures' })
    .screenshot({ path: info.outputPath('gestures.png') })
  await close.click()
  await createRectangle(page, 0.35, 0.35)
  const history = await getTransactionSnapshot(page)
  const session = await page.context().newCDPSession(page)
  const { x, y } = await getCanvasPosition(page, 0.7, 0.6)

  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }]
    })
    await expect
      .poll(() => getTransactionSnapshot(page))
      .toEqual({ isIdle: true, undoCount: history.undoCount - 1 })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: []
    })
    await open.click()
    await left.selectOption('off')
    await hold.selectOption('off')
    await expect(left).toHaveValue('off')
    await page.getByRole('button', { name: 'Restore defaults' }).click()
    await expect(hold).toHaveValue('off')
    await expect(left).toHaveValue('undo')
    await close.click()
  } finally {
    await session.detach()
  }
})

test('a second contact can zoom during an existing drag without adding an edit', async ({
  page
}) => {
  await page.goto(createTestDocumentURL())
  await waitForAppReady(page)
  await createRectangle(page, 0.35, 0.4)
  const before = await getSelectedElementRect(page)
  const center = await getSelectedElementClientCenter(page)
  if (!center || !before) {
    throw new Error('Expected a selected rectangle')
  }
  const { undoCount } = await getTransactionSnapshot(page)
  const scale = () =>
    page.evaluate(async () => {
      const { core } = await import('../src/testing/runtime-access')
      return core.getViewportScale()
    })
  const initial = await scale()
  const session = await page.context().newCDPSession(page)
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    ...offsets: number[]
  ) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: offsets.map((dx, id) => ({
        id: id + 1,
        x: Math.round(center.x) + dx,
        y: Math.round(center.y)
      }))
    })
  try {
    await touch('touchStart', 0)
    await touch('touchMove', 24)
    await expect
      .poll(async () => (await getSelectedElementClientCenter(page))?.x)
      .toBeCloseTo(center.x + 24, 0)
    await touch('touchStart', 24, 104)
    await touch('touchMove', 24, 144)
    await expect.poll(scale).toBeCloseTo(initial * 1.5, 3)
    await touch('touchEnd')
    await expect
      .poll(() => getTransactionSnapshot(page))
      .toEqual({ isIdle: true, undoCount: undoCount + 1 })
    await undo(page)
    await expect.poll(() => getSelectedElementRect(page)).toEqual(before)
  } finally {
    await session.detach()
  }
})
