import { expect, type Page } from '@playwright/test'

export async function ready(page: Page, path = '/') {
  page.on('pageerror', (error) => {
    throw error
  })
  page.on('console', (message) => {
    if (message.type() === 'error') {
      throw new Error(
        message.text().slice(0, 300) + ' ' + message.location().url
      )
    }
  })
  await page.goto(path)
  await page.locator('main[data-ready=true], [role=alert]').first().waitFor()
  expect(await page.getByRole('alert').allTextContents()).toEqual([])
  await expect(page.locator('#map canvas')).toBeVisible()
  await expect(
    page.frameLocator('#flight iframe').locator('canvas')
  ).toBeVisible()
  await expect(
    page.frameLocator('#trace iframe').locator('canvas')
  ).toBeVisible()
}
