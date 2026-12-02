import { test, expect, type Page } from '@playwright/test'

async function shape(page: Page, tool: string, x: number, y: number) {
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 180, y + 120, { steps: 4 })
  await page.mouse.up()
}

async function center(page: Page, name: string) {
  const box = await page
    .getByRole('button', { name, exact: true })
    .boundingBox()

  if (!box) {
    throw new Error('Missing handle: ' + name)
  }

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('direct connections bind, follow targets, undo and survive reload without switching tools', async ({
  page
}, info) => {
  await page.goto('/')
  await shape(page, 'Rectangle', 300, 240)
  await shape(page, 'Sticky note', 650, 240)
  await page.mouse.click(390, 300)
  const source = page.getByRole('button', {
    name: 'Connect from right',
    exact: true
  })

  await expect(source).toBeVisible()
  const resize = await center(page, 'Resize right')
  const port = await center(page, 'Connect from right')

  expect(port.x - resize.x).toBeGreaterThanOrEqual(20)
  await page.screenshot({
    path: info.outputPath('connection-handles.png'),
    clip: { x: 250, y: 200, width: 610, height: 230 }
  })
  await source.hover()
  await page.mouse.down()
  await page.mouse.move(650, 300, { steps: 6 })
  await page.screenshot({
    path: info.outputPath('connection-creating.png'),
    clip: { x: 250, y: 200, width: 610, height: 230 }
  })
  await page.mouse.up()
  await expect(
    page.getByRole('button', { name: 'Select', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  const end = await center(page, 'Move arrow end')

  expect(end).toEqual({ x: 650, y: 300 })
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page
    .getByRole('button', { name: 'Browse objects', exact: true })
    .click()
  const objects = page.getByRole('dialog', { name: 'Objects', exact: true })

  await expect(objects.getByText('1 of 2', { exact: true })).toBeVisible()
  await expect(objects.getByText('rectangle', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await page
    .getByRole('button', { name: 'Browse objects', exact: true })
    .click()
  await expect(objects.getByText('3 of 3', { exact: true })).toBeVisible()
  await expect(objects.getByText('arrow', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.move(740, 300)
  await page.mouse.down()
  await page.mouse.move(740, 420, { steps: 5 })
  await page.mouse.up()
  await page
    .getByRole('button', { name: 'Browse objects', exact: true })
    .click()
  await objects
    .getByRole('button', { name: 'Next object', exact: true })
    .click()
  await page.keyboard.press('Escape')

  {
    const start = await center(page, 'Move arrow start')
    const end = await center(page, 'Move arrow end')

    expect({ x: end.x - start.x, y: end.y - start.y }).toEqual({
      x: 170,
      y: 120
    })
  }

  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await expect(page.getByLabel('Object navigation')).toContainText('3 objects')
  await page
    .getByRole('button', { name: 'Browse objects', exact: true })
    .click()
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Next object', exact: true }).click()
  }

  await page.keyboard.press('Escape')

  {
    const start = await center(page, 'Move arrow start')
    const end = await center(page, 'Move arrow end')

    expect({ x: end.x - start.x, y: end.y - start.y }).toEqual({
      x: 170,
      y: 120
    })
  }
})

for (const key of ['start', 'end'] as const) {
  test(`dragging arrow ${key} replaces its visual in place and can cancel at two zoom levels`, async ({
    page
  }, info) => {
    await page.goto('/')
    await shape(page, 'Rectangle', 300, 240)
    await shape(page, 'Rectangle', 650, 240)
    await page.getByRole('button', { name: 'Arrow', exact: true }).click()
    await page.mouse.move(480, 300)
    await page.mouse.down()
    await page.mouse.move(650, 300, { steps: 5 })
    await page.mouse.up()
    for (const zoom of [100, 144]) {
      if (zoom === 144) {
        await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
        await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
      }

      await expect(
        page.getByRole('navigation', { name: 'Zoom controls', exact: true })
      ).toContainText(`${zoom}%`)
      const name = `Move arrow ${key}`
      const before = await center(page, name)
      const destination = { x: before.x, y: before.y + 180 }

      await page.getByRole('button', { name, exact: true }).hover()
      await page.mouse.down()
      await page.mouse.move(destination.x, destination.y, { steps: 5 })
      const moved = await center(page, name)

      expect(moved.x).toBeCloseTo(destination.x, 0)
      expect(moved.y).toBeCloseTo(destination.y, 0)
      await expect(page.locator('[data-drawing-preview]')).toHaveCount(0)
      await page.screenshot({
        path: info.outputPath(`endpoint-${key}-zoom-${zoom}.png`),
        clip: { x: 180, y: 120, width: 760, height: 550 }
      })
      await page.keyboard.press('Escape')
      await page.mouse.up()
      expect(await center(page, name)).toEqual(before)
    }
  })
}

test('connection cancellation and read-only views expose no accidental editing path', async ({
  page
}) => {
  await page.goto('/')
  await shape(page, 'Rectangle', 300, 240)
  const source = page.getByRole('button', {
    name: 'Connect from right',
    exact: true
  })

  await source.hover()
  await page.mouse.down()
  await page.mouse.move(650, 500, { steps: 5 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.getByLabel('Object navigation')).toContainText('1 objects')
  await expect(page.locator('[data-drawing-preview]')).toHaveCount(0)
  await source.click()
  await expect(page.getByLabel('Object navigation')).toContainText('1 objects')
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.goto(page.url() + '&readonly=1')
  await page.mouse.click(390, 300)
  await expect(page.getByRole('button', { name: /Connect from/ })).toHaveCount(
    0
  )
})

test('control points emphasize their border without an external focus ring', async ({
  page
}, info) => {
  await page.goto('/')
  await shape(page, 'Rectangle', 300, 240)
  for (const name of ['Resize bottom right', 'Connect from right']) {
    await page.keyboard.press('Tab')
    const handle = page.getByRole('button', { name, exact: true })

    await handle.focus()
    const style = await handle.evaluate((element) => {
      const css = getComputedStyle(element)

      return {
        outline: css.outlineWidth,
        outlineStyle: css.outlineStyle,
        focused: element === document.activeElement,
        shadow: css.boxShadow,
        border: css.borderTopWidth
      }
    })

    expect(style.outlineStyle, name + JSON.stringify(style)).toBe('none')
    expect(style.shadow).toBe('none')
    expect(parseFloat(style.border)).toBeLessThanOrEqual(2)
  }

  await page.getByRole('button', { name: 'Arrow', exact: true }).click()
  await page.mouse.move(520, 300)
  await page.mouse.down()
  await page.mouse.move(700, 500)
  await page.mouse.up()
  await page.keyboard.press('Tab')
  const end = page.getByRole('button', { name: 'Move arrow end', exact: true })

  await end.focus()
  expect(
    await end.evaluate((element) => getComputedStyle(element).outlineStyle)
  ).toBe('none')
  await page.screenshot({
    path: info.outputPath('endpoint-focus.png'),
    clip: { x: 650, y: 450, width: 100, height: 100 }
  })
  await page.keyboard.press('Escape')
  await expect(end).toBeFocused()
})

test('smart connection previews and committed elbows are selectable outside object bodies', async ({
  page
}, info) => {
  await page.goto('/')
  await shape(page, 'Rectangle', 300, 240)
  await shape(page, 'Sticky note', 650, 240)
  await page.mouse.click(390, 300)
  await page
    .getByRole('button', { name: 'Connect from top', exact: true })
    .hover()
  await page.mouse.down()
  await page.mouse.move(650, 300, { steps: 5 })
  const preview = page.locator('[data-drawing-preview]')

  await expect(preview).toBeVisible()
  await expect(
    preview.getByText('Drawing preview', { exact: true })
  ).toHaveCount(1)
  await expect(page.locator('svg[data-drawing-preview]')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('smart-creation.png'),
    clip: { x: 250, y: 160, width: 610, height: 280 }
  })
  await page.mouse.up()
  await page.mouse.click(900, 600)
  await page.mouse.click(550, 222)
  await expect(
    page.getByRole('button', { name: 'Move arrow end', exact: true })
  ).toBeVisible()
  await page.screenshot({
    path: info.outputPath('smart-elbow.png'),
    clip: { x: 250, y: 160, width: 610, height: 280 }
  })
})

test('moving a third object reroutes the live canvas before pointer release', async ({
  page
}, info) => {
  await page.goto('/')
  await shape(page, 'Rectangle', 100, 300)
  await shape(page, 'Rectangle', 650, 300)
  await shape(page, 'Sticky note', 350, 600)
  await page.mouse.click(190, 360)
  await page
    .getByRole('button', { name: 'Connect from right', exact: true })
    .hover()
  await page.mouse.down()
  await page.mouse.move(650, 360, { steps: 4 })
  await page.mouse.up()
  await page.mouse.move(440, 660)
  await page.mouse.down()
  await page.mouse.move(440, 360, { steps: 8 })
  await page.screenshot({
    path: info.outputPath('obstacle-during-drag.png'),
    clip: { x: 70, y: 240, width: 800, height: 260 }
  })
  await page.mouse.up()
  await page.mouse.click(560, 282)
  await expect(
    page.getByRole('button', { name: 'Move arrow end', exact: true })
  ).toBeVisible()
  await page.getByRole('application').dispatchEvent('wheel', {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
    deltaY: -Math.log(1.44) / 0.001,
    clientX: 400,
    clientY: 400
  })
  await expect(
    page.getByRole('navigation', { name: 'Zoom controls' })
  ).toContainText('144%')
  await page.screenshot({
    path: info.outputPath('obstacle-route-144.png'),
    clip: { x: 0, y: 140, width: 1040, height: 480 }
  })
})
