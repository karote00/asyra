import { selectionPaint } from './selection-paint'
import { expect, test, type Page, type Locator } from '@playwright/test'

async function bounds(target: Locator) {
  const box = await target.boundingBox()

  if (!box) {
    throw new Error('Expected visible canvas or control bounds')
  }

  return box
}

async function distantObjects(page: Page) {
  await page.goto('/')
  for (const x of [300, 700]) {
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
    await page.mouse.move(x, 240)
    await page.mouse.down()
    await page.mouse.move(x + 180, 360)
    await page.mouse.up()
  }

  const x = page.getByLabel('X', { exact: true })

  await x.fill('4000')
  await x.press('Enter')
  await page.getByRole('application').focus()
}

test('Shift+1 fits every object between the visible controls and retains selection', async ({
  page
}, info) => {
  await distantObjects(page)
  await page.keyboard.press('Shift+Digit1')
  await expect.poll(async () => (await selectionPaint(page)).length).toBe(1)
  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await selectionPaint(page)).length).toBe(2)
  const outlines = await selectionPaint(page)
  const properties = await bounds(
    page.getByRole('complementary', { name: 'Object properties' })
  )
  const footer = await bounds(
    page.getByLabel('Canvas controls', { exact: true })
  )
  const documents = await bounds(
    page.getByLabel('Document actions', { exact: true })
  )

  expect(properties).not.toBeNull()
  expect(footer).not.toBeNull()
  expect(documents).not.toBeNull()
  for (const box of outlines) {
    expect(box).not.toBeNull()
    expect(box.x).toBeGreaterThanOrEqual(19)
    expect(box.x + box.width).toBeLessThanOrEqual(properties.x - 19)
    expect(box.y).toBeGreaterThanOrEqual(documents.y + documents.height + 19)
    expect(box.y + box.height).toBeLessThanOrEqual(footer.y - 19)
  }

  const viewport = await bounds(page.getByRole('application'))
  const minX = Math.min(...outlines.map((box) => box.x))
  const maxX = Math.max(...outlines.map((box) => box.x + box.width))
  const minY = Math.min(...outlines.map((box) => box.y))
  const maxY = Math.max(...outlines.map((box) => box.y + box.height))

  expect(
    Math.abs((minX + maxX) / 2 - (viewport.x + viewport.width / 2))
  ).toBeLessThanOrEqual(1)
  expect(
    Math.abs((minY + maxY) / 2 - (viewport.y + viewport.height / 2))
  ).toBeLessThanOrEqual(1)
  await page.screenshot({ path: info.outputPath('fit-desktop.png') })
})

async function physicalFit(target: Locator, options: KeyboardEventInit = {}) {
  for (const type of ['keydown', 'keyup']) {
    await target.dispatchEvent(type, {
      code: 'Digit1',
      key: 'ㄅ',
      shiftKey: true,
      ...options
    })
  }
}

test('large-board fit keeps sub-percent zoom readable and zoom-out moves outward', async ({
  page
}) => {
  await distantObjects(page)
  const x = page.getByLabel('X', { exact: true })

  await x.fill('1000000')
  await x.press('Enter')
  await page.getByRole('application').focus()
  await page.keyboard.press('Shift+Digit1')
  const zoom = page
    .getByRole('navigation', { name: 'Zoom controls' })
    .locator('span.tabular-nums')
  const value = Number.parseFloat(await zoom.innerText())

  expect(value).toBeGreaterThan(0)
  expect(value).toBeLessThan(1)
  await page.getByRole('button', { name: 'Zoom out', exact: true }).click()
  await expect
    .poll(async () => Number.parseFloat(await zoom.innerText()))
    .toBeLessThan(value)
})

test('physical fit ignores composition, repeats, extra modifiers and editable targets', async ({
  page
}) => {
  await distantObjects(page)
  const canvas = page.getByRole('application')
  const zoom = page.getByRole('navigation', { name: 'Zoom controls' })

  for (const options of [
    { isComposing: true },
    { repeat: true },
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { shiftKey: false }
  ]) {
    await physicalFit(canvas, options)
    await expect(zoom).toContainText('100%')
  }

  const title = page.getByRole('textbox', { name: 'Board name' })

  await title.focus()
  await physicalFit(title)
  await expect(zoom).toContainText('100%')
  await title.press('Escape')
  const x = page.getByLabel('X', { exact: true })

  await x.focus()
  await physicalFit(x)
  await expect(zoom).toContainText('100%')
  await canvas.focus()
  await physicalFit(canvas)
  await expect(zoom).not.toContainText('100%')
  const fitted = await zoom.innerText()

  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  await canvas.focus()
  await physicalFit(canvas)
  await expect(zoom).toHaveText(fitted, { useInnerText: true })
})

test('fit remains available read-only and adapts to a narrow viewport', async ({
  page
}, info) => {
  await distantObjects(page)
  await expect(page.getByRole('status', { name: 'Autosave' })).toHaveAttribute(
    'data-save-state',
    'saved'
  )
  await page.setViewportSize({ width: 320, height: 720 })
  await page.getByRole('application').focus()
  await page.keyboard.press('Shift+Digit1')
  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await selectionPaint(page)).length).toBe(2)
  const outlines = await selectionPaint(page)

  for (const box of outlines) {
    expect(box.x).toBeGreaterThanOrEqual(19)
    expect(box.x + box.width).toBeLessThanOrEqual(301)
    expect(box.y).toBeGreaterThan(140)
    expect(box.y + box.height).toBeLessThan(600)
  }

  const zoom = page.getByRole('navigation', { name: 'Zoom controls' })
  const fitted = await zoom.innerText()

  await page.goto(page.url() + '&readonly=1')
  await expect(page.getByRole('status', { name: 'Board objects' })).toHaveText(
    '2 objects'
  )
  await page.getByRole('application').focus()
  await page.keyboard.press('Shift+Digit1')
  await expect(zoom).toHaveText(fitted, { useInnerText: true })
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true })
  ).toBeDisabled()
  await page.screenshot({ path: info.outputPath('fit-narrow-readonly.png') })
})

test('fit rolls back an active drag through Feature arbitration before changing the camera', async ({
  page
}) => {
  await distantObjects(page)
  await page.mouse.move(390, 300)
  await page.mouse.down()
  await page.mouse.move(900, 500, { steps: 4 })
  await page.keyboard.press('Shift+Digit1')
  await page.mouse.up()
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('300')
  await expect(page.getByLabel('Y', { exact: true })).toHaveValue('240')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByRole('status', { name: 'Board objects' })).toHaveText(
    '2 objects'
  )
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('300')
})
