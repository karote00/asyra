import { expect, type Page } from '@playwright/test'

export async function seekWaferExposure(
  page: Page,
  fraction: number,
  expectedSeconds: number
) {
  await page
    .getByRole('slider', { name: 'Bath exposure' })
    .fill(String(fraction))
  // The readout and material surface are rendered from the same deferred frame.
  await expect(page.getByLabel('Wet etch time', { exact: true })).toHaveText(
    `${expectedSeconds.toFixed(2)} s of wet etching`
  )
}
