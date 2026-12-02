import { captureReviewImage } from './renderer-environment'
import { expect, test } from '@playwright/test'

test('supports, cuts and deposits one planted tomato with both tools mounted', async ({
  page
}, info) => {
  test.setTimeout(150_000)
  await page.goto('/?workspace=robot')
  await page.locator('fieldset.bench-panel:not(:disabled)').waitFor()
  const start = page.getByRole('button', { name: '開始採收一顆番茄' })

  await expect(start).toBeEnabled()
  await expect(start).toBeInViewport({ ratio: 1 })
  await expect(
    page.getByRole('slider', { name: '肩部', exact: true })
  ).toHaveCount(0)
  await captureReviewImage(page, info, 'harvest-start.png')
  await start.click()
  const panel = page.locator('.harvester .bench-panel:not(:disabled)')

  await expect(panel.getByRole('heading', { name: '單果採收' })).toBeVisible()
  const target = panel.getByRole('combobox', { name: '目標果實' })

  await expect(target).toHaveValue('plant-2-7-left-0/fruit-6')
  await expect(target.locator('option:checked')).toHaveText(/玉女小番茄 [0-9]+/)
  await captureReviewImage(page, info, 'route-check.png')
  await target.selectOption('plant-2-7-left-0/fruit-2')
  await panel.getByRole('button', { name: '驗證採收路徑' }).click()
  const verifying = panel.getByRole('button', { name: '正在驗證路徑' })

  await expect(verifying).toBeDisabled()
  await expect(
    page.getByRole('progressbar', { name: '採收路徑驗證' })
  ).toBeVisible()
  const collision = page.locator('.machine-indication[data-kind="contact"]')

  await expect(collision).toHaveAttribute(
    'data-target',
    'plant-2-7-left-0/fruit-2',
    { timeout: 45000 }
  )
  await expect(page.locator('.bench-caption')).toContainText('果實連接果梗')
  await expect(
    panel.getByText('請更換目標果實，再檢查一次路徑。')
  ).toBeVisible()
  await page.getByRole('button', { name: '查看碰撞位置' }).click()
  await captureReviewImage(page, info, 'blocked.png')
  await target.selectOption('plant-2-7-left-0/fruit-6')
  await panel.getByRole('button', { name: '驗證採收路徑' }).click()
  await expect(target).toBeDisabled()
  await expect(verifying).toBeDisabled()
  await expect(page.locator('.machine-verification')).toContainText(
    '正在驗證路徑'
  )
  await expect(page.locator('.machine-verification p')).toContainText(
    '正在檢查「'
  )
  await captureReviewImage(page, info, 'verification.png')
  await panel.getByRole('button', { name: '取消驗證' }).click()
  await expect(target).toBeEnabled()
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await panel.getByRole('button', { name: '驗證採收路徑' }).click()
  const status = page.locator('.bench-caption')
  const summary = panel.locator('.machine-harvest-stage')

  let step = 0

  for (const [label, state, caption, image] of [
    ['剪刀就位', 'stageBlade', '果實連接果梗', ''],
    ['托指接住果實', 'support', '果實已托住', 'support'],
    ['剪斷果梗', 'sever', '果梗已切斷，夾爪持果', 'cut'],
    ['退出剪刀', 'withdrawBlade', '果梗已切斷，夾爪持果', ''],
    ['送入果籃上方', 'carry', '果梗已切斷，夾爪持果', 'carry'],
    ['放果並收回托果臂', 'deposit', '已放入果籃', 'deposit']
  ]) {
    step++
    await expect(summary.getByText('下一步 ' + step + ' / 6')).toBeVisible({
      timeout: 60_000
    })
    if (step === 1) {
      await page.getByRole('button', { name: '查看雙臂', exact: true }).click()
      await captureReviewImage(page, info, 'arms-view.png')
    }

    const zoom = page.getByTestId('zoom-percent')
    let before = await zoom.textContent()

    await summary
      .getByRole('button', { name: label, exact: true })
      .click({ timeout: 60_000 })
    if (step === 1) {
      await page.getByTestId('scene').press('=')
      await expect(zoom).not.toHaveText(before ?? '')
      before = await zoom.textContent()
    }

    await expect(
      summary.locator('[data-completed="' + state + '"]')
    ).toBeVisible({ timeout: 20_000 })
    expect(await zoom.textContent()).toBe(before)
    await expect(status).toContainText(caption)
    await expect(status).toContainText('0.00 m')
    await expect(target).toHaveValue('plant-2-7-left-0/fruit-6')
    if (image) {
      await page.getByRole('button', { name: '查看果實', exact: true }).click()
      await captureReviewImage(page, info, image + '.png')
    }
  }

  await expect(panel.getByText('採收完成，番茄已放入果籃。')).toBeVisible()
  await panel.getByText('手動操控', { exact: true }).click()
  const arm = panel.getByRole('combobox', { name: '部位', exact: true })

  await arm.selectOption({ label: '左前' })
  await expect(
    panel.getByRole('slider', { name: '夾指閉合', exact: true })
  ).toHaveValue('0')
  await arm.selectOption({ label: '左後' })
  await expect(
    panel.getByRole('slider', { name: '剪刃閉合', exact: true })
  ).toHaveValue('0')
  await panel.getByRole('button', { name: '返回操作首頁' }).click()
  await expect(start).toBeEnabled()
})
