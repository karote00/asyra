import { test, expect } from '@playwright/test'

for (const width of [1440, 1024, 390]) {
  test(`editor controls retain usable layout at ${width}px`, async ({
    page
  }, info) => {
    await page.setViewportSize({ width, height: 960 })
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 80, y: 220 } })
    if (width < 1024) {
      await page.click('#pane-properties')
    }

    await expect(page.locator('[name=position-0]')).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width)
    const overflowing = await page.locator('#fields input').evaluateAll(
      (inputs) =>
        inputs.filter((input) => {
          const a = input.getBoundingClientRect(),
            b = input.closest('#fields')?.getBoundingClientRect()

          return !b || a.width < 35 || a.left < b.left || a.right > b.right
        }).length
    )

    expect(overflowing).toBe(0)
    await page.screenshot({ path: info.outputPath('properties-light.png') })
    await page.click('#theme')
    await page.screenshot({ path: info.outputPath('properties-dark.png') })
    await page.getByTestId('member-fill-trigger').click()
    const picker = page.getByTestId('member-fill-panel')

    await expect(picker).toBeVisible()
    const pickerBounds = await picker.boundingBox()

    if (!pickerBounds) {
      throw new Error('Missing Fill popup')
    }

    expect(pickerBounds.x).toBeGreaterThanOrEqual(0)
    expect(pickerBounds.x + pickerBounds.width).toBeLessThanOrEqual(width)
    await page.screenshot({ path: info.outputPath('fill-dark.png') })
    await page.keyboard.press('Escape')
    await page.click('#component-beam')
    await expect(page.locator('#component-dialog')).toBeVisible()
    const bounds = await page.locator('#component-dialog').boundingBox()

    expect(bounds?.width).toBeLessThanOrEqual(width)
    await page.screenshot({ path: info.outputPath('component-dark.png') })
    await page.keyboard.press('Escape')
    await page.click('#help')
    await expect(page.locator('#help-dialog')).toContainText('Mod+1 / Home')
    await expect(page.locator('#help-dialog')).toContainText('Mod+Shift+G')
    await test.info().attach('runtime', {
      body: JSON.stringify(
        await page.evaluate(() => ({
          url: location.href,
          viewport: [innerWidth, innerHeight],
          selection:
            window.modelStudio.core.getUIProperty('model.selected-ids'),
          theme: document.documentElement.dataset.theme,
          members: [...window.modelStudio.model.rows.values()].map((r) => ({
            id: r.id,
            member: r.member
          }))
        }))
      ),
      contentType: 'application/json'
    })
  })
}
