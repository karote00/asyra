import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { ready } from './desk'
import { storageKey } from '../src/prepare/record'

const btn = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })

const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true })

const nav = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('link', { name, exact: true }).click()

const open = async (page: Page, id: string) => {
  await page.goto('/prepare.html?lang=en#' + id)
  await expect(page.getByRole('navigation')).toBeVisible()
}

async function answer(page: Page, side: string) {
  await field(page, 'Place').fill('River park')
  await field(page, 'Entrance or landmark').fill(side)
  await btn(page, 'Continue').click()
}

async function plan(page: Page, duo = false) {
  await open(page, 'household')
  await btn(page, duo ? 'Two people' : 'Practice alone').click()
  await answer(page, 'East door')
  if (duo) {
    await expect(page.getByText(/East door/)).toHaveCount(0)
    await btn(page, 'I am ready').click()
    await expect(field(page, 'Place')).toHaveValue('')
    await answer(page, 'West door')
    await expect(
      page.getByText('Same place, different entrances')
    ).toBeVisible()
  }

  await field(page, 'Backup place').fill('Station')
  await field(page, 'Contact method (optional)').fill('Private note')
  await btn(page, 'Confirm agreement').click()
  await expect(page.getByText('River park / East door')).toBeVisible()
}

test('household-journey', async ({ page, context }) => {
  await plan(page, true)
  await btn(page, 'Save on device').click()
  await btn(page, 'I checked both places').click()
  await btn(page, 'Recalled without hints').click()
  await nav(page, 'Family card')
  await btn(page, 'I kept this version').click()
  const copy = page.waitForEvent('download')

  await btn(page, 'Download offline copy').click()
  const file = await (await copy).path()

  await context.setOffline(true)
  const card = readFileSync(file, 'utf8')

  expect(card).toContain('East door')
  expect(card).not.toContain('Private note')
  expect(card).toContain('Shelter opening unknown')
  await context.setOffline(false)
  await page.reload()
  await expect(page.locator('pre')).toContainText('River park')
  await nav(page, 'Meet')
  await field(page, 'What blocked the visit?').fill('Steps')
  await btn(page, 'Record and reopen').click()
  await expect(page.getByText('Replace the old card')).toBeVisible()
  await btn(page, 'Revise agreement').click()
  await field(page, 'Agreed entrance').fill('North side')
  await btn(page, 'Confirm agreement').click()
  await btn(page, 'I checked both places').click()
  await btn(page, 'Recalled without hints').click()
  await page.reload()
  await expect(page.getByText('River park / North side')).toBeVisible()
  await btn(page, 'Clear').click()
  await btn(page, 'Erase all exercise data').click()
  await expect(page.getByText('Session only')).toBeVisible()
  await page.reload()
  await expect(page.getByText(/River park/)).toHaveCount(0)
  expect(
    await page.evaluate((k) => localStorage.getItem(k), storageKey)
  ).toBeNull()
})

test('household protects an unreadable record', async ({ page }) => {
  await open(page, 'today')
  await page.evaluate((k) => localStorage.setItem(k, 'broken'), storageKey)
  await page.reload()
  await plan(page)
  await expect(page.getByText(/Original protected/)).toBeVisible()
  expect(await page.evaluate((k) => localStorage.getItem(k), storageKey)).toBe(
    'broken'
  )
})

test('neighborhood-journey', async ({ page }) => {
  await plan(page)
  await btn(page, 'I checked both places').click()
  await nav(page, 'Home')
  await field(page, 'Furniture near a bed, window or door').fill('Desk')
  await btn(page, 'I checked this room').click()
  await page.getByLabel('Located', { exact: false }).check()
  await nav(page, 'Nearby')
  await expect(page.getByText('Opening status unknown')).toBeVisible()
  await field(page, 'Last visit').fill('2026-01-01')
  await btn(page, 'Save observation').click()
  await expect(page.getByText('River park - 2026-01-01')).toBeVisible()
  await field(page, 'Primary crossings').fill('Gate, Bridge')
  await field(page, 'Backup crossings').fill('Bridge')
  await expect(page.getByText('Shared crossing - bridge')).toBeVisible()
  await field(page, 'Step-free access needed').check()
  await expect(field(page, 'Last visit')).toHaveValue('')
  await nav(page, 'Today')
  await expect(page.getByText(/Recheck entrances/)).toBeVisible()
  await nav(page, 'Meet')
  await expect(btn(page, 'I checked both places')).toBeEnabled()
  await nav(page, 'Home')
  await expect(page.getByLabel(/Located/)).toBeChecked()
  await field(page, 'Furniture near a bed, window or door').fill('New cabinet')
  await expect(btn(page, 'I checked this room')).toBeEnabled()
})

test('building-journey', async ({ page }) => {
  await plan(page)
  await nav(page, 'Building')
  await page.getByText('Request template').click()
  await expect(btn(page, 'Download draft')).toBeVisible()
  await field(page, 'Question for the reviewer').fill('Private question')
  await btn(page, 'Detailed assessment').click()
  await expect(page.getByText(/D2 - v02 - p. 18/)).toBeVisible()
  await field(page, 'Decision or follow-up').fill('Private draft')
  await field(page, 'Responsible role').fill('Committee')
  await field(page, 'Evidence reference').fill('Private minutes')
  await field(page, 'Next review').fill('2099-02-01')
  await btn(page, 'Record milestone').click()
  await field(page, 'Preview until').fill('2099-03-03')
  await btn(page, 'Allow preview').click()
  const pre = page.locator('pre')

  await expect(pre).toContainText('D2')
  await expect(pre).toContainText('Proposed')
  await expect(pre).not.toContainText(/Private|River park/)
  await btn(page, 'Revoke').click()
  await expect(pre).toHaveCount(0)
})

test('assessment-journey', async ({ page }) => {
  await open(page, 'assessment')
  const rows = page.getByRole('article')

  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('Step 12')
  await btn(page, '-Y').click()
  await field(page, 'Position').fill('20')
  await expect(rows.first()).toContainText('Step 20')
  await expect(rows.last()).toContainText('Step 20')
  await field(page, 'Independent positions').check()
  await field(page, 'Option position').fill('6')
  await expect(rows.last()).toContainText('Step 6')
  await expect(rows.first()).toContainText('Step 20')
  await btn(page, 'Modes').click()
  await expect(rows.first()).toContainText('Phase 0°')
  await btn(page, 'Time history').click()
  await field(page, 'Position').fill('100')
  await expect(rows.first()).toContainText('1.00 s')
  await btn(page, 'Play').click()
  await expect(rows.first()).not.toContainText('1.00 s')
  await btn(page, 'Pause').click()
  await field(page, 'Text only').check()
  await expect(page.locator('article svg')).toHaveCount(0)
  await expect(btn(page, 'Play')).toBeDisabled()
  await expect(rows.first().getByRole('row')).toHaveCount(6)
})

test('community-journey', async ({ page }) => {
  await open(page, 'community')
  await expect(btn(page, 'Count request')).toBeDisabled()
  for (let i = 0; i < 5; i++) {
    await page
      .getByRole('combobox', { name: 'Sample slip', exact: true })
      .selectOption(String(i))
    await field(page, 'Allow this slip in local totals').check()
    await btn(page, 'Count request').click()
    if (i < 4) {
      await expect(page.getByText(/Requests -/)).toHaveCount(0)
    }
  }

  await expect(page.getByText('Requests - 5')).toBeVisible()
  await field(page, 'Facilitator response').fill('Private follow up')
  await field(page, 'Follow up on').fill('2099-02-01')
  await btn(page, 'Record response').click()
  await expect(page.getByText(/Response recorded/)).toBeVisible()
  const ready = page.waitForEvent('download')

  await btn(page, 'Export anonymous topics').click()
  const text = readFileSync(await (await ready).path(), 'utf8')

  expect(text).toContain('Meeting point practice - 5')
  expect(text).not.toContain('Private')
  await btn(page, 'Withdraw consent').click()
  await expect(page.getByText('Requests - 5')).toHaveCount(0)
  await expect(page.getByText(/Response recorded/)).toHaveCount(0)
})

test('a storage failure preserves the last good version', async ({ page }) => {
  await plan(page)
  await btn(page, 'Save on device').click()
  const saved = await page.evaluate((k) => localStorage.getItem(k), storageKey)

  expect(saved).toBeTruthy()
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('Unavailable')
    }
  })
  await btn(page, 'I checked both places').click()
  await expect(page.getByText(/Save failed/)).toBeVisible()
  expect(await page.evaluate((k) => localStorage.getItem(k), storageKey)).toBe(
    saved
  )
})
test('a second tab cannot resurrect a cleared household', async ({
  page,
  context
}) => {
  await plan(page)
  await btn(page, 'Save on device').click()
  const reading = await context.newPage()

  await open(reading, 'household')
  await expect(reading.getByText('River park / East door')).toBeVisible()
  await btn(page, 'Clear').click()
  await btn(page, 'Erase all exercise data').click()
  await expect(reading.getByText('River park / East door')).toHaveCount(0)
  await reading.close()
})
test('print hides private worksheet contents on a shared screen', async ({
  page
}) => {
  await plan(page)
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByText('River park / East door')).toBeHidden()
  await page.goto('/prepare.html?lang=en#card')
  await expect(page.locator('pre')).toBeVisible()
  await expect(page.getByText('Private note')).toHaveCount(0)
  await expect(page.locator('nav')).toBeHidden()
})
test('phone layout keeps all meeting markers separate and the exercise keyboard accessible', async ({
  page
}) => {
  await page.setViewportSize({ width: 340, height: 720 })
  await open(page, 'neighborhood')
  const markers = page.locator('main button[aria-pressed]')

  await expect(markers).toHaveCount(6)
  const overlap = await markers.evaluateAll((elements) =>
    elements
      .map((e) => e.getBoundingClientRect())
      .some((a, i, all) =>
        all.some(
          (b, j) =>
            i !== j &&
            a.left < b.right &&
            b.left < a.right &&
            a.top < b.bottom &&
            b.top < a.bottom
        )
      )
  )

  expect(overlap).toBe(false)
  for (const id of [
    'household',
    'home',
    'neighborhood',
    'building',
    'assessment',
    'community',
    'card',
    'today'
  ]) {
    await page.goto('/prepare.html#' + id)
    await expect(page.locator('nav [aria-current]')).toHaveAttribute(
      'href',
      '#' + id
    )
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(340)
  }

  const launch = page.locator('main a[href="#household"]').first()

  await launch.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()
})

test('the existing simulator and workbook keep independent lifetimes', async ({
  page
}) => {
  await ready(page, '/?lang=en&mode=home')
  await btn(page, 'Guide').click()
  await page.getByRole('link', { name: 'Family practice' }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
  await expect(page.locator('iframe,canvas')).toHaveCount(0)
  const prior = await page.evaluate(() =>
    sessionStorage.getItem('quake.household.v1')
  )

  await plan(page)
  await btn(page, 'Save on device').click()
  expect(
    await page.evaluate(() => sessionStorage.getItem('quake.household.v1'))
  ).toBe(prior)
  await page.getByRole('link', { name: 'District exercise' }).click()
  await expect(page.locator('main[data-ready=true]')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(6)
})
