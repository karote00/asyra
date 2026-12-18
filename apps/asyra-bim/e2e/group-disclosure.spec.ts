import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#bridge')
  await expect(page.locator('#count')).toHaveText('6921')
})

test(
  'group row selects while only its disclosure toggles expansion without changing selection',
  { tag: '@full-model' },
  async ({ page }) => {
    const row = page.locator('#members [data-group][aria-level="2"]').first()

    await expect(row).toHaveAttribute('aria-expanded', 'false')
    const id = await row.getAttribute('data-id')
    const expected = [id]

    await row.click({ position: { x: 110, y: 17 } })
    await expect(row).toHaveAttribute('aria-expanded', 'false')
    expect(
      await page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.selected-ids')
      )
    ).toEqual(expected)
    for (const expanded of ['true', 'false']) {
      await row.locator('[data-tree-disclosure]').click()
      await expect(row).toHaveAttribute('aria-expanded', expanded)
      expect(
        await page.evaluate(() =>
          window.modelStudio.core.getUIProperty('model.selected-ids')
        )
      ).toEqual(expected)
    }

    await row.focus()
    await page.keyboard.press('ArrowRight')
    await expect(row).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('ArrowLeft')
    await expect(row).toHaveAttribute('aria-expanded', 'false')
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
  }
)

test(
  'group row modifier selection toggles once without expanding the group',
  { tag: '@full-model' },
  async ({ page }) => {
    const row = page.locator('#members [data-group][aria-level="2"]').first()

    await row.click({ position: { x: 110, y: 17 } })
    const selected = await page.evaluate(() =>
      window.modelStudio.core.getUIProperty('model.selected-ids')
    )

    for (const modifier of ['Meta', 'Control'] as const) {
      await row.click({ position: { x: 110, y: 17 }, modifiers: [modifier] })
      expect(
        await page.evaluate(() =>
          window.modelStudio.core.getUIProperty('model.selected-ids')
        )
      ).toEqual([])
      await row.click({ position: { x: 110, y: 17 }, modifiers: [modifier] })
      expect(
        await page.evaluate(() =>
          window.modelStudio.core.getUIProperty('model.selected-ids')
        )
      ).toEqual(selected)
      await expect(row).toHaveAttribute('aria-expanded', 'false')
    }

    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
  }
)

test(
  'disclosure drag cannot move a selected group',
  { tag: '@full-model' },
  async ({ page }) => {
    const row = page.locator('#members [data-group][aria-level="2"]').first()

    await row.click({ position: { x: 110, y: 17 } })
    const selected = [await row.getAttribute('data-id')]

    const selection = () =>
      page.evaluate(() =>
        window.modelStudio.core.getUIProperty('model.selected-ids')
      )

    expect(await selection()).toEqual(selected)
    await expect(row).toHaveAttribute('aria-expanded', 'false')
    const disclosure = await row.locator('[data-tree-disclosure]').boundingBox()

    if (!disclosure) {
      throw new Error('Missing group disclosure')
    }

    await page.mouse.move(
      disclosure.x + disclosure.width / 2,
      disclosure.y + disclosure.height / 2
    )
    await page.mouse.down()
    await page.mouse.move(disclosure.x + 90, disclosure.y + 130, { steps: 8 })
    await expect(page.locator('[data-tree-drop]')).toHaveCount(0)
    await expect(page.locator('[data-tree-marquee]')).toHaveCount(0)
    await page.mouse.up()
    expect(await selection()).toEqual(selected)
    expect(
      await page.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
    ).toBe(0)
  }
)
