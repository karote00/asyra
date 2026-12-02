import { expect, test, type Page } from '@playwright/test'
import { selectionPaint } from './selection-paint'

async function draw(page: Page, tool: string, a: number[], b: number[]) {
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.mouse.move(a[0] ?? 0, a[1] ?? 0)
  await page.mouse.down()
  await page.mouse.move(b[0] ?? 0, b[1] ?? 0, { steps: 5 })
  await page.mouse.up()
}

async function labelCenter(page: Page) {
  const box = await page
    .getByRole('button', { name: 'Move arrow label', exact: true })
    .boundingBox()

  if (!box) {
    throw new Error('Missing label handle')
  }

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('one ellipse retains its full bounds and Escape settles before deselecting', async ({
  page
}, info) => {
  await page.goto('/')
  await draw(page, 'Ellipse', [300, 250], [500, 370])
  await expect
    .poll(async () => (await selectionPaint(page))[0]?.width)
    .toBeGreaterThanOrEqual(199)
  await page.screenshot({ path: info.outputPath('single-ellipse-bounds.png') })
  await page.mouse.move(400, 310)
  await page.mouse.down()
  await page.mouse.move(450, 350)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('300')
  await page.keyboard.press('Escape')
  await expect(
    page.getByText('Nothing selected', { exact: true })
  ).toBeVisible()
})

test('transparent labels cut the route, drag on it, undo, reload and export', async ({
  page
}, info) => {
  await page.goto('/')
  await draw(page, 'Arrow', [250, 350], [950, 350])
  await draw(page, 'Rectangle', [200, 200], [1000, 500])
  await page.getByLabel('Fill', { exact: true }).fill('#e0f2fe')
  await page.getByRole('application').focus()
  await page.keyboard.press('ControlOrMeta+Shift+BracketLeft')
  await page.mouse.click(350, 350)
  await page.keyboard.press('Enter')
  await page
    .getByRole('textbox', { name: 'Edit text', exact: true })
    .fill('Relationship')
  await page
    .getByRole('textbox', { name: 'Edit text', exact: true })
    .press('ControlOrMeta+Enter')
  await expect.poll(async () => (await labelCenter(page)).x).toBeCloseTo(600, 0)
  await page
    .getByRole('button', { name: 'Move arrow label', exact: true })
    .hover()
  await page.mouse.down()
  await page.mouse.move(800, 400, { steps: 5 })
  await expect.poll(async () => (await labelCenter(page)).x).toBeCloseTo(800, 0)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(async () => (await labelCenter(page)).x).toBeCloseTo(600, 0)
  await page
    .getByRole('button', { name: 'Move arrow label', exact: true })
    .hover()
  await page.mouse.down()
  await page.mouse.move(800, 420, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await labelCenter(page)).y).toBeCloseTo(350, 0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(async () => (await labelCenter(page)).x).toBeCloseTo(600, 0)
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect.poll(async () => (await labelCenter(page)).x).toBeCloseTo(800, 0)
  await page.screenshot({
    path: info.outputPath('transparent-label.png'),
    clip: { x: 200, y: 270, width: 820, height: 180 }
  })
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await expect(
    page.getByRole('status', { name: 'Board objects' })
  ).toContainText('2 objects')
  await page.mouse.click(350, 350)
  await expect.poll(async () => (await labelCenter(page)).x).toBeCloseTo(800, 0)
  await page
    .getByRole('button', { name: 'Move arrow label', exact: true })
    .hover()
  await page.mouse.down()
  await page.mouse.move(950, 350, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await labelCenter(page)).x).toBeCloseTo(950, 0)
  await page.screenshot({
    path: info.outputPath('transparent-label-at-tip.png'),
    clip: { x: 850, y: 300, width: 220, height: 100 }
  })
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(async () => (await labelCenter(page)).x).toBeCloseTo(800, 0)
  const download = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  await (await download).saveAs(info.outputPath('transparent-label-export.png'))
  await page.getByRole('application').focus()
  await page.keyboard.press('=')
  await expect(
    page.getByRole('navigation', { name: 'Zoom controls' })
  ).toContainText('120%')
  await page.keyboard.press('0')
  await expect(
    page.getByRole('navigation', { name: 'Zoom controls' })
  ).toContainText('100%')
  await page.goto(page.url() + '&readonly=1')
  await page.mouse.click(350, 350)
  await expect(
    page.getByRole('button', { name: 'Move arrow label', exact: true })
  ).toHaveCount(0)
})

test('basic keyboard commands preserve tools, transactions, clipboard and native fields', async ({
  page,
  context
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await draw(page, 'Rectangle', [300, 250], [480, 370])
  const canvas = page.getByRole('application'),
    count = page.getByRole('status', { name: 'Board objects' })

  await canvas.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowDown')
  await expect(page.getByLabel('X', { exact: true })).toHaveValue('301')
  await expect(page.getByLabel('Y', { exact: true })).toHaveValue('260')
  await page.keyboard.press('ControlOrMeta+d')
  await expect(count).toContainText('2 objects')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+g')
  await expect(
    page.getByRole('button', { name: 'Ungroup', exact: true })
  ).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Shift+g')
  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  await expect(count).toContainText('4 objects')
  await page.keyboard.press('ControlOrMeta+x')
  await expect(count).toContainText('2 objects')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(count).toContainText('4 objects')
  await page.keyboard.press('Control+y')
  await expect(count).toContainText('2 objects')
  await page.keyboard.press('Escape')
  await page.keyboard.press('r')
  await page.keyboard.down('Space')
  await page.mouse.move(800, 600)
  await page.mouse.down()
  await page.mouse.move(850, 620, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Space')
  await expect(
    page.getByRole('button', { name: 'Rectangle', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(count).toContainText('2 objects')
  await page.keyboard.press('v')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Shift+2')
  await expect(
    page.getByRole('navigation', { name: 'Zoom controls' })
  ).not.toContainText('100%')
  await page.keyboard.press('ControlOrMeta+1')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Backspace')
  await expect(count).toContainText('0 objects')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(count).toContainText('2 objects')
  const title = page.getByRole('textbox', { name: 'Board name' })

  await title.fill('Native input')
  await title.press('Space')
  await title.press('r')
  await expect(title).toHaveValue('Native input r')
  await expect(
    page.getByRole('button', { name: 'Select', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
})

test('interior bindings terminate at both shape borders at normal and microscope zoom', async ({
  page
}, info) => {
  await page.goto('/')
  await draw(page, 'Rectangle', [300, 220], [500, 420])
  await draw(page, 'Ellipse', [750, 250], [950, 390])
  await draw(page, 'Arrow', [820, 320], [400, 240])

  const endpoint = async (name: string) => {
    const box = await page
      .getByRole('button', { name, exact: true })
      .boundingBox()

    if (!box) {
      throw new Error('Missing endpoint')
    }

    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  await expect
    .poll(() => endpoint('Move arrow start'))
    .toEqual({ x: 750, y: 320 })
  await expect
    .poll(() => endpoint('Move arrow end'))
    .toEqual({ x: 400, y: 220 })
  await page.keyboard.press('Escape')
  await page.screenshot({
    path: info.outputPath('border-endpoints.png'),
    clip: { x: 280, y: 170, width: 700, height: 280 }
  })
  await page.mouse.move(400, 220)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -Math.log(4) * 100)
  await page.keyboard.up('Control')
  await expect(
    page.getByRole('navigation', { name: 'Zoom controls' })
  ).toContainText('400%')
  const tip = await page.screenshot({
    scale: 'css',
    path: info.outputPath('border-tip-400.png'),
    clip: { x: 340, y: 140, width: 120, height: 160 }
  })
  const interiorPaint = await page.evaluate(async (png) => {
    const image = new Image()

    image.src = 'data:image/png;base64,' + png
    await image.decode()
    const canvas = document.createElement('canvas')

    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')

    if (!context) {
      throw new Error('Screenshot decoder is unavailable')
    }

    context.drawImage(image, 0, 0)
    // The top border is y=80 with a 4px half-stroke at 400%. Allow 1px AA.
    const { data } = context.getImageData(50, 85, 20, 15)
    let count = 0

    for (let i = 0; i < data.length; i += 4) {
      count += Number(data[i] < 150 && data[i + 1] < 150 && data[i + 2] < 150)
    }

    return count
  }, tip.toString('base64'))

  expect(
    interiorPaint,
    'Arrow paint must not protrude beyond the target border'
  ).toBe(0)
})
