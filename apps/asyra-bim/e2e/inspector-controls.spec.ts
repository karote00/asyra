import { test, expect } from '@playwright/test'

test('rotation uses degree fields and unchanged formatted values preserve exact dimensions', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  await expect(page.locator('#properties')).not.toContainText('JSON')
  await expect(page.locator('[name=rotation-0]')).toBeVisible()
  await page.locator('[name=rotation-0]').fill('90')
  await page.locator('[name=rotation-0]').press('Enter')
  const q = await page.evaluate(
    () => [...window.modelStudio.model.rows.values()][0].member.rotation
  )

  expect(q[0]).toBeCloseTo(Math.SQRT1_2, 10)
  expect(q[3]).toBeCloseTo(Math.SQRT1_2, 10)
  await page.click('#undo')
  await page.locator('[name=position-0]').fill('1.234567891234567')
  await page.locator('[name=position-0]').press('Enter')
  const before = await page.evaluate(() => ({
    member: [...window.modelStudio.model.rows.values()][0].member,
    history: window.modelStudio.core.getUndoHistoryDepth()
  }))

  await page.locator('[name=position-0]').focus()
  await page.locator('[name=position-0]').press('Tab')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member
    )
  ).toEqual(before.member)
  expect(
    await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
  ).toBe(before.history)
  await page.locator('[name=position-0]').fill('999')
  await page.locator('[name=position-0]').press('Escape')
  expect(
    await page.evaluate(
      () => [...window.modelStudio.model.rows.values()][0].member
    )
  ).toEqual(before.member)
})
