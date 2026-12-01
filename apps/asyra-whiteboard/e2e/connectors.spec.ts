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
  await expect(page.getByLabel('Object navigation')).toContainText('2 objects')
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(page.getByLabel('Object navigation')).toContainText('3 objects')
  await page.mouse.move(740, 300)
  await page.mouse.down()
  await page.mouse.move(740, 420, { steps: 5 })
  await page.mouse.up()
  await page.mouse.click(565, 360)
  expect(await center(page, 'Move arrow end')).toEqual({ x: 650, y: 420 })
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await expect(page.getByLabel('Object navigation')).toContainText('3 objects')
  await page.mouse.click(565, 360)
  expect(await center(page, 'Move arrow end')).toEqual({ x: 650, y: 420 })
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
      expect(await center(page, name)).toEqual(destination)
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
  await expect(page.getByLabel('Object navigation')).toContainText('1 of 1')
  await expect(page.locator('[data-drawing-preview]')).toHaveCount(0)
  await source.click()
  await expect(page.getByLabel('Object navigation')).toContainText('1 of 1')
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.goto(page.url() + '&readonly=1')
  await page.mouse.click(390, 300)
  await expect(page.getByRole('button', { name: /Connect from/ })).toHaveCount(
    0
  )
})
