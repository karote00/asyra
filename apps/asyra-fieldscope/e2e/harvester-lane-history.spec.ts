import { expect, test } from '@playwright/test'

test('withholds greenhouse operation when the edited soil lanes cannot fit the gait', async ({
  page
}) => {
  test.setTimeout(60_000)
  await page.goto('/')
  const machine = page
    .getByTestId('scene')
    .getByRole('img', { name: '四足採收機器人' })

  await expect(page.getByText('空間模型已就緒')).toBeVisible()
  await expect(page.getByText('第 3 棟行間土帶', { exact: true })).toBeVisible()
  // The bench also waits for the first GPU draw before testing controls.
  await machine.waitFor({ state: 'visible', timeout: 30_000 })
  for (const i of [3, 5]) {
    const width = page.getByLabel('第 ' + i + ' 項寬度', { exact: true })

    await width.fill('0.8')
    await width.press('Enter')
  }

  const unavailable = page
    .getByText('目前配置沒有容得下四足步態的棟內土帶。', { exact: true })
    .filter({ visible: true })

  await expect(unavailable).toBeVisible()
  await expect(page.getByTestId('scene').getByRole('img')).toHaveCount(0)
  await page.getByRole('link', { name: '整機操作台' }).click()
  await expect(
    page.getByText('請按「返回溫室」，調整土帶寬度後再試。')
  ).toBeVisible()
  await expect(unavailable).toHaveCount(1)
  await expect(
    page.getByRole('button', { name: '前進', exact: true })
  ).toHaveCount(0)
  await page.getByRole('link', { name: '返回溫室' }).click()
  await page.getByRole('button', { name: '復原 ⌘Z', exact: true }).click()
  await expect(page.getByLabel('第 5 項寬度', { exact: true })).toHaveValue(
    '1.8'
  )
  await expect(page.getByText('第 3 棟行間土帶', { exact: true })).toBeVisible()
  await machine.waitFor({ state: 'visible', timeout: 30_000 })
})
