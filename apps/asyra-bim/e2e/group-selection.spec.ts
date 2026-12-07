import { test, expect } from '@playwright/test'

test('group selection preserves identity and Shift spans visible group rows', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#bridge')
  await expect(page.locator('#count')).toHaveText('6921')
  const rows = page.locator('#members [data-group][aria-level="2"]')
  const ids = await rows.evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).dataset.id)
  )

  expect(ids.length).toBeGreaterThan(2)
  await rows.nth(0).click({ position: { x: 110, y: 17 } })
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.selected-ids')
    )
  ).toEqual([ids[0]])
  await rows.nth(2).click({ position: { x: 110, y: 17 }, modifiers: ['Shift'] })
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.selected-ids')
    )
  ).toEqual(ids.slice(0, 3))
  await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'true')
  await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'false')
  await page.click('#focus')
  expect(
    await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
  ).toBe(0)
})
