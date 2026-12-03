import assert from 'node:assert/strict'
import { expect } from '@playwright/test'

export async function verifyPositionSidebar(page) {
  const host = page.locator('asyra-design')

  await expect.poll(() => host.evaluate((el) => Boolean(el.editor))).toBe(true)
  const initial = await host.evaluateHandle((el) => {
    const editor = el.editor
    const id = editor.drawRectangle({
      x: 12,
      y: 20,
      width: 100,
      height: 50
    })

    editor.select([id])

    return {
      editor,
      frame: el.shadowRoot.querySelector('[data-workspace-host]'),
      id
    }
  })

  assert.ok(await initial.evaluate(({ frame }) => Boolean(frame)))
  const row = '[data-inspector-row="positionRow"]'
  const frame = host.locator('[data-workspace-host]')
  const inspector = frame.locator(row)
  const external = page.getByRole('complementary').locator(row)
  const field = '[data-inspector-field="x"]'

  const position = () =>
    initial.evaluate(
      ({ editor, id }) => editor.getElementProperties(id, ['x']).x
    )

  const sameBoard = () =>
    host.evaluate(
      (el, original) =>
        el.editor === original.editor &&
        el.shadowRoot.querySelector('[data-workspace-host]') === original.frame,
      initial
    )

  await expect(inspector.locator(field)).toHaveValue('12')
  for (const x of [25, 40, 65]) {
    await page.getByRole('button', { name: 'Open sidebar' }).click()
    await expect(external).toHaveCount(1)
    await expect(page.locator(row)).toHaveCount(1)
    await expect(inspector).toHaveCount(0)
    const input = external.locator(field)

    await expect(input).toHaveValue('12')
    assert.ok(await sameBoard())
    await input.fill(String(x))
    await input.press('Enter')
    await expect.poll(position).toBe(x)
    await page.getByRole('button', { name: 'Close sidebar' }).click()
    await expect(external).toHaveCount(0)
    await expect(inspector).toHaveCount(1)
    await expect(inspector.locator(field)).toHaveValue(String(x))
    assert.ok(await sameBoard())
    await frame.locator('[data-toolbar-action="undo"]').click()
    await expect(inspector.locator(field)).toHaveValue('12')
    await expect.poll(position).toBe(12)
  }

  await initial.dispose()
}
