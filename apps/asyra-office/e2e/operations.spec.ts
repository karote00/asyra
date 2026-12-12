import { test, expect } from '@playwright/test'
import process from 'node:process'
import { operationsEndpoint } from '../src/work/contracts'

test('preview and read-only sessions have no dispatch controls', async ({
  page
}) => {
  await page.route('**' + operationsEndpoint, async (route) => {
    expect(route.request().postDataJSON()).toEqual({ operation: 'read' })
    await route.fulfill({
      json: {
        connected: false,
        source: null,
        lab: false,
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
})

test('keyboard operator interrupts one isolated retry, verifies readback and reloads history', async ({
  page
}, info) => {
  const port = process.env.OFFICE_TEST_LAB_PORT

  test.skip(!port, 'Requires a fresh isolated local Codex lab')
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
  await expect(
    page.getByText('Codex - 127.0.0.1:' + port, { exact: true })
  ).toBeVisible()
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
})
