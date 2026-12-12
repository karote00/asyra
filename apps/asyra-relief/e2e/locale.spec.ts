import { test, expect } from '@playwright/test'
import { ready } from './desk'
import {
  traditionalChinese as catalog,
  switchToChinese
} from '../src/i18n/zh-TW'

test('locale switches retain all workspaces, unsaved text and authored names', async ({
  page
}, info) => {
  await ready(page, '/?lang=zh-TW')
  const frames = page.frames()

  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW')
  await expect(page.getByText(catalog['Rooftop assistance'])).toBeVisible()
  await page.getByRole('button', { name: catalog['All cameras'] }).click()
  await expect(
    page.getByRole('button', { name: catalog['Single camera'] })
  ).toBeEnabled()
  await page.getByRole('button', { name: catalog['Map layers'] }).click()
  await page.getByLabel(catalog['Weather grid']).check()
  await page.getByRole('button', { name: catalog['Map layers'] }).click()
  await expect(
    page.getByRole('button', { name: catalog['Frame performance'] })
  ).toContainText('FPS')
  await page.screenshot({ path: info.outputPath('training-zh.png') })
  await page.getByRole('button', { name: catalog['New report'] }).click()
  await page.getByLabel(catalog['Report title']).fill('Missing hikers')
  await page.getByLabel(catalog['Location name']).fill('東岸路口')
  await page.getByLabel(catalog.Observation).fill('等待確認')
  await page.getByRole('button', { name: 'Switch to English' }).click()
  await expect(page.getByLabel('Location name')).toHaveValue('東岸路口')
  await page.getByRole('button', { name: 'Add report' }).click()
  await expect(page.getByText('Missing hikers', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: switchToChinese }).click()
  await expect(page.getByText('Missing hikers', { exact: true })).toBeVisible()
  expect(frames.every((f) => !f.isDetached())).toBe(true)
  await expect(page.locator('iframe:visible')).toHaveCount(4)
  await page
    .getByRole('combobox', { name: catalog.Exercise })
    .selectOption('fire')
  await expect(
    page.getByText(catalog['Missing hikers'], { exact: true })
  ).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW')
})

test('the wall link opens all monitors in replay and preserves the layout across exercises', async ({
  page
}, info) => {
  await ready(page, '/?exercise=fire&layout=wall&lang=zh-TW')

  const button = (name: string) =>
    page.getByRole('button', { name: catalog[name], exact: true })

  await expect(page.locator('iframe:visible')).toHaveCount(5)
  await expect(button('Close comparison')).toBeEnabled()
  await expect(button('Single camera')).toBeEnabled()
  await expect(button('Hide weather')).toBeVisible()
  await expect(
    page.getByRole('region', { name: catalog.Playback })
  ).toContainText(catalog.REPLAY)
  await expect(button('Frame performance')).toContainText('FPS')
  await page.screenshot({ path: info.outputPath('fire-wall.png') })
  await button('Frame performance').click()
  await expect(page.locator('tbody tr')).toHaveCount(6)
  await page
    .getByRole('combobox', { name: catalog.Exercise })
    .selectOption('flood')
  await expect(page.getByText(catalog.Rainfall)).toBeVisible()
  await expect(page.locator('iframe:visible')).toHaveCount(5)
  await expect(button('Return to live')).toBeEnabled()
  await button('Return to live').click()
  await expect(button('Return to live')).toHaveAttribute('aria-pressed', 'true')
})

test('place labels retain their projected position on locale changes and keep following zoom', async ({
  page
}) => {
  await ready(page, '/?lang=en')
  const label = page.locator('#labels [data-x]').first()

  const position = () =>
    label.evaluate((el) => (el as HTMLElement).style.transform)

  const initial = await position()

  expect(initial).toContain('translate3d')
  await page.getByRole('button', { name: switchToChinese }).click()
  await expect(label).toContainText(catalog['North Mill'])
  expect(await position()).toBe(initial)
  await page
    .getByRole('button', { name: catalog['Zoom in'], exact: true })
    .click()
  await expect.poll(position).not.toBe(initial)
  await page.getByRole('button', { name: 'Switch to English' }).click()
  await page.getByRole('button', { name: 'Reset map' }).click()
  expect(await position()).toBe(initial)
})
