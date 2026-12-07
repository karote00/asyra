import { test, expect } from '@playwright/test'

test('face-view resize tracks pointer distance independently of retained depth at close zoom', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.keyboard.press('1')
  await page.evaluate(() => window.modelStudio.actions.zoom(20))
  await page.click('#create-box')
  const box = await page.locator('#viewport').boundingBox()

  if (!box) {
    throw new Error('Missing viewport')
  }

  await page.mouse.move(box.x + 250, box.y + 250)
  await page.mouse.down()

  const read = () =>
    page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member.deformation
    )

  await page.mouse.move(box.x + 310, box.y + 290, { steps: 5 })
  const first = await read()

  await page.mouse.move(box.x + 370, box.y + 330, { steps: 5 })
  const second = await read()

  expect(second[0]).toBeCloseTo(first[0] * 2, 8)
  expect(second[5]).toBeCloseTo(first[5] * 2, 8)
  expect(second[10]).toBe(first[10])
  await page.mouse.up()
})
