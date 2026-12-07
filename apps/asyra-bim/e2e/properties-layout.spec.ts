import { test, expect } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test(`compact property sections and inline units in ${theme} mode`, async ({
    page
  }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    if (theme === 'dark') {
      await page.click('#theme')
    }

    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
    await expect(page.locator('#selection-summary')).toHaveCount(0)
    await expect(page.locator('#fields h3')).toHaveText([
      'Layout',
      'Dimensions',
      'Fill',
      'Other'
    ])
    for (const [index, axis] of ['X', 'Y', 'Z'].entries()) {
      const input = page.locator(`[name=position-${index}]`)
      const control = input.locator('..')

      const colors = await control.evaluate((node) => {
        const probe = document.createElement('div')

        probe.style.color = 'var(--line)'
        node.append(probe)
        const line = getComputedStyle(probe).color

        probe.remove()

        return { line, border: getComputedStyle(node).borderTopColor }
      })

      expect(colors.border).toBe(colors.line)
      await expect(input).toHaveCSS('border-top-width', '0px')
      const suffix = control.locator('span').last()
      const muted = await suffix.evaluate((node) => {
        const probe = document.createElement('div')

        probe.style.color = 'var(--muted)'
        node.append(probe)
        const color = getComputedStyle(probe).color

        probe.remove()

        return color
      })

      await expect(suffix).toHaveCSS('color', muted)
      await expect(control).toContainText(axis)
      await expect(control).toContainText('m')
      await expect(input).toHaveAttribute('aria-label', `Position ${axis}`)
      await expect(
        page.locator(`[name=rotation-${index}]`).locator('..')
      ).toContainText('°')
    }

    await expect(
      page.locator('[name=fill-opacity]').locator('..')
    ).toContainText('%')
    await page.screenshot({ path: info.outputPath(`properties-${theme}.png`) })
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 290, y: 260 } })
    await page.locator('#viewport').focus()
    await page.keyboard.press('Meta+a')
    await expect(page.locator('#fields h3')).toHaveText([
      'Layout',
      'Fill',
      'Other'
    ])
    await expect(page.locator('#selection-summary')).toHaveCount(0)
  })
}
