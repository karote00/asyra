import { expect, type Page } from '@playwright/test'

/** Ordinary creation input, followed by the framing used by editing fixtures. */
export async function createColumn(page: Page) {
  await page.click('#component-column')
  await page
    .getByRole('button', { name: 'Create component', exact: true })
    .click()
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.click('#focus')
  await page.click('#mode-orbit')
  if ((page.viewportSize()?.width ?? 1440) < 1024) {
    await page.click('#pane-properties')
  }
}
