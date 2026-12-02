import { captureReviewImage } from './renderer-environment'
import { test as base, expect, type Page } from '@playwright/test'

// Navigation and WebGL startup have their own bounded fixture. Each operation
// still runs against the real scene under the regular interaction deadline.
const test = base.extend<{ fieldConsole: Page; directConsole: Page }>({
  fieldConsole: [
    async ({ page }, use) => {
      await page.goto('/')
      await page.getByText('空間模型已就緒').waitFor()
      const origin = await page.evaluate(() => performance.timeOrigin)

      await page.getByRole('link', { name: '整機操作台' }).click()
      await page.locator('.harvester .bench-panel:not(:disabled)').waitFor()
      expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin)
      await page.getByText('手動操控', { exact: true }).click()
      await use(page)
    },
    { timeout: 30000 }
  ],
  directConsole: [
    async ({ page }, use) => {
      await page.goto('/?workspace=robot')
      await page.locator('.harvester .bench-panel:not(:disabled)').waitFor()
      await expect(page.locator('canvas')).toHaveCount(1)
      await page.getByText('手動操控', { exact: true }).click()
      await use(page)
    },
    { timeout: 30000 }
  ]
})

test('walks and operates independent joints', async ({
  fieldConsole: page
}, info) => {
  await expect(
    page.getByText('第 3 棟行間土帶', { exact: true }).filter({ visible: true })
  ).toBeVisible()
  await page.getByRole('button', { name: '前進', exact: true }).click()
  await expect(
    page.getByLabel('目標果實').locator('option:checked')
  ).toHaveText(/玉女小番茄 [0-9]+/)
  await expect(page.locator('.bench-caption')).not.toContainText('0.00 m')
  await page.waitForFunction(
    () =>
      parseFloat(
        document.querySelector('.bench-caption b')?.textContent ?? '0'
      ) > 0.1
  )
  await page.getByRole('button', { name: '停止', exact: true }).click()
  const distance = await page.locator('.bench-caption b').innerText()

  await page.getByRole('button', { name: '手臂', exact: true }).click()
  for (let i = 0; i < 4; i++) {
    await page.getByLabel('部位').selectOption(String(i))
    await page.getByRole('slider', { name: '腕部旋轉' }).fill(String(i * 15))
  }

  await page.getByLabel('部位').selectOption('1')
  await expect(page.getByRole('slider', { name: '腕部旋轉' })).toHaveValue('15')
  await expect(page.locator('.bench-caption b')).toHaveText(distance)
  await captureReviewImage(page, info, 'robot.png')
  await page.getByRole('link', { name: '返回溫室' }).click()
  await expect(page.getByText('空間模型已就緒')).toBeVisible()
})
test('keeps an obstructed fruit attached through attempted grasp and cutting commands', async ({
  directConsole: page
}) => {
  const caption = page.locator('.bench-caption')
  const fruit = await page
    .getByRole('combobox', { name: '目標果實' })
    .inputValue()

  await page.getByRole('button', { name: '對準作物' }).click()
  await expect(page.getByRole('alert')).toContainText('動作受阻')
  await page.getByRole('slider', { name: '夾指閉合' }).fill('100')
  await expect(caption).toContainText('果實連接果梗')
  await page.getByLabel('部位').selectOption('1')
  await page.getByRole('button', { name: '對準作物' }).click()
  await page.getByRole('slider', { name: '剪刃閉合' }).fill('100')
  await expect(caption).toContainText('果實連接果梗')
  await page.getByLabel('部位').selectOption('0')
  await expect(page.getByRole('button', { name: '移至果籃' })).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: '目標果實' })).toHaveValue(
    fruit
  )
  await expect(
    page.getByRole('button', { name: '前進', exact: true })
  ).toBeEnabled()
})

test('compares five assembled components with their selected drawings', async ({
  directConsole: page
}, info) => {
  const selector = page.getByLabel('部件檢視')

  for (const part of ['chassis', 'arm', 'shears', 'gripper', 'leg']) {
    await selector.selectOption(part)
    await expect(page.getByRole('img', { name: '設計參考圖' })).toBeVisible()
    await page
      .locator('.machine-reference img')
      .evaluate(async (element) => (element as HTMLImageElement).decode())
    await captureReviewImage(page.locator('.bench-stage'), info, part + '.png')
  }

  await selector.selectOption('')
  await expect(
    page.getByRole('button', { name: '前進', exact: true })
  ).toBeEnabled()
})

test('articulates each joint on all four legs in the planted field', async ({
  directConsole: page
}, info) => {
  await page.getByRole('button', { name: '腿部', exact: true }).click()
  const canvas = page.locator('.bench-stage canvas')
  const original = await canvas.screenshot()

  for (let i = 0; i < 4; i++) {
    await page.getByLabel('部位').selectOption(String(i))
    for (const [key, value] of [
      ['髖部外展', '6'],
      ['髖部前後擺', '-28'],
      ['膝關節', '72'],
      ['踝關節', '-35']
    ]) {
      await page.getByRole('slider', { name: key }).fill(value)
      await expect(page.getByRole('slider', { name: key })).toHaveValue(value)
    }
  }

  expect((await canvas.screenshot()).equals(original)).toBe(false)
  await captureReviewImage(page, info, 'legs.png')
})

test('opens the planted greenhouse with the articulated harvester', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.getByText('空間模型已就緒')).toBeVisible()
  await expect(
    page.getByRole('tab', { name: '機器人', exact: true })
  ).toHaveCount(0)
  await expect(
    page.getByText('第 3 棟行間土帶', { exact: true }).filter({ visible: true })
  ).toBeVisible()
  const scene = page.getByTestId('scene')

  await expect(scene.getByRole('img', { name: '四足採收機器人' })).toBeVisible({
    timeout: info.timeout
  })
  await captureReviewImage(page, info, 'greenhouse-harvester.png')
})

test('operates on the same navigable greenhouse canvas', async ({ page }) => {
  await page.goto('/')
  const viewport = page.getByTestId('scene')
  const canvas = await viewport.locator('canvas').elementHandle()

  await page.getByRole('link', { name: '整機操作台' }).click()
  await page.locator('.harvester .bench-panel:not(:disabled)').waitFor()
  await expect(viewport).toBeVisible()
  expect(
    await viewport
      .locator('canvas')
      .evaluate((el, original) => el === original, canvas)
  ).toBe(true)
  await viewport.focus()
  const before = await viewport.screenshot()

  await page.keyboard.down('w')
  await page.waitForTimeout(180)
  await page.keyboard.up('w')
  expect((await viewport.screenshot()).equals(before)).toBe(false)
})

test('holds the last safe greenhouse pose when the selected tomato has no clear approach', async ({
  directConsole: page
}, info) => {
  const before = await page
    .locator('.bench-panel input[type=range]')
    .evaluateAll((inputs) =>
      inputs.map((input) => (input as HTMLInputElement).value)
    )

  await page.getByRole('button', { name: '對準作物' }).click()
  await expect(page.getByRole('alert')).toContainText('動作受阻')
  expect(
    await page
      .locator('.bench-panel input[type=range]')
      .evaluateAll((inputs) =>
        inputs.map((input) => (input as HTMLInputElement).value)
      )
  ).toEqual(before)
  await expect(page.locator('.bench-caption')).toContainText('果實連接果梗')
  await page.getByTestId('scene').scrollIntoViewIfNeeded()
  await captureReviewImage(
    page.locator('.scene-workspace'),
    info,
    'blocked-harvest.png'
  )
})
