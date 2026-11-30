import { expect, test, type Page, type TestInfo } from '@playwright/test'

test.use({ viewport: { width: 1800, height: 1200 }, deviceScaleFactor: 2 })

async function openLounge(page: Page) {
  test.skip(
    process.env.OFFICE_HARDWARE_REVIEW !== '1',
    'Requires hardware WebGL.'
  )
  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page
    .getByRole('status', { name: 'Scene status' })
    .filter({ hasText: /^Demo scene ready$/ })
    .waitFor()
  await page.getByRole('button', { name: /^Lounge / }).click()

  return {
    canvas: page.getByLabel('Office 3D scene').locator('canvas'),
    errors
  }
}

async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  )
}

async function zoom(page: Page, count: number) {
  for (let i = 0; i < count; i++) {
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  }

  await settle(page)
}

async function state(page: Page, info: TestInfo, navigation: string) {
  await info.attach('review-state', {
    body: JSON.stringify({
      url: page.url(),
      viewport: page.viewportSize(),
      deviceScaleFactor: 2,
      navigation,
      geometry: 'production reference scene',
      parity: 'visual-only evidence; canonical geometry checked by unit tests',
      acceptance: 'owner inspection pending'
    }),
    contentType: 'application/json'
  })
}

test('lounge overview and unobstructed upholstery', async ({ page }, info) => {
  const { canvas, errors } = await openLounge(page)

  await settle(page)
  await canvas.screenshot({ path: info.outputPath('lounge-overview.png') })
  const bounds = await canvas.boundingBox()

  if (!bounds) {
    throw new Error('Missing lounge canvas')
  }

  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 160, y + 50, { steps: 12 })
  await page.mouse.up()
  await zoom(page, 2)
  await canvas.screenshot({
    path: info.outputPath('lounge-upholstery-detail.png')
  })
  await state(
    page,
    info,
    'Lounge; drag right 160/down 50 CSS pixels; two zoom-in clicks'
  )
  expect(errors).toEqual([])
})

test('lounge lamp and individual cloth-hung frame have a clear detail view', async ({
  page
}, info) => {
  const { canvas, errors } = await openLounge(page)

  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(650)
  await page.keyboard.up('ArrowUp')
  await page.waitForTimeout(350)
  await zoom(page, 5)
  await canvas.screenshot({
    path: info.outputPath('lounge-gallery-detail.png')
  })
  await state(
    page,
    info,
    'Lounge; ArrowUp 650ms/release 350ms; five zoom-in clicks'
  )
  expect(errors).toEqual([])
})

test('lounge cleared left wall flowers and recovered entrance have a clear detail view', async ({
  page
}, info) => {
  const { canvas, errors } = await openLounge(page)

  const bounds = await canvas.boundingBox()

  if (!bounds) {
    throw new Error('Missing lounge canvas')
  }

  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 210, y + 10, { steps: 12 })
  await page.mouse.up()
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(500)
  await page.keyboard.up('ArrowLeft')
  await page.waitForTimeout(350)
  await zoom(page, 4)
  await canvas.screenshot({
    path: info.outputPath('lounge-left-wall-detail.png')
  })
  await state(
    page,
    info,
    'Lounge; drag left 210/down 10; ArrowLeft 500ms/release 350ms; four zoom-in clicks'
  )
  expect(errors).toEqual([])
})

test('lounge gallery cluster has sharp varied-size suspended photographs', async ({
  page
}, info) => {
  const { canvas, errors } = await openLounge(page)

  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(650)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(400)
  await page.keyboard.up('ArrowUp')
  await page.waitForTimeout(350)
  await zoom(page, 4)
  await canvas.screenshot({
    path: info.outputPath('lounge-photo-cluster-detail.png')
  })
  await state(
    page,
    info,
    'Lounge; ArrowRight 650ms; ArrowUp 400ms/release 350ms; four zoom-in clicks'
  )
  expect(errors).toEqual([])
})

test('lounge armchair front and backrest junction stay visible at close range', async ({
  page
}, info) => {
  const { canvas, errors } = await openLounge(page)
  const bounds = await canvas.boundingBox()

  if (!bounds) {
    throw new Error('Missing lounge canvas')
  }

  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 260, y + 30, { steps: 12 })
  await page.mouse.up()
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(400)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(250)
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(350)
  await zoom(page, 5)
  await canvas.screenshot({
    path: info.outputPath('lounge-chair-junction-detail.png')
  })
  await state(
    page,
    info,
    'Lounge; drag right 260/down 30; ArrowRight 400ms; ArrowDown 250ms/release 350ms; five zoom-in clicks'
  )
  expect(errors).toEqual([])
})

test('lounge concentric dark centre and fine woven outer rug have an enlarged view', async ({
  page
}, info) => {
  const { canvas, errors } = await openLounge(page)

  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(300)
  await page.keyboard.up('ArrowDown')
  await zoom(page, 4)
  await canvas.screenshot({ path: info.outputPath('lounge-rug-detail.png') })
  await state(page, info, 'Lounge; ArrowDown 300ms; four zoom-in clicks')
  expect(errors).toEqual([])
})
