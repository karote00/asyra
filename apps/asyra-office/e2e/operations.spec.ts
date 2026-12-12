import { test, expect, type Page } from '@playwright/test'
import process from 'node:process'
import { operationsEndpoint, type Snapshot } from '../src/work/contracts'

const headerButton = (page: Page) =>
  page
    .locator('.office-header')
    .getByRole('button', { name: /Needs attention/ })

async function disableWebGL(page: Page) {
  await page.addInitScript(() => {
    const prototype = HTMLCanvasElement.prototype

    prototype.getContext = new Proxy(prototype.getContext, {
      apply(get, canvas, args) {
        return String(args[0]).includes('webgl')
          ? null
          : Reflect.apply(get, canvas, args)
      }
    })
  })
}

async function openQueue(page: Page, visit = true) {
  if (visit) {
    await disableWebGL(page)
    await page.goto('/')
  }

  await headerButton(page).click()
  await expect(page.getByRole('dialog', { name: 'Work queue' })).toBeVisible()
}

test('preview and read-only sessions have no dispatch controls', async ({
  page
}) => {
  await page.route('**' + operationsEndpoint, async (route) => {
    expect(route.request().postDataJSON()).toEqual({ operation: 'read' })
    await route.fulfill({
      json: {
        connected: false,
        source: null,
        labId: null,
        allowed: false,
        partial: false,
        storage: true,
        runs: [],
        history: [],
        checked: 0
      }
    })
  })
  await openQueue(page)
  await expect(page.getByText('Connect a local Codex server')).toBeVisible()
  await expect(headerButton(page)).toHaveText('')
  await expect(page.getByRole('button', { name: /interrupt/i })).toHaveCount(0)
  await expect(page.getByText('Read only')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reset lab' })).toHaveCount(0)
})

test('resetting an empty lab clears the search and returns to the attention queue', async ({
  page
}) => {
  const operations: string[] = []
  let labId = 'previous'

  await page.route('**' + operationsEndpoint, async (route) => {
    const body = route.request().postDataJSON()

    if (body.operation !== 'read') {
      operations.push(body.operation)
      expect(body).toEqual({ operation: 'resetLab', labId: 'previous' })
      labId = 'fresh'
    }

    await route.fulfill({
      json: {
        connected: true,
        source: 'Disposable server',
        labId,
        allowed: true,
        partial: false,
        storage: true,
        runs: [],
        history: [],
        checked: 1
      }
    })
  })
  await openQueue(page)
  await expect(page.getByText('No work in this view')).toBeVisible()
  const reset = page.getByRole('button', { name: 'Reset lab' })

  await expect(reset).toBeVisible()
  await page.getByRole('button', { name: /All runs/ }).click()
  await page.getByRole('searchbox', { name: 'Search work' }).fill('old query')
  await reset.click()
  await expect(
    page
      .getByRole('navigation', { name: 'Work filters' })
      .getByRole('button', { name: /Needs attention/ })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('searchbox', { name: 'Search work' })
  ).toHaveValue('')
  expect(operations).toEqual(['resetLab'])
})

function reviewSnapshot(): Snapshot {
  return {
    source: 'Local test',
    labId: 'test',
    connected: true,
    allowed: true,
    partial: false,
    storage: true,
    checked: 1,
    history: [],
    runs: [
      {
        title: 'Review candidate',
        thread: 'thread',
        turn: 'turn',
        revision: 'one',
        project: 'Office',
        parent: null,
        status: 'inProgress',
        active: true,
        wait: 'approval',
        repeated: false,
        stalled: false,
        tokens: null,
        observedSince: 1,
        updated: 1,
        checkpoint: null,
        attempts: [
          { id: 'turn', status: 'inProgress', start: 1, end: null, cause: null }
        ]
      }
    ]
  }
}

test('notification counts sit over the upper right of both bells and stay inside the button', async ({
  page
}, info) => {
  const snapshot = reviewSnapshot()

  snapshot.partial = true
  snapshot.runs = Array.from({ length: 12 }, (_, i) => ({
    ...snapshot.runs[0],
    thread: 'thread-' + i,
    turn: 'turn-' + i
  }))
  await page.route('**' + operationsEndpoint, (route) =>
    route.fulfill({ json: snapshot })
  )
  await disableWebGL(page)
  await page.goto('/')
  const tasks = page
    .getByLabel('Work context', { exact: true })
    .getByRole('button', { name: 'Needs attention 12+' })

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    for (const launcher of width === 1440
      ? [headerButton(page), tasks]
      : [headerButton(page)]) {
      await expect(launcher).toHaveAccessibleName('Needs attention 12+')
      await expect(launcher).toHaveText('12+')
      const [button, bell, count] = await Promise.all([
        launcher.boundingBox(),
        launcher.locator('svg').boundingBox(),
        launcher.locator('b').boundingBox()
      ])

      if (!button || !bell || !count) {
        throw Error('Missing visible notification button, bell or count')
      }

      expect(count.x).toBeGreaterThan(bell.x + bell.width / 2)
      expect(count.x).toBeLessThan(bell.x + bell.width)
      expect(count.y).toBeLessThan(bell.y)
      expect(count.y + count.height).toBeGreaterThan(bell.y)
      expect(count.y + count.height).toBeLessThanOrEqual(
        bell.y + bell.height / 2
      )
      expect(count.y).toBeGreaterThanOrEqual(button.y)
      expect(count.x + count.width).toBeLessThanOrEqual(button.x + button.width)
    }

    await page.locator('.office-header').screenshot({
      path: info.outputPath('header-' + width + '.png')
    })
  }
})

test('the review backdrop dismisses only the drawer and discards unconfirmed intent', async ({
  page
}) => {
  const actions: string[] = []
  const snapshot = reviewSnapshot()

  await page.route('**' + operationsEndpoint, async (route) => {
    actions.push(route.request().postDataJSON().operation)
    await route.fulfill({ json: snapshot })
  })
  await openQueue(page)
  const review = page.getByRole('button', { name: 'Review', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Review candidate' })
  const start = dialog.getByRole('button', { name: 'Interrupt turn…' })

  await review.click()
  await dialog.click({ position: { x: 5, y: 15 } })
  await expect(dialog).toBeVisible()
  const heading = dialog.getByRole('heading', { name: 'Review candidate' })

  await heading.dblclick()
  await expect(dialog).toBeVisible()
  await start.click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await start.click()
  await expect(
    dialog.getByRole('button', { name: 'Confirm interrupt' })
  ).toBeVisible()
  await page.mouse.click(40, 200)
  await expect(page.locator('dialog.op-drawer')).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Work queue' })).toBeVisible()
  await expect(review).toBeFocused()
  await review.click()
  await expect(start).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await review.click()
  await dialog.getByRole('button', { name: 'Close review' }).click()
  await expect(dialog).toHaveCount(0)
  expect([...new Set(actions)]).toEqual(['read'])
})

test('keyboard operator interrupts one isolated retry, verifies readback and reloads history', async ({
  page
}, info) => {
  const origin = process.env.OFFICE_TEST_LAB_URL

  test.skip(!origin, 'Requires a dedicated disposable Office host')
  let interrupts = 0

  await page.setViewportSize({ width: 390, height: 844 })
  page.on('request', (request) => {
    if (
      request.url().endsWith(operationsEndpoint) &&
      request.postDataJSON().operation === 'interrupt'
    ) {
      interrupts++
    }
  })
  // The operator must retain live control after the renderer fails to start.
  await disableWebGL(page)
  await page.goto('/')
  await page.locator('.scene-error').waitFor()
  await expect(headerButton(page)).toHaveAccessibleName('Needs attention 1')
  await headerButton(page).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Offline lab - isolated jobs')).toBeVisible()
  expect(new URL(page.url()).origin).toBe(origin)
  await expect(page.getByText('2 running')).toBeVisible()
  await expect(page.getByText('3 matching failures')).toBeVisible()
  const queue = page.getByRole('dialog', { name: 'Work queue' })

  expect(await queue.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  )
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
  await page.screenshot({ path: info.outputPath('queue.png') })
  const review = page.getByRole('button', { name: 'Review', exact: true })

  await review.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Review the release notes' })

  await expect(dialog.getByText('invalid_request_error')).toHaveCount(3)
  const target = await dialog.locator('dd').nth(1).innerText()

  await page.keyboard.press('Tab')
  await expect(
    dialog.getByRole('button', { name: 'Interrupt turn…' })
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByText('Cancel')).toBeFocused()
  expect(interrupts).toBe(0)
  await page.keyboard.press('Tab')
  await expect(dialog.getByText('Confirm interrupt')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByText('Interruption verified')).toBeVisible()
  await expect(dialog.getByText('1 running')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(headerButton(page)).toHaveAccessibleName('Needs attention 0')
  await expect(headerButton(page)).toHaveText('0')
  await page.reload()
  await openQueue(page, false)
  await page.getByRole('button', { name: /History/ }).click()
  await expect(page.getByText('Interruption verified')).toBeVisible()
  await expect(page.getByText(target, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /All runs/ }).click()
  await expect(page.getByText('1 running')).toBeVisible()
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Check the project timeline' })
  ).toContainText('Running')
  expect(interrupts).toBe(1)
  await page.screenshot({ path: info.outputPath('after.png') })
  await page.getByRole('button', { name: 'Reset lab' }).click()
  await expect(
    queue.getByRole('button', { name: /Needs attention 1/ })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('2 running')).toBeVisible()
  await expect(page.getByRole('button', { name: /History 0/ })).toBeVisible()
  await page.reload()
  await openQueue(page, false)
  await expect(page.getByText('3 matching failures')).toBeVisible()
  await review.click()
  await expect(dialog.locator('dd').nth(1)).not.toHaveText(target)
  expect(interrupts).toBe(1)
})

test('both launchers share one in-scene queue and preserve the current canvas and task filter', async ({
  page
}, info) => {
  const errors: string[] = []

  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(headerButton(page)).toBeVisible()
  await page
    .getByLabel('Scene status')
    .filter({ hasText: /^Demo scene ready$/ })
    .waitFor()
  await page
    .getByRole('button', { name: 'Tea point Coffee, chats, ideas' })
    .click()
  await page.getByRole('button', { name: 'Blocked 1' }).click()
  const canvas = await page
    .getByLabel('Office 3D scene')
    .locator('canvas')
    .elementHandle()
  const tasks = page
    .getByLabel('Work context', { exact: true })
    .getByRole('button', { name: /Needs attention/ })
  const panel = page.getByRole('dialog', { name: 'Work queue' })

  const name = await headerButton(page).getAttribute('aria-label')

  expect(name).toMatch(/^Needs attention(?: \d+\+?)?$/)
  await expect(tasks).toHaveAccessibleName(name ?? '')
  for (const launcher of [headerButton(page), tasks]) {
    await expect(launcher.locator('svg')).toBeVisible()
    await expect(launcher).toHaveText(
      name?.slice('Needs attention'.length).trim() ?? ''
    )
  }

  await tasks.click()
  await expect(panel).toBeVisible()
  await expect(page).toHaveURL('/')
  await page.screenshot({ path: info.outputPath('office-queue.png') })
  await page.keyboard.press('ArrowUp')
  await page.mouse.click(42, 200)
  await expect(panel).toHaveCount(0)
  await expect(tasks).toBeFocused()
  await expect(page.getByLabel('Current view')).toHaveText('Tea point')
  await headerButton(page).click()
  await panel.getByRole('button', { name: 'Close work queue' }).click()
  await expect(headerButton(page)).toBeFocused()
  await expect(page.getByTestId('task-row')).toHaveCount(1)
  expect(await canvas.evaluate((el) => el.isConnected)).toBe(true)
  expect(errors).toEqual([])
})
