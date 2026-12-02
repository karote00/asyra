import { captureReviewImage } from './renderer-environment'
import { expect, test } from '@playwright/test'

test('supports a planted tomato, moves its cut ring and returns it before opening', async ({
  page
}, info) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?workspace=robot')
  await page.locator('fieldset.bench-panel:not(:disabled)').waitFor()
  const start = page.getByRole('button', { name: '開始採收一顆番茄' })

  await expect(start).toBeEnabled()
  await expect(start).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: '試彎果梗' })).toBeInViewport({
    ratio: 1
  })
  await captureReviewImage(page, info, 'harvest-start-mobile.png')
  await page.getByRole('button', { name: '試彎果梗' }).click()
  const panel = page.locator('.harvester .bench-panel:not(:disabled)')
  const target = panel.getByRole('combobox', { name: '目標果實' })

  await expect(target).toHaveValue('plant-2-7-left-0/fruit-6')
  await panel.getByRole('button', { name: '托住果實', exact: true }).click()
  const caption = page.locator('.bench-caption')

  await expect(caption).toContainText('果實已托住', { timeout: 45000 })
  await expect(target).toBeDisabled()
  await panel.getByRole('button', { name: '向走道移 1 mm' }).click()
  await expect(panel.getByText('果梗切點位移 1.0 mm')).toBeVisible()
  await expect(caption).toContainText('0.00 m')
  const restore = panel.getByRole('button', { name: '果梗回正' })

  await expect(restore).toBeEnabled()
  await expect(panel.getByRole('button', { name: '鬆開托指' })).toBeDisabled()
  await page.setViewportSize({ width: 1440, height: 1100 })
  await captureReviewImage(page, info, 'supported-bend.png')
  await panel.getByRole('button', { name: '果梗回正' }).click()
  await expect(panel.getByText('果梗切點位移 0.0 mm')).toBeVisible()
  await expect(panel.getByRole('button', { name: '果梗回正' })).toBeDisabled()
  await captureReviewImage(page, info, 'restored-pedicel.png')
  await panel.getByRole('button', { name: '鬆開托指' }).click()
  await expect(caption).toContainText('果實連接果梗')
  await expect(target).toBeEnabled()
})
