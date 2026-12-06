import { expect, type Page } from '@playwright/test'

/** Ordinary creation input, followed by the framing used by editing fixtures. */
export async function createColumn(page: Page) {
  await page.click('#create-column')
  const position = await page.evaluate(() => {
    const point = window.modelStudio.core.projectSpatialPoint([0, 0, 0]).point
    const viewport = document
      .querySelector('#viewport')
      ?.getBoundingClientRect()

    if (!point || !viewport) {
      throw new Error('Missing placement viewport')
    }

    return { x: viewport.left + point.x, y: viewport.top + point.y }
  })

  await page.mouse.click(position.x, position.y)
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
