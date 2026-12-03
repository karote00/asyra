import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function draw(
  page: Page,
  tool: string,
  x: number,
  y: number,
  width: number,
  height: number
) {
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + width, y + height, { steps: 8 })
  await page.mouse.up()
}

test('native clipboard preserves a fragment and IME composition does not commit prematurely', async ({
  page,
  context
}, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await draw(page, 'Sticky note', 350, 240, 220, 180)
  await page.getByRole('button', { name: 'Edit text', exact: true }).click()
  const text = page.getByRole('textbox', { name: 'Edit text', exact: true })

  await text.fill('協作白板輸入法測試')
  await text.dispatchEvent('keydown', {
    key: 'Enter',
    code: 'Enter',
    ctrlKey: true,
    isComposing: true
  })
  await expect(text).toBeVisible()
  await text.press('Control+Enter')
  await expect(text).not.toBeVisible()
  await page.mouse.click(420, 300)
  await page.keyboard.press('ControlOrMeta+c')
  await expect
    .poll(async () => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('board-fragment')
  const original = JSON.parse(
    await page.evaluate(() => navigator.clipboard.readText())
  ).nodes[0].sourceId

  await page.keyboard.press('ControlOrMeta+v')
  await expect(
    page.getByRole('status', { name: 'Board objects' })
  ).toContainText('2 objects')
  await page.getByRole('button', { name: 'Edit text', exact: true }).click()
  await expect(text).toHaveValue('協作白板輸入法測試')
  await page
    .getByRole('textbox', { name: 'Edit text', exact: true })
    .press('Escape')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  const pending = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export JSON', exact: true }).click()
  const file = info.outputPath('clipboard-undo.json')

  await (await pending).saveAs(file)
  const saved = JSON.parse(await readFile(file, 'utf8'))
  const nodes = Object.values(saved.core.sceneTree.elements) as {
    id: string
    type: string
  }[]

  expect(
    nodes.filter((node) => node.type !== 'workspace').map((node) => node.id)
  ).toEqual([original])
})

test('rounded borders and wrapped labels remain coherent at normal and enlarged scale', async ({
  page
}, info) => {
  const errors: string[] = []

  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  for (const [index, style] of ['solid', 'dashed', 'dotted'].entries()) {
    await draw(page, 'Rectangle', 300 + index * 260, 240, 200, 160)
    await page.getByLabel('Corner radius', { exact: true }).fill('40')
    await page.getByLabel('Border width', { exact: true }).fill('6')
    await page.getByLabel('Border style', { exact: true }).selectOption(style)
    await page.getByLabel('Fill', { exact: true }).fill('#dbeafe')
  }

  await draw(page, 'Sticky note', 300, 480, 220, 180)
  await page.getByRole('button', { name: 'Edit text', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Edit text', exact: true })
    .fill(
      'A shared workshop note wraps inside its box without hiding the authored text from the editor.'
    )
  await page
    .getByRole('textbox', { name: 'Edit text', exact: true })
    .press('ControlOrMeta+Enter')
  await page.mouse.click(1060, 750)
  await page.screenshot({ path: info.outputPath('styles-overview.png') })
  await page.screenshot({
    path: info.outputPath('styles-detail.png'),
    clip: { x: 285, y: 220, width: 755, height: 470 }
  })
  await page.mouse.move(430, 320)
  await page.mouse.wheel(0, -500)
  await page.screenshot({
    path: info.outputPath('styles-enlarged.png'),
    clip: { x: 240, y: 100, width: 900, height: 720 }
  })
  await page.getByRole('button', { name: 'Reset zoom', exact: true }).click()
  const pending = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  await (await pending).saveAs(info.outputPath('styles-export.png'))
  expect(errors).toEqual([])
})

test('arrow endpoint handles rebind and undo in the live canvas', async ({
  page
}) => {
  await page.goto('/')
  await draw(page, 'Rectangle', 350, 240, 200, 160)
  await draw(page, 'Arrow', 650, 450, 200, 100)
  const handle = page.getByRole('button', {
    name: 'Move arrow end',
    exact: true
  })

  await handle.hover()
  await page.mouse.down()
  await page.mouse.move(450, 320, { steps: 6 })
  await page.mouse.up()
  const bound = await handle.boundingBox()

  if (!bound) {
    throw new Error('Missing bound endpoint')
  }

  expect(bound.x + bound.width / 2).toBeCloseTo(550, 0)
  expect(bound.y + bound.height / 2).toBeCloseTo(385, 0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  const undone = await handle.boundingBox()

  if (!undone) {
    throw new Error('Missing restored endpoint')
  }

  expect(undone.x + undone.width / 2).toBeCloseTo(850, 0)
})
