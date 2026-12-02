import { expect, test, type Locator } from '@playwright/test'

async function physicalKey(
  target: Locator,
  code: string,
  key: string,
  options: KeyboardEventInit = {}
) {
  await target.dispatchEvent('keydown', { code, key, ...options })
  await target.dispatchEvent('keyup', { code, key, ...options })
}

test('physical tool keys work with a Traditional Chinese input layout', async ({
  page
}) => {
  await page.goto('/')
  const canvas = page.getByRole('application')

  await canvas.focus()
  for (const [code, key, label] of [
    ['KeyH', 'ㄘ', 'Pan'],
    ['KeyR', 'ㄐ', 'Rectangle'],
    ['KeyO', 'ㄟ', 'Ellipse'],
    ['KeyN', 'ㄙ', 'Sticky note'],
    ['KeyT', 'ㄔ', 'Text'],
    ['KeyD', 'ㄎ', 'Draw'],
    ['KeyA', 'ㄇ', 'Arrow'],
    ['KeyF', 'ㄑ', 'Frame'],
    ['KeyV', 'ㄒ', 'Select']
  ]) {
    await physicalKey(canvas, code, key)
    await expect(
      page.getByRole('button', { name: label, exact: true })
    ).toHaveAttribute('aria-pressed', 'true')
  }
})

test('physical editing commands keep one undo entry and physical history keys', async ({
  page
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(300, 220)
  await page.mouse.down()
  await page.mouse.move(440, 320)
  await page.mouse.up()
  const canvas = page.getByRole('application')
  const navigation = page.getByRole('navigation', { name: 'Object navigation' })

  await canvas.focus()
  await physicalKey(canvas, 'KeyD', 'ㄎ', { ctrlKey: true })
  await expect(navigation).toContainText('2 objects')
  await physicalKey(canvas, 'KeyZ', 'ㄈ', { ctrlKey: true })
  await expect(navigation).toContainText('1 objects')
  await physicalKey(canvas, 'KeyZ', 'ㄈ', { ctrlKey: true, shiftKey: true })
  await expect(navigation).toContainText('2 objects')
})

test('tool keys preserve editable targets, composition and modifiers', async ({
  page
}) => {
  await page.goto('/')
  const canvas = page.getByRole('application')
  const select = page.getByRole('button', { name: 'Select', exact: true })
  const title = page.getByRole('textbox', { name: 'Board name' })

  await title.focus()
  await physicalKey(title, 'KeyR', 'ㄐ')
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  await physicalKey(title, 'KeyR', 'Process', { isComposing: true })
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  await title.press('Escape')
  await canvas.evaluate((node) => {
    const editor = document.createElement('div')

    editor.contentEditable = 'true'
    editor.setAttribute('aria-label', 'Embedded editor')
    node.append(editor)
  })
  const editable = page.getByLabel('Embedded editor')

  await editable.focus()
  await physicalKey(editable, 'KeyR', 'ㄐ')
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  await canvas.focus()
  await physicalKey(canvas, 'KeyR', 'ㄐ', { altKey: true })
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  await physicalKey(canvas, 'KeyR', 'ㄐ', { repeat: true })
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  await physicalKey(canvas, 'KeyR', 'ㄐ')
  await expect(
    page.getByRole('button', { name: 'Rectangle', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
})
