import { captureReviewImage } from './renderer-environment'
import { expect, test } from '@playwright/test'

test('replans for the same tomato while another arm remains operable', async ({
  page
}, info) => {
  test.setTimeout(90_000)
  await page.goto('/?workspace=robot')
  await page.getByRole('button', { name: '試彎果梗' }).click()
  const panel = page.locator('.harvester .bench-panel:not(:disabled)')

  await panel.getByRole('heading', { name: '果梗彎曲測試' }).waitFor()
  await panel.getByText('手動操控', { exact: true }).click()
  const fruit = 'plant-2-7-left-0/fruit-6'

  await panel.getByRole('combobox', { name: '目標果實' }).selectOption(fruit)
  await panel.getByRole('button', { name: '對準作物' }).click()
  const notice = page.locator('.machine-recovery')

  await expect(notice).toHaveAttribute('data-arm', '0', {
    timeout: info.timeout
  })
  const selector = panel.locator('.machine-tabs + label select')

  await selector.selectOption('3')
  const wrist = panel.locator('input[type=range]').nth(5)
  const initial = await wrist.inputValue()

  await expect(wrist).toBeEnabled()
  await expect(notice).toHaveAttribute('data-phase', /^(searching|detour)$/)
  await wrist.focus()
  await wrist.press('ArrowRight')
  const moved = await wrist.inputValue()

  expect(moved).not.toBe(initial)
  await expect(notice).toHaveAttribute('data-phase', 'resumed', {
    timeout: 30_000
  })
  await expect(page.locator('.machine-indication')).toHaveAttribute(
    'data-target',
    fruit
  )
  await expect(wrist).toHaveValue(moved)
  await captureReviewImage(
    page.locator('.scene-workspace'),
    info,
    'resumed.png'
  )
})
