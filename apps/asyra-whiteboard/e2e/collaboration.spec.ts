import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'

test('two clients converge, recover offline edits, and enforce view-only access', async ({
  page,
  browser
}, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Sticky note', exact: true }).click()
  await page.mouse.move(350, 240)
  await page.mouse.down()
  await page.mouse.move(550, 420)
  await page.mouse.up()
  await page.getByRole('button', { name: 'Share board', exact: true }).click()
  const edit = await page.getByLabel('Edit link', { exact: true }).inputValue()
  const view = await page.getByLabel('View link', { exact: true }).inputValue()
  const otherContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 }
  })
  const viewerContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 }
  })

  try {
    const other = await otherContext.newPage(),
      viewer = await viewerContext.newPage()

    await page.goto(edit)
    await other.goto(edit)
    await expect(page.getByLabel('Shared status')).toHaveText(
      'Shared - connected'
    )
    await expect(other.getByLabel('Shared status')).toHaveText(
      'Shared - connected'
    )
    await expect(
      page.getByRole('status', { name: 'Autosave', exact: true })
    ).toHaveCount(0)
    const title = page.getByRole('textbox', { name: 'Board name', exact: true })

    await title.fill('Shared workshop')
    await title.press('Enter')
    await expect(
      other.getByRole('textbox', { name: 'Board name', exact: true })
    ).toHaveValue('Shared workshop')
    await page.mouse.click(420, 300)
    await other.mouse.click(420, 300)
    await page.getByLabel('Fill', { exact: true }).fill('#ff0000')
    await expect(other.getByLabel('Fill', { exact: true })).toHaveValue(
      '#ff0000'
    )
    await Promise.all([
      page.getByLabel('Fill', { exact: true }).fill('#00ff00'),
      other.getByLabel('Fill', { exact: true }).fill('#0000ff')
    ])
    await expect(page.getByLabel('Shared status')).toHaveText(
      'Shared - connected'
    )
    await expect(other.getByLabel('Shared status')).toHaveText(
      'Shared - connected'
    )
    await expect
      .poll(async () => {
        const [left, right] = await Promise.all([
          page.getByLabel('Fill', { exact: true }).inputValue(),
          other.getByLabel('Fill', { exact: true }).inputValue()
        ])

        return left === right
      })
      .toBe(true)
    await otherContext.route('**/api/rooms/**', (route) => route.abort())
    await other.getByLabel('Border width', { exact: true }).fill('8')
    await other.getByLabel('Border width', { exact: true }).press('Enter')
    await expect(other.getByLabel('Shared status')).toContainText('Offline')
    await other.reload()
    await expect(other.getByLabel('Shared status')).toContainText('Offline')
    await other.mouse.click(420, 300)
    await expect(other.getByLabel('Border width', { exact: true })).toHaveValue(
      '8'
    )
    await otherContext.unroute('**/api/rooms/**')
    await expect(other.getByLabel('Shared status')).toHaveText(
      'Shared - connected'
    )
    await expect(page.getByLabel('Border width', { exact: true })).toHaveValue(
      '8'
    )
    await other.reload()
    await expect(other.getByLabel('Shared status')).toHaveText(
      'Shared - connected'
    )
    await other.mouse.click(420, 300)
    await expect(other.getByLabel('Border width', { exact: true })).toHaveValue(
      '8'
    )
    await viewer.goto(view)
    await expect(viewer.getByLabel('Shared status')).toHaveText(
      'Shared - connected'
    )
    await expect(
      viewer.getByRole('button', { name: 'Rectangle', exact: true })
    ).toBeDisabled()
    await expect(
      viewer.getByRole('textbox', { name: 'Board name', exact: true })
    ).toHaveValue('Shared workshop')
    await expect(
      viewer.getByRole('textbox', { name: 'Board name', exact: true })
    ).toHaveAttribute('readonly', '')
    await page.mouse.move(700, 500)
    await expect(other.locator('[data-peer-cursor]')).toHaveCount(2)

    const create = async (client: Page, x: number, y: number) => {
      await client
        .getByRole('button', { name: 'Rectangle', exact: true })
        .click()
      await client.mouse.move(x, y)
      await client.mouse.down()
      await client.mouse.move(x + 120, y + 80)
      await client.mouse.up()
    }

    await Promise.all([create(page, 650, 250), create(other, 800, 450)])
    for (const client of [page, other]) {
      await expect(
        client.getByRole('navigation', { name: 'Object navigation' })
      ).toContainText('3 objects')
    }

    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas')

      canvas.width = 20
      canvas.height = 20
      const context = canvas.getContext('2d')

      if (!context) {
        throw new Error('No canvas')
      }

      context.fillStyle = '#ff0000'
      context.fillRect(0, 0, 20, 20)

      return canvas.toDataURL('image/png').split(',')[1]
    })

    await page.getByLabel('Add image', { exact: true }).setInputFiles({
      name: 'shared.png',
      mimeType: 'image/png',
      buffer: Buffer.from(image, 'base64')
    })
    for (const client of [page, other]) {
      await expect(
        client.getByRole('navigation', { name: 'Object navigation' })
      ).toContainText('4 objects')
    }

    const snapshot = async (client: Page, name: string) => {
      const pending = client.waitForEvent('download')

      await client
        .getByRole('button', { name: 'Export JSON', exact: true })
        .click()
      const path = info.outputPath(name)

      await (await pending).saveAs(path)

      return JSON.parse(await readFile(path, 'utf8'))
    }

    const [left, right] = await Promise.all([
      snapshot(page, 'left.json'),
      snapshot(other, 'right.json')
    ])

    expect(left.core.sceneTree).toEqual(right.core.sceneTree)
    expect(left.core.props).toEqual(right.core.props)
    expect(left.assets).toEqual(right.assets)
    expect(left.assets).toHaveLength(1)
    const address = new URL(view)
    const rejected = await viewer.request.post(
      `/api/rooms/${address.searchParams.get('room')}/publish`,
      {
        headers: {
          Authorization: `Bearer ${address.searchParams.get('token')}`,
          'X-Board-Actor': 'unauthorized-editor'
        },
        data: {}
      }
    )

    expect(rejected.ok()).toBe(false)
  } finally {
    await otherContext.close()
    await viewerContext.close()
  }
})
