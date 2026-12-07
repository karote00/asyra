import { test, expect } from '@playwright/test'

test('effective extents edit the same canonical resized solid and survive history and reload', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#create-box')
  const box = await page.locator('#viewport').boundingBox()

  if (!box) {
    throw new Error('Missing viewport')
  }

  await page.mouse.move(box.x + 250, box.y + 250)
  await page.mouse.down()
  await page.mouse.move(box.x + 370, box.y + 330, { steps: 8 })
  await page.mouse.up()
  const input = page.locator('[name="extent-0"]')
  const before = Number(await input.inputValue())

  await input.fill(String(before * 2))
  await input.press('Tab')
  expect(Number(await input.inputValue())).toBeCloseTo(before * 2, 5)
  const extent = await page.evaluate(() => {
    const row = [...window.modelStudio.model.rows.values()][0]

    return row.bounds.max[0] - row.bounds.min[0]
  })

  expect(extent).toBeCloseTo(before * 2, 5)
  await page.keyboard.press('Escape')
  await page.click('#undo')
  await expect
    .poll(async () => Number(await input.inputValue()))
    .toBeCloseTo(before, 5)
  expect(
    await page.evaluate(() => {
      const row = [...window.modelStudio.model.rows.values()][0]

      return row.bounds.max[0] - row.bounds.min[0]
    })
  ).toBeCloseTo(before, 5)
  await page.click('#redo')
  await expect(page.locator('#saved')).toHaveText('Saved')
  await page.reload()
  await expect(page.locator('#count')).toHaveText('1')
  const after = await page.evaluate(() => {
    const row = [...window.modelStudio.model.rows.values()][0]

    return row.bounds.max[0] - row.bounds.min[0]
  })

  expect(after).toBeCloseTo(before * 2, 5)
})
