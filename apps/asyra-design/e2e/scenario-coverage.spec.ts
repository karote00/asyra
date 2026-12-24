import { expect, test } from '@playwright/test'
import {
  clickCanvas,
  createRectangle,
  createTestDocumentURL,
  getActiveTool,
  getCanvasPosition,
  getPropertiesPanel,
  getSelectedElementRect,
  getUndoHistoryDepth,
  waitForAppReady
} from './test-utils'

test.beforeEach(async ({ page }) => {
  await page.goto(createTestDocumentURL())
  await waitForAppReady(page)
})

test('Reject non-finite input without changing position or history', async ({
  page
}) => {
  await createRectangle(page, 0.3, 0.3)
  const field = getPropertiesPanel(page).getByTestId('prop-x')
  const before = await getSelectedElementRect(page)
  const depth = await getUndoHistoryDepth(page)

  await field.selectText()
  await page.keyboard.insertText('1e9999')
  await field.press('Enter')
  await field.blur()
  expect(await getSelectedElementRect(page)).toEqual(before)
  expect(await getUndoHistoryDepth(page)).toBe(depth)
})

test('Pan the canvas without changing its zoom', async ({ page }) => {
  const read = () =>
    page.evaluate(async () => {
      const { core } = await import('../src/testing/runtime-access')

      return { ...core.getViewportPosition(), zoom: core.getViewportScale() }
    })

  const pos = await getCanvasPosition(page, 0.5, 0.5)

  await page.mouse.move(pos.x, pos.y)
  const before = await read()

  await page.mouse.wheel(0, 100)
  await expect.poll(async () => (await read()).y).not.toBe(before.y)
  expect((await read()).zoom).toBe(before.zoom)
})

test('Keep group commands out of the layers header', async ({ page }) => {
  await createRectangle(page, 0.3, 0.3)
  const panel = page.locator('[data-editor-panel="layers"]')

  await expect(panel).toBeVisible()
  await expect(
    panel.getByRole('button', { name: /^(?:un)?group$/i })
  ).toHaveCount(0)
})

test('Leave path editing after disconnecting the Pen', async ({ page }) => {
  await page.keyboard.press('p')
  await expect.poll(() => getActiveTool(page)).toBe('pen')
  await clickCanvas(page, 0.3, 0.3)
  await clickCanvas(page, 0.45, 0.4)

  const path = () =>
    page.evaluate(async () => {
      const { systemContextApis } =
        await import('../src/testing/pen-observation')

      return systemContextApis.getPathEditingVectorId() ?? null
    })

  await page.keyboard.press('Escape')
  await expect.poll(path).toEqual(expect.any(String))
  await page.keyboard.press('Escape')
  await expect.poll(path).toBeNull()
  expect(await getActiveTool(page)).toBe('select')
})

test('Keep a small text gesture in point mode', async ({ page }) => {
  await page.getByRole('button', { name: 'Text', exact: true }).click()
  await page.mouse.move(500, 300)
  await page.mouse.down()
  await page.mouse.move(501, 300)
  await page.mouse.up()
  const field = page.getByRole('textbox', {
    name: 'Canvas text editor',
    exact: true
  })

  await expect(field).toBeFocused()
  await field.fill('Point text expands')
  await expect
    .poll(async () => (await field.boundingBox())?.width)
    .toBeGreaterThan(50)
})

test('Keep pasted Unicode and markup as literal text', async ({ page }) => {
  await page.getByRole('button', { name: 'Text', exact: true }).click()
  await page.mouse.click(500, 300)
  const field = page.getByRole('textbox', {
    name: 'Canvas text editor',
    exact: true
  })

  await expect(field).toBeFocused()
  const value = '<em>台灣 🖌️</em>\n&'

  await page.keyboard.insertText(value)
  await field.press('Control+Enter')
  await page.getByRole('button', { name: 'Edit text on Canvas' }).click()
  await expect(field).toHaveValue(value)
})
