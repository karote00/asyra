import { expect } from '@playwright/test'

// Exercise the real toolbar, pointer input and storage adapter on the host page.
export async function verifyAutosavedRectangle(
  page,
  { checkHistory = false } = {}
) {
  const board = page.locator('asyra-design')
  const frame = board.locator('[data-workspace-host]')

  await board
    .locator('[data-workspace-host]')
    .getByTestId('tool-rectangle')
    .click()
  const originalIds = await board.evaluate((el) => el.editor.getLayers().ids)
  const box = await frame.boundingBox()
  const x = box.x + box.width * 0.48
  const y = box.y + box.height * 0.45

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 75, y + 60, { steps: 5 })
  await page.mouse.up()

  const findRectangle = () =>
    board.evaluate((el, previous) => {
      const layers = el.editor?.getLayers()

      return layers?.ids.find(
        (id) => !previous.includes(id) && layers.elements[id].type === 'rect'
      )
    }, originalIds)

  await expect.poll(findRectangle).toBeTruthy()
  const id = await findRectangle()

  const geometry = () =>
    board.evaluate(
      (el, id) =>
        el.editor?.getElementProperties(id, ['x', 'y', 'width', 'height']),
      id
    )

  const drawn = await geometry()

  if (checkHistory) {
    const controls = board.locator('[data-workspace-host]')

    await controls.locator('[data-toolbar-action="undo"]').click()
    await expect.poll(findRectangle).toBeFalsy()
    await controls.locator('[data-toolbar-action="redo"]').click()
    await expect.poll(findRectangle).toBe(id)
    await expect.poll(geometry).toEqual(drawn)
  }

  expect(drawn.width).toBeGreaterThan(0)
  expect(drawn.height).toBeGreaterThan(0)
  await expect
    .poll(() =>
      board.evaluate((el) => {
        let current
        const stop = el.editor.observe('localSave', (value) => {
          current = value
        })

        stop()

        return current
      })
    )
    .toBe('saved')

  await page.reload()
  await expect.poll(findRectangle).toBe(id)
  await expect.poll(geometry).toEqual(drawn)

  return { id, geometry: drawn }
}
