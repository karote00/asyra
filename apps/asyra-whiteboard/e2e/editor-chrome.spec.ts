import { test, expect } from '@playwright/test'

test('editor chrome has named SVG actions, editable durable title and compact properties', async ({
  page
}, info) => {
  await page.goto('/')
  const name = page.getByRole('textbox', { name: 'Board name', exact: true })

  await expect(name).toBeVisible()
  await expect(
    page
      .getByRole('complementary', { name: 'Object properties' })
      .getByRole('heading', { name: 'Properties', exact: true })
  ).toHaveCount(0)
  await name.fill('Planning workshop')
  await name.press('Enter')
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await expect(name).toHaveValue('Planning workshop')
  await name.fill('Discarded title')
  await name.press('Escape')
  await expect(name).toHaveValue('Planning workshop')
  for (const label of [
    'Export JSON',
    'Export PNG',
    'Share board',
    'Undo',
    'Redo',
    'Reset zoom',
    'Select',
    'Pan',
    'Sticky note',
    'Frame'
  ]) {
    await expect(
      page.getByRole('button', { name: label, exact: true }).locator('svg')
    ).toHaveCount(1)
  }

  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(360, 240)
  await page.mouse.down()
  await page.mouse.move(600, 400)
  await page.mouse.up()
  await expect(page.locator('[data-resize-handle]')).toHaveCount(8)
  await expect(page.locator('[data-rotation-handle]')).toHaveCount(4)
  await expect(page.getByRole('heading', { name: /selected/ })).toHaveCount(0)
  const properties = page.getByRole('complementary', {
    name: 'Object properties'
  })

  await expect(properties.getByRole('heading')).toHaveCount(0)
  for (const section of ['Position', 'Appearance', 'Stroke', 'Text']) {
    await expect(
      properties.getByRole('region', { name: section, exact: true })
    ).toHaveCount(1)
  }

  for (const label of [
    'X',
    'Y',
    'Width',
    'Height',
    'Rotation',
    'Opacity',
    'Fill opacity'
  ]) {
    await expect(properties.getByLabel(label, { exact: true })).toHaveCount(1)
  }

  await properties.screenshot({
    path: info.outputPath('properties-fields.png')
  })
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('240')
  await page.screenshot({ path: info.outputPath('editor-desktop.png') })
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.screenshot({ path: info.outputPath('editor-compact.png') })
})

test('corner resize fixes the opposite corner, cancels and commits one undo', async ({
  page
}, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(360, 240)
  await page.mouse.down()
  await page.mouse.move(600, 400)
  await page.mouse.up()
  const handle = page.getByRole('button', {
    name: 'Resize top left',
    exact: true
  })

  await expect(handle).toBeVisible()
  const rect = await handle.boundingBox()

  if (!rect) {
    throw new Error('Missing resize target')
  }

  expect(rect.x + rect.width / 2).toBeCloseTo(360, 0)
  expect(rect.y + rect.height / 2).toBeCloseTo(240, 0)
  await page.mouse.move(360, 240)
  await page.mouse.down()
  await page.mouse.move(320, 210)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('240')
  await page.mouse.move(360, 240)
  await page.mouse.down()
  await page.mouse.move(320, 210)
  await page.mouse.up()
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('320')
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('280')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('240')
  await page.screenshot({ path: info.outputPath('selection-handles.png') })
  await page.screenshot({
    path: info.outputPath('selection-corner-detail.png'),
    clip: { x: 330, y: 210, width: 80, height: 80 },
    scale: 'device'
  })
  await page.mouse.move(614, 226)
  await page.mouse.down()
  await page.mouse.move(574, 454)
  await page.mouse.up()
  await expect(page.getByLabel('Rotation', { exact: true })).toHaveValue('90')
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('560')
  await expect(page.getByLabel('Y', { exact: true })).toHaveValue('200')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  const marker = await handle.locator('span').boundingBox()

  expect(marker?.width).toBe(7)
  expect(marker?.height).toBe(7)
})

for (const width of [320, 390, 640, 767, 768, 1024]) {
  test(`canvas controls never overlap at ${width}px`, async ({
    page
  }, info) => {
    await page.setViewportSize({ width, height: 720 })
    await page.goto('/')
    await expect(
      page.getByRole('button', { name: 'Browse objects', exact: true })
    ).toHaveCount(0)
    await expect(
      page.getByRole('navigation', { name: 'Object navigation', exact: true })
    ).toHaveCount(0)
    const actions = page.getByRole('toolbar', {
      name: 'Board actions',
      exact: true
    })

    await expect(actions).toBeVisible()
    const buttons = actions.getByRole('button')

    await expect(buttons.nth(0)).toHaveAccessibleName('Undo')
    await expect(buttons.nth(1)).toHaveAccessibleName('Redo')
    await expect(buttons.nth(2)).toHaveAccessibleName('Export JSON')
    const history = await buttons.nth(0).boundingBox()
    const files = await buttons.nth(2).boundingBox()

    expect(history?.y).toBe(files?.y)
    expect(history?.x).toBeLessThan(files?.x ?? 0)
    const labels = ['Drawing tools', 'Zoom controls']
    const boxes = []

    for (const name of labels) {
      const nav = page.getByRole('navigation', { name, exact: true })

      await expect(nav).toBeVisible()
      const box = await nav.boundingBox()

      if (!box) {
        throw new Error(`Missing ${name}`)
      }

      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      boxes.push(box)
    }

    const [drawing, zoom] = boxes

    expect(
      Math.abs(drawing.y + drawing.height / 2 - zoom.y - zoom.height / 2)
    ).toBeLessThanOrEqual(1)
    expect(drawing.x + drawing.width + 8).toBeLessThanOrEqual(zoom.x)
    if (width < 768) {
      expect(drawing.x).toBe(12)
      expect(zoom.x + zoom.width).toBe(width - 12)
      const strip = page.getByRole('navigation', {
        name: 'Drawing tools',
        exact: true
      })
      const frame = strip.getByRole('button', { name: 'Frame', exact: true })

      await frame.scrollIntoViewIfNeeded()
      await frame.click()
      await expect(frame).toHaveAttribute('aria-pressed', 'true')
      await page.getByRole('application').focus()
      await page.keyboard.press('v')
      const select = strip.getByRole('button', { name: 'Select', exact: true })

      await expect(select).toHaveAttribute('aria-pressed', 'true')
      await expect
        .poll(async () => {
          const box = await select.boundingBox()

          return (
            !!box &&
            box.x >= drawing.x &&
            box.x + box.width <= drawing.x + drawing.width
          )
        })
        .toBe(true)
      const target = await select.boundingBox()

      expect(target?.width).toBeGreaterThanOrEqual(32)
      expect(target?.height).toBeGreaterThanOrEqual(32)
    }

    const actionsBox = await actions.boundingBox()

    if (!actionsBox) {
      throw new Error('Missing board actions')
    }

    expect(actionsBox.x + actionsBox.width).toBeLessThanOrEqual(width)
    boxes.push(actionsBox)
    if (width < 768) {
      const properties = await page
        .getByRole('button', { name: 'Object properties', exact: true })
        .boundingBox()

      if (!properties) {
        throw new Error('Missing property toggle')
      }

      boxes.push(properties)
    }

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j]

        expect(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y
        ).toBe(true)
      }
    }

    await page.mouse.move(10, 200)
    await page.screenshot({ path: info.outputPath(`controls-${width}.png`) })
    const title = await page
      .getByRole('textbox', { name: 'Board name', exact: true })
      .boundingBox()
    const undo = await page
      .getByRole('button', { name: 'Undo', exact: true })
      .boundingBox()

    if (!title || !undo) {
      throw new Error('Missing header controls')
    }

    expect(title.y + title.height).toBeLessThanOrEqual(undo.y)
    for (const label of ['Select', 'Reset zoom', 'Undo', 'Export JSON']) {
      const button = page.getByRole('button', { name: label, exact: true })

      await button.hover()
      const tooltip = button.getByRole('tooltip')

      await expect(tooltip).toBeVisible()
      const box = await tooltip.boundingBox()

      if (!box) {
        throw new Error(`Missing ${label} tooltip`)
      }

      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }

    if (width < 768) {
      await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
      await page.mouse.move(100, 250)
      await page.mouse.down()
      await page.mouse.move(220, 350)
      await page.mouse.up()
      await page
        .getByRole('button', { name: 'Object properties', exact: true })
        .click()
      await expect(page.getByLabel('Width', { exact: true })).toHaveValue('120')
      const tooltip = await page
        .getByRole('button', { name: 'Close properties', exact: true })
        .getByRole('tooltip')
        .boundingBox()

      expect(tooltip).not.toBeNull()
      if (tooltip) {
        expect(tooltip.x + tooltip.width).toBeLessThanOrEqual(width)
      }

      await page.mouse.move(10, 200)

      await page.screenshot({
        path: info.outputPath(`properties-${width}.png`)
      })
      await page
        .getByRole('button', { name: 'Close properties', exact: true })
        .click()
      await expect(
        page.getByRole('complementary', { name: 'Object properties' })
      ).toBeHidden()
    }
  })
}
