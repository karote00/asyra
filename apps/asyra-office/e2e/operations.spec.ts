import { test, expect } from '@playwright/test'
import process from 'node:process'
import { operationsEndpoint, type Snapshot } from '../src/work/contracts'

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
  await page.goto('/operations.html')
  await expect(page.getByText('Connect a local Codex server')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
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
  await page.goto('/operations.html')
  await expect(page.getByText('No work in this view')).toBeVisible()
  const reset = page.getByRole('button', { name: 'Reset lab' })

  await expect(reset).toBeVisible()
  await page.getByRole('button', { name: /All runs/ }).click()
  await page.getByRole('searchbox').fill('old query')
  await reset.click()
  await expect(
    page.getByRole('button', { name: /Needs attention/ })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('searchbox')).toHaveValue('')
  expect(operations).toEqual(['resetLab'])
})

test('the review backdrop dismisses only the drawer and discards unconfirmed intent', async ({
  page
}) => {
  const actions: string[] = []
  const snapshot: Snapshot = {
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

  await page.route('**' + operationsEndpoint, async (route) => {
    actions.push(route.request().postDataJSON().operation)
    await route.fulfill({ json: snapshot })
  })
  await page.goto('/operations.html')
  const review = page.getByRole('button', { name: 'Review', exact: true })
  const dialog = page.getByRole('dialog')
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
  await expect(dialog).toHaveCount(0)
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
  await page.goto('/operations.html')
  await expect(page.getByText('Offline lab - isolated jobs')).toBeVisible()
  expect(new URL(page.url()).origin).toBe(origin)
  await expect(page.getByText('2 running')).toBeVisible()
  await expect(page.getByText('3 matching failures')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
  await page.screenshot({ path: info.outputPath('queue.png') })
  const review = page.getByRole('button', { name: 'Review', exact: true })

  await review.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')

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
  await page.reload()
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
    page.getByRole('button', { name: /Needs attention 1/ })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('2 running')).toBeVisible()
  await expect(page.getByRole('button', { name: /History 0/ })).toBeVisible()
  await page.reload()
  await expect(page.getByText('3 matching failures')).toBeVisible()
  await review.click()
  await expect(dialog.locator('dd').nth(1)).not.toHaveText(target)
  expect(interrupts).toBe(1)
})
