import { test, expect } from '@playwright/test'
import { zh } from '../src/i18n/zh-TW'
import { ready, button } from './desk'
test('each household keeps an independent, undoable preparation card and exports only fictional data', async ({
  page
}, info) => {
  await ready(page, '/?mode=home')
  const check = page.getByLabel(zh['Building plans'])
  const reviewed = page.getByLabel(zh.Reviewed)
  const record = page.getByLabel(zh['Structural report'])
  const plan = page.getByRole('region', { name: zh['Household plan'] })

  await expect(reviewed).toBeDisabled()
  await check.check()
  await expect(plan).toContainText('1 / 6')
  await record.selectOption('Obtained')
  await reviewed.check()
  const backup = page.getByLabel(zh['Backup location'])
  const target = page.getByLabel(zh.Destination, { exact: true })

  await backup.selectOption('east')
  await expect(target).toHaveValue('east')
  await target.selectOption('west')
  await expect(backup).toHaveValue('west')
  await button(page, zh.Undo).click()
  await expect(target).toHaveValue('east')
  await page.getByLabel(zh['Contact plan']).selectOption('Relative')
  await page.getByLabel(zh.Practice).check()
  await expect(plan).toContainText('6 / 6')
  await expect(plan).toContainText(
    zh['No safety score. This exercise cannot assess a real building.']
  )
  await button(page, zh.Undo).click()
  await expect(plan).toContainText('5 / 6')
  await button(page, zh.Redo).click()
  await expect(plan).toContainText('6 / 6')
  await page.getByLabel(zh['Choose building']).selectOption('1')
  await expect(plan).toContainText('0 / 6')
  await page.getByLabel(zh['Choose building']).selectOption('0')
  await page.reload()
  await expect(plan).toContainText('6 / 6')
  await expect(button(page, zh.Undo)).toBeDisabled()
  await expect(target).toHaveValue('east')
  const download = page.waitForEvent('download')

  await button(page, zh['Download plan']).click()
  const file = await download

  expect(file.suggestedFilename()).toBe('practice-A.txt')
  const content = []

  for await (const chunk of await file.createReadStream()) {
    content.push(chunk)
  }

  const text = Buffer.concat(content).toString()

  expect(text).toContain(zh.Relative)
  expect(text).toContain(zh.east)
  expect(text).toContain(zh['Roads disconnected'])
  expect(text).toContain('nlma.gov.tw')
  const links = plan.getByRole('link')

  await expect(links).toHaveCount(3)
  for (const a of await links.all()) {
    await expect(a).toHaveAttribute('target', '_blank')
    await expect(a).toHaveAttribute('rel', 'noopener noreferrer')
  }

  await page.screenshot({ path: info.outputPath('prepared.png') })
  await button(page, zh['Run drill']).click()
  await expect(page.getByLabel(zh.Destination)).toHaveValue('east')
  await page.getByLabel(zh.Event).selectOption('26')
  await expect(page.locator('.city .foot')).toContainText(
    zh['No connected path']
  )
  await button(page, zh.Household).click()
  await expect(plan).toContainText('6 / 6')
  await page.getByLabel(zh['Choose building']).selectOption('1')
  await button(page, zh['Run drill']).click()
  await expect(page.getByLabel(zh.Destination)).toHaveValue('auto')
})

test('resident comparison uses the selected building, with no effect on household readiness', async ({
  page
}) => {
  await ready(page, '/?mode=home')
  const chart = page.getByRole('group', { name: zh['Peak comparison'] })
  const original = await chart.innerText()

  await page.getByLabel(zh['Choose building']).selectOption('1')
  await expect(chart).not.toHaveText(original)
  await chart.getByRole('button').last().click()
  await expect(button(page, zh.Retrofit)).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await button(page, zh['Review at peak shaking']).click()
  await expect(page.locator('.city .status')).toContainText(
    zh['Drop, cover, hold on']
  )
  await expect(page.locator('.timer')).toHaveText('T+00:04')
  await expect(page.locator('.household')).toContainText('0 / 6')
  await expect(button(page, zh.Undo)).toBeDisabled()
  await page.locator('.sheet summary').click()
  await expect(page.locator('.sheet li')).toHaveCount(3)
})

test('three time slices explain why a meeting point cannot be reached and update with the city', async ({
  page
}) => {
  await ready(page, '/?mode=home')
  const group = page.getByRole('group', { name: zh['Meeting point drill'] })
  const rows = group.getByRole('button')

  await expect(rows).toHaveCount(3)
  await page.getByLabel(zh['Backup location']).selectOption('east')
  await expect(rows.nth(0)).toContainText(zh.east)
  await expect(rows.nth(1)).toContainText(zh['Roads disconnected'])
  await rows.nth(1).click()
  await expect(page.locator('.timer')).toHaveText('T+00:26')
  await expect(page.locator('.city .foot')).toContainText(
    zh['No connected path']
  )
  await page.getByLabel(zh['Choose building']).selectOption('1')
  await expect(rows.nth(1)).toContainText(zh['Stairs closed'])
  await button(page, zh.Retrofit).click()
  await expect(rows.nth(1)).toContainText(zh['East exit'])
  await rows.nth(2).click()
  await expect(page.locator('.timer')).toHaveText('T+01:07')
  await expect(rows.nth(2)).toHaveAttribute('aria-pressed', 'true')
})

test('a damaged local record stays intact while an English session can still practice', async ({
  page
}) => {
  await page.addInitScript(() => {
    if (window === window.top) {
      sessionStorage.setItem('quake.household.v1', 'damaged')
    }
  })
  await ready(page, '/?mode=home&lang=en')
  await expect(page.locator('.sheet [role=status]')).toHaveText(
    'Cannot load the saved record. Original retained.'
  )
  await page.getByLabel('Building plans').check()
  await expect(page.locator('.sheet')).toContainText('1 / 6')
  await expect(
    page.frameLocator('#time iframe').getByText('Main shock')
  ).toBeVisible()
  expect(
    await page.evaluate(() => sessionStorage.getItem('quake.household.v1'))
  ).toBe('damaged')
  await button(page, 'Run drill').click()
  await expect(page).toHaveURL(/\?lang=en$/)
})

test('a fictional assessment informs the inquiry without changing with the simulated retrofit or checklist', async ({
  page
}, info) => {
  await ready(page, '/?mode=home')
  const file = page.getByRole('group', { name: zh['Sample assessment'] })
  const choose = page.getByLabel(zh['Choose building'])

  await expect(file).toContainText(
    zh['Initial review recommends a detailed assessment']
  )
  await choose.selectOption('1')
  await expect(file).toContainText(
    zh['Detailed review recommends retrofit planning']
  )
  const record = await file.textContent()

  await button(page, zh.Retrofit).click()
  await page.getByLabel(zh['Building plans']).check()
  expect(await file.textContent()).toBe(record)
  await button(page, zh['Municipal support']).click()
  await page.locator('.sheet summary').click()
  await expect(page.locator('.sheet li').nth(1)).toHaveText(
    zh[
      'Who can review the retrofit proposal with the residents and explain the next steps?'
    ]
  )
  await page.screenshot({ path: info.outputPath('inquiry.png') })
  await button(page, zh['Family drill']).click()
  await expect(page.getByLabel(zh['Backup location'])).toBeInViewport()
  await choose.selectOption('2')
  await button(page, zh.Assessment).click()
  await expect(file).toBeInViewport()
  await expect(file).toContainText(zh['No assessment on file'])
  await choose.selectOption('3')
  await expect(file).toContainText(zh['Follow-up inspection requested'])
})
