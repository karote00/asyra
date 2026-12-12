import { test, expect } from '@playwright/test'
import { ready } from './desk'

test('each exercise retains committed responses for the tab across exercise changes', async ({
  page
}) => {
  await ready(page)
  await page.getByRole('button', { name: 'Open Rooftop assistance' }).click()
  await page.getByLabel('Exercise note').fill('Alder roster checked')
  await page.getByRole('button', { name: 'Mark reviewed' }).click()
  await expect(page.getByText('3 open')).toBeVisible()
  await page.getByRole('combobox', { name: 'Exercise' }).selectOption('fire')
  await expect(page.locator('main[data-ready=true]')).toBeVisible()
  await expect(page.getByText('Missing hikers', { exact: true })).toBeVisible()
  await expect(page.getByText('4 open')).toBeVisible()
  await page.getByRole('combobox', { name: 'Exercise' }).selectOption('flood')
  await expect(
    page.getByText('Rooftop assistance', { exact: true })
  ).toBeVisible()
  await expect(page.getByText('3 open')).toBeVisible()
  await page.getByRole('button', { name: 'Open Rooftop assistance' }).click()
  await expect(page.getByLabel('Exercise note')).toHaveValue(
    'Alder roster checked'
  )
  await expect(
    page.getByRole('button', { name: 'Undo response' })
  ).toBeDisabled()
})

test('a map report joins the replay, timeline and history as one transaction', async ({
  page
}) => {
  await ready(page)

  const action = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await action('Pause').click()
  await action('New report').click()
  await expect(page.getByText('Pan to position the pin')).toBeVisible()
  await page.getByLabel('Report title').fill('Community desk')
  await page.getByLabel('Location name').fill('Main square')
  await page.getByLabel('Observation').fill('Reunification desk open')
  await action('Add report').click()
  await expect(page.getByText('5 open')).toBeVisible()
  const marker = action('Open Community desk')

  await expect(marker).toBeVisible()
  await action('Undo response').click()
  await expect(marker).toBeHidden()
  await action('Redo response').click()
  await expect(marker).toBeVisible()
  await action('Back 30 seconds').click()
  await expect(marker).toBeHidden()
  await action('Return to live').click()
  await marker.click()
  await expect(page.getByText('Reunification desk open')).toBeVisible()
  await page.reload()
  await expect(marker).toBeVisible()
})

test('long exercise identifiers and observations fit a narrow report column', async ({
  page
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await ready(page)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  const column = page.getByRole('region', { name: 'Field reports' })
  const title = 'A'.repeat(64)
  const place = 'B'.repeat(40)
  const observation = 'C'.repeat(500)

  await button('New report').click()
  await page.getByLabel('Report title').fill(title)
  await page.getByLabel('Location name').fill(place)
  await page.getByLabel('Observation').fill(observation)
  await button('Add report').click()
  const row = column.getByRole('button', { name: new RegExp(title) })

  await expect(row).toBeVisible()
  expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await row.click()
  const detail = column.getByRole('article')

  await expect(detail).toContainText(observation)
  expect(await detail.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
})

test('invalid tab data remains untouched and cannot silently become an empty log', async ({
  page
}) => {
  await page.addInitScript(() => {
    if (window === window.parent) {
      sessionStorage.setItem('exercise.log.v1.flood', 'bad record')
    }
  })
  await page.goto('/?lang=en')
  await expect(page.getByRole('alert')).toContainText(
    'original data has been preserved'
  )
  expect(
    await page.evaluate(() => sessionStorage.getItem('exercise.log.v1.flood'))
  ).toBe('bad record')
})

test('an unavailable tab store leaves review and export usable with a warning', async ({
  page
}) => {
  await page.addInitScript(() => {
    if (window === window.parent) {
      Object.defineProperty(window, 'sessionStorage', {
        get() {
          throw new Error('Storage blocked')
        }
      })
    }
  })
  await ready(page)
  await expect(page.getByRole('status')).toContainText(
    'Tab storage unavailable'
  )
  await page.getByRole('button', { name: 'Open Rooftop assistance' }).click()
  await page.getByRole('button', { name: 'Mark reviewed' }).click()
  await expect(page.getByText('3 open')).toBeVisible()
  const download = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export exercise log' }).click()
  expect((await download).suggestedFilename()).toBe('flood-exercise-log.json')
})
