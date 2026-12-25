import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { assertNoRetraces, readRoute } from './route-assertions'

async function draw(
  page: Page,
  tool: string,
  a: [number, number],
  b: [number, number]
) {
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.mouse.move(...a)
  await page.mouse.down()
  await page.mouse.move(...b, { steps: 4 })
  await page.mouse.up()
}

async function vertical(page: Page, x: number) {
  for (const segment of await page
    .getByRole('button', { name: /^Move arrow segment / })
    .all()) {
    const box = await segment.boundingBox()

    if (
      box &&
      box.width < 15 &&
      Math.abs(box.x + box.width / 2 - x) < 1 &&
      box.height > 100
    ) {
      return { segment, box }
    }
  }

  throw new Error('Missing vertical arrow segment at ' + x)
}

test('repeated segment drags past an ellipse never leave a retraced tail', async ({
  page
}, info) => {
  await page.goto('/')
  await draw(page, 'Rectangle', [80, 250], [380, 550])
  await draw(page, 'Ellipse', [700, 280], [1050, 630])
  await draw(page, 'Arrow', [230, 250], [717.5, 385])
  const endpoint = await page
    .getByRole('button', { name: 'Move arrow end', exact: true })
    .boundingBox()

  if (!endpoint) {
    throw new Error('Missing bound endpoint')
  }

  const endY = endpoint.y + endpoint.height / 2
  const download = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export JSON', exact: true }).click()
  const seed = info.outputPath('seed.json')

  await (await download).saveAs(seed)
  const fixture = JSON.parse(await readFile(seed, 'utf8'))
  const { props, sceneTree } = fixture.core
  const element = Object.values<{ props?: Record<string, string> }>(
    sceneTree.elements
  ).find(
    ({ props: refs }) => refs && props[refs['board-data']]?.kind === 'arrow'
  )

  if (!element?.props) {
    throw new Error('Missing arrow data')
  }

  const arrow = props[element.props['board-data']]
  const position = props[element.props.position]

  // Recreate a retained route after earlier segment edits through ordinary import.
  arrow.waypoints = [
    [230, 220],
    [450, 220],
    [450, 80],
    [620, 80],
    [620, endY]
  ].map(([x, y]) => ({ x: Number(x) - position.x, y: Number(y) - position.y }))
  const previous = page.url()

  await page.getByLabel('Import JSON', { exact: true }).setInputFiles({
    name: 'route.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture))
  })
  await page.waitForURL((url) => url.href !== previous)
  await expect(page.getByRole('status', { name: 'Board objects' })).toHaveText(
    '3 objects'
  )
  await page.mouse.click(620, 150)
  let x = 620

  for (const next of [1100, 600, 1080, 640, 1100]) {
    const { segment, box } = await vertical(page, x)

    await segment.hover()
    await page.mouse.down()
    await page.mouse.move(next, box.y + box.height / 2, { steps: 6 })
    const live = await vertical(page, next)

    assertNoRetraces(await readRoute(page))
    // Moving the leg keeps the return at its original height across the ellipse.
    expect(live.box.y + live.box.height).toBeCloseTo(endY, 0)

    if (next === 1100) {
      await page.screenshot({
        path: info.outputPath('live-no-retraced-tail.png'),
        clip: { x: 425, y: 50, width: 700, height: 430 }
      })
    }

    await page.mouse.up()
    x = next
  }

  await expect(
    page.getByRole('button', { name: 'Move arrow end', exact: true })
  ).toBeVisible()
  const finalEndpoint = await page
    .getByRole('button', { name: 'Move arrow end', exact: true })
    .boundingBox()

  expect(finalEndpoint).toEqual(endpoint)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await vertical(page, 640)
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await vertical(page, 1100)
  await expect(
    page.getByRole('status', { name: 'Autosave', exact: true })
  ).toHaveAttribute('data-save-state', 'saved')
  await page.reload()
  await expect(page.getByRole('status', { name: 'Board objects' })).toHaveText(
    '3 objects'
  )
  await page.mouse.click(1100, 150)
  expect(
    (await vertical(page, 1100)).box.y + (await vertical(page, 1100)).box.height
  ).toBeCloseTo(endY, 0)
  const png = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  await (await png).saveAs(info.outputPath('no-retraced-tail-export.png'))
  await page.mouse.move(1100, 263)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -Math.log(2) * 100)
  await page.keyboard.up('Control')
  await expect(
    page.getByRole('navigation', { name: 'Zoom controls' })
  ).toContainText('200%')
  await page.screenshot({
    path: info.outputPath('corner-200-percent.png'),
    clip: { x: 950, y: 130, width: 180, height: 420 }
  })
})
