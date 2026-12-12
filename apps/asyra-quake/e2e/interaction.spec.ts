import { expect, test, type Page } from '@playwright/test'
import { ready, button } from './desk'
import { zh } from '../src/i18n/zh-TW'

const jump = (page: Page, value: number) =>
  page.getByLabel(zh.Event).selectOption(String(value))

const pick = (page: Page, id: number) =>
  page.getByLabel(zh['Choose building']).selectOption(String(id))

test('damage, stairs, meeting point and counterfactual updates stay linked during replay', async ({
  page
}, info) => {
  await ready(page)
  await jump(page, 26)
  await page.locator('#pins button').nth(1).click()
  await expect(page.locator('.city .status')).toContainText(zh.collapsed)
  await expect(page.locator('.floor .foot')).toContainText(zh['Stairs closed'])
  await expect(page.locator('.city .foot')).toContainText(
    zh['No connected path']
  )
  await page.screenshot({ path: info.outputPath('failure.png') })
  await button(page, zh.Retrofit).click()
  await expect(page.locator('.city .status')).toContainText(zh.partial)
  await expect(page.locator('.floor .foot')).toContainText(zh['East exit'])
  await page.getByLabel(zh.Floor, { exact: true }).selectOption('9')
  await pick(page, 3)
  await expect(page.getByLabel(zh.Floor, { exact: true })).toHaveValue('4')
  await button(page, zh.Original).click()
  await pick(page, 0)
  await page.getByLabel(zh.Destination).selectOption('east')
  await expect(page.locator('.city .foot')).toContainText(
    zh['No connected path']
  )
  await jump(page, -15)
  await expect(page.locator('.city .foot')).toContainText(zh.east)
  await jump(page, 0)
  await expect(page.locator('.city .foot')).toContainText(zh['Transit paused'])
  await expect(page.locator('.floor .foot')).toContainText(zh['Transit paused'])
})
test('satellite delivery, outages and earlier captures never masquerade as live camera data', async ({
  page
}) => {
  await ready(page)
  const scene = page.locator('.orbital .foot')
  const link = page.locator('.relay')

  await jump(page, 5)
  await expect(link).toContainText(zh.Lost)
  await expect(link).toContainText(zh.waiting)
  await jump(page, 12)
  await expect(link).toContainText(zh.satellite)
  await expect(scene).toContainText('T−00:15')
  await jump(page, 26)
  await expect(scene).toContainText('T+00:26')
  await jump(page, 52)
  await expect(link).toContainText(zh.waiting)
  await expect(scene).toContainText('T+00:26')
  await jump(page, 67)
  await expect(scene).toContainText('T+01:07')
  await button(page, zh.Terminal).click()
  await expect(scene).toContainText('T−00:15')
  await expect(link).toContainText(zh.offline)
  await expect(link).toContainText('T+00:04')
  await button(page, zh.Terminal).click()
  await expect(scene).toContainText('T+01:07')
  await jump(page, -15)
  await expect(link).toContainText(zh.Online)
  await expect(scene).toContainText('T−00:15')
})
test('map and floor picks, camera gestures and synchronized scrub reach the correct view owners', async ({
  page
}) => {
  await ready(page)
  await jump(page, 26)
  const map = page.locator('#orbital')
  const tag = page
    .frameLocator('#orbital iframe')
    .getByText('C', { exact: true })
  const box = await tag.boundingBox()

  if (!box) {
    throw new Error('Missing selection label')
  }

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByLabel(zh['Choose building'])).toHaveValue('2')
  const canvas = page.frameLocator('#floor iframe').locator('canvas')
  const room = await canvas.boundingBox()

  if (!room) {
    throw new Error('Floor missing')
  }

  await page.mouse.click(
    room.x + room.width * 0.72,
    room.y + room.height * 0.75
  )
  await expect(page.locator('.floor .foot')).toContainText('304')
  const image = page.frameLocator('#orbital iframe').locator('canvas').nth(1)

  const clip = () => image.evaluate((el) => el.style.clipPath)

  const original = await clip()
  const rect = await map.boundingBox()

  if (!rect) {
    throw new Error('Comparison missing')
  }

  await page.mouse.move(rect.x + rect.width * 0.42, rect.y + rect.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width * 0.7, rect.y + rect.height * 0.5, {
    steps: 6
  })
  await page.mouse.up()
  await expect.poll(clip).not.toBe(original)
  const pin = page.locator('#pins button').first()

  const left = () => pin.evaluate((el) => el.style.left)

  const start = await left()

  await page.locator('#city canvas').hover({ position: { x: 170, y: 160 } })
  await page.mouse.down()
  await page.mouse.move(360, 325, { steps: 5 })
  await page.mouse.up()
  await expect.poll(left).not.toBe(start)
  await button(page, zh['Reset view']).click()
  await expect.poll(left).toBe(start)
  await page.frameLocator('#time iframe').locator('canvas').click()
  await expect(page.locator('.timer')).toHaveText(/T\+01:1[45]/)
  await page
    .frameLocator('#response iframe')
    .locator('canvas')
    .click({ position: { x: 9, y: 40 } })
  await expect(page.locator('.timer')).toHaveText(/T−00:1[45]/)
  await expect(page.locator('.city .status')).toContainText(
    zh['Before shaking']
  )
})

test('the receipt ledger discloses acquisition and delivery separately during a link interruption', async ({
  page
}) => {
  await ready(page)
  await jump(page, 52)
  await button(page, zh['Delivery history']).click()
  const ledger = page.locator('.manifest')

  await expect(ledger).toContainText('T+00:18')
  await expect(ledger).not.toContainText('T+00:58')
  await jump(page, 67)
  await expect(ledger).toContainText('T+00:58')
  await expect(ledger).toContainText('T+01:07')
  await button(page, zh.Terminal).click()
  await expect(ledger).not.toContainText('T+00:58')
  await button(page, zh.Close).click()
  await expect(ledger).toBeHidden()
})
