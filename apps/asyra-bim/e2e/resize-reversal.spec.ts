import { test, expect } from '@playwright/test'

for (const tool of ['box', 'cylinder']) {
  test(`${tool} reverses across the fixed anchor and preserves the last resize through interruption`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click(`#create-${tool}`)
    const box = await page.locator('#viewport').boundingBox()

    if (!box) {
      throw new Error('Missing viewport')
    }

    const x = box.x + 350,
      y = box.y + 350

    await page.mouse.move(x, y)
    await page.mouse.down()

    const read = () =>
      page.evaluate(() => {
        const r = window.modelStudio
        const row = [...r.model.rows.values()][0]

        return {
          id: row.id,
          member: row.member,
          history: r.core.getUndoHistoryDepth()
        }
      })

    const initial = await read()

    for (const [dx, dy] of [
      [100, 60],
      [-100, -60],
      [0, 0],
      [100, 60]
    ]) {
      await page.mouse.move(x + dx, y + dy, { steps: 6 })
      const current = await read()

      expect(current.id).toBe(initial.id)
      expect(current.member.position.every(Number.isFinite)).toBe(true)
      expect(current.member.geometry).toEqual(initial.member.geometry)
      expect(current.history).toBe(0)
      expect(current.member.scale.every(Number.isFinite)).toBe(true)
    }

    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(page.locator('#count')).toHaveText('1')
    await page.evaluate(() => window.modelStudio.actions.undo())
    await expect(page.locator('#count')).toHaveText('0')
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
  })
}
