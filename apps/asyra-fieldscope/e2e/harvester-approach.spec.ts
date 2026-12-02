import { captureReviewImage } from './renderer-environment'
import { expect, test } from '@playwright/test'

test('approaches one planted fruit and locates an obstruction at the same stance', async ({
  page
}, info) => {
  test.setTimeout(90_000)
  await page.goto('/?workspace=robot')
  await page.getByRole('button', { name: '試彎果梗' }).click()
  const panel = page.locator('.harvester .bench-panel:not(:disabled)')

  await panel.getByRole('heading', { name: '果梗彎曲測試' }).waitFor()
  await panel.getByText('手動操控', { exact: true }).click()

  await expect(
    panel.getByRole('heading', { name: '行首固定站姿' })
  ).toBeVisible()
  await expect(
    panel.getByRole('button', { name: '前進', exact: true })
  ).toBeDisabled()
  await expect(
    panel.getByRole('button', { name: '腿部', exact: true })
  ).toBeDisabled()
  const target = panel.getByRole('combobox', { name: '目標果實' })
  const align = panel.getByRole('button', { name: '對準作物' })
  const view = page.locator('.scene-workspace')

  const angles = () =>
    panel
      .locator('input[type=range]')
      .evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value))

  const initial = await angles()
  const distance = page.locator('.bench-caption b')

  for (const [fruit, kind] of [
    ['plant-2-7-left-0/fruit-2', 'contact'],
    ['plant-2-7-left-0/fruit-6', 'reached']
  ] as const) {
    await target.selectOption(fruit)
    await expect(view.locator('.machine-indication')).toHaveCount(0)
    await align.click()
    const notice = view.locator('.machine-indication')

    await expect(notice).toHaveAttribute('data-kind', kind, { timeout: 25_000 })
    await expect(notice).toHaveAttribute('data-target', fruit)
    await expect(distance).toHaveText('0.00 m')
    await expect(page.locator('.bench-caption')).toContainText('果實連接果梗')
    if (kind === 'contact') {
      await expect(view.locator('.machine-recovery')).toHaveAttribute(
        'data-phase',
        'exhausted'
      )
      expect(await angles()).toEqual(initial)
      await expect(notice).toHaveAttribute('data-source', /.+/)
      await expect(notice).toHaveAttribute('data-triangle', /^\d+$/)
      await expect(notice).toContainText('藍框')
      const part = panel.getByRole('combobox', { name: '部位', exact: true })
      const triangle = await notice.getAttribute('data-triangle')

      await part.selectOption({ label: '右後' })
      await expect(notice).toHaveAttribute('data-target', fruit)
      expect(await notice.getAttribute('data-triangle')).toBe(triangle)
      await part.selectOption({ label: '左前' })
    } else {
      expect(await angles()).not.toEqual(initial)
      await expect(notice).toContainText('托果工具已從下方就位')
    }

    await view.scrollIntoViewIfNeeded()
    await captureReviewImage(view, info, kind + '.png')
  }
})
