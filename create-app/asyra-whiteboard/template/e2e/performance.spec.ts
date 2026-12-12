import { test, expect } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'

for (const count of [100, 1000, 10000]) {
  test(`mixed ${count} object import, edit, camera and recovery`, async ({
    page
  }, info) => {
    // The suite guard handles hangs. Measurements compare runs on the same host.
    const objects = page.getByRole('status', { name: 'Board objects' })
    const fill = page.getByLabel('Fill', { exact: true })
    const errors: string[] = []

    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/')
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
    await page.mouse.move(350, 240)
    await page.mouse.down()
    await page.mouse.move(510, 360)
    await page.mouse.up()
    const pending = page.waitForEvent('download')

    await page.getByRole('button', { name: 'Export JSON', exact: true }).click()
    const path = info.outputPath('seed.json')

    await (await pending).saveAs(path)
    const fixture = JSON.parse(await readFile(path, 'utf8'))
    const tree = fixture.core.sceneTree
    const workspace = tree.elements[tree.workspace]
    const source = tree.elements[workspace.children[0]]
    const property = fixture.core.props[source.props['board-data']]

    tree.elements = { [workspace.id]: { ...workspace, children: [] } }
    fixture.core.props = Object.fromEntries(
      Object.entries(fixture.core.props).filter(([id]) => id !== property.id)
    )
    for (let i = 0; i < count; i++) {
      const id = `fixture-node-${i}`,
        propertyId = `fixture-property-${i}`
      const kind = ['rectangle', 'ellipse', 'note', 'draw', 'arrow'][i % 5]

      tree.elements[id] = { ...source, id, props: { 'board-data': propertyId } }
      tree.elements[workspace.id].children.push(id)
      fixture.core.props[propertyId] = {
        ...property,
        id: propertyId,
        kind,
        x: 350 + (i % 50) * 220,
        y: 240 + Math.floor(i / 50) * 180,
        text: kind === 'note' ? `Workshop ${i}` : '',
        fill: kind === 'note' ? '#fef08a' : '#ffffff',
        points: ['draw', 'arrow'].includes(kind)
          ? [
              { x: 0, y: 0 },
              { x: 160, y: 120 }
            ]
          : [],
        start:
          kind === 'arrow'
            ? { targetId: `fixture-node-${i - 4}`, u: 1, v: 0.5 }
            : null
      }
    }

    await expect(page.getByLabel('Import JSON', { exact: true })).toBeEnabled()
    const started = Date.now()

    await page.getByLabel('Import JSON', { exact: true }).setInputFiles({
      name: 'mixed.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(fixture))
    })
    await expect(objects).toHaveText(`${count} objects`, { timeout: 0 })
    const importMs = Date.now() - started
    const editStart = Date.now()

    await page.mouse.click(420, 300)
    await expect(fill).toHaveValue('#ffffff')
    await fill.fill('#ff0000')
    await expect(
      page.getByRole('status', { name: 'Autosave', exact: true })
    ).toHaveAttribute('data-save-state', 'saved', { timeout: 0 })
    const editMs = Date.now() - editStart

    const corner = page.getByRole('button', {
      name: 'Resize top left',
      exact: true
    })

    await expect(corner).toBeVisible()
    const before = await corner.boundingBox()

    if (!before) {
      throw new Error('Missing selection after editing the first rectangle')
    }

    await page.mouse.move(900, 700)
    await page.mouse.wheel(0, -100)
    await expect
      .poll(async () => (await corner.boundingBox())?.y)
      .toBeCloseTo(before.y + 100, 0)
    await page.getByRole('button', { name: 'Pan', exact: true }).click()
    await page.mouse.move(700, 650)
    await page.mouse.down()
    await page.mouse.move(920, 680, { steps: 5 })
    await page.mouse.up()
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    // Select the rectangle at its new screen position after both pans.
    await page.mouse.click(420 + 220, 300 + 100 + 30)
    await expect(fill).toHaveValue('#ff0000')
    await expect(page.getByLabel('X', { exact: true })).toHaveValue('350')
    const recoveryStart = Date.now()

    await page.reload()
    await expect(objects).toHaveText(`${count} objects`, { timeout: 0 })
    const recoveryMs = Date.now() - recoveryStart

    await page.mouse.click(420, 300)
    await expect(fill).toHaveValue('#ff0000')
    await page.screenshot({ path: info.outputPath('mixed-board.png') })
    const measurements = { count, importMs, editMs, recoveryMs }

    await writeFile(
      info.outputPath('measurements.json'),
      JSON.stringify(measurements, null, 2)
    )
    expect(errors).toEqual([])
  })
}
