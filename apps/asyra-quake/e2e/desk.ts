import { expect, type Page } from '@playwright/test'

export async function ready(page: Page, query = '/') {
  page.on('pageerror', (error) => {
    throw error
  })
  page.on('console', (event) => {
    if (event.type() === 'error') {
      throw new Error(event.text().slice(0, 300))
    }
  })
  await page.goto(query)
  await page.locator('main[data-ready=true], [role=alert]').first().waitFor()
  expect(await page.getByRole('alert').allTextContents()).toEqual([])
  await expect(page.locator('#city canvas')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(6)
}

export const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
