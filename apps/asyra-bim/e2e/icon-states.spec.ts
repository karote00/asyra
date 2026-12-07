import { test, expect } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test(`icon buttons use transparent resting surfaces in ${theme} mode`, async ({
    page
  }, info) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    if (theme === 'dark') {
      await page.click('#theme')
    }

    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
    await page.mouse.move(500, 500)
    for (const selector of [
      '#mode-pan',
      '#undo',
      '#members [data-tree-flag="lock"]'
    ]) {
      await expect(page.locator(selector)).toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)'
      )
    }

    const colors = await page.evaluate(() => {
      const resolve = (name: string) => {
        const node = document.createElement('div')

        node.style.backgroundColor = `var(${name})`
        document.body.append(node)
        const color = getComputedStyle(node).backgroundColor

        node.remove()

        return color
      }

      return { hover: resolve('--hover'), selected: resolve('--selected') }
    })
    const button = page.locator('#mode-pan')

    await button.hover()
    await expect(button).toHaveCSS('background-color', colors.hover)
    await page.mouse.down()
    await expect(button).toHaveCSS('background-color', colors.selected)
    await page.mouse.up()
    await page.mouse.move(500, 500)
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button).toHaveCSS('background-color', colors.selected)
    await page.screenshot({ path: info.outputPath(`icon-states-${theme}.png`) })
  })
}
