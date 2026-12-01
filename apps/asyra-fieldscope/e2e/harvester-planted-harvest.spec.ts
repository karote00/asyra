import { captureReviewImage } from './renderer-environment'
import { expect, test } from '@playwright/test'

test('supports, cuts and deposits one planted tomato with both tools mounted', async ({
  page
}, info) => {
  test.setTimeout(150_000)
  await page.goto('/?workspace=robot')
  await page.getByRole('button', { name: '到雙臂採收站位' }).click()
  const panel = page.locator('.harvester .bench-panel:not(:disabled)')

  await expect(
    panel.getByRole('heading', { name: '雙臂採收固定站姿' })
  ).toBeVisible()
  const target = panel.getByRole('combobox', { name: '目標果實' })

  await expect(target).toHaveValue('plant-2-7-left-0/fruit-6')
  await target.selectOption('plant-2-7-left-0/fruit-2')
  await panel.getByRole('button', { name: '驗證採收路徑' }).click()
  const collision = page.locator('.machine-indication[data-kind="contact"]')

  await expect(collision).toHaveAttribute(
    'data-target',
    'plant-2-7-left-0/fruit-2',
    { timeout: 45000 }
  )
  await expect(page.locator('.bench-caption')).toContainText('果實連接果梗')
  await captureReviewImage(page, info, 'blocked.png')
  await target.selectOption('plant-2-7-left-0/fruit-6')
  await panel.getByRole('button', { name: '驗證採收路徑' }).click()
  const status = page.locator('.bench-caption')
  const summary = panel.locator('.machine-harvest-stage')

  for (const [label, state, caption, image] of [
    ['剪刀就位', 'stageBlade', '果實連接果梗', ''],
    ['托指接住果實', 'support', '果實已托住', 'support'],
    ['剪斷果梗', 'sever', '果梗已切斷，夾爪持果', 'cut'],
    ['退出剪刀', 'withdrawBlade', '果梗已切斷，夾爪持果', ''],
    ['送入果籃上方', 'carry', '果梗已切斷，夾爪持果', 'carry'],
    ['放果並收回托果臂', 'deposit', '已放入果籃', 'deposit']
  ]) {
    await summary
      .getByRole('button', { name: label, exact: true })
      .click({ timeout: 60_000 })
    await expect(
      summary.locator('[data-completed="' + state + '"]')
    ).toBeVisible({ timeout: 20_000 })
    await expect(status).toContainText(caption)
    await expect(status).toContainText('0.00 m')
    await expect(target).toHaveValue('plant-2-7-left-0/fruit-6')
    if (image) {
      await captureReviewImage(page, info, image + '.png')
    }
  }

  const arm = panel.getByRole('combobox', { name: '部位', exact: true })

  await arm.selectOption({ label: '左前' })
  await expect(
    panel.getByRole('slider', { name: '夾指閉合', exact: true })
  ).toHaveValue('0')
  await arm.selectOption({ label: '左後' })
  await expect(
    panel.getByRole('slider', { name: '剪刃閉合', exact: true })
  ).toHaveValue('0')
})
