import { test, expect } from '@playwright/test'

for (const tool of ['box', 'cylinder']) {
  test(`shared creation ${tool} starts at 0.1 cube and restores defaults on click release`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.keyboard.press('1')
    const viewport = page.locator('#viewport')
    const before = await viewport.boundingBox()

    await page.click(`#create-${tool}`)
    await expect
      .soft(page.getByRole('form', { name: 'Construction parameters' }))
      .toHaveCount(0)
    expect(await viewport.boundingBox()).toEqual(before)
    if (!before) {
      throw new Error('Missing viewport')
    }

    await page.mouse.move(
      before.x + before.width / 2,
      before.y + before.height / 2
    )
    await page.mouse.down()
    const preview = await page.evaluate(() => {
      const r = window.modelStudio
      const row = [...r.model.rows.values()][0]

      return {
        id: row?.id,
        bounds: row?.bounds,
        member: row?.member,
        history: r.core.getUndoHistoryDepth()
      }
    })

    expect(preview.id).toBeTruthy()
    expect(preview.history).toBe(0)
    const bounds = preview.bounds

    if (!bounds) {
      throw new Error('Missing preview bounds')
    }

    bounds.max.forEach((value, index) =>
      expect(value - bounds.min[index]).toBeCloseTo(0.1, 3)
    )
    await page.mouse.up()
    const completed = await page.evaluate(() => {
      const r = window.modelStudio
      const row = [...r.model.rows.values()][0]

      return {
        id: row?.id,
        member: row?.member,
        history: r.core.getUndoHistoryDepth()
      }
    })

    expect(completed.id).toBe(preview.id)
    expect(completed.history).toBe(1)
    expect(completed.member?.fill).toEqual(preview.member?.fill)
    const defaults: Record<string, Record<string, number>> = {
      box: { width: 1, depth: 1, height: 1 },
      cylinder: { radius: 0.5, height: 1 }
    }

    expect(completed.member?.geometry).toMatchObject(defaults[tool])
  })
}
