import { test, expect } from '@playwright/test'

for (const tool of ['Rectangle', 'Arrow']) {
  test(`${tool} edits directly in place, cancels IME-safe drafts and commits one undo`, async ({
    page
  }, info) => {
    await page.goto('/')
    await page.getByRole('button', { name: tool, exact: true }).click()
    await page.mouse.move(300, 300)
    await page.mouse.down()
    await page.mouse.move(700, 440)
    await page.mouse.up()
    await page.getByRole('application').focus()
    await page.keyboard.press('Enter')
    const editor = page.getByRole('textbox', { name: 'Edit text', exact: true })

    await expect(editor).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const box = await editor.boundingBox()

    expect(box?.x).toBeGreaterThanOrEqual(300)
    expect(box?.x).toBeLessThan(700)
    expect(box?.y).toBeGreaterThanOrEqual(300)
    expect(box?.y).toBeLessThan(440)
    await editor.fill('台灣白板')
    await editor.dispatchEvent('compositionstart')
    await editor.dispatchEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      ctrlKey: true
    })
    await expect(editor).toBeVisible()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect(editor).toHaveValue('台灣白板')
    await editor.dispatchEvent('compositionend')
    await editor.press('Escape')
    await expect(editor).toBeHidden()
    await page.keyboard.press('Enter')
    await expect(editor).toHaveValue('')
    await editor.fill('Inline label')
    await editor.press('End')
    await editor.press('Enter')
    await editor.press('r')
    await expect(editor).toHaveValue('Inline label\nr')
    await expect(
      page.getByRole('button', { name: 'Select', exact: true })
    ).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: info.outputPath('inline-editing.png') })
    await page.mouse.click(900, 550)
    await expect(editor).toBeHidden()
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    await page.mouse.click(400, 335)
    await page.getByRole('button', { name: 'Edit text', exact: true }).click()
    await expect(editor).toHaveValue('Inline label\nr')
    await editor.press('ControlOrMeta+Enter')
    await expect(editor).toBeHidden()
  })
}

test('inline text follows rotation and Core pinch zoom without page scaling', async ({
  page
}, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(400, 300)
  await page.mouse.down()
  await page.mouse.move(700, 480)
  await page.mouse.up()
  await page.getByLabel('Rotation', { exact: true }).fill('30')
  await page.getByLabel('Rotation', { exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Edit text', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Edit text', exact: true })

  await editor.fill('Rotated text')

  const transform = () =>
    editor.evaluate((node) => {
      const matrix = new DOMMatrix(
        getComputedStyle(node.parentElement as Element).transform
      )

      return { a: matrix.a, b: matrix.b, c: matrix.c, d: matrix.d }
    })

  expect((await transform()).b).toBeCloseTo(0.5, 3)
  await editor.hover()
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -Math.log(2) * 100)
  await page.keyboard.up('Control')
  await expect.poll(async () => (await transform()).b).toBeCloseTo(1, 3)
  expect(await page.evaluate(() => visualViewport?.scale)).toBe(1)
  await expect(editor).toBeFocused()
  await page.screenshot({ path: info.outputPath('inline-rotated-zoom.png') })
  await editor.press('ControlOrMeta+Enter')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page.getByRole('button', { name: 'Edit text', exact: true }).click()
  await expect(editor).toHaveValue('')
  await editor.press('Escape')
})
