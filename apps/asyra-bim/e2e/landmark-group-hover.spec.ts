import { test, expect } from './render-test.js'

test('scene tree group hover draws descendant bounds and clears on leave', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toHaveText(
    'Ready - dimensions in metres'
  )
  await page.click('#taipei')
  await expect(page.locator('#count')).toHaveText('9125')
  await expect(page.locator('#saved')).toHaveText('Saved')
  const group = page.locator('.member[data-group]:visible').first()

  await group.hover()
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.hovered')
      )
    )
    .toBe(await group.getAttribute('data-id'))
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().hovered)
    )
    .toBe(1)
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().edges)
    )
    .toBe(12)
  await page.screenshot({ path: test.info().outputPath('group-hover.png') })
  await page.locator('#search').hover()
  await expect
    .poll(() =>
      page.evaluate(() => window.modelStudio.getSelectionFeedback().hovered)
    )
    .toBe(0)
})
