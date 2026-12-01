import { captureReviewImage } from './renderer-environment'
import { expect, test as base, type Page } from '@playwright/test'

const test = base.extend<{ bench: { page: Page; loads: () => number } }>({
  bench: [
    async ({ page }, use) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      let loads = 0

      page.on('response', (r) => {
        if (
          new URL(r.url()).pathname.endsWith('/arm.glb') &&
          r.headers()['content-type']?.includes('model/gltf-binary')
        ) {
          loads++
        }
      })
      await page.goto('/')
      await page.getByRole('img', { name: '四足採收機器人' }).waitFor()
      expect(loads).toBe(1)
      loads = 0
      await page.locator('a[href="?workspace=arm"]').click()
      await page.locator('.bench-panel:not(:disabled)').waitFor()
      await use({
        page,

        loads: () => loads
      })
    },
    { timeout: 30000 }
  ]
})

test('operates both tools on the same wrist', async ({ bench }, info) => {
  const { page, loads } = bench
  const title = page.getByRole('heading', { level: 1 })

  await expect(title).toHaveText('手臂操作台')
  const detach = page.getByRole('button', { name: '卸下工具' })

  await expect(detach).toBeEnabled()
  const canvas = page.locator('.bench-stage canvas')

  const pixels = () => canvas.screenshot()

  const original = await pixels()
  const elbow = page.getByRole('slider', { name: '肘部' })

  await elbow.fill('-39')
  await expect.poll(async () => !(await pixels()).equals(original)).toBe(true)
  const open = await pixels()

  await page.getByRole('slider', { name: '剪刃閉合' }).fill('65')
  await expect.poll(async () => !(await pixels()).equals(open)).toBe(true)
  await captureReviewImage(page, info, 'shears.png')
  await detach.click()
  await expect(page.getByText('空接座', { exact: true })).toBeVisible()
  await expect(page.getByRole('slider')).toHaveCount(4)
  const bare = await pixels()

  await page.getByRole('button', { name: '裝上夾爪' }).click()
  await expect(elbow).toHaveValue('-39')
  await expect.poll(async () => !(await pixels()).equals(bare)).toBe(true)
  const openFingers = await pixels()

  await page.getByRole('slider', { name: '夾指閉合' }).fill('55')
  await expect
    .poll(async () => !(await pixels()).equals(openFingers))
    .toBe(true)
  await page.getByRole('button', { name: '工具近照' }).click()
  await captureReviewImage(page, info, 'gripper.png')
  await detach.click()
  await page.getByRole('button', { name: '裝上採收剪' }).click()
  await expect(page.getByRole('slider', { name: '剪刃閉合' })).toHaveValue('0')
  await expect(elbow).toHaveValue('-39')
  expect(loads()).toBe(1)
  await page.getByRole('button', { name: '重設姿態' }).click()
  await expect(elbow).toHaveValue('-52')
  await page.getByRole('link', { name: '返回溫室' }).click()
  // Return readiness shares the case deadline while the greenhouse loads.
  await page
    .getByRole('img', { name: '四足採收機器人' })
    .waitFor({ timeout: info.timeout })
  await expect(page.locator('a[href="?workspace=arm"]')).toBeVisible({
    timeout: info.timeout
  })
})
