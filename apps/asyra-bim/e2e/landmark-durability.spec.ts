import { test, expect } from '@playwright/test'

for (const demo of ['taipei', 'bridge']) {
  test(`${demo} detailed document fits durable browser storage and reopens`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toHaveText(
      'Ready - dimensions in metres'
    )
    await page.click(`#${demo}`)
    await expect(page.locator('#status')).toContainText(
      'public-source reconstruction'
    )
    await expect(page.locator('#saved')).toHaveText('Saved', { timeout: 10000 })
    await expect(page.locator('#save-error')).toBeHidden()
    const count = await page.locator('#count').textContent()

    await page.reload()
    await expect(page.locator('#status')).toHaveText(
      'Ready - dimensions in metres'
    )
    await expect(page.locator('#count')).toHaveText(count ?? '')
  })
}
