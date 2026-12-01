import { captureReviewImage } from './renderer-environment'
import { expect, test } from '@playwright/test'

test('supports a planted tomato, moves its cut ring and returns it before opening', async ({
  page
}, info) => {
  test.setTimeout(120_000)
  await page.goto('/?workspace=robot')
  await page.getByRole('button', { name: '到行首開始固定站姿驗證' }).click()
  const panel = page.locator('.harvester .bench-panel:not(:disabled)')
  const target = panel.getByRole('combobox', { name: '目標果實' })

  await target.selectOption('plant-2-7-left-0/fruit-6')
  await panel.getByRole('button', { name: '托住果實', exact: true }).click()
  const caption = page.locator('.bench-caption')

  await expect(caption).toContainText('果實已托住', { timeout: 45000 })
  await expect(target).toBeDisabled()
  await panel.getByRole('button', { name: '向走道移 1 mm' }).click()
  await expect(panel.getByText('果梗切點位移 1.0 mm')).toBeVisible()
  await expect(caption).toContainText('0.00 m')
  const restore = panel.getByRole('button', { name: '果梗回正' })

  await expect(restore).toBeEnabled()
  await captureReviewImage(page, info, 'supported-bend.png')
  await panel.getByRole('button', { name: '果梗回正' }).click()
  await expect(panel.getByText('果梗切點位移 0.0 mm')).toBeVisible()
  await expect(panel.getByRole('button', { name: '果梗回正' })).toBeDisabled()
  await captureReviewImage(page, info, 'restored-pedicel.png')
  await panel
    .getByRole('slider', { name: '夾指閉合', exact: true })
    .press('Home')
  await expect(caption).toContainText('果實連接果梗')
  await expect(target).toBeEnabled()
})
