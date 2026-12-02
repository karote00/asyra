import { selectionPaint } from './selection-paint'
import { test, expect, type Page } from '@playwright/test'

test('tool shortcuts are discoverable and modifier-safe', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: 'Pan', exact: true })
  ).toBeVisible()
  await page.getByRole('application').focus()
  for (const [key, label] of [
    ['h', 'Pan'],
    ['r', 'Rectangle'],
    ['o', 'Ellipse'],
    ['n', 'Sticky note'],
    ['t', 'Text'],
    ['d', 'Draw'],
    ['a', 'Arrow'],
    ['f', 'Frame'],
    ['v', 'Select']
  ]) {
    await page.keyboard.press(key)
    const button = page.getByRole('button', { name: label, exact: true })

    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await button.hover()
    await expect(button.getByRole('tooltip')).toContainText(key.toUpperCase())
  }

  await page.keyboard.press('Alt+r')
  await expect(
    page.getByRole('button', { name: 'Select', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await page.screenshot({ path: info.outputPath('shortcut-tooltip.png') })
})

test('property tooltips escape scrolling clips inside the viewport', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page)
  await page.setViewportSize({ width: 390, height: 520 })
  await page
    .getByRole('button', { name: 'Object properties', exact: true })
    .click()
  for (const label of ['Hide fill', 'Edit text', 'Delete']) {
    const button = page.getByRole('button', { name: label, exact: true })

    await button.hover()
    const tooltip = button.getByRole('tooltip')

    await expect(tooltip).toBeVisible()
    const box = await tooltip.boundingBox()

    expect(box?.x).toBeGreaterThanOrEqual(8)
    expect((box?.x ?? 390) + (box?.width ?? 1)).toBeLessThanOrEqual(382)
    expect(
      await tooltip.evaluate((node) => getComputedStyle(node).position)
    ).toBe('fixed')
  }

  await page.screenshot({ path: info.outputPath('properties-tooltip-390.png') })
})

test('share loading can be cancelled and fits compact short viewports', async ({
  page
}, info) => {
  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let requests = 0

  await page.route('**/api/rooms', async (route) => {
    requests++
    await pending
    await route.fulfill({
      status: 503,
      body: '{"error":"Delayed response"}',
      contentType: 'application/json'
    })
  })
  await page.setViewportSize({ width: 320, height: 360 })
  await page.goto('/')
  const share = page.getByRole('button', { name: 'Share board', exact: true })

  await share.click()
  const dialog = page.getByRole('dialog', { name: 'Share board', exact: true })

  await expect(
    dialog.getByRole('status').filter({ hasText: 'Creating' })
  ).toContainText('Creating')
  await page.screenshot({ path: info.outputPath('share-loading-320.png') })
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  release()
  await page.unrouteAll({ behavior: 'wait' })
  await share.click()
  await expect(dialog.getByLabel('Edit link', { exact: true })).toBeVisible()
  const box = await dialog.boundingBox()

  expect(box?.x).toBeGreaterThanOrEqual(12)
  expect((box?.x ?? 320) + (box?.width ?? 1)).toBeLessThanOrEqual(308)
  expect((box?.y ?? 360) + (box?.height ?? 1)).toBeLessThanOrEqual(348)
  expect(requests).toBe(1)
  await page.screenshot({ path: info.outputPath('share-320-short.png') })
})

test('import from a shared board opens a local identity without room credentials', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page)
  const download = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export JSON', exact: true }).click()
  const file = info.outputPath('import-source.json')

  await (await download).saveAs(file)
  await page.getByRole('button', { name: 'Share board', exact: true }).click()
  const edit = await page.getByLabel('Edit link', { exact: true }).inputValue()

  await page.goto(edit)
  await expect(page.getByLabel('Shared status')).toHaveText(
    'Shared - connected'
  )
  await page.getByLabel('Import JSON', { exact: true }).setInputFiles(file)
  await expect(page).toHaveURL(/\?board=[^&]+$/)
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await expect(
    page.getByRole('status', { name: 'Board objects' })
  ).toContainText('1')
})

async function rectangle(page: Page) {
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(360, 240)
  await page.mouse.down()
  await page.mouse.move(600, 400)
  await page.mouse.up()
}

test('title editing stays inside a single-line header at narrow widths', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/')
  const title = page.getByRole('textbox', { name: 'Board name', exact: true })

  await expect(title).toBeVisible()
  await expect(
    page.locator('header').getByText('Asyra Whiteboard', { exact: true })
  ).toHaveCount(0)
  await title.click()
  const before = await title.boundingBox()

  await title.fill('A long workshop name that stays inside the title field')
  expect(await title.boundingBox()).toEqual(before)
  expect(
    await title.evaluate((node) => getComputedStyle(node).outlineStyle)
  ).toBe('none')
  await page.screenshot({ path: info.outputPath('title-edit-320.png') })
  await title.press('Escape')
  await expect(title).toHaveValue('Workspace 1')
  await title.fill('Workshop')
  await title.press('Enter')
  await expect(title).not.toBeFocused()
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await expect(title).toHaveValue('Workshop')
})

test('sharing has copy and open actions, no heading, and returns focus on dismissal', async ({
  page,
  context
}, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  const share = page.getByRole('button', { name: 'Share board', exact: true })

  await share.click()
  const dialog = page.getByRole('dialog', { name: 'Share board', exact: true })

  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('heading')).toHaveCount(0)
  await expect(
    dialog.getByText('Open shared board', { exact: true })
  ).toHaveCount(0)
  const edit = await dialog
    .getByLabel('Edit link', { exact: true })
    .inputValue()

  await dialog
    .getByRole('button', { name: 'Copy edit link', exact: true })
    .click()
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(edit)
  await expect(dialog.getByRole('status')).toContainText('Copied')
  await expect(
    dialog.getByRole('link', { name: 'Open edit board', exact: true })
  ).toHaveAttribute('href', edit)
  await expect(
    dialog.getByRole('link', { name: 'Open view board', exact: true })
  ).toHaveAttribute('target', '_blank')
  await page.mouse.move(500, 500)
  await page.screenshot({ path: info.outputPath('share-desktop.png') })
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(share).toBeFocused()
  await share.click()
  await expect(dialog).toBeVisible()
  await page.mouse.click(700, 600)
  await expect(dialog).toBeHidden()
})

test('share failures can retry and clipboard rejection keeps selectable links', async ({
  page
}, info) => {
  await page.route('**/api/rooms', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Sharing is temporarily unavailable' })
    })
  )
  await page.goto('/')
  await page.getByRole('button', { name: 'Share board', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Share board', exact: true })

  await expect(dialog.getByRole('alert')).toContainText(
    'Sharing is temporarily unavailable'
  )
  const errorBox = await dialog.getByRole('alert').boundingBox()
  const retryBox = await dialog
    .getByRole('button', { name: 'Retry sharing', exact: true })
    .boundingBox()

  expect(
    (errorBox?.y ?? Infinity) + (errorBox?.height ?? 0)
  ).toBeLessThanOrEqual(retryBox?.y ?? 0)
  await page.screenshot({ path: info.outputPath('share-error.png') })
  await page.unroute('**/api/rooms')
  await dialog
    .getByRole('button', { name: 'Retry sharing', exact: true })
    .click()
  await expect(dialog.getByLabel('Edit link', { exact: true })).toBeVisible()
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error('Clipboard permission denied')
    }
  })
  await dialog
    .getByRole('button', { name: 'Copy edit link', exact: true })
    .click()
  await expect(dialog.getByRole('alert')).toContainText(
    'Select and copy the link'
  )
})

test('numeric drafts are cancellable, validated and commit one undo entry', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page)
  const width = page.getByLabel('Width', { exact: true })

  await width.fill('')
  await expect(width).toHaveValue('')
  await width.pressSequentially('320')
  await width.press('Enter')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(width).toHaveValue('240')
  await width.fill('-')
  await width.press('Enter')
  await expect(width).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert')).toContainText('Width')
  const widthBox = await width.boundingBox()
  const heightBox = await page
    .getByLabel('Height', { exact: true })
    .boundingBox()

  expect(heightBox?.y).toBe(widthBox?.y)
  await page.screenshot({ path: info.outputPath('property-error.png') })
  await width.press('Escape')
  await expect(width).toHaveValue('240')
  await width.fill('300')
  await page.getByLabel('Height', { exact: true }).click()
  await expect(width).toHaveValue('300')
})

test('transparent color and mixed selection are represented truthfully', async ({
  page
}, info) => {
  const errors: string[] = []

  page.on('console', (message) => {
    if (message.type() === 'warning' || message.type() === 'error') {
      errors.push(message.text())
    }
  })
  await page.goto('/')
  await rectangle(page)
  await page.getByLabel('Fill hex', { exact: true }).fill('none')
  await page.getByLabel('Fill hex', { exact: true }).press('Enter')
  await expect(page.getByLabel('Fill hex', { exact: true })).toHaveValue('none')
  await page.getByLabel('Fill hex', { exact: true }).fill('#f59e0b')
  await page.getByLabel('Fill hex', { exact: true }).press('Enter')
  await page.screenshot({ path: info.outputPath('properties-color.png') })
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(650, 250)
  await page.mouse.down()
  await page.mouse.move(780, 350)
  await page.mouse.up()
  await page.getByRole('application').focus()
  await page.keyboard.press('ControlOrMeta+a')
  await expect(page.getByLabel('Width', { exact: true })).toHaveAttribute(
    'placeholder',
    'Mixed'
  )
  await expect(page.getByLabel('Fill hex', { exact: true })).toHaveAttribute(
    'placeholder',
    'Mixed'
  )
  await expect.poll(async () => (await selectionPaint(page)).length).toBe(2)
  const outlines = await selectionPaint(page)

  for (const [index, expected] of [
    [0, { x: 360, y: 240, width: 240, height: 160 }],
    [1, { x: 650, y: 250, width: 130, height: 100 }]
  ] as const) {
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(
        Math.abs(outlines[index][key] - expected[key])
      ).toBeLessThanOrEqual(2)
    }
  }

  await page.screenshot({ path: info.outputPath('properties-mixed.png') })
  expect(errors).toEqual([])
})

test('text modal contains focus and background shortcuts at short viewport heights', async ({
  page
}, info) => {
  await page.goto('/')
  await rectangle(page)
  await page.getByRole('button', { name: 'Edit text', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 360 })
  const dialog = page.getByRole('dialog', { name: 'Edit text', exact: true })

  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('Edit text', { exact: true })).toHaveCount(0)
  await dialog
    .getByRole('textbox', { name: 'Edit text', exact: true })
    .fill('Draft text')
  await dialog.getByRole('button', { name: 'Apply', exact: true }).focus()
  await page.keyboard.press('Delete')
  await expect(
    page.getByRole('status', { name: 'Board objects' })
  ).toContainText('1 objects')
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab')
    expect(
      await dialog.evaluate((node) => node.contains(document.activeElement))
    ).toBe(true)
  }

  const box = await dialog.boundingBox()

  expect(box).not.toBeNull()
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(8)
    expect(box.y).toBeGreaterThanOrEqual(8)
    expect(box.x + box.width).toBeLessThanOrEqual(382)
    expect(box.y + box.height).toBeLessThanOrEqual(352)
  }

  await page.screenshot({ path: info.outputPath('text-modal-short.png') })
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})

test('startup errors offer recovery and file errors can be dismissed', async ({
  page
}, info) => {
  await page.goto('/?room=missing-room&token=missing-token')
  await expect(
    page.getByRole('button', { name: 'Retry opening board', exact: true })
  ).toBeVisible()
  await page.screenshot({ path: info.outputPath('startup-error.png') })
  await page
    .getByRole('link', { name: 'Create a local board', exact: true })
    .click()
  await page.getByLabel('Import JSON', { exact: true }).setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}')
  })
  await expect(page.getByRole('alert')).toContainText(
    'Unsupported whiteboard document'
  )
  await page.screenshot({ path: info.outputPath('import-error.png') })
  await page
    .getByRole('button', { name: 'Dismiss message', exact: true })
    .click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('invalid title stays editable and keyboard operation errors remain readable', async ({
  page
}, info) => {
  await page.goto('/')
  const title = page.getByRole('textbox', { name: 'Board name', exact: true })

  await title.fill('')
  await title.press('Enter')
  await expect(title).toBeFocused()
  await expect(title).toHaveAttribute('aria-invalid', 'true')
  expect(
    await page.getByRole('alert').evaluate((node) => {
      const box = node.getBoundingClientRect()

      return node.contains(
        document.elementFromPoint(box.left + 6, box.bottom - 6)
      )
    })
  ).toBe(true)
  await page.screenshot({ path: info.outputPath('title-error.png') })
  await title.press('Escape')
  await expect(title).toHaveValue('Workspace 1')
  await page.evaluate(() => {
    navigator.clipboard.readText = async () => {
      throw new Error(
        'Clipboard permission denied. Allow clipboard access in your browser and try again.'
      )
    }
  })
  await page.getByRole('application').focus()
  await page.keyboard.press('ControlOrMeta+v')
  const status = page
    .getByRole('status')
    .filter({ hasText: 'Clipboard permission denied' })

  await expect(status).toBeVisible()
  expect(
    await status.evaluate((node) => node.scrollWidth <= node.clientWidth)
  ).toBe(true)
  const statusBox = await status.boundingBox()
  const dismissBox = await page
    .getByRole('button', { name: 'Dismiss status', exact: true })
    .boundingBox()

  expect(dismissBox?.y).toBeLessThanOrEqual((statusBox?.y ?? 0) + 5)
  await page.screenshot({ path: info.outputPath('clipboard-error.png') })
  await page
    .getByRole('button', { name: 'Dismiss status', exact: true })
    .click()
  await expect(status).toBeHidden()
})
