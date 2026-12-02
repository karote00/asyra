import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { assertNoRetraces, readRoute } from './route-assertions'

async function draw(
  page: Page,
  tool: string,
  a: [number, number],
  b: [number, number]
) {
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.mouse.move(a[0], a[1])
  await page.mouse.down()
  await page.mouse.move(b[0], b[1], { steps: 4 })
  await page.mouse.up()
}

async function center(locator: Locator) {
  const b = await locator.boundingBox()

  if (!b) {
    throw new Error('Missing arrow handle')
  }

  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

const segments = (page: Page) =>
  page.getByRole('button', { name: /^Move arrow segment / })

async function horizontal(page: Page, y: number) {
  for (const segment of await segments(page).all()) {
    const box = await segment.boundingBox()

    if (box && box.width > 100 && Math.abs(box.y + box.height / 2 - y) < 2) {
      return segment
    }
  }

  throw new Error('Missing horizontal segment at ' + y)
}

test('bound segments drag live, preserve ports, undo and reopen with inline labels', async ({
  page
}, info) => {
  await page.goto('/')
  await draw(page, 'Rectangle', [250, 240], [430, 360])
  await draw(page, 'Rectangle', [800, 240], [980, 360])
  await draw(page, 'Arrow', [430, 300], [800, 300])
  await expect(segments(page)).toHaveCount(1)
  const start = await center(
    page.getByRole('button', { name: 'Move arrow start', exact: true })
  )
  const end = await center(
    page.getByRole('button', { name: 'Move arrow end', exact: true })
  )

  await segments(page).first().hover()
  await page.mouse.down()
  await page.mouse.move(615, 480, { steps: 6 })
  await horizontal(page, 480)
  expect(
    await center(
      page.getByRole('button', { name: 'Move arrow start', exact: true })
    )
  ).toEqual(start)
  expect(
    await center(
      page.getByRole('button', { name: 'Move arrow end', exact: true })
    )
  ).toEqual(end)
  await expect(page.locator('[data-drawing-preview]')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('segment-during-drag.png'),
    clip: { x: 220, y: 210, width: 810, height: 350 }
  })
  await page.mouse.up()
  assertNoRetraces(await readRoute(page))
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(segments(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await horizontal(page, 480)
  const line = await horizontal(page, 480)

  await line.hover()
  const position = await center(line)

  await page.mouse.down()
  await page.mouse.move(position.x, position.y + 60)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await horizontal(page, 480)
  await (await horizontal(page, 480)).dblclick()
  const editor = page.getByRole('textbox', { name: 'Edit text', exact: true })

  await expect(editor).toBeFocused()
  await editor.fill('Manual route')
  await editor.press('ControlOrMeta+Enter')
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await expect(page.getByRole('status', { name: 'Board objects' })).toHaveText(
    '3 objects'
  )
  await page.mouse.click(position.x + 60, 480)
  await horizontal(page, 480)
  await page.screenshot({
    path: info.outputPath('segment-reloaded.png'),
    clip: { x: 220, y: 210, width: 810, height: 350 }
  })
  const download = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  await (await download).saveAs(info.outputPath('segment-export.png'))
  const jsonDownload = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export JSON', exact: true }).click()
  const savedPath = info.outputPath('manual-route.json')

  await (await jsonDownload).saveAs(savedPath)
  const saved = JSON.parse(await readFile(savedPath, 'utf8'))
  const properties = Object.values(saved.core.props) as {
    kind?: string
    waypoints?: { tangent?: number }[]
  }[]
  const authored = properties.find(
    (property) => property.kind === 'arrow'
  )?.waypoints

  expect(authored).toHaveLength(1)
  expect(authored?.[0]?.tangent).toBe(0)
  await page.getByRole('button', { name: 'Reset route', exact: true }).click()
  await expect(segments(page)).toHaveCount(1)
  await expect(
    page.getByRole('button', { name: 'Reset route', exact: true })
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await horizontal(page, 480)
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.goto(page.url() + '&readonly=1')
  await expect(page.getByRole('status', { name: 'Board objects' })).toHaveText(
    '3 objects'
  )
  await page.mouse.click(position.x + 60, 480)
  await expect(segments(page)).toHaveCount(0)
})

test('vertical segments follow pointer distance at 200 percent and retain selection intent', async ({
  page
}, info) => {
  await page.goto('/')
  await draw(page, 'Rectangle', [250, 240], [430, 360])
  await draw(page, 'Rectangle', [800, 240], [980, 360])
  await draw(page, 'Arrow', [430, 300], [800, 300])
  await segments(page).first().hover()
  await page.mouse.down()
  await page.mouse.move(615, 480, { steps: 5 })
  await page.mouse.up()
  const vertical = segments(page)
    .filter({ has: page.locator('span') })
    .nth(3)

  await vertical.hover()
  const before = await center(vertical)

  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -Math.log(2) * 100)
  await page.keyboard.up('Control')
  await expect(
    page.getByRole('navigation', { name: 'Zoom controls' })
  ).toContainText('200%')
  const point = await center(vertical)

  expect(Math.abs(point.x - before.x)).toBeLessThanOrEqual(1)
  const start = await center(
    page.getByRole('button', { name: 'Move arrow start', exact: true })
  )
  const end = await center(
    page.getByRole('button', { name: 'Move arrow end', exact: true })
  )

  await vertical.hover()
  await page.mouse.down()
  await page.mouse.move(point.x + 60, point.y, { steps: 4 })
  await page.mouse.up()
  expect((await center(vertical)).x).toBeCloseTo(point.x + 60, 0)
  expect(
    await center(
      page.getByRole('button', { name: 'Move arrow start', exact: true })
    )
  ).toEqual(start)
  expect(
    await center(
      page.getByRole('button', { name: 'Move arrow end', exact: true })
    )
  ).toEqual(end)
  await page.screenshot({ path: info.outputPath('vertical-200-percent.png') })
  await page.getByRole('application').focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.mouse.dblclick(point.x + 60, point.y)
  await expect(
    page.getByRole('textbox', { name: 'Edit text', exact: true })
  ).toHaveCount(0)
  await expect(segments(page).first()).toBeVisible()
  const routeBeforePan = await center(segments(page).first())

  await page.keyboard.down('Space')
  await expect(page.getByRole('application')).toHaveCSS('cursor', 'grab')
  await segments(page).first().hover()
  await page.mouse.down()
  await expect(page.getByRole('application')).toHaveCSS('cursor', 'grab')
  await page.mouse.move(routeBeforePan.x + 20, routeBeforePan.y + 20, {
    steps: 4
  })
  expect((await center(segments(page).first())).x).toBeCloseTo(
    routeBeforePan.x + 20,
    0
  )
  await page.mouse.up()
  await page.keyboard.up('Space')
  expect((await center(segments(page).first())).x).toBeCloseTo(
    routeBeforePan.x + 20,
    0
  )
})
