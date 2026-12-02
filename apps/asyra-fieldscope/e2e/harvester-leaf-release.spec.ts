import { captureReviewImage } from './renderer-environment'
import { expect, test } from '@playwright/test'

test('deflects and releases one anchored greenhouse leaflet', async ({
  page
}, info) => {
  test.setTimeout(120_000)
  await page.goto('/?workspace=robot')
  await page.getByRole('button', { name: '試彎果梗' }).click()
  const panel = page.locator('.harvester .bench-panel:not(:disabled)')

  await panel.getByRole('heading', { name: '果梗彎曲測試' }).waitFor()
  await panel.getByText('手動操控', { exact: true }).click()

  await panel
    .getByRole('combobox', { name: '目標果實' })
    .selectOption('plant-2-7-left-0/fruit-6')
  await panel.getByRole('button', { name: '撥開葉片' }).click()
  const status = page.locator('.machine-leaf')

  await expect(status).toHaveAttribute('data-phase', 'held', {
    timeout: 60_000
  })
  const leaf = await status.getAttribute('data-leaf')

  if (!leaf) {
    throw new Error('Missing source leaf identity')
  }

  expect(Number(await status.getAttribute('data-offset'))).toBeGreaterThan(0)
  await captureReviewImage(page.locator('.scene-workspace'), info, 'held.png')
  await panel.getByRole('button', { name: '放開葉片' }).click()
  await expect(status).toHaveAttribute('data-phase', 'restored', {
    timeout: 20_000
  })
  await expect(status).toHaveAttribute('data-leaf', leaf)
  await expect(status).toHaveAttribute('data-offset', '0')
  await captureReviewImage(
    page.locator('.scene-workspace'),
    info,
    'restored.png'
  )
  await panel
    .getByRole('combobox', { name: '部位', exact: true })
    .selectOption({ label: '右後' })
  await expect(status).toHaveAttribute('data-phase', 'restored')
  await panel
    .getByRole('slider', { name: '腕部旋轉', exact: true })
    .press('ArrowRight')
  await expect(
    panel.getByRole('slider', { name: '腕部旋轉', exact: true })
  ).toHaveValue('1')
  await expect(status).toHaveCount(0)
})
